from __future__ import annotations

import hashlib
import hmac
import shutil
import threading
import time
import zlib
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Optional, Tuple, Any
from urllib.parse import urlencode, unquote, urlsplit

from PIL import Image, ImageOps, features
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..crud import setting as crud_setting
from ..models.media import Media as MediaModel


@dataclass(frozen=True)
class ThumbnailPreset:
    name: str
    mode: str
    width: int
    height: int
    quality: int
    allow_upscale: bool = False
    background: str = "#FFFFFF"
    version: str = "v1"
    fast_mode: bool = False


@dataclass(frozen=True)
class ThumbnailResult:
    file_path: Path
    mime_type: str
    etag: str
    cache_hit: bool
    preset: str
    dpr: int
    fmt: str


class ThumbnailServiceError(Exception):
    def __init__(self, status_code: int, error_code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message


ALLOWED_DPR = {1, 2}
ALLOWED_FMT = {"auto", "avif", "webp", "jpg", "png"}
MAY_HAVE_ALPHA_MIME = {"image/png", "image/gif", "image/webp", "image/avif"}

DEFAULT_PRESETS: Dict[str, ThumbnailPreset] = {
    "media_lib_card": ThumbnailPreset("media_lib_card", "cover", 256, 256, 72, False, "#FFFFFF", "v2", True),
    "post_cover": ThumbnailPreset("post_cover", "cover", 1200, 630, 82, False, "#FFFFFF", "v1"),
    "post_inline": ThumbnailPreset("post_inline", "contain", 1280, 1280, 82, False, "#FFFFFF", "v1"),
    "avatar": ThumbnailPreset("avatar", "cover", 160, 160, 80, False, "#FFFFFF", "v1"),
    "related_card": ThumbnailPreset("related_card", "cover", 480, 300, 80, False, "#FFFFFF", "v1"),
    "archive_card": ThumbnailPreset("archive_card", "cover", 640, 400, 80, False, "#FFFFFF", "v1"),
    "og_cover": ThumbnailPreset("og_cover", "cover", 1200, 630, 86, False, "#FFFFFF", "v1"),
}


# 生成锁按固定条带分配：键是「媒体 × 预设 × DPR × 格式」的指纹，条目数会随
# 媒体库长期增长，用字典登记会只增不减。条带化后同键仍然互斥，常驻条目固定；
# 512 条带下不同变体撞到同一条带的概率极低（单锁约 56 字节，总占用可忽略）。
_VARIANT_LOCK_STRIPES = tuple(threading.Lock() for _ in range(512))
_NEGATIVE_CACHE: Dict[str, float] = {}
_NEGATIVE_CACHE_GUARD = threading.Lock()
# 列表页会反复解析同一批封面 URL，缓存正向结果可消除每张卡片的重复查询。
# 只缓存命中项：未入库的 URL 可能稍后才出现，不能做长期负缓存。
_MEDIA_ID_CACHE: Dict[Tuple[int, str], int] = {}
_MEDIA_ID_CACHE_GUARD = threading.Lock()
_MEDIA_ID_CACHE_MAX_ENTRIES = 4096
_SETTINGS_CACHE: Dict[str, Tuple[float, Any]] = {}
_SETTINGS_CACHE_GUARD = threading.Lock()
_SETTINGS_CACHE_TTL_SECONDS = 10

# 公开变体接口可被匿名枚举：只在「缓存未命中、确实要编码」时做节流与并发上限。
# 缓存命中、上传预热与批量预热脚本不传入客户端键，因此完全不受限流影响。
_GENERATION_SEMAPHORE = threading.BoundedSemaphore(4)
_GENERATION_RATE_WINDOW_SECONDS = 60
_GENERATION_RATE_MAX_PER_CLIENT = 120
_GENERATION_RATE_MAX_ENTRIES = 1024
_GENERATION_RATE_BUCKETS: Dict[str, Any] = {}
_GENERATION_RATE_GUARD = threading.Lock()


def _allow_generation_for_client(client_key: str) -> bool:
    """按客户端键做滑动窗口节流，防止遍历 media_id / preset 触发大量图片编码。"""
    key = str(client_key or "")[:128]
    now = time.monotonic()
    with _GENERATION_RATE_GUARD:
        bucket = _GENERATION_RATE_BUCKETS.setdefault(key, deque())
        while bucket and now - bucket[0] > _GENERATION_RATE_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= _GENERATION_RATE_MAX_PER_CLIENT:
            return False
        bucket.append(now)
        if len(_GENERATION_RATE_BUCKETS) > _GENERATION_RATE_MAX_ENTRIES:
            for stale_key in [
                candidate
                for candidate, values in _GENERATION_RATE_BUCKETS.items()
                if not values or now - values[-1] > _GENERATION_RATE_WINDOW_SECONDS
            ]:
                _GENERATION_RATE_BUCKETS.pop(stale_key, None)
        return True


_VARIANT_SIGNING_KEY: Optional[bytes] = None
_VARIANT_SIGNING_KEY_GUARD = threading.Lock()
_VARIANT_SIGNATURE_LENGTH = 24


def _variant_signing_key() -> bytes:
    """签名密钥由站点密钥派生，进程内缓存；生成与校验共用同一口径。"""
    global _VARIANT_SIGNING_KEY
    if _VARIANT_SIGNING_KEY is not None:
        return _VARIANT_SIGNING_KEY
    with _VARIANT_SIGNING_KEY_GUARD:
        if _VARIANT_SIGNING_KEY is None:
            secret = str(getattr(settings, "SECRET_KEY", "") or "")
            _VARIANT_SIGNING_KEY = hashlib.sha256(
                f"rewrz-media-variant-v1:{secret}".encode("utf-8")
            ).digest()
        return _VARIANT_SIGNING_KEY


def sign_variant_path(media_id: int, preset: str, dpr_param: str, fmt_param: str) -> str:
    """生成稳定签名；输入必须与 URL 中实际出现的 dpr / fmt 参数一致。"""
    payload = f"{int(media_id)}:{preset}:{dpr_param}:{fmt_param}".encode("utf-8")
    return hmac.new(_variant_signing_key(), payload, hashlib.sha256).hexdigest()[:_VARIANT_SIGNATURE_LENGTH]


def verify_variant_signature(
    media_id: int, preset: str, dpr_param: str, fmt_param: str, signature: str
) -> bool:
    expected = sign_variant_path(media_id, preset, dpr_param, fmt_param)
    return hmac.compare_digest(expected, str(signature or "").strip())


def get_preset(name: str) -> ThumbnailPreset:
    preset = DEFAULT_PRESETS.get(str(name or "").strip())
    if preset is None:
        raise ThumbnailServiceError(400, "invalid_preset", f"不支持的缩略图预设: {name}")
    return preset


def build_variant_url(media_id: int, preset: str, dpr: int = 1, fmt: str = "auto") -> str:
    media_value = int(media_id)
    preset_value = str(preset or "").strip()
    if not preset_value:
        raise ThumbnailServiceError(400, "invalid_preset", "预设名称不能为空")
    if dpr not in ALLOWED_DPR:
        raise ThumbnailServiceError(400, "invalid_dpr", "dpr 仅支持 1 或 2")
    fmt_value = str(fmt or "auto").strip().lower()
    if fmt_value not in ALLOWED_FMT:
        raise ThumbnailServiceError(400, "invalid_fmt", "fmt 参数不合法")
    query = {}
    dpr_param = ""
    if dpr != 1:
        dpr_param = str(dpr)
        query["dpr"] = dpr_param
    fmt_param = ""
    if fmt_value != "auto":
        fmt_param = fmt_value
        query["fmt"] = fmt_param
    # 签名放在路径段而不是 query：CDN 即使只按路径缓存也不会丢掉签名。
    signature = sign_variant_path(media_value, preset_value, dpr_param, fmt_param)
    query_part = f"?{urlencode(query)}" if query else ""
    return f"/media/variant/{media_value}/{preset_value}/{signature}{query_part}"


def is_local_media_url(image_url: str) -> bool:
    if not image_url:
        return False
    try:
        parsed = urlsplit(str(image_url).strip())
    except Exception:
        return False
    return str(parsed.path or "").startswith("/media/")


def resolve_media_id_from_url(db: Session, image_url: str) -> Optional[int]:
    if not image_url:
        return None
    try:
        parsed = urlsplit(str(image_url).strip())
    except Exception:
        return None

    path = unquote(str(parsed.path or ""))
    if not path.startswith("/media/"):
        return None

    # 已经是变体 URL 时直接提取媒体 ID
    if path.startswith("/media/variant/"):
        parts = path.strip("/").split("/")
        if len(parts) >= 4 and parts[0] == "media" and parts[1] == "variant":
            try:
                return int(parts[2])
            except (TypeError, ValueError):
                return None
        return None

    relative_path = path[len("/media/") :].strip("/")
    if not relative_path:
        return None

    try:
        bind_key = id(db.get_bind())
    except Exception:
        bind_key = 0
    cache_key = (bind_key, path)
    with _MEDIA_ID_CACHE_GUARD:
        cached_media_id = _MEDIA_ID_CACHE.get(cache_key)
    if cached_media_id is not None:
        return cached_media_id

    source_path = (Path(settings.MEDIA_UPLOAD_DIR) / relative_path).resolve()
    media_id = db.execute(
        select(MediaModel.id).where(MediaModel.filepath == str(source_path))
    ).scalar_one_or_none()
    if media_id is None:
        return None
    try:
        media_id_value = int(media_id)
    except (TypeError, ValueError):
        return None
    with _MEDIA_ID_CACHE_GUARD:
        if len(_MEDIA_ID_CACHE) >= _MEDIA_ID_CACHE_MAX_ENTRIES:
            _MEDIA_ID_CACHE.pop(next(iter(_MEDIA_ID_CACHE)))
        _MEDIA_ID_CACHE[cache_key] = media_id_value
    return media_id_value


def generate_media_variant(
    db: Session,
    media_obj: MediaModel,
    preset_name: str,
    dpr: int = 1,
    fmt: str = "auto",
    accept_header: str = "",
    client_key: str = "",
) -> ThumbnailResult:
    """生成变体；client_key 仅由公开 HTTP 入口传入，用于限制匿名枚举编码。"""
    runtime = get_thumbnail_runtime_settings(db)
    if not runtime["enabled"]:
        raise ThumbnailServiceError(404, "thumbnail_disabled", "动态缩略图服务已关闭")
    if media_obj is None:
        raise ThumbnailServiceError(404, "media_not_found", "媒体不存在")
    if not str(getattr(media_obj, "file_type", "") or "").startswith("image"):
        raise ThumbnailServiceError(415, "unsupported_media_type", "该媒体类型不支持缩略图变体")

    preset = get_preset(preset_name)
    dpr_value = int(dpr)
    if dpr_value not in runtime["allowed_dpr"]:
        raise ThumbnailServiceError(400, "invalid_dpr", f"dpr 不在允许范围: {sorted(runtime['allowed_dpr'])}")

    source_path = Path(str(media_obj.filepath or "")).resolve()
    if not source_path.exists() or not source_path.is_file():
        raise ThumbnailServiceError(404, "source_missing", "原图文件不存在")

    requested_fmt = str(fmt or "auto").strip().lower()
    if requested_fmt not in runtime["allowed_fmt"]:
        raise ThumbnailServiceError(400, "invalid_fmt", "fmt 参数不合法")
    negotiated_fmt = _resolve_output_format(
        requested_fmt,
        accept_header=accept_header,
        source_mime=str(getattr(media_obj, "mime_type", "") or ""),
    )

    source_hash = str(getattr(media_obj, "file_hash", "") or "").strip()
    if not source_hash:
        source_hash = _compute_sha256(source_path)
    processor_version = _get_setting_str(db, "thumbnail_processor_version", "v1")

    cache_key_plain = (
        f"{source_hash}:{preset.name}:{preset.version}:dpr{dpr_value}:fmt{negotiated_fmt}:{processor_version}"
    )
    cache_key = hashlib.sha256(cache_key_plain.encode("utf-8")).hexdigest()
    ext = _fmt_to_extension(negotiated_fmt)
    cache_root = _resolve_cache_root(db)
    media_id_value = int(getattr(media_obj, "id"))
    cache_path = cache_root / str(media_id_value) / preset.name / f"{cache_key}.{ext}"
    etag = f"\"{cache_key}\""

    if cache_path.exists():
        return ThumbnailResult(
            file_path=cache_path,
            mime_type=_mime_from_ext(cache_path.suffix),
            etag=etag,
            cache_hit=True,
            preset=preset.name,
            dpr=dpr_value,
            fmt=negotiated_fmt,
        )

    negative_ttl = _get_setting_int(db, "thumbnail_negative_cache_ttl_seconds", 30)
    if _is_negative_cached(cache_key):
        raise ThumbnailServiceError(429, "variant_recently_failed", "该变体近期生成失败，请稍后重试")

    lock_timeout_ms = _get_setting_int(db, "thumbnail_lock_timeout_ms", 15000)
    lock = _get_lock(cache_key)
    acquired = lock.acquire(timeout=max(0.1, lock_timeout_ms / 1000))
    if not acquired:
        raise ThumbnailServiceError(429, "variant_busy", "变体生成繁忙，请稍后重试")

    generation_slot = False
    try:
        if cache_path.exists():
            return ThumbnailResult(
                file_path=cache_path,
                mime_type=_mime_from_ext(cache_path.suffix),
                etag=etag,
                cache_hit=True,
                preset=preset.name,
                dpr=dpr_value,
                fmt=negotiated_fmt,
            )

        # 只有真正要编码的请求才计入节流与并发上限；并发下命中缓存的请求不受影响。
        if client_key:
            if not _allow_generation_for_client(client_key):
                raise ThumbnailServiceError(429, "variant_rate_limited", "变体生成请求过于频繁，请稍后重试")
            if not _GENERATION_SEMAPHORE.acquire(blocking=False):
                raise ThumbnailServiceError(429, "variant_busy", "变体生成繁忙，请稍后重试")
            generation_slot = True

        try:
            maybe_cleanup_variant_cache(db, runtime["cleanup_interval_hours"])
        except OSError:
            pass

        deadline = time.monotonic() + runtime["generate_timeout_ms"] / 1000
        _check_generate_deadline(deadline)
        try:
            _generate_variant_file(
                source_path=source_path,
                output_path=cache_path,
                preset=preset,
                dpr=dpr_value,
                output_fmt=negotiated_fmt,
                megapixel_limit=_get_setting_int(db, "thumbnail_source_max_megapixels", 25),
                deadline=deadline,
            )
        except ThumbnailServiceError:
            _set_negative_cache(cache_key, negative_ttl)
            raise
        except Exception as exc:  # pragma: no cover - 防御性兜底
            _set_negative_cache(cache_key, negative_ttl)
            raise ThumbnailServiceError(500, "variant_generate_error", f"生成缩略图失败: {exc}") from exc

        if not cache_path.exists():
            _set_negative_cache(cache_key, negative_ttl)
            raise ThumbnailServiceError(500, "variant_generate_error", "缩略图文件生成失败")

        return ThumbnailResult(
            file_path=cache_path,
            mime_type=_mime_from_ext(cache_path.suffix),
            etag=etag,
            cache_hit=False,
            preset=preset.name,
            dpr=dpr_value,
            fmt=negotiated_fmt,
        )
    finally:
        if generation_slot:
            _GENERATION_SEMAPHORE.release()
        lock.release()


def purge_media_variant_cache(db: Session, media_id: int) -> None:
    try:
        media_id_value = int(media_id)
    except (TypeError, ValueError):
        return
    cache_root = _resolve_cache_root(db)
    target_dir = cache_root / str(media_id_value)
    if target_dir.exists():
        shutil.rmtree(target_dir, ignore_errors=True)


def _resolve_cache_root(db: Session) -> Path:
    configured = _get_setting_str(db, "thumbnail_cache_dir", "")
    if configured:
        target = Path(configured)
        if not target.is_absolute():
            target = (Path.cwd() / target).resolve()
    else:
        target = (Path(settings.MEDIA_UPLOAD_DIR).resolve() / "_variant_cache")
    target.mkdir(parents=True, exist_ok=True)
    return target


def _get_setting_str(db: Session, key: str, default: str) -> str:
    value = _get_cached_setting_value(db, key, default)
    return str(value)


def _get_setting_int(db: Session, key: str, default: int) -> int:
    value = _get_cached_setting_value(db, key, default)
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _parse_allowed_dpr(raw: str) -> set[int]:
    values = set()
    for item in str(raw or "").split(","):
        try:
            value = int(item.strip())
        except (TypeError, ValueError):
            continue
        if value > 0:
            values.add(value)
    return values or set(ALLOWED_DPR)


def _parse_allowed_fmt(raw: str) -> set[str]:
    values = {item.strip().lower() for item in str(raw or "").split(",") if item.strip()}
    return values or set(ALLOWED_FMT)


def get_thumbnail_runtime_settings(db: Session) -> Dict[str, Any]:
    """集中读取缩略图运行时配置，统一走 10 秒缓存；解析失败回退到代码默认值。"""
    raw_enabled = _get_cached_setting_value(db, "thumbnail_enabled", True)
    if isinstance(raw_enabled, str):
        enabled = raw_enabled.strip().lower() not in {"", "false", "0", "no", "off", "none"}
    else:
        enabled = bool(raw_enabled)

    allowed_fmt = _parse_allowed_fmt(
        _get_setting_str(db, "thumbnail_allowed_fmt", "auto,avif,webp,jpg,png")
    )
    default_fmt = _get_setting_str(db, "thumbnail_default_fmt", "auto").strip().lower() or "auto"
    if default_fmt not in allowed_fmt:
        default_fmt = "auto" if "auto" in allowed_fmt else next(iter(allowed_fmt))

    timeout_ms = _get_setting_int(db, "thumbnail_generate_timeout_ms", 4000)
    cleanup_hours = _get_setting_int(db, "thumbnail_cleanup_interval_hours", 168)

    return {
        "enabled": enabled,
        "allowed_dpr": _parse_allowed_dpr(_get_setting_str(db, "thumbnail_allowed_dpr", "1,2")),
        "allowed_fmt": allowed_fmt,
        "default_fmt": default_fmt,
        "generate_timeout_ms": max(500, min(30000, timeout_ms)),
        "cleanup_interval_hours": max(1, cleanup_hours),
    }


_LAST_CLEANUP_CHECK_TS = 0.0
_CLEANUP_CHECK_GUARD = threading.Lock()
_CLEANUP_CHECK_INTERVAL_SECONDS = 300


def maybe_cleanup_variant_cache(db: Session, interval_hours: int) -> None:
    """按配置周期惰性清理过期变体文件；用缓存目录内标记文件协调多进程。"""
    global _LAST_CLEANUP_CHECK_TS
    now_monotonic = time.monotonic()
    if now_monotonic - _LAST_CLEANUP_CHECK_TS < _CLEANUP_CHECK_INTERVAL_SECONDS:
        return
    with _CLEANUP_CHECK_GUARD:
        if now_monotonic - _LAST_CLEANUP_CHECK_TS < _CLEANUP_CHECK_INTERVAL_SECONDS:
            return
        _LAST_CLEANUP_CHECK_TS = now_monotonic

    root = _resolve_cache_root(db)
    marker = root / ".last_cleanup"
    try:
        last_cleanup = float(marker.read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        last_cleanup = 0.0

    now_wall = time.time()
    ttl_seconds = max(1, int(interval_hours)) * 3600
    if now_wall - last_cleanup < ttl_seconds:
        return

    cutoff = now_wall - ttl_seconds
    for path in root.rglob("*"):
        if not path.is_file() or path.name == ".last_cleanup":
            continue
        try:
            if path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
        except OSError:
            continue

    temp_marker = marker.with_suffix(".tmp")
    temp_marker.write_text(str(now_wall), encoding="utf-8")
    temp_marker.replace(marker)


def _check_generate_deadline(deadline: Optional[float]) -> None:
    """协作式超时：在编码关键步骤之间检查，避免单次生成长时间占用线程。"""
    if deadline is not None and time.monotonic() > deadline:
        raise ThumbnailServiceError(504, "variant_generate_timeout", "缩略图生成超时")


def _get_cached_setting_value(db: Session, key: str, default: Any) -> Any:
    now_ts = time.time()
    with _SETTINGS_CACHE_GUARD:
        cached = _SETTINGS_CACHE.get(key)
        if cached and cached[0] > now_ts:
            return cached[1]

    value: Any = default
    setting = crud_setting.get_setting(db, key)
    if setting and setting.value:
        value = setting.value.get("value", default)

    with _SETTINGS_CACHE_GUARD:
        _SETTINGS_CACHE[key] = (now_ts + _SETTINGS_CACHE_TTL_SECONDS, value)
    return value


def _resolve_output_format(requested_fmt: str, accept_header: str, source_mime: str) -> str:
    if requested_fmt != "auto":
        if requested_fmt == "avif" and not _supports_encoder("avif"):
            raise ThumbnailServiceError(500, "avif_not_supported", "当前环境不支持 AVIF 编码")
        if requested_fmt == "webp" and not _supports_encoder("webp"):
            raise ThumbnailServiceError(500, "webp_not_supported", "当前环境不支持 WebP 编码")
        return requested_fmt

    accept_value = str(accept_header or "").lower()
    if "image/avif" in accept_value and _supports_encoder("avif"):
        return "avif"
    if "image/webp" in accept_value and _supports_encoder("webp"):
        return "webp"

    if str(source_mime or "").lower() in MAY_HAVE_ALPHA_MIME:
        return "png"
    return "jpg"


def _supports_encoder(fmt: str) -> bool:
    normalized = str(fmt or "").lower()
    if normalized == "avif":
        try:
            return bool(features.check("avif"))
        except Exception:
            return False
    if normalized == "webp":
        try:
            return bool(features.check("webp"))
        except Exception:
            return False
    return True


def _fmt_to_extension(fmt: str) -> str:
    fmt_value = str(fmt).lower()
    if fmt_value == "jpeg":
        return "jpg"
    return fmt_value


def _mime_from_ext(ext: str) -> str:
    ext_value = str(ext or "").strip().lower()
    if ext_value == ".jpg" or ext_value == ".jpeg":
        return "image/jpeg"
    if ext_value == ".png":
        return "image/png"
    if ext_value == ".webp":
        return "image/webp"
    if ext_value == ".avif":
        return "image/avif"
    return "application/octet-stream"


def _compute_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _get_lock(key: str) -> threading.Lock:
    index = zlib.crc32(key.encode("utf-8")) % len(_VARIANT_LOCK_STRIPES)
    return _VARIANT_LOCK_STRIPES[index]


def _is_negative_cached(key: str) -> bool:
    now_ts = time.time()
    with _NEGATIVE_CACHE_GUARD:
        expired_keys = [item_key for item_key, expire_at in _NEGATIVE_CACHE.items() if expire_at <= now_ts]
        for expired_key in expired_keys:
            _NEGATIVE_CACHE.pop(expired_key, None)
        expire_at = _NEGATIVE_CACHE.get(key)
        return bool(expire_at and expire_at > now_ts)


def _set_negative_cache(key: str, ttl_seconds: int) -> None:
    ttl = max(1, int(ttl_seconds))
    with _NEGATIVE_CACHE_GUARD:
        _NEGATIVE_CACHE[key] = time.time() + ttl


def _generate_variant_file(
    source_path: Path,
    output_path: Path,
    preset: ThumbnailPreset,
    dpr: int,
    output_fmt: str,
    megapixel_limit: int,
    deadline: Optional[float] = None,
) -> None:
    _check_generate_deadline(deadline)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    resample = Image.Resampling.BILINEAR if preset.fast_mode else Image.Resampling.LANCZOS

    with Image.open(source_path) as image_obj:
        _check_generate_deadline(deadline)
        source_width, source_height = image_obj.size

        target_width = max(1, int(preset.width * dpr))
        target_height = max(1, int(preset.height * dpr))

        if not preset.allow_upscale:
            target_width = min(target_width, source_width)
            target_height = min(target_height, source_height)
            target_width = max(1, target_width)
            target_height = max(1, target_height)

        max_pixels = max(1, int(megapixel_limit)) * 1_000_000
        if image_obj.format == "JPEG":
            # JPEG 先按目标尺寸降采样解码，再做 EXIF 方向校正，避免原图全尺寸进入内存
            image_obj.draft("RGB", (target_width, target_height))
            _check_generate_deadline(deadline)
            pixel_count = int(image_obj.width * image_obj.height)
        else:
            # 非 JPEG 无法在解码前缩图，只能靠文件头尺寸提前拒绝
            pixel_count = int(source_width * source_height)

        if pixel_count > max_pixels:
            raise ThumbnailServiceError(422, "source_too_large", "原图像素超出处理上限")

        image_obj = ImageOps.exif_transpose(image_obj)
        _check_generate_deadline(deadline)

        if preset.mode == "cover":
            rendered = ImageOps.fit(
                image_obj,
                (target_width, target_height),
                method=resample,
                centering=(0.5, 0.5),
            )
        elif preset.mode == "contain":
            rendered = image_obj.copy()
            rendered.thumbnail((target_width, target_height), resample)
        elif preset.mode == "fill":
            rendered = image_obj.resize((target_width, target_height), resample)
        else:
            raise ThumbnailServiceError(400, "invalid_preset_mode", f"不支持的预设模式: {preset.mode}")

        _check_generate_deadline(deadline)
        save_format = output_fmt.upper()
        save_kwargs: Dict[str, object] = {"optimize": not preset.fast_mode}
        if output_fmt in {"jpg", "jpeg"}:
            save_format = "JPEG"
            save_kwargs["quality"] = max(1, min(100, int(preset.quality)))
            save_kwargs["progressive"] = not preset.fast_mode
            if rendered.mode in ("RGBA", "LA"):
                background = Image.new("RGB", rendered.size, preset.background)
                background.paste(rendered, mask=rendered.split()[-1])
                rendered = background
            elif rendered.mode != "RGB":
                rendered = rendered.convert("RGB")
        elif output_fmt == "png":
            save_format = "PNG"
            save_kwargs["compress_level"] = 6
        elif output_fmt in {"webp", "avif"}:
            save_kwargs["quality"] = max(1, min(100, int(preset.quality)))
        else:
            raise ThumbnailServiceError(400, "invalid_fmt", f"不支持的输出格式: {output_fmt}")

        temp_path = output_path.with_suffix(f"{output_path.suffix}.tmp")
        _check_generate_deadline(deadline)
        rendered.save(temp_path, format=save_format, **save_kwargs)
        temp_path.replace(output_path)
        _check_generate_deadline(deadline)
