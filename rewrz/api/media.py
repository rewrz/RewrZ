from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import re
import shutil
import threading
import time
import zlib
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.error import HTTPError, URLError
from urllib.request import Request as UrlRequest, urlopen

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload
from starlette.concurrency import run_in_threadpool

from ..core.admin_path import get_admin_path
from ..core.avatar import get_avatar_service
from ..core.config import settings
from ..core.database import get_db
from ..core.media_processor import get_media_processor
from ..core.time_utils import site_local_to_utc_naive, site_now_naive, utc_iso
from ..core.thumbnail_service import (
    DEFAULT_PRESETS,
    ThumbnailServiceError,
    build_variant_url,
    generate_media_variant,
    get_thumbnail_runtime_settings,
    purge_media_variant_cache,
    verify_variant_signature,
)
from ..core.security import get_client_ip, get_current_user, require_admin_user, verify_csrf_token
from ..core.template_filters import get_templates
from ..crud import media as crud_media
from ..crud import setting as crud_setting
from ..models import Post as PostModel
from ..models import Setting as SettingModel
from ..models import User as UserModel
from ..models.media import Media as MediaModel
from ..schemas import Media, MediaCreate, MediaUpdate, User

router = APIRouter()
templates = get_templates()
ADMIN_PATH = get_admin_path()

# 头像中转缓存：外链头像在本机拉取并落盘，浏览器只访问同源地址，避免外链挂起阻塞页面加载
_AVATAR_HASH_PATTERN = re.compile(r"^[0-9a-f]{32}$")
_AVATAR_CACHE_DIR = Path(settings.MEDIA_UPLOAD_DIR) / "avatar-cache"
_AVATAR_DEFAULT_FILE = Path("rewrz/static/images/default-avatar.png")
_AVATAR_FETCH_TIMEOUT_SECONDS = 2.5
_AVATAR_MAX_BYTES = 1024 * 1024
_AVATAR_NEGATIVE_TTL_SECONDS = 600
_AVATAR_CACHE_MAX_AGE_SECONDS = 604800
# 负缓存按外部邮箱哈希增长，必须有上限，避免长期运行后无界占用内存
_AVATAR_NEGATIVE_CACHE_MAX_ENTRIES = 512
_AVATAR_NEGATIVE_CACHE: Dict[str, float] = {}
# 拉取锁按固定条带分配：键来自外部可构造的邮箱哈希，用字典登记会无界增长，
# 条带化后同一键仍然互斥，不同键最多撞到同一条带而退回默认头像。
_AVATAR_FETCH_LOCK_STRIPES = tuple(threading.Lock() for _ in range(256))


def _avatar_cache_prefix(email_hash: str, size: int) -> str:
    return f"{email_hash}-{int(size)}"


def _find_cached_avatar(email_hash: str, size: int) -> Optional[Path]:
    if not _AVATAR_CACHE_DIR.exists():
        return None
    for candidate in _AVATAR_CACHE_DIR.glob(f"{_avatar_cache_prefix(email_hash, size)}.*"):
        if candidate.is_file() and candidate.stat().st_size > 0:
            return candidate
    return None


def _get_avatar_fetch_lock(key: str) -> threading.Lock:
    index = zlib.crc32(key.encode("utf-8")) % len(_AVATAR_FETCH_LOCK_STRIPES)
    return _AVATAR_FETCH_LOCK_STRIPES[index]


def _serve_default_avatar() -> FileResponse:
    return FileResponse(
        _AVATAR_DEFAULT_FILE,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=60"},
    )


