"""文章CRUD操作模块

本模块提供文章相关的数据库操作功能，包括创建、读取、更新、删除文章。
支持多重身份内容系统和版本快照功能。
"""
from sqlalchemy.orm import Session, joinedload, defer, selectinload
from sqlalchemy import select, func, delete, cast, Integer
from sqlalchemy.exc import IntegrityError
from cachetools import TTLCache
import threading
from ..models import Post, Format, Category, Tag, Comment
from ..models.post import post_tags
from ..schemas import PostCreate, PostUpdate, FormatCreate
from ..core.slug_utils import slugify_with_dots
from ..core.time_utils import site_month_range_utc, utc_now_naive
from ..core.security import get_password_hash, verify_password
from ..crud import format as crud_format
from ..crud import tag as crud_tag
from ..crud import category as crud_category
from ..core.content_utils import (
    infer_editor_mode,
    normalize_editor_mode,
    normalize_content_rating,
    get_effective_plain_text,
    get_effective_content_html,
    get_comparable_content_text,
    render_markdown_html,
    strip_empty_paragraphs,
    detect_stored_editor_mode,
)
from ..core.content_intents import choose_primary_intent_slug, normalize_intent_slug, INTENT_NAME_MAP
from ..core.media_attachments import detect_media_flags, summarize_media_attachments
from ..core.page_templates import normalize_page_template
from ..core.post_templates import normalize_post_template
from ..core.format_presets import normalize_style_preset_value
from ..core import public_list_cache
from ..core import public_detail_cache
from ..core import post_views

from typing import Optional, List, Tuple

# 每篇文章/页面保留的版本快照上限
SNAPSHOT_LIMIT = 5

# 模板导航只需要公开页面的 slug/title。此前每请求都用 get_posts 取最多 100 行
# 完整文章（含正文与快照 JSON），这里改成只取两列并缓存 60 秒，写入时主动失效。
_NAV_PAGES_CACHE: TTLCache = TTLCache(maxsize=1, ttl=60)
_NAV_PAGES_LOCK = threading.Lock()
NAV_PAGES_LIMIT = 100


def invalidate_nav_pages_cache() -> None:
    """文章/页面写入后清空导航页缓存，保证下一次渲染拿到最新导航。"""
    with _NAV_PAGES_LOCK:
        _NAV_PAGES_CACHE.clear()


def get_public_nav_pages(db: Session) -> list[dict]:
    """返回公开已发布页面的轻量导航数据，缓存 60 秒。"""
    with _NAV_PAGES_LOCK:
        cached = _NAV_PAGES_CACHE.get("pages")
    if cached is not None:
        return [dict(item) for item in cached]

    rows = db.execute(
        select(Post.slug, Post.title)
        .where(
            Post.post_type == "page",
            Post.status == "published",
            Post.visibility == "public",
            Post.published_at.isnot(None),
            Post.published_at <= utc_now_naive(),
        )
        .order_by(Post.published_at.desc())
        .limit(NAV_PAGES_LIMIT)
    ).all()
    pages = [{"slug": str(row.slug or ""), "title": str(row.title or "")} for row in rows]
    with _NAV_PAGES_LOCK:
        _NAV_PAGES_CACHE["pages"] = pages
    return [dict(item) for item in pages]


def _snapshot_content_text(snapshot: dict) -> str:
    return get_comparable_content_text(
        str(snapshot.get("content_markdown") or ""),
        str(snapshot.get("content_html") or ""),
    )


def _snapshot_matches_content(snapshot: dict, comparable_text: str) -> bool:
    """判断快照是否已经代表同一份正文，避免重复写入。"""
    return _snapshot_content_text(snapshot) == comparable_text


def _dedupe_snapshots(snapshots: list[dict]) -> list[dict]:
    """按正文可比文本去重，清掉编辑模式切换产生的无差异快照。"""
    deduped: list[dict] = []
    seen_texts: set[str] = set()
    for item in snapshots:
        text = _snapshot_content_text(item)
        if text and text in seen_texts:
            continue
        if text:
            seen_texts.add(text)
        deduped.append(item)
    return deduped


def _invalidate_public_caches() -> None:
    """内容写入后同时失效列表页与详情页缓存，并刷新分类导航计数。"""
    public_list_cache.invalidate_public_list_cache()
    public_detail_cache.invalidate_public_detail_cache()
    crud_category.invalidate_category_post_counts_cache()
    invalidate_nav_pages_cache()
    # 延迟导入避免与 blog_enhancements 模块形成循环依赖
    from ..core import blog_enhancements

    blog_enhancements.invalidate_public_enhancement_cache()


def _normalize_post_type_value(post_type: Optional[str], *, allow_none: bool = False) -> Optional[str]:
    if post_type is None:
        if allow_none:
            return None
        raise ValueError("post_type 不能为空")

    normalized = str(post_type).strip().lower()
    if not normalized:
        if allow_none:
            return None
        raise ValueError("post_type 不能为空")
    if normalized not in {"post", "page"}:
        raise ValueError("post_type 仅允许为 post（文章）或 page（页面）")
    return normalized


