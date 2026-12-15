"""
模板基础上下文构建工具

提供构建模板渲染所需的通用基础上下文字段，避免在各路由中重复注入。
"""
import re
from fastapi import Request
from sqlalchemy.orm import Session
from ..core.database import get_db
from ..crud import category as crud_category, format as crud_format, post as crud_post
from ..crud import setting as crud_setting
from ..crud import user as crud_user
from ..core.content_intents import INTENT_SLUGS, normalize_intent_slug
from ..core.media_attachments import get_default_media_navigation
from ..core.security import decode_access_token, is_user_token_payload_valid
from ..core.url_normalizer import normalize_local_asset_url, normalize_local_asset_url_lines
from ..core.time_utils import site_now
from ..api import themes as themes_api

# 主页个性化设置键常量，集中管理，避免魔法字符串分散各处
HOMEPAGE_SETTING_KEYS = [
    "homepage_mode",
    "homepage_background_image_url",
    "homepage_background_video_url",
    "homepage_background_music_url",
    "homepage_music_autoplay",
    "homepage_timeline_shell_enabled",
]

# 基础全局设置的集中默认值（与所有页面相关且在多处使用）
DEFAULT_BASE_SETTINGS = {
    "site_title": "RewrZ",
    "tagline": "A Personal Blog System",
    "site_description": "",
    "site_announcement": "",
    "noindex_site": False,
    "allow_nsfw_indexing": False,
    "block_ai_crawlers": False,
    # 新增：站点基础展示相关
    "site_logo_light": "",
    "site_logo_dark": "",
    "favicon": "",
    "site_cover_url": "",
    "admin_login_background_image_url": "",
    "admin_login_background_video_url": "",
    "public_contact_email": "",
    # 新增：社交与页脚相关
    "social_links": [],  # [{ icon: str, url: str }, ...]
    "custom_footer_text": "",
    "icp_beian": "",
    "gongan_beian": "",
    "rss_enabled": True,
    "rss_content_mode": "summary",
    "copyright_info": "",
    "list_navigation_mode": "pagination",
    "code_highlight_theme": "github-dark",
}

# 订阅源输出口径：full=全文，summary=仅摘要
RSS_CONTENT_MODES = ("full", "summary")


def normalize_rss_content_mode(raw_value) -> str:
    """规范化订阅输出口径，非法值回落到默认值。"""
    return raw_value if raw_value in RSS_CONTENT_MODES else DEFAULT_BASE_SETTINGS["rss_content_mode"]


# highlight.js 可选主题（需与本地样式文件名一致）
CODE_HIGHLIGHT_THEME_OPTIONS = (
    "github-dark",
    "github-light",
    "nord",
)

# 主页个性化设置的集中默认值，供全局读取与回退使用
DEFAULT_HOMEPAGE_SETTINGS = {
    "homepage_mode": "default",
    "homepage_background_image_url": "",
    "homepage_background_video_url": "",
    "homepage_background_music_url": "",
    "homepage_music_autoplay": False,
    "homepage_timeline_shell_enabled": True,
}

# 全局请求上下文统一读取的设置键。
# SettingsMiddleware 与 main._populate_global_request_state 必须共用这同一份键：
# crud.setting 的批量缓存键由排序后的键集合生成，两份不同的键集合会在同一个
# 5 秒窗口内各打一次 SELECT ... WHERE key IN (...)，写入后还会同时回表。
GLOBAL_REQUEST_SETTING_KEYS = tuple(
    dict.fromkeys(
        [
            *DEFAULT_BASE_SETTINGS.keys(),
            *HOMEPAGE_SETTING_KEYS,
            "site_url",
            "admin_email",
            "social_links_json",
            "sitemap_enabled",
            "rss_items_limit",
            "rss_cache_duration",
            "rss_description",
            "homepage_posts_limit",
            "archive_posts_limit",
            "search_results_limit",
            "related_posts_limit",
            "current_theme",
            "glass_intensity",
            "background_image_settings",
            "article_card_fallback_source",
            "article_card_fallback_api_url",
            "article_card_fallback_local_dir",
            "article_card_api_cache_enabled",
            "article_card_api_cache_ttl_minutes",
            "article_card_api_cache_cleanup_minutes",
            "donation_enabled",
            "donation_title",
            "donation_description",
            "donation_qr_code_url",
            "donation_link_text",
            "donation_link_url",
            "donation_style_theme",
            "donation_show_position",
        ]
    )
)