def _fetch_avatar_to_cache(email_hash: str, remote_url: str, size: int) -> None:
    """后台拉取外链头像并落盘；失败时写入短期负缓存，避免反复等待外链超时。"""
    if not remote_url:
        return

    cache_key = _avatar_cache_prefix(email_hash, size)
    lock = _get_avatar_fetch_lock(cache_key)
    if not lock.acquire(blocking=False):
        return

    try:
        if _find_cached_avatar(email_hash, size):
            return

        # 外链头像中转复用导入器的 SSRF 校验，避免配置或重定向把服务器引向内网
        from ..core.data_manager import _assert_public_remote_url, _open_remote_media

        _assert_public_remote_url(remote_url)
        request_obj = UrlRequest(remote_url, headers={"User-Agent": "RewrZ-Avatar-Cache/1.0"})
        with _open_remote_media(request_obj, timeout=_AVATAR_FETCH_TIMEOUT_SECONDS) as response:
            content_type = str(response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if not content_type.startswith("image/"):
                raise ValueError("头像响应不是图片")
            payload = response.read(_AVATAR_MAX_BYTES + 1)

        if not payload or len(payload) > _AVATAR_MAX_BYTES:
            raise ValueError("头像文件大小异常")

        extension = mimetypes.guess_extension(content_type) or ".png"
        _AVATAR_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        target_file = _AVATAR_CACHE_DIR / f"{cache_key}{extension}"
        temp_file = target_file.with_name(target_file.name + ".tmp")
        temp_file.write_bytes(payload)
        temp_file.replace(target_file)
        _AVATAR_NEGATIVE_CACHE.pop(cache_key, None)
    except (HTTPError, URLError, TimeoutError, ValueError, OSError):
        if len(_AVATAR_NEGATIVE_CACHE) >= _AVATAR_NEGATIVE_CACHE_MAX_ENTRIES:
            now_ts = time.time()
            for key, expire_at in list(_AVATAR_NEGATIVE_CACHE.items()):
                if expire_at <= now_ts:
                    _AVATAR_NEGATIVE_CACHE.pop(key, None)
            # 仍然满则整体清空，失败标记可以重新建立
            if len(_AVATAR_NEGATIVE_CACHE) >= _AVATAR_NEGATIVE_CACHE_MAX_ENTRIES:
                _AVATAR_NEGATIVE_CACHE.clear()
        _AVATAR_NEGATIVE_CACHE[cache_key] = time.time() + _AVATAR_NEGATIVE_TTL_SECONDS
    finally:
        lock.release()


@router.get("/media/avatar/{email_hash}")
def get_cached_avatar_file(
    email_hash: str,
    background_tasks: BackgroundTasks,
    s: int = Query(128),
    db: Session = Depends(get_db),
):
    """同源头像中转：命中本地缓存直接返回，未命中先回退默认头像并在后台补拉。"""
    normalized_size = max(32, min(int(s or 128), 256))
    if not _AVATAR_HASH_PATTERN.match(email_hash):
        return _serve_default_avatar()

    cached_file = _find_cached_avatar(email_hash, normalized_size)
    if cached_file:
        media_type = mimetypes.guess_type(str(cached_file))[0] or "image/png"
        return FileResponse(
            cached_file,
            media_type=media_type,
            headers={"Cache-Control": f"public, max-age={_AVATAR_CACHE_MAX_AGE_SECONDS}, immutable"},
        )

    cache_key = _avatar_cache_prefix(email_hash, normalized_size)
    if _AVATAR_NEGATIVE_CACHE.get(cache_key, 0) > time.time():
        return _serve_default_avatar()

    remote_url = get_avatar_service(db).build_remote_gravatar_url(email_hash, normalized_size)
    if remote_url:
        background_tasks.add_task(_fetch_avatar_to_cache, email_hash, remote_url, normalized_size)
    return _serve_default_avatar()


class MediaBulkDeleteRequest(BaseModel):
    media_ids: List[int] = Field(default_factory=list)


class MediaFolderCreateRequest(BaseModel):
    folder: str = Field(..., min_length=1, max_length=160)


class MediaMoveRequest(BaseModel):
    target_folder: str = Field(default="", max_length=160)


class MediaBulkMoveRequest(BaseModel):
    media_ids: List[int] = Field(default_factory=list)
    target_folder: str = Field(default="", max_length=160)


class MediaDuplicateCleanupRequest(BaseModel):
    keep_strategy: str = Field(default="oldest", max_length=16)
    dry_run: bool = False


UPLOAD_ROOT = Path(settings.MEDIA_UPLOAD_DIR).resolve()
os.makedirs(UPLOAD_ROOT, exist_ok=True)

DEFAULT_MEDIA_FOLDERS = ("covers", "avatars", "backgrounds", "articles", "misc")
FILE_HASH_CACHE: Dict[str, Tuple[int, float, str]] = {}
# 文件哈希缓存按上传路径增长，达到上限后整体清空，避免长期运行无界膨胀
FILE_HASH_CACHE_MAX_ENTRIES = 1024
FOLDER_CACHE_TTL_SECONDS = 300
MEDIA_FOLDER_CACHE: Dict[str, Any] = {"expires_at": 0.0, "items": None}
MEDIA_LIBRARY_PAGE_SIZE = 12
UPLOAD_STREAM_CHUNK_SIZE = 1024 * 1024


async def _store_media_upload(
    *,
    file: UploadFile,
    title: Optional[str],
    alt_text: Optional[str],
    description: Optional[str],
    target_folder: Optional[str],
    db: Session,
    uploaded_by_user_id: int,
    deduplicate: bool = True,
    auto_process: bool = True,
):
    if int(uploaded_by_user_id or 0) <= 0:
        raise HTTPException(status_code=400, detail="上传用户无效")

    media_processor = get_media_processor(db)
    _ensure_default_folders()

    original_name = Path(file.filename or "upload.bin").name
    is_valid, error_msg = media_processor.validate_upload_file(
        original_name,
        0,
        file.content_type,
    )
    if not is_valid:
        raise HTTPException(status_code=400, detail=error_msg)

    try:
        normalized_folder = _normalize_folder_path(target_folder)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if normalized_folder:
        target_dir = (UPLOAD_ROOT / normalized_folder).resolve()
    else:
        now = site_now_naive()
        target_dir = (UPLOAD_ROOT / now.strftime("%Y") / now.strftime("%m")).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    unique_name = f"{os.urandom(8).hex()}_{original_name}"
    filepath = target_dir / unique_name
    temp_filepath = target_dir / f".uploading_{os.urandom(8).hex()}_{unique_name}"
    max_file_size = int(getattr(media_processor, "max_file_size", 50 * 1024 * 1024) or 50 * 1024 * 1024)
    cleanup_saved_file = False

    try:
        file_size, upload_hash = await _write_upload_stream_to_file(file, temp_filepath, max_size=max_file_size)

        is_valid, error_msg = media_processor.validate_upload_file(
            original_name,
            file_size,
            file.content_type,
        )
        if not is_valid:
            raise HTTPException(status_code=400, detail=error_msg)

        # 图片元数据提取与压缩是纯 CPU 阻塞操作，放进线程池避免占住事件循环
        file_info = await run_in_threadpool(media_processor.get_file_info, str(temp_filepath))

        if file_info.get("file_type") == "image" and auto_process:
            try:
                await run_in_threadpool(media_processor.extract_image_metadata, str(temp_filepath))
                if media_processor.auto_compress:
                    await run_in_threadpool(media_processor.optimize_image, str(temp_filepath))
            except Exception:
                pass

        # 压缩会改变文件字节，必须用最终字节的哈希与大小查重；用上传流哈希查重会永远匹配不上。
        stored_hash, stored_size = _stat_media_file(str(temp_filepath))
        final_hash = stored_hash or upload_hash
        final_size = stored_size or file_size

        cdn_base = _get_media_cdn_base(db)
        if deduplicate and final_hash:
            duplicate = _find_duplicate_media(
                db,
                final_hash,
                final_size,
                uploaded_by_id=uploaded_by_user_id,
            )
            if duplicate is not None:
                _attach_media_url(duplicate, cdn_base=cdn_base)
                duplicate.is_duplicate = True
                return duplicate

        os.replace(temp_filepath, filepath)
        cleanup_saved_file = True

        media_create = MediaCreate(
            filename=original_name,
            filepath=str(filepath),
            folder=_folder_from_filepath(str(filepath)),
            file_type=file_info.get("file_type", "other"),
            mime_type=file.content_type or file_info.get("mime_type") or "application/octet-stream",
            file_hash=final_hash,
            file_size=final_size,
            title=title or Path(original_name).stem,
            alt_text=alt_text,
            description=description,
        )
        db_media = crud_media.create_media(db=db, media=media_create, uploaded_by_id=uploaded_by_user_id)
        _invalidate_media_folder_cache()

        if str(db_media.file_type or "").startswith("image"):
            try:
                await run_in_threadpool(
                    generate_media_variant,
                    db=db,
                    media_obj=db_media,
                    preset_name="media_lib_card",
                    dpr=1,
                    fmt="jpg",
                    accept_header="image/jpeg,image/*,*/*",
                )
            except Exception:
                pass

        _attach_media_url(db_media, cdn_base=cdn_base)
        db_media.is_duplicate = False

        auto_cleanup = bool(_get_setting_value(db, "media_auto_cleanup", False))
        if auto_cleanup:
            try:
                cleanup_days = int(_get_setting_value(db, "media_cleanup_days", 30))
            except (TypeError, ValueError):
                cleanup_days = 30
            try:
                _cleanup_orphan_media_files(db, cleanup_days)
            except Exception:
                pass
        cleanup_saved_file = False
        return db_media
    finally:
        try:
            await file.close()
        except Exception:
            pass
        _safe_unlink(temp_filepath)
        if cleanup_saved_file:
            _safe_unlink(filepath)


async def upload_media_for_external_api(
    *,
    file: UploadFile,
    title: Optional[str],
    alt_text: Optional[str],
    description: Optional[str],
    target_folder: Optional[str],
    db: Session,
    uploaded_by_user_id: int,
):
    return await _store_media_upload(
        file=file,
        title=title,
        alt_text=alt_text,
        description=description,
        target_folder=target_folder,
        db=db,
        uploaded_by_user_id=uploaded_by_user_id,
        deduplicate=True,
        auto_process=True,
    )


def _get_setting_value(db: Session, key: str, default):
    setting = crud_setting.get_setting(db, key)
    if setting and setting.value:
        return setting.value.get("value", default)
    return default


def _get_media_cdn_base(db: Session) -> Optional[str]:
    enabled = bool(_get_setting_value(db, "media_enable_cdn", False))
    if not enabled:
        return None

    cdn_url = str(_get_setting_value(db, "media_cdn_url", "") or "").strip().rstrip("/")
    if not cdn_url:
        return None
    if not cdn_url.startswith(("http://", "https://")):
        return None
    return cdn_url


def _ensure_default_folders() -> None:
    for folder in DEFAULT_MEDIA_FOLDERS:
        (UPLOAD_ROOT / folder).mkdir(parents=True, exist_ok=True)


def _invalidate_media_folder_cache() -> None:
    MEDIA_FOLDER_CACHE["expires_at"] = 0.0
    MEDIA_FOLDER_CACHE["items"] = None


def _normalize_folder_path(folder: Optional[str]) -> str:
    raw = str(folder or "").strip().replace("\\", "/")
    if raw in {"", "/"}:
        return ""

    parts: List[str] = []
    for part in raw.split("/"):
        token = part.strip()
        if not token or token == ".":
            continue
        if token == "..":
            raise ValueError("文件夹路径不合法")
        if any(char in token for char in (":", "*", "?", '"', "<", ">", "|")):
            raise ValueError("文件夹名称包含非法字符")
        parts.append(token)

    normalized = "/".join(parts)
    target = (UPLOAD_ROOT / normalized).resolve()
    if target != UPLOAD_ROOT and UPLOAD_ROOT not in target.parents:
        raise ValueError("文件夹路径超出媒体目录")
    return normalized


def _relative_media_path(filepath: str) -> str:
    if not filepath:
        return ""
    try:
        return Path(filepath).resolve().relative_to(UPLOAD_ROOT).as_posix()
    except Exception:
        return ""


def _folder_from_filepath(filepath: str) -> str:
    rel_path = _relative_media_path(filepath)
    if not rel_path:
        return ""
    parent = Path(rel_path).parent.as_posix()
    return "" if parent == "." else parent


def _folder_display_name(folder: str) -> str:
    normalized = str(folder or "").strip().replace("\\", "/")
    if not normalized:
        return "根目录"
    # 显示完整相对路径，避免 01/02 等月份目录在下拉框中重名难以区分。
    return normalized


def _stat_media_file(filepath: str) -> Tuple[str, int]:
    if not filepath:
        return "", 0
    file_path = Path(filepath)
    if not file_path.exists() or not file_path.is_file():
        return "", 0
    try:
        return _compute_sha256_from_file(file_path), int(file_path.stat().st_size)
    except OSError:
        return "", 0


def _media_url_from_filepath(filepath: str, cdn_base: Optional[str] = None) -> str:
    relative_path = _relative_media_path(filepath)
    if not relative_path:
        return ""
    if cdn_base:
        return f"{cdn_base}/{relative_path}"
    return f"/media/{relative_path}"


def _media_preview_url(media_obj: MediaModel, cdn_base: Optional[str] = None) -> str:
    original_url = _media_url_from_filepath(media_obj.filepath, cdn_base=cdn_base)
    if not str(getattr(media_obj, "file_type", "") or "").startswith("image"):
        return original_url
    try:
        # 媒体库预览固定走 jpg，降低首轮编码成本，减少打开瞬时卡顿。
        return build_variant_url(int(media_obj.id), "media_lib_card", dpr=1, fmt="jpg")
    except Exception:
        return original_url


def _attach_media_url(media_obj: MediaModel, cdn_base: Optional[str] = None) -> MediaModel:
    media_obj.url = _media_url_from_filepath(media_obj.filepath, cdn_base=cdn_base)
    media_obj.preview_url = _media_preview_url(media_obj, cdn_base=cdn_base)
    media_obj.folder = str(getattr(media_obj, "folder", "") or _folder_from_filepath(media_obj.filepath))
    if not hasattr(media_obj, "is_duplicate"):
        media_obj.is_duplicate = False
    return media_obj


def _safe_unlink(path: Path) -> None:
    try:
        if path.exists() and path.is_file():
            path.unlink()
    except OSError:
        pass


def _delete_media_files(db: Session, db_media: MediaModel) -> None:
    purge_media_variant_cache(db, int(db_media.id))
    _delete_media_files_by_filepath(db_media.filepath)


def _delete_media_files_by_filepath(filepath: str) -> None:
    if not filepath:
        return
    original_path = Path(filepath)
    try:
        FILE_HASH_CACHE.pop(str(original_path.resolve()), None)
    except Exception:
        pass
    _safe_unlink(original_path)


def _cleanup_orphan_media_files(db: Session, cleanup_days: int) -> int:
    if cleanup_days < 1:
        return 0

    tracked_files = db.execute(select(MediaModel.filepath)).scalars().all()
    tracked_paths: Set[str] = set()
    for filepath in tracked_files:
        try:
            resolved = Path(filepath).resolve()
        except Exception:
            continue
        tracked_paths.add(str(resolved))

    cutoff = datetime.now() - timedelta(days=cleanup_days)
    deleted_count = 0

    for candidate in UPLOAD_ROOT.rglob("*"):
        if not candidate.is_file():
            continue

        try:
            resolved = candidate.resolve()
        except Exception:
            continue
        if "_variant_cache" in resolved.parts:
            continue

        resolved_str = str(resolved)
        if resolved_str in tracked_paths:
            continue

        try:
            modified_at = datetime.fromtimestamp(resolved.stat().st_mtime)
        except OSError:
            continue
        if modified_at > cutoff:
            continue

        _safe_unlink(resolved)
        deleted_count += 1

    return deleted_count


def _compute_sha256_from_file(path: Path) -> str:
    cache_key = str(path.resolve())
    stat = path.stat()
    cached = FILE_HASH_CACHE.get(cache_key)
    if cached and cached[0] == stat.st_size and cached[1] == stat.st_mtime:
        return cached[2]

    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    file_hash = digest.hexdigest()
    if len(FILE_HASH_CACHE) >= FILE_HASH_CACHE_MAX_ENTRIES:
        FILE_HASH_CACHE.clear()
    FILE_HASH_CACHE[cache_key] = (stat.st_size, stat.st_mtime, file_hash)
    return file_hash


async def _write_upload_stream_to_file(upload_file: UploadFile, target_path: Path, max_size: int) -> Tuple[int, str]:
    """流式写入上传文件并计算哈希，避免一次性读入内存。"""
    digest = hashlib.sha256()
    total_size = 0
    with target_path.open("wb") as handle:
        while True:
            chunk = await upload_file.read(UPLOAD_STREAM_CHUNK_SIZE)
            if not chunk:
                break
            total_size += len(chunk)
            if total_size > max_size:
                raise HTTPException(status_code=400, detail=f"文件大小超过限制（最大 {max_size // (1024 * 1024)}MB）")
            digest.update(chunk)
            handle.write(chunk)
    return total_size, digest.hexdigest()


def _find_duplicate_media(
    db: Session,
    upload_hash: str,
    file_size: int,
    uploaded_by_id: int,
) -> Optional[MediaModel]:
    """只复用当前上传者自己的文件，避免返回他人记录导致上传者无法管理。"""
    if not upload_hash or file_size < 0:
        return None
    media_items = db.execute(
        select(MediaModel)
        .filter(MediaModel.file_hash == upload_hash)
        .filter(MediaModel.file_size == int(file_size))
        .filter(MediaModel.uploaded_by_id == int(uploaded_by_id))
        .order_by(MediaModel.id.asc())
    ).scalars().all()
    for item in media_items:
        if Path(item.filepath).is_file():
            return item
    return None


def _make_unique_path(path: Path) -> Path:
    if not path.exists():
        return path

    stem = path.stem
    suffix = path.suffix
    parent = path.parent
    index = 1
    while True:
        candidate = parent / f"{stem}_{index}{suffix}"
        if not candidate.exists():
            return candidate
        index += 1


def is_media_owner(media_row: Any, current_user: User) -> bool:
    """媒体写操作沿用「仅上传者本人」口径。

    列表可见全量媒体属于后台管理需要；角色门槛由 require_admin_user 统一保证。
    这里不额外放宽到管理员，避免改变既有最小权限模型。
    """
    owner_id = getattr(media_row, "uploaded_by_id", 0) or 0
    return int(owner_id) == int(current_user.id)


def _move_related_media_files(old_path: Path, new_path: Path) -> None:
    # 动态缩略图缓存按 media_id + source_hash 管理，移动原图无需搬迁派生文件。
    return


def _replace_text_value(text: Any, replacements: List[Tuple[str, str]]) -> Tuple[Any, bool]:
    if not isinstance(text, str) or not text:
        return text, False
    new_value = text
    changed = False
    for old, new in replacements:
        if old and old in new_value:
            new_value = new_value.replace(old, new)
            changed = True
    return new_value, changed


def _replace_nested_value(value: Any, replacements: List[Tuple[str, str]]) -> Tuple[Any, bool]:
    if isinstance(value, str):
        return _replace_text_value(value, replacements)

    if isinstance(value, list):
        changed = False
        next_list = []
        for item in value:
            next_item, item_changed = _replace_nested_value(item, replacements)
            if item_changed:
                changed = True
            next_list.append(next_item)
        return (next_list, True) if changed else (value, False)

    if isinstance(value, dict):
        changed = False
        next_dict: Dict[Any, Any] = {}
        for key, item in value.items():
            next_item, item_changed = _replace_nested_value(item, replacements)
            if item_changed:
                changed = True
            next_dict[key] = next_item
        return (next_dict, True) if changed else (value, False)

    return value, False


def _like_pattern(value: str) -> str:
    """把替换目标转成 LIKE 模式；转义通配符，避免文件名中的 % / _ 造成误匹配。"""
    escaped = str(value).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _candidate_ids(db: Session, id_column, columns, old_values: List[str]) -> Set[int]:
    """在数据库端分批粗筛可能包含目标 URL 的记录，避免全表载入与超长 SQL。"""
    candidate_ids: Set[int] = set()
    batch_size = 40
    for start in range(0, len(old_values), batch_size):
        conditions = [
            column.like(_like_pattern(old), escape="\\")
            for old in old_values[start:start + batch_size]
            for column in columns
        ]
        if not conditions:
            continue
        ids = db.execute(select(id_column).where(or_(*conditions))).scalars().all()
        candidate_ids.update(int(row_id) for row_id in ids)
    return candidate_ids


def _candidate_ids_from_json(db: Session, id_column, json_column, old_values: List[str]) -> Set[int]:
    """JSON 列不做方言相关的 SQL 表达式；只加载 id 与摘要列，在 Python 侧粗筛。"""
    candidate_ids: Set[int] = set()
    for row_id, value in db.execute(select(id_column, json_column)).all():
        if value is None:
            continue
        text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, default=str)
        if any(old in text for old in old_values):
            candidate_ids.add(int(row_id))
    return candidate_ids