def get_public_post_conditions(*, published_only: bool = True):
    """公开文章列表统一过滤条件。

    发布时间在未来的"已发布"内容视为定时发布：时间未到时不出现在任何公开结果中，
    到点后自动按 visibility 规则生效，无需额外的状态翻转任务。
    """
    conditions = [Post.post_type == "post", Post.visibility == "public"]
    if published_only:
        conditions.extend([
            Post.status == "published",
            Post.published_at.isnot(None),
            Post.published_at <= utc_now_naive(),
        ])
    return tuple(conditions)


def _normalize_featured_image_url(url: Optional[str]) -> Optional[str]:
    if url is None:
        return None

    normalized = str(url).strip()
    if not normalized or normalized.lower() == "none":
        return None

    return normalized


def _normalize_page_template_for_post(post_type: Optional[str], template_value: Optional[str]) -> str:
    if str(post_type or "").strip().lower() != "page":
        return "default"
    return normalize_page_template(template_value)


def _normalize_post_template_for_post(post_type: Optional[str], template_value: Optional[str]) -> str:
    if str(post_type or "").strip().lower() != "post":
        return "auto"
    return normalize_post_template(template_value)


def _normalize_style_preset_for_post(post_type: Optional[str], preset_value: Optional[str]) -> str:
    if str(post_type or "").strip().lower() != "post":
        return "auto"
    return normalize_style_preset_value(preset_value)


def _normalize_excerpt_value(excerpt: Optional[str]) -> str:
    if excerpt is None:
        return ""
    return str(excerpt).strip()


def _build_media_attachment_summary_payload(
    *,
    content_markdown: Optional[str],
    content_html: Optional[str],
    featured_image_url: Optional[str],
) -> dict:
    rendered_html = get_effective_content_html(content_markdown, content_html)
    summary = summarize_media_attachments(
        rendered_html,
        content_markdown=content_markdown,
        featured_image_url=featured_image_url,
    )
    flags = detect_media_flags(summary)
    payload = summary.to_dict()
    payload["flags"] = flags
    return payload


def _get_media_summary_flag_filter(media_slug: str):
    normalized = str(media_slug or "").strip().lower()
    if normalized not in {"images", "gallery", "videos", "link", "audio"}:
        raise ValueError("不支持的媒体类型")
    return f'$.flags.{normalized}'


def _json_extract_media_summary_int(db: Session, path: str):
    """按数据库方言生成媒体摘要的整数字段提取表达式。"""
    try:
        dialect_name = str(db.get_bind().dialect.name or "").lower()
    except Exception:
        dialect_name = ""

    if dialect_name == "postgresql":
        # PostgreSQL 没有 json_extract，需要用 -> / ->> 逐层取键并显式转整数。
        parts = [part for part in str(path or "").removeprefix("$.").split(".") if part]
        if not parts:
            return cast(Post.media_attachment_summary, Integer)
        expression = Post.media_attachment_summary
        for part in parts[:-1]:
            expression = expression.op("->")(part)
        return cast(expression.op("->>")(parts[-1]), Integer)

    return func.json_extract(Post.media_attachment_summary, path)


def _resolve_storage_contents(
    editor_mode: str,
    content_markdown: Optional[str],
    content_html: Optional[str],
) -> tuple[str, str]:
    mode = normalize_editor_mode(editor_mode)
    markdown_content = content_markdown or ""
    html_content = content_html or ""

    if mode == "html":
        # 富文本编辑器会用 <p><br></p> 表示空行，直接入库会在前台多占一整行
        cleaned_html = strip_empty_paragraphs(html_content)
        resolved_html = cleaned_html.strip() or render_markdown_html(markdown_content)
        return "", resolved_html

    resolved_markdown = markdown_content
    if not resolved_markdown.strip() and html_content.strip():
        resolved_markdown = get_effective_plain_text("", html_content)
    return resolved_markdown, ""


def attach_post_views_metrics(db: Session, posts: List[Post]) -> None:
    if not posts:
        return

    post_ids = [p.id for p in posts if getattr(p, "id", None) is not None]
    if not post_ids:
        return

    try:
        views_map = post_views.load_post_views_map(db, post_ids)
    except Exception:
        views_map = {}

    # 列表卡片一次性带出已通过评论数，避免逐条查询
    comment_count_map: dict[int, int] = {}
    try:
        comment_rows = db.execute(
            select(Comment.post_id, func.count(Comment.id))
            .where(Comment.post_id.in_(post_ids), Comment.status == "approved")
            .group_by(Comment.post_id)
        ).all()
        comment_count_map = {
            int(post_id): int(count or 0)
            for post_id, count in comment_rows
            if post_id is not None
        }
    except Exception:
        comment_count_map = {}

    for post in posts:
        views = views_map.get(post.id, 0)
        setattr(post, "views_count", views)
        setattr(post, "views", views)
        setattr(post, "comment_count", comment_count_map.get(post.id, 0))


def _delete_post_views_metrics_by_ids(db: Session, post_ids: List[int]) -> None:
    post_views.delete_post_view_stats(db, post_ids)


def _ensure_intent_format(db: Session, intent_slug: str) -> Optional[Format]:
    normalized_slug = normalize_intent_slug(intent_slug)
    if not normalized_slug:
        normalized_slug = "article"
    fmt = crud_format.get_format_by_slug(db, slug=normalized_slug)
    if fmt is not None:
        return fmt
    try:
        # 使用保存点只回滚本次格式插入，避免误伤同一事务里已创建的 Post 与关联
        with db.begin_nested():
            return crud_format.create_format(
                db,
                FormatCreate(name=INTENT_NAME_MAP.get(normalized_slug, normalized_slug), slug=normalized_slug),
                auto_commit=False,
            )
    except IntegrityError:
        return crud_format.get_format_by_slug(db, slug=normalized_slug)
    except Exception:
        return crud_format.get_format_by_slug(db, slug=normalized_slug)