def _render_copyright_info(raw_value: str, current_year: int) -> str:
    """规范化页脚版权文案，确保动态年份始终存在。"""
    text = str(raw_value or "").strip()
    if not text:
        return ""
    if "{year}" in text:
        return text.replace("{year}", str(current_year))
    if re.search(r"(?<!\d)(19|20)\d{2}(?!\d)", text):
        return text
    if "&copy;" in text:
        return text.replace("&copy;", f"&copy; {current_year}", 1)
    if "©" in text:
        return text.replace("©", f"© {current_year}", 1)
    return f"&copy; {current_year} {text}"


def build_base_template_context(request: Request) -> dict:
    """
    构建模板基础上下文字典，包含所有页面共享的全局字段
    
    现在使用中间件提供的统一设置数据，同时保持向后兼容性
    """
    # 优先复用 request.state.db，避免重复创建会话
    db: Session = getattr(request.state, "db", None)
    db_gen = None
    if db is None:
        db_gen = get_db()
        db = next(db_gen)
    
    token = str((request.cookies.get("access_token") or "")).strip()
    is_logged_in = False
    theme_persist_allowed = False
    current_user_id = 0
    current_user_role = ""
    if token:
        payload = decode_access_token(token)
        if payload:
            raw_user_id = payload.get("sub")
            try:
                user_id = int(raw_user_id)
            except (TypeError, ValueError):
                user_id = 0
            if user_id > 0:
                current_user = crud_user.get_user(db, user_id=user_id)
                is_logged_in = is_user_token_payload_valid(current_user, payload)
                # 主题偏好属于账号级设置：任何有效登录用户都应能写回自己的偏好，
                # 否则换设备/浏览器登录后无法同步主题。
                theme_persist_allowed = bool(is_logged_in and current_user is not None)
                # 前台需要按作者身份显示编辑入口，仅暴露 ID 与角色，不暴露其他账号信息
                if is_logged_in:
                    current_user_id = user_id
                    # 角色统一小写，模板里做管理员判断时不用再兼容大小写
                    current_user_role = str(getattr(current_user, "role", "") or "").strip().lower()

    # 仅保留三种内容类型，避免旧格式继续出现在导航中
    all_formats = crud_format.get_formats(db)
    intent_order = {slug: index for index, slug in enumerate(INTENT_SLUGS)}
    post_formats = [
        fmt for fmt in all_formats
        if normalize_intent_slug(getattr(fmt, "slug", None)) in INTENT_SLUGS
    ]
    post_formats.sort(
        key=lambda fmt: intent_order.get(normalize_intent_slug(getattr(fmt, "slug", None)) or "", 999)
    )

    categories = crud_category.get_categories(db)
    category_post_counts = crud_category.get_published_post_category_counts(db)
    nav_categories = []
    for category in categories:
        published_post_count = int(category_post_counts.get(int(category.id), 0))
        if published_post_count <= 0:
            continue
        setattr(category, "posts_count", published_post_count)
        nav_categories.append(category)

    # 导航只需要 slug/title：走轻量查询与 60 秒缓存，不再每请求加载整行页面数据
    custom_pages = crud_post.get_public_nav_pages(db)
    
    # 获取中间件提供的统一设置数据
    settings = getattr(request.state, "settings", {})
    custom_themes_setting = crud_setting.get_setting(db, key="custom_themes")
    custom_themes = custom_themes_setting.value.get("value") if custom_themes_setting else {}
    current_theme = themes_api.resolve_theme_name(
        getattr(request.state, "current_theme", None),
        custom_themes,
    )
    current_effect_scene = themes_api.normalize_effect_scene_name(getattr(request.state, "current_effect_scene", None))
    background_settings = getattr(request.state, "background_image_settings", {"type": "none", "custom_url": None}) or {"type": "none", "custom_url": None}
    glass_intensity = themes_api.normalize_glass_intensity(getattr(request.state, "glass_intensity", "medium"))
    resolved_theme_variables = themes_api.resolve_theme_variables(current_theme, custom_themes)
    resolved_theme = {
        "theme_id": current_theme,
        "theme_source": getattr(request.state, "current_theme_source", "site_default"),
        "glass_intensity": glass_intensity,
        "background": background_settings,
        # 主题变量由服务端直接内联进 HTML，避免首屏再发一个阻塞请求去取 variables.css
        "variables": resolved_theme_variables,
        # 自定义主题同样按背景亮度判断是否深色，保证 Tailwind dark: 变体与文字对比一致
        "is_dark": themes_api.is_dark_theme_variables(resolved_theme_variables),
    }
    resolved_effects = {
        "scene": current_effect_scene,
        "source": getattr(request.state, "effects_source", "none"),
        "effects": getattr(request.state, "current_effects", []),
        "body_classes": [getattr(request.state, "effect_body_class", "")] if getattr(request.state, "effect_body_class", "") else [],
    }
    
    # 构建上下文，优先使用结构化的设置数据，回退到平铺字段（向后兼容）
    current_year = site_now().year
    raw_copyright_info = settings.get("site", {}).get("copyright_info") or getattr(request.state, "copyright_info", DEFAULT_BASE_SETTINGS["copyright_info"])
    rendered_copyright_info = _render_copyright_info(raw_copyright_info, current_year)

    context = {
        "request": request,  # 添加 request 对象到上下文
        "settings": settings,  # 新增：结构化的设置对象
        
        # 保留平铺字段，供模板快速读取
        "effect_body_class": getattr(request.state, "effect_body_class", ""),
        "current_theme": current_theme,
        "current_effect_scene": current_effect_scene,
        "glass_intensity": glass_intensity,
        "background_image_settings": background_settings,
        "resolved_theme": resolved_theme,
        "resolved_effects": resolved_effects,
        "theme_csrf_token": getattr(request.state, "csrf_token", ""),
        "theme_persist_allowed": theme_persist_allowed,
        "site_title": settings.get("site", {}).get("title") or getattr(request.state, "site_title", DEFAULT_BASE_SETTINGS["site_title"]),
        "tagline": settings.get("site", {}).get("tagline") or getattr(request.state, "tagline", DEFAULT_BASE_SETTINGS["tagline"]),
        "site_description": settings.get("site", {}).get("description") or getattr(request.state, "site_description", DEFAULT_BASE_SETTINGS["site_description"]),
        "site_announcement": settings.get("site", {}).get("announcement") or getattr(request.state, "site_announcement", DEFAULT_BASE_SETTINGS["site_announcement"]),
        "noindex_site": settings.get("seo", {}).get("noindex_site") if settings.get("seo", {}).get("noindex_site") is not None else getattr(request.state, "noindex_site", DEFAULT_BASE_SETTINGS["noindex_site"]),
        "allow_nsfw_indexing": settings.get("seo", {}).get("allow_nsfw_indexing") if settings.get("seo", {}).get("allow_nsfw_indexing") is not None else getattr(request.state, "allow_nsfw_indexing", DEFAULT_BASE_SETTINGS["allow_nsfw_indexing"]),
        "block_ai_crawlers": settings.get("seo", {}).get("block_ai_crawlers") if settings.get("seo", {}).get("block_ai_crawlers") is not None else getattr(request.state, "block_ai_crawlers", DEFAULT_BASE_SETTINGS["block_ai_crawlers"]),
        
        # 站点展示相关（logo / favicon）
        "site_logo_light": normalize_local_asset_url(settings.get("site", {}).get("logo_light") or getattr(request.state, "site_logo_light", DEFAULT_BASE_SETTINGS["site_logo_light"])),
        "site_logo_dark": normalize_local_asset_url(settings.get("site", {}).get("logo_dark") or getattr(request.state, "site_logo_dark", DEFAULT_BASE_SETTINGS["site_logo_dark"])),
        "favicon": normalize_local_asset_url(settings.get("site", {}).get("favicon") or getattr(request.state, "favicon", DEFAULT_BASE_SETTINGS["favicon"])),
        "site_cover_url": normalize_local_asset_url(settings.get("site", {}).get("cover_url") or getattr(request.state, "site_cover_url", DEFAULT_BASE_SETTINGS["site_cover_url"])),
        "admin_login_background_image_url": normalize_local_asset_url(settings.get("site", {}).get("admin_login_background_image_url") or getattr(request.state, "admin_login_background_image_url", DEFAULT_BASE_SETTINGS["admin_login_background_image_url"])),
        "admin_login_background_video_url": normalize_local_asset_url(settings.get("site", {}).get("admin_login_background_video_url") or getattr(request.state, "admin_login_background_video_url", DEFAULT_BASE_SETTINGS["admin_login_background_video_url"])),
        "public_contact_email": settings.get("site", {}).get("public_contact_email") or getattr(request.state, "public_contact_email", DEFAULT_BASE_SETTINGS["public_contact_email"]),
        
        # 社交与页脚相关
        "social_links": getattr(request.state, "social_links", DEFAULT_BASE_SETTINGS["social_links"]),
        "custom_footer_text": settings.get("site", {}).get("custom_footer_text") or getattr(request.state, "custom_footer_text", DEFAULT_BASE_SETTINGS["custom_footer_text"]),
        "icp_beian": settings.get("site", {}).get("icp_beian") or getattr(request.state, "icp_beian", DEFAULT_BASE_SETTINGS["icp_beian"]),
        "gongan_beian": settings.get("site", {}).get("gongan_beian") or getattr(request.state, "gongan_beian", DEFAULT_BASE_SETTINGS["gongan_beian"]),
        "rss_enabled": settings.get("rss", {}).get("enabled") if settings.get("rss", {}).get("enabled") is not None else getattr(request.state, "rss_enabled", DEFAULT_BASE_SETTINGS["rss_enabled"]),
        "copyright_info": raw_copyright_info,
        "copyright_info_rendered": rendered_copyright_info,
        "current_year": current_year,
        # 主页个性化设置（为模板提供平铺字段，兼容旧模板访问方式）
        "homepage_mode": settings.get("homepage", {}).get("mode") or getattr(request.state, "homepage_mode", DEFAULT_HOMEPAGE_SETTINGS["homepage_mode"]),
        "homepage_background_image_url": normalize_local_asset_url_lines(
            settings.get("homepage", {}).get("background_image_url")
            or getattr(request.state, "homepage_background_image_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_image_url"])
        ),
        "homepage_background_video_url": settings.get("homepage", {}).get("background_video_url") or getattr(request.state, "homepage_background_video_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_video_url"]),
        "homepage_background_music_url": settings.get("homepage", {}).get("background_music_url") or getattr(request.state, "homepage_background_music_url", DEFAULT_HOMEPAGE_SETTINGS["homepage_background_music_url"]),
        "homepage_music_autoplay": settings.get("homepage", {}).get("music_autoplay") if settings.get("homepage", {}).get("music_autoplay") is not None else getattr(request.state, "homepage_music_autoplay", DEFAULT_HOMEPAGE_SETTINGS["homepage_music_autoplay"]),
        "homepage_timeline_shell_enabled": settings.get("homepage", {}).get("timeline_shell_enabled") if settings.get("homepage", {}).get("timeline_shell_enabled") is not None else getattr(request.state, "homepage_timeline_shell_enabled", DEFAULT_HOMEPAGE_SETTINGS["homepage_timeline_shell_enabled"]),
        # 分页配置（供归档/相关文章等模板使用）
        "homepage_posts_limit": settings.get("pagination", {}).get("homepage_posts_limit") if settings.get("pagination", {}).get("homepage_posts_limit") is not None else getattr(request.state, "homepage_posts_limit", 10),
        "archive_posts_limit": settings.get("pagination", {}).get("archive_posts_limit") if settings.get("pagination", {}).get("archive_posts_limit") is not None else getattr(request.state, "archive_posts_limit", 20),
        "search_results_limit": settings.get("pagination", {}).get("search_results_limit") if settings.get("pagination", {}).get("search_results_limit") is not None else getattr(request.state, "search_results_limit", 15),
        "related_posts_limit": settings.get("pagination", {}).get("related_posts_limit") if settings.get("pagination", {}).get("related_posts_limit") is not None else getattr(request.state, "related_posts_limit", 5),
        "list_navigation_mode": settings.get("pagination", {}).get("list_navigation_mode") or getattr(request.state, "list_navigation_mode", "pagination"),
        "code_highlight_theme": settings.get("display", {}).get("code_highlight_theme") or getattr(request.state, "code_highlight_theme", DEFAULT_BASE_SETTINGS["code_highlight_theme"]),
        
        # 动态导航菜单数据
        "categories": nav_categories,
        "post_formats": post_formats,
        "media_nav_items": get_default_media_navigation(),
        "custom_pages": custom_pages,
        "is_logged_in": is_logged_in,
        "current_user_id": current_user_id,
        "current_user_role": current_user_role,
    }
    
    if db_gen is not None:
        try:
            db_gen.close()
        except Exception:
            pass

    return context