def _replace_media_references(db: Session, replacements: List[Tuple[str, str]]) -> Dict[str, int]:
    """批量替换媒体引用：只加载可能命中的记录，避免随文章量线性增长的全表扫描。"""
    effective = [(old, new) for old, new in replacements if old and old != new]
    if not effective:
        return {"posts": 0, "users": 0, "settings": 0}
    old_values = list(dict.fromkeys(old for old, _ in effective))

    post_changed = 0
    user_changed = 0
    setting_changed = 0

    post_text_columns = (
        PostModel.featured_image_url,
        PostModel.content_markdown,
        PostModel.content_html,
        PostModel.excerpt,
    )
    post_ids = _candidate_ids(db, PostModel.id, post_text_columns, old_values)
    # media_attachment_summary 是派生索引，必须同步替换；version_snapshots 是历史正文，保持不可变。
    post_ids |= _candidate_ids_from_json(
        db, PostModel.id, PostModel.media_attachment_summary, old_values
    )
    posts = (
        db.execute(select(PostModel).where(PostModel.id.in_(post_ids))).scalars().all()
        if post_ids
        else []
    )
    for post in posts:
        changed = False
        for field in ("featured_image_url", "content_markdown", "content_html", "excerpt"):
            current = getattr(post, field, None)
            updated, has_changed = _replace_text_value(current, effective)
            if has_changed:
                setattr(post, field, updated)
                changed = True
        summary = getattr(post, "media_attachment_summary", None)
        updated_summary, summary_changed = _replace_nested_value(summary, effective)
        if summary_changed:
            post.media_attachment_summary = updated_summary
            changed = True
        if changed:
            post_changed += 1

    user_ids = _candidate_ids(
        db, UserModel.id, (UserModel.avatar_url, UserModel.bio), old_values
    )
    users = (
        db.execute(select(UserModel).where(UserModel.id.in_(user_ids))).scalars().all()
        if user_ids
        else []
    )
    for user in users:
        changed = False
        for field in ("avatar_url", "bio"):
            current = getattr(user, field, None)
            updated, has_changed = _replace_text_value(current, effective)
            if has_changed:
                setattr(user, field, updated)
                changed = True
        if changed:
            user_changed += 1

    # 设置项为 JSON 结构且总量很小，保留递归替换，不引入方言相关的 JSON 表达式。
    settings_items = db.execute(select(SettingModel)).scalars().all()
    for setting_item in settings_items:
        current_value = setting_item.value
        updated_value, has_changed = _replace_nested_value(current_value, effective)
        if has_changed:
            setting_item.value = updated_value
            setting_changed += 1

    return {"posts": post_changed, "users": user_changed, "settings": setting_changed}