def _normalize_intent_format_ids(db: Session, raw_format_ids: Optional[List[int]]) -> Optional[List[int]]:
    if raw_format_ids is None:
        return None

    if not raw_format_ids:
        article = _ensure_intent_format(db, "article")
        return [article.id] if article else []

    input_formats = db.execute(
        select(Format).filter(Format.id.in_(list({int(x) for x in raw_format_ids if isinstance(x, int)})))
    ).scalars().all()
    input_slugs = [fmt.slug for fmt in input_formats if getattr(fmt, "slug", None)]
    primary_intent = choose_primary_intent_slug(input_slugs)
    intent_format = _ensure_intent_format(db, primary_intent)
    if intent_format is None:
        return []
    return [intent_format.id]

def get_post(db: Session, post_id: int):
    """根据文章ID获取文章信息，包含关联的格式、分类、标签和评论"""
    from sqlalchemy.orm import selectinload
    from ..models import Comment
    post = db.execute(
        select(Post)
        .options(
            joinedload(Post.formats), 
            joinedload(Post.categories), 
            joinedload(Post.tags),
            selectinload(Post.comments).selectinload(Comment.children)  # 加载评论及其子评论
        )
        .filter(Post.id == post_id)
    ).unique().scalar_one_or_none()
    if post:
        attach_post_views_metrics(db, [post])
    return post

def get_post_by_slug(db: Session, slug: str):
    """根据文章别名获取文章信息，包含关联的格式、分类、标签和评论"""
    from sqlalchemy.orm import selectinload
    from ..models import Comment
    post = db.execute(
        select(Post)
        .options(
            joinedload(Post.formats), 
            joinedload(Post.categories), 
            joinedload(Post.tags),
            selectinload(Post.comments).selectinload(Comment.children)  # 加载评论及其子评论
        )
        .filter(Post.slug == slug)
    ).unique().scalar_one_or_none()
    if post:
        attach_post_views_metrics(db, [post])
    return post

def public_list_load_options():
    """公开列表统一的加载选项。

    列表模板会读 content_markdown/content_html 计算阅读时长与摘要，正文不能延迟加载；
    版本快照 JSON 只用于后台与快照接口，前台列表一律不取，避免无谓的大字段传输。
    所有公开归档查询必须复用这里，否则爬虫扫描归档页时会重复搬运整份快照。
    """
    return (
        joinedload(Post.formats),
        joinedload(Post.categories),
        joinedload(Post.tags),
        defer(Post.version_snapshots),
    )


def get_posts(db: Session, skip: int = 0, limit: int = 100, status: Optional[str] = None, post_type: Optional[str] = None):
    """获取文章列表，支持分页和状态过滤"""
    query = select(Post).options(*public_list_load_options())
    normalized_post_type = _normalize_post_type_value(post_type, allow_none=True) if post_type is not None else None

    # 公开文章列表统一走公共 helper，避免各处条件漂移。
    if status == "published" and normalized_post_type == "post":
        query = query.filter(*get_public_post_conditions())
    else:
        if status:
            # 已发布内容只暴露发布时间已到的记录，未来时间视为定时发布
            if status == "published":
                query = query.filter(
                    Post.status == status,
                    Post.published_at.isnot(None),
                    Post.published_at <= utc_now_naive(),
                )
            else:
                query = query.filter(Post.status == status)
        if normalized_post_type:
            query = query.filter(Post.post_type == normalized_post_type)
    # 默认按发布时间降序排列，补 id 作为稳定 tiebreaker
    query = query.order_by(Post.published_at.desc(), Post.id.desc())
    posts = db.execute(query.offset(skip).limit(limit)).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts


def get_posts_by_type(db: Session, post_type: str, limit: int = 100, skip: int = 0) -> List[Post]:
    """根据文章类型获取文章列表

    Args:
        db: 数据库会话
        post_type: 文章类型（例如 "post" 或 "page"）
        limit: 返回的最大数量
        skip: 跳过的数量

    Returns:
        符合条件的文章列表
    """
    return get_posts(db=db, post_type=post_type, limit=limit, skip=skip)

def get_all_posts(db: Session):
    """获取所有文章（不分页）"""
    query = select(Post).options(joinedload(Post.formats), joinedload(Post.categories), joinedload(Post.tags), joinedload(Post.author))
    posts = db.execute(query).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts

def count_posts_by_status(db: Session, status: str) -> int:
    """
    根据状态计算文章数量
    """
    return db.execute(select(func.count(Post.id)).filter(Post.status == status)).scalar_one()

def get_posts_by_category(db: Session, category_id: int, skip: int = 0, limit: int = 100):
    """根据分类ID获取已发布文章列表"""
    posts = db.execute(
        select(Post)
        .options(*public_list_load_options())
        .filter(Post.categories.any(id=category_id))
        .filter(*get_public_post_conditions())
        .order_by(Post.published_at.desc(), Post.id.desc())
        .offset(skip)
        .limit(limit)
    ).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts

