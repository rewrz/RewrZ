"""
全站搜索 API 模块

提供全站搜索功能，支持：
1. 文章内容搜索（标题、内容、摘要）
2. 标签和分类搜索
3. 格式筛选搜索
4. 高级搜索选项
5. 搜索结果排序和分页
"""
import json
from typing import Dict, Any, Optional, List
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from fastapi.responses import HTMLResponse, JSONResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, func, desc, case, select
# 新增：引入正则用于分词
import re
from ..core.database import get_db
from ..core.template_filters import get_templates
from ..crud import post as crud_post
from ..crud import category as crud_category
from ..crud import tag as crud_tag
from ..crud import format as crud_format
from ..crud import setting as crud_setting
from ..core.template_context import build_base_template_context, HOMEPAGE_SETTING_KEYS
from ..core.time_utils import utc_iso
from ..core.content_access import strip_hide_blocks
from ..core.content_intents import (
    INTENT_SLUGS,
    choose_primary_intent_slug,
    normalize_public_intent_slug,
    to_public_post_segment,
)
from ..models import Post, Category, Tag
from ..core.admin_security import get_client_ip
from ..core.rate_limit import SlidingWindowRateLimiter
from sqlalchemy.orm import joinedload

router = APIRouter()
templates = get_templates()

# 搜索是全文 ILIKE 重查询，按来源限流并限制关键词长度与分页大小
MAX_SEARCH_QUERY_LENGTH = 80
MAX_SEARCH_PER_PAGE = 50
_SEARCH_RATE_LIMITER = SlidingWindowRateLimiter(limit=30, window_seconds=60)
_SEARCH_SUGGESTION_RATE_LIMITER = SlidingWindowRateLimiter(limit=120, window_seconds=60)


def _clamp_search_query(raw_query: Optional[str]) -> str:
    return str(raw_query or "").strip()[:MAX_SEARCH_QUERY_LENGTH]


def _clamp_search_pagination(page: Any, per_page: Any, default_per_page: int = 15) -> tuple[int, int]:
    try:
        safe_page = max(1, int(page or 1))
    except (TypeError, ValueError):
        safe_page = 1
    try:
        safe_per_page = int(per_page)
    except (TypeError, ValueError):
        safe_per_page = default_per_page
    safe_per_page = max(1, min(MAX_SEARCH_PER_PAGE, safe_per_page))
    return safe_page, safe_per_page


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _normalize_list_navigation_mode(raw_value: Any) -> str:
    mode = str(raw_value or "pagination").strip().lower()
    return mode if mode in {"pagination", "infinite_scroll"} else "pagination"


def _resolve_hidden_block_safe_post_ids(db: Session, tokens: List[str]) -> List[int]:
    """
    找出包含 [hide] 块、但所有关键词都能在公开部分命中的文章。

    正文搜索默认只对不含隐藏块的文章生效，这些文章需要单独放行，
    避免隐藏块内的关键词让文章被搜出来，形成权限内容的存在性泄漏。
    先按关键词在标题/摘要/正文中的命中情况预筛，避免每次搜索都把所有
    含隐藏块文章的正文整列读进 Python。
    """
    normalized_tokens = [str(token).strip().lower() for token in tokens if str(token).strip()]
    if not normalized_tokens:
        return []
    token_filters = []
    for token in normalized_tokens:
        like = f"%{_escape_like(token)}%"
        token_filters.append(
            or_(
                Post.title.ilike(like, escape="\\"),
                Post.excerpt.ilike(like, escape="\\"),
                Post.content_markdown.ilike(like, escape="\\"),
                Post.content_html.ilike(like, escape="\\"),
            )
        )
    rows = db.execute(
        select(Post.id, Post.content_markdown)
        .where(*crud_post.get_public_post_conditions())
        .where(Post.content_markdown.ilike("%[hide]%"))
        .where(and_(*token_filters))
    ).all()
    safe_ids: List[int] = []
    for post_id, content_markdown in rows:
        public_markdown = strip_hide_blocks(content_markdown or "").lower()
        if all(token in public_markdown for token in normalized_tokens):
            safe_ids.append(int(post_id))
    return safe_ids


