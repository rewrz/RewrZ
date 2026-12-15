from datetime import datetime, timedelta, timezone
from typing import Optional
import bcrypt
from jose import JWTError, jwt
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
import secrets # For CSRF token generation
from starlette.requests import HTTPConnection
from starlette.responses import RedirectResponse
from urllib.parse import urlparse

# Configuration for JWT
from .config import settings
from .database import get_db  # 导入get_db函数

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = settings.ACCESS_TOKEN_EXPIRE_MINUTES
CSRF_TOKEN_LENGTH = 32 # Length of CSRF token in bytes
BCRYPT_MAX_PASSWORD_BYTES = 72

# OAuth2 scheme 配置（注意：实际登录端点现在是动态的，格式为 {ADMIN_PATH}/auth）
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth")  # 这只是示例，实际使用动态路径


def _encode_password(password: str | bytes) -> bytes:
    """按 bcrypt 的 72 字节上限截断密码。"""
    raw = password if isinstance(password, bytes) else str(password or "").encode("utf-8")
    return raw[:BCRYPT_MAX_PASSWORD_BYTES]


def verify_password(plain_password, hashed_password) -> bool:
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(_encode_password(plain_password), str(hashed_password).encode("utf-8"))
    except (TypeError, ValueError):
        return False


def get_password_hash(password) -> str:
    return bcrypt.hashpw(_encode_password(password), bcrypt.gensalt()).decode("utf-8")

def get_token_from_cookie(request: Request):
    token = request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"}
        )
    return token

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=int(settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, str(settings.SECRET_KEY), algorithm=ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str):
    try:
        payload = jwt.decode(token, str(settings.SECRET_KEY), algorithms=[ALGORITHM])
        return payload
    except JWTError:
        return None


def is_user_token_payload_valid(db_user, payload: dict | None) -> bool:
    """校验令牌载荷是否仍与当前用户状态一致。"""
    if db_user is None or payload is None:
        return False
    if not bool(getattr(db_user, "is_active", False)):
        return False

    payload_version_raw = payload.get("token_version", 1)
    try:
        payload_version = int(payload_version_raw)
    except (TypeError, ValueError):
        return False

    user_version = int(getattr(db_user, "token_version", 1) or 1)
    return payload_version == user_version


def should_use_secure_cookie(connection: HTTPConnection) -> bool:
    """根据配置和请求上下文决定是否启用 Secure Cookie。"""
    if bool(getattr(settings, "COOKIE_SECURE", False)):
        return True
    # 仅当直连地址属于可信代理时才采信 X-Forwarded-Proto，避免客户端伪造该头
    forwarded_proto = ""
    peer_host = ""
    client = getattr(connection, "client", None)
    if client is not None:
        peer_host = str(getattr(client, "host", "") or "")
    if peer_host:
        from .admin_security import _is_trusted_proxy

        if _is_trusted_proxy(peer_host):
            forwarded_proto = str(connection.headers.get("x-forwarded-proto", "")).split(",")[0].strip().lower()
    if forwarded_proto == "https":
        return True
    return str(getattr(connection.url, "scheme", "")).lower() == "https"

# Dependency to get current user (for protected routes)
# 同步依赖：FastAPI 会把同步依赖放进线程池执行，避免用户查询阻塞事件循环
def get_current_user(token: str = Depends(get_token_from_cookie), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
    
    user_id = payload.get("sub")
    if user_id is None:
        raise credentials_exception
    
    from ..crud import user as crud_user
    from ..schemas import User as UserSchema # 导入Pydantic User schema
    
    db_user = crud_user.get_user(db, user_id=int(user_id))
    if not is_user_token_payload_valid(db_user, payload):
        raise credentials_exception
    
    # 确保use_gravatar是字符串类型，以匹配schema
    if db_user.use_gravatar is None:
        db_user.use_gravatar = "auto" # 或者其他默认字符串值
    
    # 显式地将SQLAlchemy模型对象转换为Pydantic schema对象
    return UserSchema.model_validate(db_user)

def generate_csrf_token() -> str:
    """Generates a URL-safe CSRF token."""
    return secrets.token_urlsafe(CSRF_TOKEN_LENGTH)

def verify_csrf_token(request: Request, form_csrf_token: str):
    """Verifies the CSRF token from the form against the one in the session."""
    session_csrf_token = request.session.get("csrf_token")
    if not session_csrf_token or not form_csrf_token or not secrets.compare_digest(session_csrf_token, form_csrf_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF 令牌缺失或不匹配。"
        )


def verify_same_origin_request(request: Request) -> None:
    """校验浏览器请求来源与当前站点一致。

    用于匿名写接口（如点赞/表态）的轻量 CSRF 防护：页面可能来自整页缓存而
    没有会话令牌，但浏览器在跨站写请求中会携带 Origin/Referer，可据此拦截。
    """
    raw_source = str(request.headers.get("origin") or request.headers.get("referer") or "").strip()
    if not raw_source:
        return
    parsed = urlparse(raw_source)
    if not parsed.scheme or not parsed.netloc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="请求来源不合法")
    request_host = str(request.headers.get("host") or "").strip().lower()
    if not request_host:
        request_host = str(getattr(request.url, "netloc", "") or "").strip().lower()
    if parsed.netloc.lower() != request_host:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="请求来源不合法")


def is_admin_user(user) -> bool:
    role = str(getattr(user, "role", "") or "").strip().lower()
    return role in {"admin", "super_admin"}


def ensure_admin_user(user) -> None:
    if not is_admin_user(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="需要管理员权限")


def require_admin_user(current_user=Depends(get_current_user)):
    """后台管理接口统一角色门槛：仅 admin / super_admin 可进入。

    作为依赖使用，登录态仍由 get_current_user 解析，便于已有 dependency_overrides 复用。
    """
    ensure_admin_user(current_user)
    return current_user


def get_client_ip(request: Request) -> str:
    """统一走可信代理解析，避免审计 IP 被客户端伪造的 XFF 污染。"""
    from .admin_security import get_client_ip as get_trusted_client_ip

    return get_trusted_client_ip(request)


def get_request_origin(request: Request) -> str:
    origin = str(request.headers.get("origin", "") or "").strip()
    if origin:
        return origin
    referer = str(request.headers.get("referer", "") or "").strip()
    if not referer:
        return ""
    parsed = urlparse(referer)
    if not parsed.scheme or not parsed.netloc:
        return ""
    return f"{parsed.scheme}://{parsed.netloc}"