def get_posts_by_format(
    db: Session,
    format_id: int,
    skip: int = 0,
    limit: int = 100,
    exclude_format_ids: Optional[List[int]] = None,
):
    """根据格式ID获取文章列表，仅返回已发布的文章"""
    query = (
        select(Post)
        .options(*public_list_load_options())
        .filter(Post.formats.any(id=format_id))
        .filter(*get_public_post_conditions())
    )
    for excluded_id in sorted({int(fid) for fid in (exclude_format_ids or []) if fid is not None}):
        if excluded_id == format_id:
            continue
        query = query.filter(~Post.formats.any(id=excluded_id))
    posts = db.execute(
        query
        .order_by(Post.published_at.desc(), Post.id.desc())
        .offset(skip)
        .limit(limit)
    ).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts


def get_posts_by_tag(db: Session, tag_id: int, skip: int = 0, limit: int = 100):
    """根据标签ID获取已发布文章列表"""
    posts = db.execute(
        select(Post)
        .options(*public_list_load_options())
        .filter(Post.tags.any(id=tag_id))
        .filter(*get_public_post_conditions())
        .order_by(Post.published_at.desc(), Post.id.desc())
        .offset(skip)
        .limit(limit)
    ).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts

def create_post(
    db: Session,
    post: PostCreate,
    author_id: int,
    tag_names: Optional[List[str]] = None,
    format_ids: Optional[List[int]] = None,
    tag_limit: Optional[int] = None,
    *,
    auto_commit: bool = True
):
    """创建新文章
    
    自动处理：
    - Markdown转换为HTML
    - 自动生成摘要
    - 自动生成唯一别名
    - 密码哈希加密
    """
    normalized_post_type = _normalize_post_type_value(post.post_type)

    editor_mode = infer_editor_mode(
        requested_mode=post.editor_mode,
        content_markdown=post.content_markdown,
        content_html=post.content_html,
        fallback="markdown",
    )
    resolved_markdown, resolved_html = _resolve_storage_contents(
        editor_mode=editor_mode,
        content_markdown=post.content_markdown,
        content_html=post.content_html,
    )

    excerpt = _normalize_excerpt_value(post.excerpt)

    # 如果没有提供别名，则从标题生成，并确保唯一性
    if post.slug and str(post.slug).strip():
        base_slug = str(post.slug).strip()
    else:
        # 标题可以为空，slug 不能为空，否则详情链接会退化成一个无法访问的目录
        base_slug = slugify_with_dots(post.title) or f"post-{utc_now_naive().strftime('%Y%m%d%H%M%S')}"

    slug = base_slug
    i = 1
    # 检查别名是否已存在，如果存在则添加数字后缀（只查 id，避免搬运整行正文）
    while db.execute(select(Post.id).filter(Post.slug == slug)).scalar_one_or_none():
        slug = f"{base_slug}-{i}"
        i += 1

    resolved_published_at = post.published_at
    if post.status == "published" and resolved_published_at is None:
        resolved_published_at = utc_now_naive()

    post_kwargs = {
        "title": post.title,
        "slug": slug,
        "content_markdown": resolved_markdown,
        "content_html": resolved_html,
        "excerpt": excerpt,
        "featured_image_url": _normalize_featured_image_url(post.featured_image_url),
        "post_type": normalized_post_type,
        "page_template": _normalize_page_template_for_post(normalized_post_type, post.page_template),
        "post_template": _normalize_post_template_for_post(normalized_post_type, post.post_template),
        "style_preset": _normalize_style_preset_for_post(normalized_post_type, post.style_preset),
        "status": post.status,
        "visibility": post.visibility,
        "content_rating": normalize_content_rating(post.content_rating),
        "password": get_password_hash(post.password) if post.password else None,
        "allow_comments": post.allow_comments,
        "version_snapshots": list(post.version_snapshots or [])[:SNAPSHOT_LIMIT],
        "author_id": author_id,
        "published_at": resolved_published_at,
    }
    if post.created_at is not None:
        post_kwargs["created_at"] = post.created_at
    if post.updated_at is not None:
        post_kwargs["updated_at"] = post.updated_at
    post_kwargs["media_attachment_summary"] = _build_media_attachment_summary_payload(
        content_markdown=resolved_markdown,
        content_html=resolved_html,
        featured_image_url=post_kwargs["featured_image_url"],
    )

    db_post = Post(**post_kwargs)
    db.add(db_post)
    db.flush()
    _delete_post_views_metrics_by_ids(db, [int(db_post.id)])
    # 新建内容可能与已删除内容复用同一 ID，同步丢弃旧的内存增量
    post_views.discard_post_views(db_post.id)

    # 分类关联已统一放到格式解析之后处理

    # 如果指定了标签ID，则关联对应的标签
    if post.tag_ids is not None:
        tags = db.execute(select(Tag).filter(Tag.id.in_(post.tag_ids))).scalars().all()
        db_post.tags.extend(tags)
    # 兼容旧调用：通过标签名关联
    elif tag_names:
        db_post.tags.extend(crud_tag.resolve_or_create_tags(db, tag_names, limit=tag_limit))
    
    resolved_format_ids = format_ids if format_ids is not None else post.format_ids
    normalized_format_ids = _normalize_intent_format_ids(db, resolved_format_ids)
    if normalized_format_ids is not None:
        formats = db.execute(select(Format).filter(Format.id.in_(normalized_format_ids))).scalars().all()
        db_post.formats.extend(formats)
    elif normalized_post_type == "post":
        default_intent = _ensure_intent_format(db, "article")
        if default_intent is not None:
            db_post.formats.append(default_intent)

    # 分类只属于标准文章，微博/诗词不建立分类关联
    primary_intent = choose_primary_intent_slug(
        getattr(fmt, "slug", None) for fmt in db_post.formats
    )
    if post.category_ids and primary_intent not in {"micro", "poem"}:
        categories = db.execute(select(Category).filter(Category.id.in_(post.category_ids))).scalars().all()
        db_post.categories.extend(categories)

    if auto_commit:
        db.commit()
        db.refresh(db_post)
    # 文章集合变化后，公开列表页缓存必须立即失效。
    _invalidate_public_caches()
    return db_post