@router.get("/search", response_class=HTMLResponse)
def search_page(
    request: Request, 
    q: Optional[str] = Query(None, description="搜索关键词"),
    category: Optional[str] = Query(None, description="分类筛选"),
    tag: Optional[str] = Query(None, description="标签筛选"),
    format: Optional[str] = Query(None, description="格式筛选"),
    sort: Optional[str] = Query("relevance", description="排序方式"),
    page: int = Query(1, description="页码"),
    append: int = Query(0, description="是否为无限滚动追加片段"),
    per_page: Optional[int] = Query(None, description="每页数量"),
    db: Session = Depends(get_db)
):
    """
    搜索页面
    
    支持全站搜索功能，包括文章、分类、标签等内容的搜索
    """
    q = _clamp_search_query(q)
    # 获取搜索结果数量配置
    if per_page is None:
        search_results_limit_setting = crud_setting.get_setting(db, key="search_results_limit")
        raw_per_page = search_results_limit_setting.value.get("value") if search_results_limit_setting and search_results_limit_setting.value else 15
    else:
        raw_per_page = per_page
    page, per_page = _clamp_search_pagination(page, raw_per_page, default_per_page=15)

    list_navigation_mode_setting = crud_setting.get_setting(db, key="list_navigation_mode")
    list_navigation_mode = _normalize_list_navigation_mode(
        list_navigation_mode_setting.value.get("value") if list_navigation_mode_setting and list_navigation_mode_setting.value else "pagination"
    )
    results = []
    total_count = 0
    search_info = {
        "query": q or "",
        "category": category,
        "tag": tag,
        "format": format,
        "sort": sort,
        "page": page,
        "per_page": per_page,
        "total_count": 0,
        "total_pages": 0,
        "list_navigation_mode": list_navigation_mode,
        "rate_limited": False,
    }
    
    if q:
        if not _SEARCH_RATE_LIMITER.allow(get_client_ip(request)):
            search_info["rate_limited"] = True
        else:
            # 执行搜索
            search_result = perform_search(
                db, q, category, tag, format, sort, page, per_page
            )
            results = search_result["results"]
            total_count = search_result["total_count"]
            search_info["total_count"] = total_count
            search_info["total_pages"] = (total_count + per_page - 1) // per_page
    
    # 获取筛选选项
    categories = crud_category.get_categories(db)
    tags = crud_tag.get_tags(db)
    formats = [
        fmt for fmt in crud_format.get_formats(db)
        if (fmt.slug or "").strip().lower() in INTENT_SLUGS
    ]
    # 准备设置上下文 (包含主页个性化设置，供 base.html 使用)
    homepage_settings = crud_setting.get_settings_by_keys(db, HOMEPAGE_SETTING_KEYS)
    # 该方法已返回 {key: value} 的映射，因此直接与 request.state 的默认值合并
    settings_dict = {
        key: homepage_settings.get(key, getattr(request.state, key, ""))
        for key in HOMEPAGE_SETTING_KEYS
    }
    
    context = {
        "request": request,
        "results": results,
        "search_info": search_info,
        "categories": categories,
        "tags": tags,
        "formats": formats,
        "settings": settings_dict,
        "list_navigation_mode": list_navigation_mode,
        **build_base_template_context(request),
    }

    if request.headers.get("HX-Request") == "true" and int(append or 0) == 1 and list_navigation_mode == "infinite_scroll":
        return templates.TemplateResponse(request, "fragments/search_results_append.html", context)
    if request.headers.get("HX-Request") == "true":
        return templates.TemplateResponse(request, "components/search_results_panel.html", context)
    return templates.TemplateResponse(request, "search_results.html", context)