def _build_url_replacements(old_filepath: str, new_filepath: str, cdn_base: Optional[str]) -> List[Tuple[str, str]]:
    candidates: List[Tuple[str, str]] = []
    old_local_url = _media_url_from_filepath(old_filepath, cdn_base=None)
    new_local_url = _media_url_from_filepath(new_filepath, cdn_base=None)
    if old_local_url and new_local_url and old_local_url != new_local_url:
        candidates.append((old_local_url, new_local_url))

    if cdn_base:
        old_cdn_url = _media_url_from_filepath(old_filepath, cdn_base=cdn_base)
        new_cdn_url = _media_url_from_filepath(new_filepath, cdn_base=cdn_base)
        if old_cdn_url and new_cdn_url and old_cdn_url != new_cdn_url:
            candidates.append((old_cdn_url, new_cdn_url))

    if old_filepath and new_filepath and old_filepath != new_filepath:
        candidates.append((old_filepath, new_filepath))

    deduped: List[Tuple[str, str]] = []
    seen: Set[Tuple[str, str]] = set()
    for pair in candidates:
        if pair in seen:
            continue
        seen.add(pair)
        deduped.append(pair)
    return deduped


def _sanitize_media_ids(raw_media_ids: List[int]) -> List[int]:
    media_ids: List[int] = []
    seen = set()
    for media_id in raw_media_ids or []:
        try:
            value = int(media_id)
        except (TypeError, ValueError):
            continue
        if value <= 0 or value in seen:
            continue
        seen.add(value)
        media_ids.append(value)
    return media_ids


