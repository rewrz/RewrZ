"""公开详情页整页缓存（文章详情、独立页面）。

详情页是匿名访问的主要落点，但内容在几十秒内几乎不变。缓存渲染后的整页
HTML，可以让命中请求在 ``add_global_context`` 阶段直接返回，跳过设置查询、
文章查询、评论装配、模板渲染与统计写入。

与列表页缓存的关键差异：详情页包含评论表单，需要 CSRF 令牌。缓存时把当前
令牌替换为占位符，命中时再换成当前访客自己的令牌，表单始终可用。

约束：
- 只缓存匿名 GET 的完整页面：HTMX 片段、带查询串、登录态、访客互动令牌、
  评论解锁 / 密码访问 Cookie 的请求一律跳过；
- 条目记录内容 ID，命中时由调用方累加浏览量（只写内存，不产生数据库写）；
- 游客主题 Cookie 参与缓存键，不同主题各自缓存；
- 响应始终 ``private, no-store``：页面含访客专属令牌，不能被 CDN 共享缓存；
- 写操作后调用 ``invalidate_public_detail_cache`` 递增版本号并清空条目。
"""
from __future__ import annotations

import sys
import threading
import time
from collections import OrderedDict
from typing import Optional

from fastapi import Request

from .content_access import COMMENT_UNLOCK_COOKIE_PREFIX, POST_ACCESS_COOKIE_PREFIX

# 详情页允许的最大陈旧时间：20 秒足以吸收突发流量，也不影响作者发布后预览
DEFAULT_TTL_SECONDS = 20

# 最多缓存多少个页面变体（文章 + 页面 + 主题组合）
MAX_ENTRIES = 128

# 缓存 HTML 的实际 Python 对象字节预算。
# 之前按字符串字符数计数，中文页面每个字符在内存中占 2 字节，预算会被低估一半；
# 这里改用 sys.getsizeof 按真实对象体积收口，8MB 足够吸收 20 秒窗口内的热点页面。
MAX_TOTAL_BYTES = 8 * 1024 * 1024

# CSRF 令牌占位符：命中缓存时替换为当前访客的令牌
CSRF_TOKEN_PLACEHOLDER = "__REWRZ_CSRF_TOKEN__"

GUEST_THEME_COOKIE_NAME = "rewrz_theme"

# 出现这些 Cookie 的请求跳过缓存：页面内容会因身份或解锁状态而不同
_SENSITIVE_COOKIE_NAMES = ("access_token", "rewrz_visitor_token")
_SENSITIVE_COOKIE_PREFIXES = (COMMENT_UNLOCK_COOKIE_PREFIX, POST_ACCESS_COOKIE_PREFIX)

# 不参与详情缓存的路径前缀与入口
_SKIP_PATH_PREFIXES = ("/api/", "/static/", "/media/", "/installer")

_lock = threading.Lock()
# 条目结构：(过期时间, 带占位符的 HTML, 内容 ID)；内容 ID 用于命中时累加浏览量
_cache: "OrderedDict[str, tuple[float, str, int]]" = OrderedDict()
_total_bytes = 0
_version = 0


def is_cacheable_detail_request(request: Request) -> bool:
    """判断当前请求是否允许使用详情页缓存。"""
    if request.method != "GET":
        return False
    if request.url.query:
        return False
    if str(request.headers.get("HX-Request") or "").lower() == "true":
        return False

    path = request.url.path
    if path == "/" or path.startswith(_SKIP_PATH_PREFIXES):
        return False

    from .admin_path import get_admin_path

    admin_path = str(get_admin_path() or "").strip()
    if admin_path and admin_path != "/" and (
        path == admin_path or path.startswith(admin_path + "/")
    ):
        return False

    for cookie_name in request.cookies.keys():
        if cookie_name in _SENSITIVE_COOKIE_NAMES:
            return False
        if cookie_name.startswith(_SENSITIVE_COOKIE_PREFIXES):
            return False

    # 已登录用户的页面属于个性化预览，不进入缓存
    if getattr(request.state, "authenticated_user", None) is not None:
        return False
    return True


def _build_cache_key(request: Request, version: int) -> str:
    """缓存键包含路径与游客主题，避免不同主题的页面互相污染。"""
    theme_preference = str(request.cookies.get(GUEST_THEME_COOKIE_NAME) or "").strip().lower()
    return f"{request.url.path}|theme={theme_preference}|v={version}"


def get_public_detail_cache_version() -> int:
    """读取当前缓存版本，渲染前记录，写入时用于判定是否已被写操作失效。"""
    with _lock:
        return _version