@router.get("/api/v1/search")
@router.get("/api/search")
def search_api(
    request: Request,
    q: str = Query(..., description="搜索关键词"),
    category: Optional[str] = Query(None, description="分类筛选"),
    tag: Optional[str] = Query(None, description="标签筛选"),
    format: Optional[str] = Query(None, description="格式筛选"),
    sort: Optional[str] = Query("relevance", description="排序方式"),
    page: int = Query(1, description="页码"),
    per_page: Optional[int] = Query(None, description="每页数量"),
    db: Session = Depends(get_db)
):
    """
    搜索API接口
    
    返回JSON格式的搜索结果，用于AJAX搜索
    """
    q = _clamp_search_query(q)
    # 获取搜索结果数量配置
    if per_page is None:
        search_results_limit_setting = crud_setting.get_setting(db, key="search_results_limit")
        raw_per_page = search_results_limit_setting.value.get("value") if search_results_limit_setting and search_results_limit_setting.value else 15
    else:
        raw_per_page = per_page
    page, per_page = _clamp_search_pagination(page, raw_per_page, default_per_page=15)
    if not q:
        return JSONResponse({
            "results": [],
            "total_count": 0,
            "total_pages": 0,
            "query": "",
            "message": "请输入搜索关键词"
        })
    if not _SEARCH_RATE_LIMITER.allow(get_client_ip(request)):
        return JSONResponse(
            {
                "results": [],
                "total_count": 0,
                "total_pages": 0,
                "query": q,
                "message": "搜索过于频繁，请稍后再试",
            },
            status_code=429,
            headers={"Retry-After": "60"},
        )
    
    search_result = perform_search(
        db, q, category, tag, format, sort, page, per_page
    )
    
    # 转换结果为API格式
    api_results = []
    for post in search_result["results"]:
        format_slugs = [fmt.slug for fmt in post.formats if getattr(fmt, "slug", None)] if post.formats else []
        primary_intent = choose_primary_intent_slug(format_slugs)
        api_results.append({
            "id": post.id,
            "title": post.title,
            "slug": post.slug,
            "excerpt": post.excerpt,
            "published_at": utc_iso(post.published_at),
            "featured_image_url": post.featured_image_url,
            "url": f"/{to_public_post_segment(primary_intent)}/{post.slug}",
            "categories": [{"name": cat.name, "slug": cat.slug} for cat in post.categories],
            "tags": [{"name": tag.name, "slug": tag.slug} for tag in post.tags],
            "formats": [{"name": fmt.name, "slug": fmt.slug} for fmt in post.formats]
        })
    
    return JSONResponse({
        "results": api_results,
        "total_count": search_result["total_count"],
        "total_pages": (search_result["total_count"] + per_page - 1) // per_page,
        "query": q,
        "page": page,
        "per_page": per_page
    })

@router.get("/api/v1/search/suggestions")
@router.get("/api/search/suggestions")
def search_suggestions(
    request: Request,
    q: str = Query(..., description="搜索关键词"),
    limit: int = Query(5, description="建议数量"),
    db: Session = Depends(get_db)
):
    """
    搜索建议API
    
    提供搜索关键词的自动完成建议
    """
    q = _clamp_search_query(q)
    try:
        limit = max(1, min(10, int(limit or 5)))
    except (TypeError, ValueError):
        limit = 5
    if len(q) < 2:
        return JSONResponse({"suggestions": []})
    if not _SEARCH_SUGGESTION_RATE_LIMITER.allow(get_client_ip(request)):
        return JSONResponse({"suggestions": []}, status_code=429, headers={"Retry-After": "60"})

    like_pattern = f"%{_escape_like(q)}%"
    suggestions = []
    
    # 搜索匹配的文章标题（预加载格式，避免循环内逐条查询）
    posts = db.query(Post).options(joinedload(Post.formats)).filter(
        *crud_post.get_public_post_conditions(),
        Post.title.ilike(like_pattern, escape="\\"),
    ).limit(limit).all()
    
    for post in posts:
        format_slugs = [fmt.slug for fmt in post.formats if getattr(fmt, "slug", None)] if post.formats else []
        primary_intent = choose_primary_intent_slug(format_slugs)
        suggestions.append({
            "type": "post",
            "title": post.title,
            "url": f"/{to_public_post_segment(primary_intent)}/{post.slug}"
        })
    
    # 搜索匹配的分类
    if len(suggestions) < limit:
        categories = db.query(Category).filter(
            Category.name.ilike(like_pattern, escape="\\")
        ).limit(limit - len(suggestions)).all()
        
        for category in categories:
            suggestions.append({
                "type": "category",
                "title": f"分类: {category.name}",
                "url": f"/archives/by-category/{category.slug}"
            })
    
    # 搜索匹配的标签
    if len(suggestions) < limit:
        tags = db.query(Tag).filter(
            Tag.name.ilike(like_pattern, escape="\\")
        ).limit(limit - len(suggestions)).all()
        
        for tag in tags:
            suggestions.append({
                "type": "tag",
                "title": f"标签: {tag.name}",
                "url": f"/archives/by-tag/{tag.slug}"
            })
    
    return JSONResponse({"suggestions": suggestions})

