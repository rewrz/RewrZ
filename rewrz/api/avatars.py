"""
Avatar management API.
"""

from io import BytesIO
import logging
import os
from typing import Optional

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from PIL import Image
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..core.avatar import get_avatar_service
from ..core.database import get_db
from ..core.public_alias import resolve_public_display_name
from ..core.security import get_current_user, verify_csrf_token
from ..crud import user as crud_user
from ..schemas import User, UserAvatarUpdate

router = APIRouter()
logger = logging.getLogger(__name__)

# 头像解码像素上限，避免超大头像文件在缩图前耗尽内存
_AVATAR_MAX_PIXELS = 16_000_000


def _ensure_avatar_permission(target_user_id: int, current_user: User) -> None:
    if current_user.id != target_user_id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this avatar")


def _render_avatar_image(file_content: bytes, avatar_service, user_id: int, original_filename: str) -> str:
    """同步完成图片校验、缩放与落盘；由线程池调用，避免阻塞事件循环。"""
    try:
        # Validate image integrity first.
        verify_image = Image.open(BytesIO(file_content))
        verify_image.verify()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="File is not a valid image") from exc

    image = Image.open(BytesIO(file_content))
    # 头像最终只需 300px，JPEG 先在解码阶段降采样，避免大图全尺寸解码
    if image.format == "JPEG":
        image.draft("RGB", (300, 300))
    if image.width * image.height > _AVATAR_MAX_PIXELS:
        raise HTTPException(status_code=400, detail="图片像素超出处理上限")
    image.thumbnail((300, 300), Image.Resampling.LANCZOS)

    os.makedirs(avatar_service.avatar_upload_path, exist_ok=True)

    new_filename = avatar_service.generate_avatar_filename(user_id, original_filename)
    final_filename = f"{new_filename.rsplit('.', 1)[0]}.jpg"
    final_file_path = avatar_service.get_avatar_file_path(final_filename)

    if image.mode in ("RGBA", "LA"):
        background = Image.new("RGB", image.size, (255, 255, 255))
        if image.mode == "RGBA":
            background.paste(image, mask=image.split()[-1])
        else:
            background.paste(image)
        image = background
    elif image.mode != "RGB":
        image = image.convert("RGB")

    image.save(final_file_path, "JPEG", quality=85, optimize=True)
    return final_filename


@router.post("/api/v1/users/{user_id}/avatar/upload")
async def upload_user_avatar(
    request: Request,
    user_id: int,
    avatar_file: UploadFile = File(...),
    csrf_token: Optional[str] = Header(None, alias="X-CSRF-Token"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    verify_csrf_token(request, csrf_token or "")
    _ensure_avatar_permission(user_id, current_user)

    user = crud_user.get_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    avatar_service = get_avatar_service(db)

    if not avatar_file.filename:
        raise HTTPException(status_code=400, detail="Please choose a file")

    file_content = await avatar_file.read()
    file_size = len(file_content)
    is_valid, error_msg = avatar_service.validate_avatar_file(avatar_file.filename, file_size)
    if not is_valid:
        raise HTTPException(status_code=400, detail=error_msg)

    try:
        # 图片校验、解码、缩放与编码都是纯 CPU 操作，放到线程池执行
        final_filename = await run_in_threadpool(
            _render_avatar_image,
            file_content,
            avatar_service,
            user_id,
            avatar_file.filename,
        )

        if user.avatar_filename and user.avatar_filename != final_filename:
            old_file_path = avatar_service.get_avatar_file_path(user.avatar_filename)
            if os.path.exists(old_file_path):
                os.remove(old_file_path)

        avatar_url = avatar_service.get_avatar_url_from_filename(final_filename)
        user.avatar_filename = final_filename
        user.avatar_url = avatar_url
        user.use_gravatar = "disabled"
        db.commit()
        db.refresh(user)

        return {
            "message": "Avatar uploaded successfully",
            "avatar_url": avatar_url,
            "filename": final_filename,
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("头像上传处理失败: %s", exc)
        raise HTTPException(status_code=500, detail="头像上传失败，请稍后重试") from exc


@router.put("/api/v1/users/{user_id}/avatar/settings")
def update_avatar_settings(
    request: Request,
    user_id: int,
    avatar_settings: UserAvatarUpdate,
    csrf_token: Optional[str] = Header(None, alias="X-CSRF-Token"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    verify_csrf_token(request, csrf_token or "")
    _ensure_avatar_permission(user_id, current_user)

    user = crud_user.get_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if avatar_settings.use_gravatar is not None:
        if avatar_settings.use_gravatar not in ["auto", "enabled", "disabled"]:
            raise HTTPException(status_code=400, detail="Invalid gravatar mode")
        user.use_gravatar = avatar_settings.use_gravatar

    if avatar_settings.avatar_url is not None:
        user.avatar_url = avatar_settings.avatar_url

    db.commit()
    db.refresh(user)
    return {"message": "Avatar settings updated successfully"}


@router.delete("/api/v1/users/{user_id}/avatar")
def delete_user_avatar(
    request: Request,
    user_id: int,
    csrf_token: Optional[str] = Header(None, alias="X-CSRF-Token"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    verify_csrf_token(request, csrf_token or "")
    _ensure_avatar_permission(user_id, current_user)

    user = crud_user.get_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.avatar_filename:
        raise HTTPException(status_code=404, detail="User does not have a custom avatar")

    avatar_service = get_avatar_service(db)
    file_path = avatar_service.get_avatar_file_path(user.avatar_filename)
    if os.path.exists(file_path):
        os.remove(file_path)

    user.avatar_filename = None
    user.avatar_url = None
    user.use_gravatar = "auto"
    db.commit()
    db.refresh(user)
    return {"message": "Avatar deleted successfully"}


@router.get("/api/v1/users/{user_id}/avatar")
def get_user_avatar_info(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _ensure_avatar_permission(user_id, current_user)

    user = crud_user.get_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    avatar_service = get_avatar_service(db)
    final_avatar_url = avatar_service.get_avatar_url(email=user.email, user_id=user.id)
    gravatar_url = avatar_service.get_gravatar_url(user.email) if user.email else ""

    return {
        "user_id": user.id,
        "display_name": resolve_public_display_name(
            getattr(user, "display_name", None),
            seed_value=getattr(user, "id", None),
            fallback="已登录用户",
        ),
        "custom_avatar_url": user.avatar_url,
        "gravatar_url": gravatar_url,
        "final_avatar_url": final_avatar_url,
        "use_gravatar": user.use_gravatar,
        "has_custom_avatar": bool(user.avatar_filename),
    }


@router.get("/media/avatars/{filename}")
def serve_avatar_file(
    filename: str,
    db: Session = Depends(get_db),
):
    if ".." in filename or "/" in filename or "\\" in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")

    avatar_service = get_avatar_service(db)
    file_path = avatar_service.get_avatar_file_path(filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Avatar file not found")

    return FileResponse(
        path=file_path,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "public, max-age=86400",
            "ETag": f'"{filename}"',
        },
    )


@router.get("/api/v1/avatar/preview")
def preview_gravatar(
    email: str,
    size: int = 80,
    db: Session = Depends(get_db),
):
    avatar_service = get_avatar_service(db)
    gravatar_url = avatar_service.get_gravatar_url(email, size)
    if not gravatar_url:
        raise HTTPException(status_code=400, detail="Could not generate gravatar URL")

    return {
        "email": email,
        "gravatar_url": gravatar_url,
        "size": size,
    }