def update_post(db: Session, post_id: int, post: PostUpdate, tag_names: Optional[List[str]] = None, format_ids: Optional[List[int]] = None, tag_limit: Optional[int] = None):
    """更新文章信息
    
    自动处理：
    - 版本快照保存
    - Markdown转换
    - 别名更新
    - 发布时间管理
    """
    db_post = db.execute(select(Post).filter(Post.id == post_id)).scalar_one_or_none()
    if db_post:
        update_data = post.model_dump(exclude_unset=True)
        # 恢复、删除、清理快照时会显式传入整份列表，此时不再自动追加历史
        snapshots_explicitly_set = "version_snapshots" in update_data
        incoming_title = update_data.pop("title", None)
        incoming_slug = update_data.pop("slug", None)
        incoming_content_markdown = update_data.pop("content_markdown", None)
        incoming_content_html = update_data.pop("content_html", None)
        incoming_editor_mode = update_data.pop("editor_mode", None)
        incoming_status = update_data.get("status")
        incoming_visibility = update_data.get("visibility")
        incoming_post_type = _normalize_post_type_value(update_data.get("post_type"), allow_none=True)
        if incoming_post_type is not None:
            update_data["post_type"] = incoming_post_type
        incoming_page_template = update_data.pop("page_template", None)
        incoming_post_template = update_data.pop("post_template", None)
        incoming_style_preset = update_data.pop("style_preset", None)
        incoming_content_rating = update_data.pop("content_rating", None)
        incoming_password = update_data.pop("password", None)

        if incoming_content_rating is not None:
            db_post.content_rating = normalize_content_rating(incoming_content_rating)
        
        # 可见性为 public/private 时，清空访问密码
        if incoming_visibility and incoming_visibility != "password":
            db_post.password = None
        # 处理密码哈希更新（仅在提供了新密码时）
        elif incoming_password:
            if not db_post.password or not verify_password(incoming_password, db_post.password):
                db_post.password = get_password_hash(incoming_password)

        # 确保featured_image_url字段被处理
        if hasattr(post, 'featured_image_url') and post.featured_image_url is not None:
            db_post.featured_image_url = _normalize_featured_image_url(post.featured_image_url)
        elif hasattr(post, 'featured_image_url') and post.featured_image_url is None:
            db_post.featured_image_url = None

        if incoming_title is not None:
            db_post.title = incoming_title

        if incoming_slug is not None or incoming_title is not None:
            candidate = slugify_with_dots(incoming_slug) if incoming_slug is not None else ""
            if not candidate and incoming_title is not None:
                candidate = slugify_with_dots(incoming_title)
            # 清空 slug 输入框时保留原链接，不能被空串覆盖
            base_slug = candidate or db_post.slug or f"post-{utc_now_naive().strftime('%Y%m%d%H%M%S')}"
            slug = base_slug
            i = 1
            while db.execute(select(Post.id).filter(Post.slug == slug, Post.id != db_post.id)).scalar_one_or_none():
                slug = f"{base_slug}-{i}"
                i += 1
            db_post.slug = slug

        should_update_content = (
            incoming_editor_mode is not None
            or incoming_content_markdown is not None
            or incoming_content_html is not None
        )
        if should_update_content:
            resolved_mode = infer_editor_mode(
                requested_mode=incoming_editor_mode,
                content_markdown=incoming_content_markdown if incoming_content_markdown is not None else db_post.content_markdown,
                content_html=incoming_content_html if incoming_content_html is not None else db_post.content_html,
                fallback="html" if (db_post.content_html or "").strip() and not (db_post.content_markdown or "").strip() else "markdown",
            )
            next_markdown, next_html = _resolve_storage_contents(
                editor_mode=resolved_mode,
                content_markdown=incoming_content_markdown if incoming_content_markdown is not None else db_post.content_markdown,
                content_html=incoming_content_html if incoming_content_html is not None else db_post.content_html,
            )
            content_changed = (
                next_markdown != (db_post.content_markdown or "")
                or next_html != (db_post.content_html or "")
            )
            if content_changed and not snapshots_explicitly_set:
                old_markdown = db_post.content_markdown or ""
                old_html = db_post.content_html or ""
                old_text = get_comparable_content_text(old_markdown, old_html)
                next_text = get_comparable_content_text(next_markdown, next_html)
                # 只有正文可比文本真正变化时才记录快照：编辑器模式切换、
                # 尾随换行、图片尺寸调整等纯排版差异不再浪费快照空间。
                if old_text and old_text != next_text:
                    snapshots = list(db_post.version_snapshots or [])
                    if not snapshots or not _snapshot_matches_content(snapshots[0], old_text):
                        snapshots.insert(0, {
                            "timestamp": utc_now_naive().isoformat(),
                            "editor_mode": detect_stored_editor_mode(old_markdown, old_html),
                            "content_markdown": old_markdown,
                            "content_html": old_html,
                        })
                    # JSON 列不支持原位变更追踪，必须整体赋值才会落库
                    db_post.version_snapshots = _dedupe_snapshots(snapshots)[:SNAPSHOT_LIMIT]
            db_post.content_markdown = next_markdown
            db_post.content_html = next_html

        for key, value in update_data.items():
            if key == "excerpt":
                db_post.excerpt = _normalize_excerpt_value(value)
            elif key == "version_snapshots":
                # 任何写入路径都不能突破快照上限，同时清掉正文重复的快照
                db_post.version_snapshots = _dedupe_snapshots(list(value or []))[:SNAPSHOT_LIMIT]
            # 跳过featured_image_url，因为它已经在上面处理过了
            elif key not in {"featured_image_url", "category_ids", "tag_ids", "format_ids", "content_markdown", "content_html", "editor_mode"}:
                setattr(db_post, key, value)

        if incoming_page_template is not None:
            target_post_type = incoming_post_type if incoming_post_type is not None else db_post.post_type
            db_post.page_template = _normalize_page_template_for_post(target_post_type, incoming_page_template)
        elif incoming_post_type is not None and str(incoming_post_type).strip().lower() != "page":
            db_post.page_template = "default"

        target_post_type = incoming_post_type if incoming_post_type is not None else db_post.post_type
        if incoming_post_template is not None:
            db_post.post_template = _normalize_post_template_for_post(target_post_type, incoming_post_template)
        elif str(target_post_type).strip().lower() != "post":
            db_post.post_template = "auto"

        if incoming_style_preset is not None:
            db_post.style_preset = _normalize_style_preset_for_post(target_post_type, incoming_style_preset)
        elif str(target_post_type).strip().lower() != "post":
            db_post.style_preset = "auto"

        db_post.media_attachment_summary = _build_media_attachment_summary_payload(
            content_markdown=db_post.content_markdown,
            content_html=db_post.content_html,
            featured_image_url=db_post.featured_image_url,
        )
        
        # 如果状态变为已发布，更新发布时间
        if incoming_status == "published" and db_post.published_at is None:
            db_post.published_at = utc_now_naive()
        elif incoming_status is not None and incoming_status != "published" and db_post.published_at is not None:
            db_post.published_at = None # 或者保持不变，取决于具体取消发布的需求

        # 更新标签（优先按ID）
        if post.tag_ids is not None:
            db_post.tags.clear()
            if post.tag_ids:
                tags = db.execute(select(Tag).filter(Tag.id.in_(post.tag_ids))).scalars().all()
                db_post.tags.extend(tags)
        elif tag_names is not None:
            db_post.tags.clear()
            db_post.tags.extend(crud_tag.resolve_or_create_tags(db, tag_names, limit=tag_limit))

        # 更新内容类型（仅保留一个主类型）
        resolved_format_ids = format_ids if format_ids is not None else post.format_ids
        normalized_format_ids = _normalize_intent_format_ids(db, resolved_format_ids)
        if normalized_format_ids is not None:
            db_post.formats.clear()
            if normalized_format_ids:
                formats = db.execute(select(Format).filter(Format.id.in_(normalized_format_ids))).scalars().all()
                db_post.formats.extend(formats)
        elif db_post.post_type == "post" and not db_post.formats:
            default_intent = _ensure_intent_format(db, "article")
            if default_intent is not None:
                db_post.formats.append(default_intent)

        # 分类只属于标准文章：微博/诗词即使收到分类也一并清空
        primary_intent = choose_primary_intent_slug(
            getattr(fmt, "slug", None) for fmt in db_post.formats
        )
        if primary_intent in {"micro", "poem"}:
            db_post.categories.clear()
        elif post.category_ids is not None:
            db_post.categories.clear()
            if post.category_ids:
                categories = db.execute(select(Category).filter(Category.id.in_(post.category_ids))).scalars().all()
                db_post.categories.extend(categories)

        # 确保 updated_at 设置为当前时间
        db_post.updated_at = utc_now_naive()
        db.commit()
        db.refresh(db_post)
        # 标题、摘要、可见性或发布时间都可能改变列表页展示，统一失效缓存。
        _invalidate_public_caches()
    return db_post