def perform_search(
    db: Session,
    query: str,
    category_slug: Optional[str] = None,
    tag_slug: Optional[str] = None,
    format_slug: Optional[str] = None,
    sort: str = "relevance",
    page: int = 1,
    per_page: int = 10
) -> Dict[str, Any]:
    """
    执行搜索操作
    
    Args:
        db: 数据库会话
        query: 搜索关键词
        category_slug: 分类筛选
        tag_slug: 标签筛选
        format_slug: 格式筛选
        sort: 排序方式
        page: 页码
        per_page: 每页数量
    
    Returns:
        包含搜索结果和统计信息的字典
    """
    # 构建基础查询
    query = _clamp_search_query(query)
    page, per_page = _clamp_search_pagination(page, per_page, default_per_page=10)
    base_query = db.query(Post).filter(*crud_post.get_public_post_conditions())
    
    # 多关键词分词（支持空格与中文连续字符），示例："python 入门 教程" 或 "中文分词测试"
    tokens: List[str] = re.findall(r"[\u4e00-\u9fff]+|[A-Za-z0-9]+", query)
    # 去重但保持顺序
    seen = set()
    tokens = [t for t in tokens if not (t in seen or seen.add(t))]
    # 若分词为空，则退回整体查询
    if not tokens:
        tokens = [query]
    
    # 正文匹配只允许命中公开部分：含 [hide] 块的文章需先在 Python 侧确认公开正文命中
    hidden_block_safe_ids = _resolve_hidden_block_safe_post_ids(db, tokens)
    content_visibility_condition = or_(
        Post.content_markdown.is_(None),
        ~Post.content_markdown.ilike("%[hide]%"),
    )
    if hidden_block_safe_ids:
        content_visibility_condition = or_(
            content_visibility_condition,
            Post.id.in_(hidden_block_safe_ids),
        )

    # 组合搜索条件：要求每个token在任意字段匹配（AND语义），字段包括：标题、摘要、公开正文
    token_conditions = []
    for tok in tokens:
        like = f"%{tok}%"
        content_match_condition = and_(
            content_visibility_condition,
            or_(Post.content_html.ilike(like), Post.content_markdown.ilike(like)),
        )
        token_conditions.append(
            or_(
                Post.title.ilike(like),
                Post.excerpt.ilike(like),
                content_match_condition,
            )
        )
    base_query = base_query.filter(and_(*token_conditions))
    
    # 分类筛选
    if category_slug:
        category = crud_category.get_category_by_slug(db, slug=category_slug)
        if category:
            base_query = base_query.filter(Post.categories.contains(category))
    
    # 标签筛选
    if tag_slug:
        tag = crud_tag.get_tag_by_slug(db, slug=tag_slug)
        if tag:
            base_query = base_query.filter(Post.tags.contains(tag))
    
    # 格式筛选
    if format_slug:
        normalized_format_slug = normalize_public_intent_slug(format_slug)
        format_obj = crud_format.get_format_by_slug(db, slug=normalized_format_slug) if normalized_format_slug else None
        if format_obj:
            base_query = base_query.filter(Post.formats.contains(format_obj))
    
    # 排序（补 id 作为稳定 tiebreaker，避免同时间内容分页重复或漏项）
    if sort == "date":
        base_query = base_query.order_by(desc(Post.published_at), desc(Post.id))
    elif sort == "title":
        base_query = base_query.order_by(Post.title, desc(Post.id))
    else:  # relevance 加权：标题 > 摘要 > 正文
        score_expr = None
        TITLE_W, EXCERPT_W, CONTENT_W = 3, 2, 1
        for tok in tokens:
            like = f"%{tok}%"
            part = (
                case((Post.title.ilike(like), TITLE_W), else_=0) +
                case((Post.excerpt.ilike(like), EXCERPT_W), else_=0) +
                case((and_(content_visibility_condition, Post.content_html.ilike(like)), CONTENT_W), else_=0) +
                case((and_(content_visibility_condition, Post.content_markdown.ilike(like)), CONTENT_W), else_=0)
            )
            score_expr = part if score_expr is None else (score_expr + part)
        # 降序按分数、其次按发布时间与 id
        base_query = base_query.order_by(desc(score_expr), desc(Post.published_at), desc(Post.id))
    
    # 计算总数
    total_count = base_query.count()
    
    # 分页
    offset = (page - 1) * per_page
    results = base_query.offset(offset).limit(per_page).all()
    # 搜索结果卡片与首页/归档一致，需要补齐阅读量、评论数等展示指标
    crud_post.attach_post_views_metrics(db, results)
    
    return {
        "results": results,
        "total_count": total_count,
        "query": query,
        "page": page,
        "per_page": per_page
    }