def get_cached_public_detail_entry(
    request: Request,
    *,
    version: int,
) -> Optional[tuple[str, int]]:
    """命中缓存时返回 (带占位符的整页 HTML, 内容 ID)，未命中返回 None。

    内容 ID 供调用方在命中路径上继续累加浏览量，避免整页缓存导致计数失真。
    """
    if not is_cacheable_detail_request(request):
        return None

    key = _build_cache_key(request, version)
    now = time.monotonic()
    with _lock:
        entry = _cache.get(key)
        if entry is None:
            return None
        expires_at, html, content_id = entry
        if expires_at <= now:
            _drop_entry_locked(key)
            return None
        _cache.move_to_end(key)
    return html, content_id


def store_public_detail_html(
    request: Request,
    html: str,
    *,
    version: int,
    csrf_token: str,
    content_id: int,
    ttl_seconds: int = DEFAULT_TTL_SECONDS,
) -> None:
    """写入渲染结果；渲染期间发生过写操作（版本变化）则放弃本次写入。"""
    if not is_cacheable_detail_request(request):
        return
    token = str(csrf_token or "")
    if not token or token not in html:
        return

    cached_html = html.replace(token, CSRF_TOKEN_PLACEHOLDER)
    size = sys.getsizeof(cached_html)
    if size > MAX_TOTAL_BYTES:
        return

    try:
        normalized_content_id = max(0, int(content_id))
    except (TypeError, ValueError):
        normalized_content_id = 0

    now = time.monotonic()
    expires_at = now + max(1, int(ttl_seconds))
    global _total_bytes
    with _lock:
        if version != _version:
            return
        # 先清掉过期条目：低流量站点上一次性访问过的页面若不主动清理，
        # 即使 TTL 已过也会一直占着内存，直到有新的写入把它挤出去。
        _prune_expired_locked(now)
        key = _build_cache_key(request, version)
        _drop_entry_locked(key)
        _cache[key] = (expires_at, cached_html, normalized_content_id)
        _total_bytes += size
        while _cache and (len(_cache) > MAX_ENTRIES or _total_bytes > MAX_TOTAL_BYTES):
            _, (_, removed_html, _) = _cache.popitem(last=False)
            _total_bytes -= sys.getsizeof(removed_html)


def render_cached_public_detail_html(html: str, csrf_token: str) -> str:
    """把缓存中的占位符替换为当前访客的 CSRF 令牌。"""
    token = str(csrf_token or "")
    if not token:
        return html
    return html.replace(CSRF_TOKEN_PLACEHOLDER, token)


def store_public_detail_response(request: Request, response, *, version: int, content_id: int) -> None:
    """从模板响应中提取 HTML 并写入缓存。

    Starlette 的 TemplateResponse 在构造时已完成渲染，``body`` 可直接读取。
    ``version`` 必须是路由查询数据库之前记录的版本号，渲染期间发生的写操作
    会让本次结果被丢弃，避免旧内容回灌缓存。
    """
    try:
        body = bytes(getattr(response, "body", b"") or b"")
        html = body.decode("utf-8")
    except Exception:
        return
    store_public_detail_html(
        request,
        html,
        version=version,
        csrf_token=str(getattr(request.state, "csrf_token", "") or ""),
        content_id=content_id,
    )


def apply_public_detail_cache_headers(response) -> None:
    """详情页响应一律禁止共享缓存：HTML 中含访客专属 CSRF 令牌。"""
    response.headers.setdefault("Cache-Control", "private, no-store")


def _drop_entry_locked(key: str) -> None:
    """移除指定条目并同步字节计数，调用方必须持有锁。"""
    global _total_bytes
    entry = _cache.pop(key, None)
    if entry is not None:
        _total_bytes -= sys.getsizeof(entry[1])


def _prune_expired_locked(now: float) -> int:
    """清除所有过期条目，调用方必须持有锁，返回清理条数。"""
    global _total_bytes
    removed = 0
    for key, (expires_at, _html, _content_id) in list(_cache.items()):
        if expires_at <= now:
            _cache.pop(key, None)
            removed += 1
    if removed:
        _total_bytes = sum(sys.getsizeof(entry[1]) for entry in _cache.values())
    return removed


def prune_expired_public_detail_cache(now: Optional[float] = None) -> int:
    """清理已过期的详情页缓存条目，返回清理条数。

    由空闲维护线程周期调用，也可在测试中显式传入时间点验证过期回收。
    """
    current = time.monotonic() if now is None else now
    with _lock:
        return _prune_expired_locked(current)


def invalidate_public_detail_cache() -> None:
    """文章内容变化后调用：递增版本并清空已有条目。"""
    global _version, _total_bytes
    with _lock:
        _version += 1
        _cache.clear()
        _total_bytes = 0


def clear_public_detail_cache() -> None:
    """测试用：清空缓存并让旧版本条目立即失效。"""
    invalidate_public_detail_cache()


def cache_stats() -> dict:
    """返回详情页整页缓存的占用情况，供后台系统信息页诊断使用。"""
    with _lock:
        return {
            "entries": len(_cache),
            "bytes": _total_bytes,
            "max_entries": MAX_ENTRIES,
            "max_bytes": MAX_TOTAL_BYTES,
        }