def update_post_metadata(
    db: Session,
    post_id: int,
    changes: dict,
) -> Optional[Post]:
    """列表页内联编辑：只更新轻量元数据。

    与整篇保存刻意区分：
    - 修改标题不改动 slug，避免旧链接失效
    - 转草稿保留原发布时间，避免误操作丢数据
    - 不写版本快照、不触发封面缓存重建
    """
    db_post = db.execute(select(Post).filter(Post.id == post_id)).scalar_one_or_none()
    if db_post is None or db_post.post_type != "post":
        return None

    if "title" in changes:
        db_post.title = str(changes.get("title") or "").strip()

    if "excerpt" in changes:
        db_post.excerpt = _normalize_excerpt_value(changes.get("excerpt"))

    if "status" in changes:
        db_post.status = str(changes.get("status") or "").strip().lower()
        if db_post.status == "published" and db_post.published_at is None:
            db_post.published_at = utc_now_naive()

    if "published_at" in changes:
        db_post.published_at = changes.get("published_at")

    if "category_ids" in changes:
        primary_intent = choose_primary_intent_slug(
            getattr(fmt, "slug", None) for fmt in db_post.formats
        )
        # 微博/诗词不支持分类，忽略分类变更
        if primary_intent not in {"micro", "poem"}:
            db_post.categories.clear()
            normalized_ids = [
                int(category_id)
                for category_id in (changes.get("category_ids") or [])
                if isinstance(category_id, int) and category_id > 0
            ]
            if normalized_ids:
                categories = db.execute(
                    select(Category).filter(Category.id.in_(normalized_ids))
                ).scalars().all()
                db_post.categories.extend(categories)

    if "tag_names" in changes:
        db_post.tags.clear()
        db_post.tags.extend(
            crud_tag.resolve_or_create_tags(db, changes.get("tag_names") or [])
        )

    db_post.updated_at = utc_now_naive()
    db.commit()
    db.refresh(db_post)
    # 标题、摘要、分类、标签、状态或发布时间变化都会影响前台展示。
    _invalidate_public_caches()
    return db_post


