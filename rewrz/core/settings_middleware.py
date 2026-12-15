"""
设置加载中间件

在每个请求开始时统一加载所有设置数据到 request.state，
避免在各个路由中重复查询数据库，提高性能并统一数据流。
"""
import logging

from fastapi import Request
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response
from typing import Dict, Any

from ..crud import setting as crud_setting
from ..core.database import get_db, reset_db_request_info, set_db_request_info
from ..core.template_context import (
    GLOBAL_REQUEST_SETTING_KEYS,
    DEFAULT_HOMEPAGE_SETTINGS, 
    DEFAULT_BASE_SETTINGS,
    CODE_HIGHLIGHT_THEME_OPTIONS,
    normalize_rss_content_mode,
)

logger = logging.getLogger(__name__)


def _build_default_structured_settings() -> Dict[str, Any]:
    """数据库读取异常时的兜底结构，字段与正常路径保持同构。"""
    return {
        "site": {
            "title": DEFAULT_BASE_SETTINGS["site_title"],
            "tagline": DEFAULT_BASE_SETTINGS["tagline"],
            "description": DEFAULT_BASE_SETTINGS["site_description"],
            "announcement": DEFAULT_BASE_SETTINGS["site_announcement"],
            "url": "",
            "admin_email": "",
            "public_contact_email": "",
            "logo_light": DEFAULT_BASE_SETTINGS["site_logo_light"],
            "logo_dark": DEFAULT_BASE_SETTINGS["site_logo_dark"],
            "favicon": DEFAULT_BASE_SETTINGS["favicon"],
            "cover_url": DEFAULT_BASE_SETTINGS["site_cover_url"],
            "copyright_info": DEFAULT_BASE_SETTINGS["copyright_info"],
            "custom_footer_text": DEFAULT_BASE_SETTINGS["custom_footer_text"],
            "icp_beian": DEFAULT_BASE_SETTINGS["icp_beian"],
            "gongan_beian": DEFAULT_BASE_SETTINGS["gongan_beian"],
        },
        "seo": {
            "noindex_site": DEFAULT_BASE_SETTINGS["noindex_site"],
            "allow_nsfw_indexing": DEFAULT_BASE_SETTINGS["allow_nsfw_indexing"],
            "block_ai_crawlers": DEFAULT_BASE_SETTINGS["block_ai_crawlers"],
        },
        "social": {"links_json": "[]"},
        "rss": {
            "enabled": DEFAULT_BASE_SETTINGS["rss_enabled"],
            "items_limit": 20,
            "cache_duration": 60,
            "description": "",
            "content_mode": normalize_rss_content_mode(DEFAULT_BASE_SETTINGS["rss_content_mode"]),
        },
        "pagination": {
            "homepage_posts_limit": 10,
            "archive_posts_limit": 20,
            "search_results_limit": 15,
            "related_posts_limit": 5,
            "list_navigation_mode": "pagination",
        },
        "display": {"code_highlight_theme": DEFAULT_BASE_SETTINGS["code_highlight_theme"]},
        "article_cards": {
            "fallback_source": "local",
            "fallback_api_url": "https://www.loliapi.com/acg/",
            "fallback_local_dir": "rewrz/static/images/anime/random",
            "api_cache_enabled": True,
            "api_cache_ttl_minutes": 360,
            "api_cache_cleanup_minutes": 120,
        },
        "donation": {
            "enabled": False,
            "title": "如果这篇文章对您有帮助，请考虑支持作者",
            "description": "您的支持是我创作的动力！",
            "qr_code_url": "",
            "link_text": "",
            "link_url": "",
            "style_theme": "elegant",
            "show_position": "article_end",
        },
        "homepage": {
            "mode": DEFAULT_HOMEPAGE_SETTINGS["homepage_mode"],
            "background_image_url": DEFAULT_HOMEPAGE_SETTINGS["homepage_background_image_url"],
            "background_video_url": DEFAULT_HOMEPAGE_SETTINGS["homepage_background_video_url"],
            "background_music_url": DEFAULT_HOMEPAGE_SETTINGS["homepage_background_music_url"],
            "music_autoplay": DEFAULT_HOMEPAGE_SETTINGS["homepage_music_autoplay"],
            "timeline_shell_enabled": DEFAULT_HOMEPAGE_SETTINGS["homepage_timeline_shell_enabled"],
        },
        "sitemap": {"enabled": False},
    }