def _parse_media_filter_date(date_text: Optional[str], *, end_of_day: bool = False) -> Optional[datetime]:
    raw = str(date_text or "").strip()
    if not raw:
        return None
    try:
        parsed = datetime.strptime(raw, "%Y-%m-%d")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="日期格式不正确，请使用 YYYY-MM-DD") from exc
    # 后台按站点本地日期筛选，查询时需换算成 UTC 边界
    if end_of_day:
        next_day = parsed + timedelta(days=1)
        return site_local_to_utc_naive(next_day) - timedelta(microseconds=1)
    return site_local_to_utc_naive(parsed)


def _move_media_record_to_folder(db_media: MediaModel, target_folder: str) -> Tuple[str, str]:
    old_path = Path(db_media.filepath).resolve()
    if old_path != UPLOAD_ROOT and UPLOAD_ROOT not in old_path.parents:
        raise HTTPException(status_code=400, detail="媒体文件路径无效")
    if not old_path.exists():
        raise HTTPException(status_code=404, detail="媒体文件不存在")

    target_dir = (UPLOAD_ROOT / target_folder).resolve() if target_folder else UPLOAD_ROOT
    target_dir.mkdir(parents=True, exist_ok=True)

    desired_path = target_dir / old_path.name
    if desired_path.resolve() == old_path:
        return str(old_path), str(old_path)

    new_path = _make_unique_path(desired_path)
    shutil.move(str(old_path), str(new_path))
    _move_related_media_files(old_path, new_path)
    db_media.filepath = str(new_path)
    db_media.folder = _folder_from_filepath(db_media.filepath)
    if not db_media.file_hash or int(db_media.file_size or 0) <= 0:
        file_hash, file_size = _stat_media_file(db_media.filepath)
        if file_hash:
            db_media.file_hash = file_hash
        if file_size > 0:
            db_media.file_size = file_size
    return str(old_path), str(new_path)


def _list_media_folders(db: Session) -> List[Dict[str, Any]]:
    """获取媒体文件夹列表（仅从数据库获取，不扫描磁盘）"""
    now_ts = time.time()
    cached_items = MEDIA_FOLDER_CACHE.get("items")
    expires_at = float(MEDIA_FOLDER_CACHE.get("expires_at") or 0.0)
    if isinstance(cached_items, list) and cached_items and now_ts < expires_at:
        return [dict(item) for item in cached_items]

    # 仅从数据库获取文件夹统计，不再扫描磁盘
    folder_rows = db.execute(
        select(MediaModel.folder, func.count(MediaModel.id)).group_by(MediaModel.folder)
    ).all()
    folder_counts: Dict[str, int] = {}
    for folder_value, count_value in folder_rows:
        folder_key = str(folder_value or "")
        folder_counts[folder_key] = int(count_value or 0)

    # 合并默认文件夹（仅包含数据库中已有的和预设的默认文件夹）
    all_folders: Set[str] = set(DEFAULT_MEDIA_FOLDERS) | set(folder_counts.keys())
    all_folders.discard("__all__")

    total_count = sum(folder_counts.values())
    result: List[Dict[str, Any]] = [
        {"path": "__all__", "name": "全部文件夹", "count": total_count},
        {"path": "", "name": "根目录", "count": folder_counts.get("", 0)},
    ]
    for folder in sorted(all_folders):
        if folder == "":
            continue
        result.append(
            {
                "path": folder,
                "name": _folder_display_name(folder),
                "count": folder_counts.get(folder, 0),
            }
        )
    MEDIA_FOLDER_CACHE["items"] = [dict(item) for item in result]
    MEDIA_FOLDER_CACHE["expires_at"] = now_ts + FOLDER_CACHE_TTL_SECONDS
    return result