def count_posts_by_year_month(db: Session, year: int, month: int) -> int:
    """按年/月统计已发布文章数量（不包含页面）。"""
    if month < 1 or month > 12:
        return 0

    start, end = site_month_range_utc(year, month)
    return int(
        db.execute(
            select(func.count(Post.id))
            .filter(*get_public_post_conditions())
            .filter(Post.published_at >= start, Post.published_at < end)
        ).scalar_one()
    )


def get_posts_by_year_month(
    db: Session,
    year: int,
    month: int,
    limit: Optional[int] = None,
    skip: int = 0,
) -> List[Post]:
    """按年/月获取已发布文章（不包含页面）。

    分页必须下推到 SQL：整月文章连正文一起读进内存再切片，热门月份会浪费
    数十倍的 IO 与常驻内存。
    """
    if month < 1 or month > 12:
        return []

    start, end = site_month_range_utc(year, month)

    query = (
        select(Post)
        .options(*public_list_load_options())
        .filter(*get_public_post_conditions())
        .filter(Post.published_at >= start, Post.published_at < end)
        .order_by(Post.published_at.desc())
    )
    if skip:
        query = query.offset(max(0, int(skip)))
    if limit is not None:
        query = query.limit(max(0, int(limit)))

    posts = db.execute(query).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts


def get_archive_posts(db: Session) -> List[Post]:
    """获取归档页使用的全部已发布文章（不包含页面）"""
    query = (
        select(Post)
        .options(*public_list_load_options())
        .filter(*get_public_post_conditions())
        .order_by(Post.published_at.desc())
    )
    posts = db.execute(query).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts


def get_archive_posts_paginated(db: Session, skip: int = 0, limit: int = 20) -> List[Post]:
    """获取归档页使用的分页文章（仅 post）。"""
    query = (
        select(Post)
        .options(*public_list_load_options())
        .filter(*get_public_post_conditions())
        .order_by(Post.published_at.desc())
        .offset(skip)
        .limit(limit)
    )
    posts = db.execute(query).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts


def count_posts_by_media_attachment(db: Session, media_slug: str) -> int:
    media_key = str(media_slug or "").strip().lower()
    # 媒体聚合页属于公开分发入口，NSFW 内容不在此展示，避免缩略图被直接浏览
    query = select(func.count(Post.id)).where(*get_public_post_conditions()).where(
        Post.content_rating != "nsfw"
    )

    if media_key == "images":
        query = query.where(_json_extract_media_summary_int(db, "$.image_count") == 1)
    elif media_key == "gallery":
        query = query.where(_json_extract_media_summary_int(db, "$.image_count") >= 2)
    else:
        query = query.where(_json_extract_media_summary_int(db, _get_media_summary_flag_filter(media_key)) == 1)

    return int(db.execute(query).scalar_one() or 0)


def get_posts_by_media_attachment(
    db: Session,
    media_slug: str,
    *,
    skip: int = 0,
    limit: int = 20,
) -> List[Post]:
    media_key = str(media_slug or "").strip().lower()
    query = (
        select(Post)
        .options(*public_list_load_options(), joinedload(Post.author))
        .filter(*get_public_post_conditions())
        # 媒体聚合页属于公开分发入口，NSFW 内容不在此展示，避免缩略图被直接浏览
        .filter(Post.content_rating != "nsfw")
    )

    if media_key == "images":
        query = query.where(_json_extract_media_summary_int(db, "$.image_count") == 1)
    elif media_key == "gallery":
        query = query.where(_json_extract_media_summary_int(db, "$.image_count") >= 2)
    else:
        query = query.where(_json_extract_media_summary_int(db, _get_media_summary_flag_filter(media_key)) == 1)

    posts = db.execute(
        query
        .order_by(Post.published_at.desc())
        .offset(skip)
        .limit(limit)
    ).unique().scalars().all()
    attach_post_views_metrics(db, posts)
    return posts