def _load_settings_from_db(request: Request, setting_keys: list[str]) -> Dict[str, Any]:
    """在同步线程中批量读取设置，避免数据库等待阻塞事件循环。"""
    db_gen = None
    try:
        db: Session = getattr(request.state, "db", None)
        if db is None:
            db_gen = get_db()
            db = next(db_gen)
        if db is None:
            raise RuntimeError("Database session is unavailable")
        return crud_setting.get_settings_by_keys(db, setting_keys)
    finally:
        if db_gen is not None:
            try:
                db_gen.close()
            except Exception:
                pass


class SettingsMiddleware(BaseHTTPMiddleware):
    """
    设置加载中间件
    
    在每个请求处理前，从数据库加载所有设置并存储到 request.state 中，
    提供统一的设置访问接口。
    """
    
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """
        中间件主要逻辑：加载设置数据到 request.state
        """
        # 静态资源与媒体文件不需要任何站点设置；跳过可以避免每个文件请求都查一遍数据库
        if request.url.path.startswith(("/static/", "/media/")):
            return await call_next(request)

        # 统一键集合：与 main._populate_global_request_state 共用同一份，
        # 两边才能命中同一条批量缓存，避免每请求重复回表。
        all_setting_keys = list(GLOBAL_REQUEST_SETTING_KEYS)

        try:
            # 先查批量设置缓存：命中时完全不需要创建数据库会话，
            # 匿名访客的绝大多数请求都能走这条路径。
            all_settings = crud_setting.get_cached_settings_by_keys(all_setting_keys)
            if all_settings is None:
                # 缓存未命中时才查库；数据库等待放到线程池，避免阻塞事件循环
                db_context_token = set_db_request_info(
                    f"settings {request.method} {request.url.path}"
                )
                try:
                    all_settings = await run_in_threadpool(
                        _load_settings_from_db, request, all_setting_keys
                    )
                finally:
                    reset_db_request_info(db_context_token)
            raw_code_highlight_theme = all_settings.get(
                "code_highlight_theme",
                DEFAULT_BASE_SETTINGS["code_highlight_theme"],
            )
            code_highlight_theme = (
                raw_code_highlight_theme
                if isinstance(raw_code_highlight_theme, str) and raw_code_highlight_theme in CODE_HIGHLIGHT_THEME_OPTIONS
                else DEFAULT_BASE_SETTINGS["code_highlight_theme"]
            )
            all_settings["code_highlight_theme"] = code_highlight_theme
            
            # 创建结构化的设置对象
            settings_dict = {
                "site": {
                    "title": all_settings.get("site_title", DEFAULT_BASE_SETTINGS["site_title"]),
                    "tagline": all_settings.get("tagline", DEFAULT_BASE_SETTINGS["tagline"]),
                    "description": all_settings.get("site_description", DEFAULT_BASE_SETTINGS["site_description"]),
                    "announcement": all_settings.get("site_announcement", DEFAULT_BASE_SETTINGS["site_announcement"]),
                    "url": all_settings.get("site_url", ""),
                    "admin_email": all_settings.get("admin_email", ""),
                    "public_contact_email": all_settings.get("public_contact_email", ""),
                    "logo_light": all_settings.get("site_logo_light", DEFAULT_BASE_SETTINGS["site_logo_light"]),
                    "logo_dark": all_settings.get("site_logo_dark", DEFAULT_BASE_SETTINGS["site_logo_dark"]),
                    "favicon": all_settings.get("favicon", DEFAULT_BASE_SETTINGS["favicon"]),
                    "cover_url": all_settings.get("site_cover_url", DEFAULT_BASE_SETTINGS["site_cover_url"]),
                    "copyright_info": all_settings.get("copyright_info", DEFAULT_BASE_SETTINGS["copyright_info"]),
                    "custom_footer_text": all_settings.get("custom_footer_text", DEFAULT_BASE_SETTINGS["custom_footer_text"]),
                    "icp_beian": all_settings.get("icp_beian", DEFAULT_BASE_SETTINGS["icp_beian"]),
                    "gongan_beian": all_settings.get("gongan_beian", DEFAULT_BASE_SETTINGS["gongan_beian"]),
                },
                "seo": {
                    "noindex_site": all_settings.get("noindex_site", DEFAULT_BASE_SETTINGS["noindex_site"]),
                    "allow_nsfw_indexing": all_settings.get("allow_nsfw_indexing", DEFAULT_BASE_SETTINGS["allow_nsfw_indexing"]),
                    "block_ai_crawlers": all_settings.get("block_ai_crawlers", DEFAULT_BASE_SETTINGS["block_ai_crawlers"]),
                },
                "social": {
                    "links_json": all_settings.get("social_links_json", "[]"),
                },
                "rss": {
                    "enabled": all_settings.get("rss_enabled", DEFAULT_BASE_SETTINGS["rss_enabled"]),
                    "items_limit": all_settings.get("rss_items_limit", 20),
                    "cache_duration": all_settings.get("rss_cache_duration", 60),
                    "description": all_settings.get("rss_description", ""),
                    "content_mode": normalize_rss_content_mode(
                        all_settings.get(
                            "rss_content_mode",
                            DEFAULT_BASE_SETTINGS["rss_content_mode"],
                        )
                    ),
                },
                "pagination": {
                    "homepage_posts_limit": all_settings.get("homepage_posts_limit", 10),
                    "archive_posts_limit": all_settings.get("archive_posts_limit", 20),
                    "search_results_limit": all_settings.get("search_results_limit", 15),
                    "related_posts_limit": all_settings.get("related_posts_limit", 5),
                    "list_navigation_mode": all_settings.get("list_navigation_mode", "pagination"),
                },
                "display": {
                    "code_highlight_theme": code_highlight_theme,
                },
                "article_cards": {
                    "fallback_source": all_settings.get("article_card_fallback_source", "local"),
                    "fallback_api_url": all_settings.get(
                        "article_card_fallback_api_url",
                        "https://www.loliapi.com/acg/",
                    ),
                    "fallback_local_dir": all_settings.get("article_card_fallback_local_dir", "rewrz/static/images/anime/random"),
                    "api_cache_enabled": all_settings.get("article_card_api_cache_enabled", True),
                    "api_cache_ttl_minutes": all_settings.get("article_card_api_cache_ttl_minutes", 360),
                    "api_cache_cleanup_minutes": all_settings.get("article_card_api_cache_cleanup_minutes", 120),
                },
                "donation": {
                    "enabled": all_settings.get("donation_enabled", False),
                    "title": all_settings.get("donation_title", "如果这篇文章对您有帮助，请考虑支持作者"),
                    "description": all_settings.get("donation_description", "您的支持是我创作的动力！"),
                    "qr_code_url": all_settings.get("donation_qr_code_url", ""),
                    "link_text": all_settings.get("donation_link_text", ""),
                    "link_url": all_settings.get("donation_link_url", ""),
                    "style_theme": all_settings.get("donation_style_theme", "elegant"),
                    "show_position": all_settings.get("donation_show_position", "article_end"),
                },
                "homepage": {
                    "mode": all_settings.get("homepage_mode", DEFAULT_HOMEPAGE_SETTINGS["homepage_mode"]),
                    "background_image_url": all_settings.get("homepage_background_image_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_image_url"]),
                    "background_video_url": all_settings.get("homepage_background_video_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_video_url"]),
                    "background_music_url": all_settings.get("homepage_background_music_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_music_url"]),
                    "music_autoplay": all_settings.get("homepage_music_autoplay", DEFAULT_HOMEPAGE_SETTINGS["homepage_music_autoplay"]),
                    "timeline_shell_enabled": all_settings.get("homepage_timeline_shell_enabled", DEFAULT_HOMEPAGE_SETTINGS["homepage_timeline_shell_enabled"]),
                },
                "sitemap": {
                    "enabled": all_settings.get("sitemap_enabled", False),
                }
            }
            
            # 将结构化设置存储到 request.state
            request.state.settings = settings_dict
            
            # 为了保持向后兼容性，同时将设置作为平铺字段存储到 request.state
            # 这样现有的 build_base_template_context 函数可以继续工作
            for key, value in all_settings.items():
                if not hasattr(request.state, key):
                    setattr(request.state, key, value)
            request.state.code_highlight_theme = code_highlight_theme
            request.state.current_theme = all_settings.get("current_theme", "light")
            request.state.glass_intensity = all_settings.get("glass_intensity", "medium")
            request.state.background_image_settings = all_settings.get(
                "background_image_settings",
                {"type": "none", "custom_url": None},
            )
            
            # 设置默认值（如果数据库中没有对应设置）
            for key, default_value in DEFAULT_BASE_SETTINGS.items():
                if not hasattr(request.state, key):
                    setattr(request.state, key, default_value)
            
            for key, default_value in DEFAULT_HOMEPAGE_SETTINGS.items():
                if not hasattr(request.state, key):
                    setattr(request.state, key, default_value)
            
        except Exception:
            # 如果设置加载失败，记录日志并使用默认值，确保应用不会崩溃
            logger.exception("设置中间件加载设置失败，已回退默认站点设置")
            request.state.settings = _build_default_structured_settings()
            
            # 设置基本的默认值
            for key, default_value in DEFAULT_BASE_SETTINGS.items():
                setattr(request.state, key, default_value)
            for key, default_value in DEFAULT_HOMEPAGE_SETTINGS.items():
                setattr(request.state, key, default_value)
        
        # 继续处理请求
        response = await call_next(request)
        return response