def _collect_duplicate_groups(
    db: Session,
    current_user_id: int,
    cdn_base: Optional[str],
) -> Dict[str, Any]:
    duplicate_keys_subquery = (
        select(
            MediaModel.file_hash.label("file_hash"),
            MediaModel.file_size.label("file_size"),
        )
        .filter(MediaModel.uploaded_by_id == current_user_id)
        .filter(MediaModel.file_hash != "")
        .filter(MediaModel.file_size > 0)
        .group_by(MediaModel.file_hash, MediaModel.file_size)
        .having(func.count(MediaModel.id) > 1)
        .subquery()
    )

    media_items = (
        db.execute(
            select(MediaModel)
            .join(
                duplicate_keys_subquery,
                and_(
                    MediaModel.file_hash == duplicate_keys_subquery.c.file_hash,
                    MediaModel.file_size == duplicate_keys_subquery.c.file_size,
                ),
            )
            .filter(MediaModel.uploaded_by_id == current_user_id)
            .order_by(MediaModel.uploaded_at.asc(), MediaModel.id.asc())
        )
        .scalars()
        .all()
    )

    grouped: Dict[str, Dict[str, Any]] = {}
    for item in media_items:
        file_hash = str(item.file_hash or "")
        file_size = int(item.file_size or 0)
        if not file_hash or file_size <= 0:
            continue

        key = f"{file_size}:{file_hash}"
        bucket = grouped.get(key)
        if bucket is None:
            bucket = {"hash": file_hash, "size": file_size, "items": []}
            grouped[key] = bucket
        bucket["items"].append(item)

    groups: List[Dict[str, Any]] = []
    total_duplicate_files = 0
    reclaimable_bytes = 0

    for group_info in grouped.values():
        items = group_info["items"]
        if len(items) <= 1:
            continue
        for item in items:
            _attach_media_url(item, cdn_base=cdn_base)

        items_sorted = sorted(items, key=lambda x: (x.uploaded_at or datetime.min, x.id))
        wasted = int(group_info["size"]) * (len(items_sorted) - 1)
        total_duplicate_files += len(items_sorted) - 1
        reclaimable_bytes += wasted
        groups.append(
            {
                "hash": group_info["hash"],
                "size": int(group_info["size"]),
                "count": len(items_sorted),
                "wasted_bytes": wasted,
                "items": [
                    {
                        "id": item.id,
                        "filename": item.filename,
                        "title": item.title or "",
                        "url": getattr(item, "url", ""),
                        "folder": getattr(item, "folder", ""),
                        "uploaded_at": utc_iso(item.uploaded_at),
                    }
                    for item in items_sorted
                ],
            }
        )

    groups.sort(key=lambda x: (x["wasted_bytes"], x["count"]), reverse=True)
    return {
        "group_count": len(groups),
        "total_duplicate_files": total_duplicate_files,
        "reclaimable_bytes": reclaimable_bytes,
        "groups": groups,
    }


def _cleanup_duplicate_groups(
    db: Session,
    current_user: User,
    keep_strategy: str,
    cdn_base: Optional[str],
    dry_run: bool = False,
) -> Dict[str, Any]:
    duplicate_data = _collect_duplicate_groups(db, current_user.id, cdn_base)
    groups = duplicate_data.get("groups", [])

    if keep_strategy not in {"oldest", "latest"}:
        raise HTTPException(status_code=400, detail="keep_strategy 仅支持 oldest 或 latest")

    removed_ids: List[int] = []
    replacements: List[Tuple[str, str]] = []
    reclaimed_bytes = 0

    for group in groups:
        group_items = group.get("items", [])
        if len(group_items) <= 1:
            continue

        keeper = group_items[0] if keep_strategy == "oldest" else group_items[-1]
        keeper_media = crud_media.get_media(db, keeper["id"])
        if keeper_media is None:
            continue
        keeper_path = str(keeper_media.filepath)

        for row in group_items:
            if row["id"] == keeper["id"]:
                continue
            duplicate_media = crud_media.get_media(db, row["id"])
            if duplicate_media is None:
                continue
            if not is_media_owner(duplicate_media, current_user):
                continue

            duplicate_path = str(duplicate_media.filepath)
            file_path = Path(duplicate_path)
            if file_path.exists():
                try:
                    reclaimed_bytes += int(file_path.stat().st_size)
                except OSError:
                    pass

            replacements.extend(_build_url_replacements(duplicate_path, keeper_path, cdn_base))
            removed_ids.append(duplicate_media.id)
            if not dry_run:
                _delete_media_files(db, duplicate_media)
                db.delete(duplicate_media)

    reference_changes = _replace_media_references(db, replacements)

    if dry_run:
        db.rollback()
    else:
        try:
            db.commit()
            if removed_ids:
                _invalidate_media_folder_cache()
        except Exception as exc:
            db.rollback()
            raise HTTPException(status_code=500, detail=f"清理重复文件失败: {exc}") from exc

    return {
        "group_count": duplicate_data.get("group_count", 0),
        "removed_count": len(removed_ids),
        "removed_ids": removed_ids,
        "reclaimed_bytes": reclaimed_bytes,
        "reference_changes": reference_changes,
        "dry_run": dry_run,
    }