def _delete_orphan_tags(db: Session, tag_ids: List[int]) -> None:
    """删除文章后清理不再被任何文章引用的标签，避免后台堆积幽灵标签。"""
    normalized_ids = sorted({int(tag_id) for tag_id in tag_ids if isinstance(tag_id, int) and tag_id > 0})
    if not normalized_ids:
        return
    db.execute(
        delete(Tag).where(
            Tag.id.in_(normalized_ids),
            ~select(post_tags.c.tag_id).where(post_tags.c.tag_id == Tag.id).exists(),
        )
    )


def delete_post(db: Session, post_id: int, *, auto_commit: bool = True):
    """删除文章
    
    Args:
        db: 数据库会话
        post_id: 文章ID
        auto_commit: 是否在删除后立即提交事务
        
    Returns:
        被删除的文章对象
    """
    db_post = db.execute(select(Post).filter(Post.id == post_id)).scalar_one_or_none()
    if db_post:
        deleted_tag_ids = [tag.id for tag in db_post.tags]
        # 先清理评论，避免遗留孤儿评论或外键约束问题。
        db.execute(delete(Comment).where(Comment.post_id == post_id))
        _delete_post_views_metrics_by_ids(db, [post_id])
        # 同步丢弃尚未落库的内存增量，避免后台刷新把已删除内容的指标行写回来
        post_views.discard_post_views(post_id)
        db.delete(db_post)
        db.flush()
        _delete_orphan_tags(db, deleted_tag_ids)
        if auto_commit:
            db.commit()
        # 删除后列表页数量与分页都会变化，立即失效缓存。
        _invalidate_public_caches()
    return db_post


def delete_posts_by_ids(db: Session, post_ids: List[int], author_id: Optional[int] = None) -> int:
    """按ID批量删除文章，并使用单次提交以降低事务开销。"""
    normalized_ids = sorted({post_id for post_id in post_ids if post_id is not None})
    if not normalized_ids:
        return 0

    query = (
        select(Post)
        .options(
            selectinload(Post.tags),
            defer(Post.content_markdown),
            defer(Post.content_html),
            defer(Post.version_snapshots),
            defer(Post.media_attachment_summary),
        )
        .filter(Post.id.in_(normalized_ids))
    )
    if author_id is not None:
        query = query.filter(Post.author_id == author_id)

    db_posts = db.execute(query).scalars().all()
    if not db_posts:
        return 0

    deletable_post_ids = [post.id for post in db_posts if getattr(post, "id", None) is not None]
    deleted_tag_ids: List[int] = []
    for db_post in db_posts:
        deleted_tag_ids.extend(tag.id for tag in db_post.tags)
    if deletable_post_ids:
        db.execute(delete(Comment).where(Comment.post_id.in_(deletable_post_ids)))
        _delete_post_views_metrics_by_ids(db, deletable_post_ids)
        for post_id in deletable_post_ids:
            post_views.discard_post_views(post_id)

    for db_post in db_posts:
        db.delete(db_post)
    db.flush()
    _delete_orphan_tags(db, deleted_tag_ids)
    db.commit()
    _invalidate_public_caches()
    return len(db_posts)


def clear_version_snapshots_by_post_ids(
    db: Session,
    post_ids: List[int],
    author_id: Optional[int] = None,
) -> Tuple[int, int]:
    """清空指定文章/页面的全部版本快照，返回 (清空文章数, 删除快照数)。"""
    normalized_ids = sorted({post_id for post_id in post_ids if isinstance(post_id, int) and post_id > 0})
    if not normalized_ids:
        return 0, 0

    query = select(Post).filter(Post.id.in_(normalized_ids))
    if author_id is not None:
        query = query.filter(Post.author_id == author_id)

    cleared_posts = 0
    deleted_snapshots = 0
    for db_post in db.execute(query).scalars().all():
        snapshots = list(db_post.version_snapshots or [])
        if not snapshots:
            continue
        deleted_snapshots += len(snapshots)
        # JSON 列不支持原位变更追踪，必须整体赋值
        db_post.version_snapshots = []
        cleared_posts += 1

    if cleared_posts:
        db.commit()
    return cleared_posts, deleted_snapshots


def bulk_update_posts_status_by_ids(
    db: Session,
    post_ids: List[int],
    status: str,
    author_id: Optional[int] = None,
) -> int:
    """按ID批量更新文章状态，并使用单次提交降低事务开销。"""
    if status not in {"published", "draft"}:
        raise ValueError("Unsupported status")

    normalized_ids = sorted({post_id for post_id in post_ids if isinstance(post_id, int) and post_id > 0})
    if not normalized_ids:
        return 0

    query = select(Post).filter(Post.id.in_(normalized_ids))
    if author_id is not None:
        query = query.filter(Post.author_id == author_id)

    db_posts = db.execute(query).scalars().all()
    if not db_posts:
        return 0

    now = utc_now_naive()
    for db_post in db_posts:
        db_post.status = status
        if status == "published":
            if db_post.published_at is None:
                db_post.published_at = now
        else:
            db_post.published_at = None
        db_post.updated_at = now

    db.commit()
    _invalidate_public_caches()
    return len(db_posts)