@router.get(f"{ADMIN_PATH}/media", response_class=HTMLResponse)
def media_library_page(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    # 首屏仅渲染页面框架，媒体列表改为前端异步加载，降低首次访问耗时。
    page_size = MEDIA_LIBRARY_PAGE_SIZE

    return templates.TemplateResponse(
        request,
        "admin/media.html",
        {
            "request": request,
            "user": current_user,
            "media_folders": [],
            "media_page_size": page_size,
            "media_has_more": False,
        },
    )


@router.get(f"{ADMIN_PATH}/api/v1/media", response_model=List[Media])
def get_media_items_api(
    request: Request,
    response: Response,
    page: int = 1,
    limit: int = 12,
    search: Optional[str] = None,
    folder: Optional[str] = None,
    file_type: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    page = max(1, int(page))
    limit = max(1, min(200, int(limit)))
    skip = (page - 1) * limit
    file_type_prefix = (file_type or "").strip().lower() or None
    uploaded_from = _parse_media_filter_date(date_from, end_of_day=False)
    uploaded_to = _parse_media_filter_date(date_to, end_of_day=True)

    folder_filter: Optional[str] = None
    if folder is not None and folder != "__all__":
        try:
            folder_filter = _normalize_folder_path(folder)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    media_items = crud_media.get_all_media(
        db=db,
        skip=skip,
        limit=limit,
        search=search,
        folder=folder_filter,
        file_type_prefix=file_type_prefix,
        uploaded_from=uploaded_from,
        uploaded_to=uploaded_to,
    )

    total_count = crud_media.count_all_media(
        db=db,
        search=search,
        folder=folder_filter,
        file_type_prefix=file_type_prefix,
        uploaded_from=uploaded_from,
        uploaded_to=uploaded_to,
    )
    response.headers["X-Total-Count"] = str(total_count)

    cdn_base = _get_media_cdn_base(db)
    for item in media_items:
        _attach_media_url(item, cdn_base=cdn_base)
    return media_items


@router.get(f"{ADMIN_PATH}/api/v1/media/ids", response_model=List[int])
def get_media_item_ids_api(
    request: Request,
    search: Optional[str] = None,
    folder: Optional[str] = None,
    file_type: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 10000,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    file_type_prefix = (file_type or "").strip().lower() or None
    uploaded_from = _parse_media_filter_date(date_from, end_of_day=False)
    uploaded_to = _parse_media_filter_date(date_to, end_of_day=True)

    folder_filter: Optional[str] = None
    if folder is not None and folder != "__all__":
        try:
            folder_filter = _normalize_folder_path(folder)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return crud_media.get_media_ids(
        db=db,
        search=search,
        folder=folder_filter,
        file_type_prefix=file_type_prefix,
        uploaded_from=uploaded_from,
        uploaded_to=uploaded_to,
        limit=limit,
    )


@router.get("/api/v1/media/mine")
def get_my_media_items_api(
    page: int = 1,
    limit: int = 24,
    search: Optional[str] = None,
    file_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """前台登录用户的「我的媒体」列表。

    只返回本人上传的媒体，供前台发布器直接复用已上传文件，避免同一张图重复上传。
    不暴露后台媒体管理路径，也不返回他人媒体。
    """
    page = max(1, int(page))
    limit = max(1, min(48, int(limit)))
    skip = (page - 1) * limit
    keyword = (search or "").strip() or None
    file_type_prefix = (file_type or "").strip().lower() or None

    media_items = crud_media.get_all_media(
        db=db,
        skip=skip,
        limit=limit,
        search=keyword,
        file_type_prefix=file_type_prefix,
        uploaded_by_id=current_user.id,
    )
    total_count = crud_media.count_all_media(
        db=db,
        search=keyword,
        file_type_prefix=file_type_prefix,
        uploaded_by_id=current_user.id,
    )

    cdn_base = _get_media_cdn_base(db)
    items: List[Dict[str, Any]] = []
    for media_item in media_items:
        _attach_media_url(media_item, cdn_base=cdn_base)
        items.append(
            {
                "id": int(media_item.id),
                "url": str(media_item.url or ""),
                "preview_url": str(media_item.preview_url or media_item.url or ""),
                # 统一收敛成 image / video / audio，前端可直接按类型渲染占位图
                "file_type": str(media_item.file_type or "").split("/")[0].strip().lower(),
                "name": str(media_item.filename or "media"),
                "uploaded_at": utc_iso(media_item.uploaded_at),
            }
        )

    return {
        "success": True,
        "items": items,
        "page": page,
        "limit": limit,
        "total": total_count,
        "has_more": skip + len(items) < total_count,
    }


@router.get(f"{ADMIN_PATH}/api/v1/media/folders")
def get_media_folders_api(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    return _list_media_folders(db)


@router.post(f"{ADMIN_PATH}/api/v1/media/folders")
def create_media_folder(
    request: Request,
    payload: MediaFolderCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)
    try:
        folder = _normalize_folder_path(payload.folder)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not folder:
        raise HTTPException(status_code=400, detail="根目录无需创建")

    target_dir = (UPLOAD_ROOT / folder).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    _invalidate_media_folder_cache()
    return {"folder": folder, "message": "文件夹创建成功"}


@router.get(f"{ADMIN_PATH}/api/v1/media/duplicates")
def get_duplicate_media_groups(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    cdn_base = _get_media_cdn_base(db)
    return _collect_duplicate_groups(db=db, current_user_id=current_user.id, cdn_base=cdn_base)


@router.post(f"{ADMIN_PATH}/api/v1/media/duplicates/cleanup")
def cleanup_duplicate_media_groups(
    request: Request,
    payload: MediaDuplicateCleanupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)
    cdn_base = _get_media_cdn_base(db)
    return _cleanup_duplicate_groups(
        db=db,
        current_user=current_user,
        keep_strategy=(payload.keep_strategy or "oldest").strip().lower(),
        cdn_base=cdn_base,
        dry_run=bool(payload.dry_run),
    )


def _variant_error_response(
    request: Request, status_code: int, error_code: str, message: str
) -> JSONResponse:
    """变体接口统一错误响应；限流响应附带重试提示。"""
    headers = {"Retry-After": "5"} if status_code == 429 else None
    return JSONResponse(
        status_code=status_code,
        content={
            "error_code": error_code,
            "message": message,
            "request_id": request.headers.get("X-Request-Id", ""),
        },
        headers=headers,
    )


@router.get("/media/variant/{media_id}/{preset}/{sig}")
def get_media_variant_file(
    request: Request,
    media_id: int,
    preset: str,
    sig: str,
    dpr: int = Query(1),
    fmt: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    # 前台文章图片必须匿名可访问，因此不做登录校验；改为在查库之前完成零成本参数校验，
    # 并用稳定签名阻断匿名遍历 media_id / preset，节流只作用于实际编码环节。
    runtime = get_thumbnail_runtime_settings(db)
    raw_dpr = request.query_params.get("dpr", "") or ""
    raw_fmt = request.query_params.get("fmt", "") or ""
    fmt_value = (raw_fmt or runtime["default_fmt"]).strip().lower()

    preset_value = str(preset or "").strip()
    if preset_value not in DEFAULT_PRESETS:
        return _variant_error_response(request, 400, "invalid_preset", f"不支持的缩略图预设: {preset_value}")
    if dpr not in runtime["allowed_dpr"]:
        return _variant_error_response(request, 400, "invalid_dpr", f"dpr 不在允许范围: {sorted(runtime['allowed_dpr'])}")
    if fmt_value not in runtime["allowed_fmt"]:
        return _variant_error_response(request, 400, "invalid_fmt", "fmt 参数不合法")

    if not verify_variant_signature(media_id, preset_value, raw_dpr, raw_fmt, sig):
        return _variant_error_response(request, 403, "invalid_signature", "变体链接签名无效")

    db_media = db.execute(select(MediaModel).filter(MediaModel.id == media_id)).scalar_one_or_none()
    if db_media is None:
        return _variant_error_response(request, 404, "media_not_found", "媒体不存在")

    # 关闭动态缩略图时回退到原图，保证前台图片仍然可见，不降级既有能力。
    if not runtime["enabled"]:
        source_path = Path(str(db_media.filepath or "")).resolve()
        if not source_path.is_file():
            return _variant_error_response(request, 404, "source_missing", "原图文件不存在")
        if not str(getattr(db_media, "file_type", "") or "").startswith("image"):
            return _variant_error_response(request, 415, "unsupported_media_type", "该媒体类型不支持缩略图变体")
        original_type = (
            str(db_media.mime_type or "")
            or mimetypes.guess_type(str(source_path))[0]
            or "application/octet-stream"
        )
        return FileResponse(
            path=str(source_path),
            media_type=original_type,
            headers={"Cache-Control": "public, max-age=3600"},
        )

    try:
        variant = generate_media_variant(
            db=db,
            media_obj=db_media,
            preset_name=preset_value,
            dpr=dpr,
            fmt=fmt_value,
            accept_header=request.headers.get("accept", ""),
            client_key=get_client_ip(request),
        )
    except ThumbnailServiceError as exc:
        return _variant_error_response(request, exc.status_code, exc.error_code, exc.message)

    response_headers = {
        "Cache-Control": "public, max-age=31536000, immutable",
        "ETag": variant.etag,
        "X-Thumb-Cache": "hit" if variant.cache_hit else "miss",
        "X-Thumb-Preset": variant.preset,
        "X-Thumb-DPR": str(variant.dpr),
        "X-Thumb-Fmt": variant.fmt,
    }
    if request.headers.get("if-none-match", "").strip() == variant.etag:
        return Response(status_code=304, headers=response_headers)

    return FileResponse(
        path=str(variant.file_path),
        media_type=variant.mime_type,
        headers=response_headers,
    )


@router.post(f"{ADMIN_PATH}/media/upload", response_model=Media)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    alt_text: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    target_folder: Optional[str] = Form(None),
    deduplicate: bool = Form(True),
    auto_process: bool = Form(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)
    return await _store_media_upload(
        file=file,
        title=title,
        alt_text=alt_text,
        description=description,
        target_folder=target_folder,
        db=db,
        uploaded_by_user_id=current_user.id,
        deduplicate=deduplicate,
        auto_process=auto_process,
    )


@router.get(f"{ADMIN_PATH}/api/v1/media/{{media_id}}", response_model=Media)
def get_media_item(
    media_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
):
    db_media = db.execute(
        select(MediaModel).filter(MediaModel.id == media_id).options(joinedload(MediaModel.uploaded_by))
    ).scalar_one_or_none()

    if db_media is None:
        raise HTTPException(status_code=404, detail="Media file not found")

    cdn_base = _get_media_cdn_base(db)
    _attach_media_url(db_media, cdn_base=cdn_base)
    return db_media


@router.put(f"{ADMIN_PATH}/api/v1/media/{{media_id}}", response_model=Media)
def update_media_item(
    request: Request,
    media_id: int,
    media_update: MediaUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)

    db_media = crud_media.get_media(db, media_id=media_id)
    if db_media is None:
        raise HTTPException(status_code=404, detail="Media file not found")
    if not is_media_owner(db_media, current_user):
        raise HTTPException(status_code=403, detail="无权修改该媒体文件")

    updated_media = crud_media.update_media(db=db, media_id=media_id, media_update=media_update)
    cdn_base = _get_media_cdn_base(db)
    _attach_media_url(updated_media, cdn_base=cdn_base)
    return updated_media


@router.post(f"{ADMIN_PATH}/api/v1/media/{{media_id}}/move", response_model=Media)
def move_media_item(
    request: Request,
    media_id: int,
    payload: MediaMoveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)

    db_media = crud_media.get_media(db, media_id=media_id)
    if db_media is None:
        raise HTTPException(status_code=404, detail="Media file not found")
    if not is_media_owner(db_media, current_user):
        raise HTTPException(status_code=403, detail="无权移动该媒体文件")

    try:
        target_folder = _normalize_folder_path(payload.target_folder)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    old_filepath, new_filepath = _move_media_record_to_folder(db_media, target_folder)
    cdn_base = _get_media_cdn_base(db)
    replacements = _build_url_replacements(old_filepath, new_filepath, cdn_base)
    _replace_media_references(db, replacements)

    try:
        db.commit()
        db.refresh(db_media)
        _invalidate_media_folder_cache()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"移动媒体失败: {exc}") from exc

    _attach_media_url(db_media, cdn_base=cdn_base)
    return db_media


@router.post(f"{ADMIN_PATH}/api/v1/media/bulk-move")
def bulk_move_media_items(
    request: Request,
    payload: MediaBulkMoveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)
    media_ids = _sanitize_media_ids(payload.media_ids)
    if not media_ids:
        raise HTTPException(status_code=400, detail="未提供有效的媒体ID")

    try:
        target_folder = _normalize_folder_path(payload.target_folder)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    media_items = db.execute(select(MediaModel).filter(MediaModel.id.in_(media_ids))).scalars().all()
    media_map = {item.id: item for item in media_items}
    moved_ids: List[int] = []
    skipped: List[Dict[str, Any]] = []
    replacements: List[Tuple[str, str]] = []
    cdn_base = _get_media_cdn_base(db)

    for media_id in media_ids:
        db_media = media_map.get(media_id)
        if db_media is None:
            skipped.append({"id": media_id, "reason": "not_found"})
            continue
        if not is_media_owner(db_media, current_user):
            skipped.append({"id": media_id, "reason": "forbidden"})
            continue
        try:
            old_filepath, new_filepath = _move_media_record_to_folder(db_media, target_folder)
            moved_ids.append(media_id)
            replacements.extend(_build_url_replacements(old_filepath, new_filepath, cdn_base))
        except HTTPException as exc:
            skipped.append({"id": media_id, "reason": exc.detail})
        except Exception as exc:
            skipped.append({"id": media_id, "reason": str(exc)})

    _replace_media_references(db, replacements)
    try:
        db.commit()
        if moved_ids:
            _invalidate_media_folder_cache()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"批量移动失败: {exc}") from exc

    return {
        "requested_count": len(media_ids),
        "moved_count": len(moved_ids),
        "moved_ids": moved_ids,
        "skipped": skipped,
    }


@router.delete(f"{ADMIN_PATH}/api/v1/media/{{media_id}}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media_item(
    request: Request,
    media_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)

    db_media = crud_media.get_media(db, media_id=media_id)
    if db_media is None:
        raise HTTPException(status_code=404, detail="Media file not found")
    if not is_media_owner(db_media, current_user):
        raise HTTPException(status_code=403, detail="无权删除该媒体文件")

    _delete_media_files(db, db_media)
    crud_media.delete_media(db=db, media_id=media_id)
    _invalidate_media_folder_cache()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(f"{ADMIN_PATH}/api/v1/media/bulk-delete")
def bulk_delete_media_items(
    request: Request,
    payload: MediaBulkDeleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_user),
    csrf_token: str = Header(..., alias="X-CSRF-Token"),
):
    verify_csrf_token(request, csrf_token)
    media_ids = _sanitize_media_ids(payload.media_ids)
    if not media_ids:
        raise HTTPException(status_code=400, detail="未提供有效的媒体ID")

    media_rows = db.execute(
        select(MediaModel.id, MediaModel.uploaded_by_id, MediaModel.filepath)
        .filter(MediaModel.id.in_(media_ids))
    ).all()
    media_map = {int(row.id): row for row in media_rows}

    deletable_ids: List[int] = []
    deletable_filepaths: List[str] = []
    deleted_ids: List[int] = []
    skipped: List[dict] = []

    for media_id in media_ids:
        media_row = media_map.get(media_id)
        if media_row is None:
            skipped.append({"id": media_id, "reason": "not_found"})
            continue
        if not is_media_owner(media_row, current_user):
            skipped.append({"id": media_id, "reason": "forbidden"})
            continue

        deletable_ids.append(media_id)
        if media_row.filepath:
            deletable_filepaths.append(str(media_row.filepath))

    if deletable_ids:
        try:
            db.query(MediaModel).filter(MediaModel.id.in_(deletable_ids)).delete(synchronize_session=False)
            db.commit()
            _invalidate_media_folder_cache()
        except Exception as exc:
            db.rollback()
            raise HTTPException(status_code=500, detail=f"批量删除媒体记录失败: {exc}") from exc

        for filepath in deletable_filepaths:
            _delete_media_files_by_filepath(filepath)
        for media_id in deletable_ids:
            purge_media_variant_cache(db, media_id)
        deleted_ids = deletable_ids

    return {
        "requested_count": len(media_ids),
        "deleted_count": len(deleted_ids),
        "deleted_ids": deleted_ids,
        "skipped": skipped,
    }
