/**
 * 多格式内容交互系统
 * 处理微博、相册、视频、诗词歌赋等多重身份内容的前端交互功能
 * Version 2.0 - 增强版
 */

// 灯箱样式：普通图片整体缩放进视口，竖长图（长截图）按宽度铺满并在弹层内纵向滚动。
// 集中注入一次，避免把尺寸规则散成大量内联样式。
const LIGHTBOX_STYLE_ID = 'rewrz-lightbox-style';
const LIGHTBOX_STYLE_TEXT = [
    '[data-lightbox-modal] .rwlb-stage{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;width:100%;max-width:72rem;max-height:100%;pointer-events:none;}',
    '[data-lightbox-modal] .rwlb-scroll{display:flex;justify-content:center;width:100%;max-height:84vh;overflow:hidden;border-radius:.75rem;}',
    '[data-lightbox-modal] .rwlb-scroll.is-scroll{display:block;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;}',
    '[data-lightbox-modal] .rwlb-image{display:block;max-width:100%;max-height:84vh;width:auto;height:auto;margin:0 auto;border-radius:.75rem;pointer-events:auto;}',
    '[data-lightbox-modal] .rwlb-scroll.is-scroll .rwlb-image{width:min(100%,var(--rwlb-natural-width,100%));max-height:none;border-radius:0;}',
    '[data-lightbox-modal] .rwlb-caption{margin-top:.75rem;text-align:center;font-size:.875rem;line-height:1.6;color:rgba(255,255,255,.84);}',
    '[data-lightbox-modal] .rwlb-counter{margin-top:.25rem;text-align:center;font-size:.75rem;color:rgba(255,255,255,.62);}',
].join('');

function ensureLightboxStyles() {
    if (document.getElementById(LIGHTBOX_STYLE_ID)) return;
    const styleEl = document.createElement('style');
    styleEl.id = LIGHTBOX_STYLE_ID;
    styleEl.textContent = LIGHTBOX_STYLE_TEXT;
    document.head.appendChild(styleEl);
}

class MultiFormatInteractions {
    constructor() {
        this.reactionSummaryCache = new Map();
        this.reactionSummaryPending = new Map();
        this.reactionWidgetsBound = new WeakSet();
        this.openReactionMenus = new Map();
        this.speechSynthesis = window.speechSynthesis || null;
        this.speaking = false;
        this.repositionReactionMenus = this.repositionReactionMenus.bind(this);
        this.init();
    }

    init() {
        this.runInitStep('微博内容', () => this.initMicroPosts());
        this.runInitStep('微博归档动作', () => this.initMicroArchiveActions());
        this.runInitStep('相册布局', () => this.initPhotoAlbums());
        this.runInitStep('视频播放器', () => this.initVideoPlayers());
        this.runInitStep('音频播放器', () => this.initAudioPlayers());
        this.runInitStep('媒体播放器', () => this.initMediaPlayers());
        this.runInitStep('懒加载', () => this.initLazyLoading());
        this.runInitStep('无限滚动', () => this.initInfiniteScroll());
        this.runInitStep('图片画廊', () => this.initImageGallery());
        this.runInitStep('响应式网格', () => this.initResponsiveGrid());
        this.runInitStep('图片网格收口', () => this.adjustImageGrid());
        this.runInitStep('互动系统', () => this.initReactionSystem());
        this.runInitStep('诗词功能', () => this.initPoetryFeatures());
        this.runInitStep('画廊增强', () => this.initGalleryFeatures());
        this.runInitStep('视频增强', () => this.initVideoFeatures());
        this.runInitStep('单图长图标记', () => this.initSingleImageLongHints());
        this.runInitStep('灯箱', () => this.initLightboxFromDataset());
        this.runInitStep('微博详情动作', () => this.initMicroDetailActions());
        this.runInitStep('诗词自动滚动', () => this.initPoetryAutoScroll());
        this.runInitStep('视频影院模式', () => this.initVideoTheaterMode());
        this.runInitStep('阅读进度', () => this.initReadingProgress());
        this.runInitStep('悬浮目录', () => this.initFloatingTocPanels());
        this.runInitStep('目录高亮', () => this.initTocHighlight());
        this.runInitStep('键盘导航', () => this.initKeyboardNavigation());
        this.runInitStep('HTMX 钩子', () => this.bindGlobalHtmxHooks());
        this.runInitStep('表态菜单收口', () => this.bindReactionMenuDismiss());
        window.addEventListener('resize', () => this.adjustImageGrid(), { passive: true });
    }

    runInitStep(stepName, handler) {
        try {
            handler();
        } catch (error) {
            console.error(`初始化${stepName}失败:`, error);
        }
    }

    /**
     * 初始化微博功能
     */
    initMicroPosts() {
        // 仅处理显式标记为可折叠的微博内容，避免破坏详情页正文HTML结构
        document.querySelectorAll('.micro-content[data-micro-collapsible="true"]').forEach((content) => {
            const fullText = (content.textContent || '').trim();
            const maxChars = Number(content.dataset.maxChars || '180');
            if (!fullText || fullText.length <= maxChars) return;
            if (content.dataset.microBound === '1') return;

            content.dataset.microBound = '1';
            content.classList.add('micro-collapsible', 'is-collapsed');

            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'micro-expand-btn mt-2 text-xs font-semibold text-blue-600 hover:text-blue-700';
            toggle.textContent = '展开';

            toggle.addEventListener('click', () => {
                const collapsed = content.classList.toggle('is-collapsed');
                toggle.textContent = collapsed ? '展开' : '收起';
            });

            content.insertAdjacentElement('afterend', toggle);
        });
    }

    bindGlobalHtmxHooks() {
        if (document.body.dataset.multiFormatHtmxBound === '1') return;
        document.body.dataset.multiFormatHtmxBound = '1';

        document.body.addEventListener('htmx:afterSwap', (event) => {
            const rawTarget = (event && event.detail && event.detail.target) ? event.detail.target : null;
            const scope = rawTarget && rawTarget.isConnected ? rawTarget : document;
            this.mergeMicroTimelineDays(scope);
            this.initMicroArchiveActions(scope);
            this.initReactionWidgets(scope);
            this.initLightboxFromDataset(scope);
            this.initFloatingTocPanels(scope);
        });
    }

    bindReactionMenuDismiss() {
        if (document.body.dataset.reactionMenuDismissBound === '1') return;
        document.body.dataset.reactionMenuDismissBound = '1';

        document.addEventListener('click', (event) => {
            if (event.target && event.target.closest('[data-reaction-widget]')) return;
            this.closeAllReactionMenus();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                this.closeAllReactionMenus();
            }
        });

        window.addEventListener('resize', this.repositionReactionMenus, { passive: true });
        window.addEventListener('scroll', this.repositionReactionMenus, { passive: true, capture: true });
    }

    closeReactionMenu(menu) {
        if (!menu) return;
        menu.classList.add('hidden');
        menu.dataset.open = '0';
        menu.style.left = '';
        menu.style.top = '';
        menu.style.visibility = '';
        this.openReactionMenus.delete(menu);
    }

    closeAllReactionMenus(exceptMenu = null) {
        document.querySelectorAll('[data-reaction-menu]').forEach((menu) => {
            if (exceptMenu && menu === exceptMenu) return;
            this.closeReactionMenu(menu);
        });
    }

    positionReactionMenu(menu, toggle) {
        if (!menu || !toggle) return;
        const toggleRect = toggle.getBoundingClientRect();
        const margin = 10;
        const menuRect = menu.getBoundingClientRect();
        const menuWidth = Math.min(menuRect.width || 300, window.innerWidth - margin * 2);
        const menuHeight = menuRect.height || 92;

        let left = toggleRect.left + (toggleRect.width / 2) - (menuWidth / 2);
        left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));

        let top = toggleRect.top - menuHeight - 8;
        let placement = 'top';
        if (top < margin) {
            top = Math.min(window.innerHeight - menuHeight - margin, toggleRect.bottom + 8);
            placement = 'bottom';
        }

        menu.style.left = `${Math.round(left)}px`;
        menu.style.top = `${Math.round(top)}px`;
        menu.dataset.placement = placement;
    }

    openReactionMenu(menu, toggle) {
        if (!menu || !toggle) return;
        this.closeAllReactionMenus(menu);
        if (menu.parentElement !== document.body) {
            document.body.appendChild(menu);
        }
        menu.classList.remove('hidden');
        menu.dataset.open = '1';
        menu.style.visibility = 'hidden';
        this.positionReactionMenu(menu, toggle);
        menu.style.visibility = 'visible';
        this.openReactionMenus.set(menu, toggle);
    }

    toggleReactionMenu(menu, toggle) {
        if (!menu || !toggle) return;
        const isHidden = menu.classList.contains('hidden');
        if (!isHidden) {
            this.closeReactionMenu(menu);
            return;
        }
        this.openReactionMenu(menu, toggle);
    }

    repositionReactionMenus() {
        if (!this.openReactionMenus.size) return;
        this.openReactionMenus.forEach((toggle, menu) => {
            if (!document.body.contains(menu) || !document.body.contains(toggle) || menu.classList.contains('hidden')) {
                this.openReactionMenus.delete(menu);
                return;
            }
            this.positionReactionMenu(menu, toggle);
        });
    }

    initMicroArchiveActions(root = document) {
        const scope = root && root.querySelectorAll ? root : document;

        scope.querySelectorAll('[data-micro-comments-toggle]').forEach((toggle) => {
            if (toggle.dataset.bound === '1') return;
            toggle.dataset.bound = '1';

            toggle.addEventListener('click', async () => {
                const selector = toggle.dataset.target || '';
                if (!selector) return;
                const panel = document.querySelector(selector);
                if (!panel) return;

                const isOpen = !panel.classList.contains('hidden');
                if (isOpen) {
                    panel.classList.add('hidden');
                    toggle.classList.remove('text-sky-600', 'dark:text-sky-300');
                    return;
                }

                panel.classList.remove('hidden');
                toggle.classList.add('text-sky-600', 'dark:text-sky-300');

                if (panel.dataset.loaded === '1') {
                    this.initReactionWidgets(panel);
                    return;
                }

                panel.innerHTML = `
                    <div class="mt-3 flex justify-center">
                        <span class="inline-flex items-center rounded-full border border-sky-200 bg-white px-3 py-1 text-xs text-sky-700 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-300">
                            <i class="fas fa-spinner fa-spin mr-2"></i>加载评论中...
                        </span>
                    </div>
                `;

                const url = toggle.dataset.url;
                if (!url) return;

                try {
                    const response = await fetch(url, {
                        credentials: 'same-origin',
                        headers: { 'HX-Request': 'true' },
                    });
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const html = await response.text();
                    panel.innerHTML = html;
                    panel.dataset.loaded = '1';
                    if (window.htmx && typeof window.htmx.process === 'function') {
                        window.htmx.process(panel);
                    }
                    this.initReactionWidgets(panel);
                    this.initInlineCommentForms(panel);
                } catch (error) {
                    panel.innerHTML = `
                        <div class="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-900/20 dark:text-rose-300">
                            加载评论失败，请稍后重试。
                        </div>
                    `;
                    console.error('加载微博评论失败:', error);
                }
            });
        });

        scope.querySelectorAll('[data-micro-share-btn]').forEach((btn) => {
            if (btn.dataset.bound === '1') return;
            btn.dataset.bound = '1';
            btn.addEventListener('click', async () => {
                const rawUrl = btn.dataset.shareUrl || window.location.pathname;
                const shareUrl = rawUrl.startsWith('http')
                    ? rawUrl
                    : new URL(rawUrl, window.location.origin).toString();

                // 直接复制链接，由社交平台读取页面 Open Graph 元数据自动生成分享卡片
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(shareUrl);
                        this.showToast('链接已复制，粘贴到社交平台即可自动解析', 'success', 1600);
                        return;
                    }
                } catch (_) {
                    // ignore and fallback
                }

                const input = document.createElement('input');
                input.value = shareUrl;
                document.body.appendChild(input);
                input.select();
                const copied = document.execCommand('copy');
                input.remove();
                if (copied) {
                    this.showToast('链接已复制，粘贴到社交平台即可自动解析', 'success', 1600);
                    return;
                }
                this.showToast('当前浏览器不支持复制，请手动复制地址栏链接', 'info', 1600);
            });
        });
    }

    /**
     * 初始化相册功能
     */
    initPhotoAlbums() {
        // 相册网格布局
        document.querySelectorAll('.photo-album-grid').forEach(grid => {
            const photos = grid.querySelectorAll('.photo-item');
            const photoCount = photos.length;
            
            // 根据照片数量调整网格布局
            if (photoCount === 1) {
                grid.classList.add('single-photo');
            } else if (photoCount === 2) {
                grid.classList.add('two-photos');
            } else if (photoCount === 3) {
                grid.classList.add('three-photos');
            } else if (photoCount === 4) {
                grid.classList.add('four-photos');
            } else {
                grid.classList.add('many-photos');
            }
        });
    }

    /**
     * 初始化视频播放器
     */
    initVideoPlayers() {
        // 视频播放控制
        document.querySelectorAll('.video-player').forEach(player => {
            const video = player.querySelector('video');
            const playBtn = player.querySelector('.play-btn');
            const pauseBtn = player.querySelector('.pause-btn');
            
            if (video && playBtn) {
                playBtn.addEventListener('click', () => {
                    video.play();
                    playBtn.classList.add('hidden');
                    if (pauseBtn) pauseBtn.classList.remove('hidden');
                });
            }
            
            if (video && pauseBtn) {
                pauseBtn.addEventListener('click', () => {
                    video.pause();
                    pauseBtn.classList.add('hidden');
                    if (playBtn) playBtn.classList.remove('hidden');
                });
            }
        });
    }

    /**
     * 初始化音频播放器
     */
    initAudioPlayers() {
        // 音频播放控制
        document.querySelectorAll('.audio-player').forEach(player => {
            const audio = player.querySelector('audio');
            const playBtn = player.querySelector('.play-btn');
            const pauseBtn = player.querySelector('.pause-btn');
            const progress = player.querySelector('.progress');
            
            if (audio && playBtn) {
                playBtn.addEventListener('click', () => {
                    audio.play();
                    playBtn.classList.add('hidden');
                    if (pauseBtn) pauseBtn.classList.remove('hidden');
                });
            }
            
            if (audio && pauseBtn) {
                pauseBtn.addEventListener('click', () => {
                    audio.pause();
                    pauseBtn.classList.add('hidden');
                    if (playBtn) playBtn.classList.remove('hidden');
                });
            }
            
            if (audio && progress) {
                audio.addEventListener('timeupdate', () => {
                    const percent = (audio.currentTime / audio.duration) * 100;
                    progress.style.width = `${percent}%`;
                });
            }
        });
    }

    /**
     * 初始化媒体播放器（通用）
     */
    initMediaPlayers() {
        // 媒体播放控制
        document.querySelectorAll('.media-player').forEach(player => {
            const media = player.querySelector('video, audio');
            const playBtn = player.querySelector('.play-btn');
            const pauseBtn = player.querySelector('.pause-btn');
            const volumeBtn = player.querySelector('.volume-btn');
            const muteBtn = player.querySelector('.mute-btn');
            
            if (media && playBtn) {
                playBtn.addEventListener('click', () => {
                    media.play();
                    playBtn.classList.add('hidden');
                    if (pauseBtn) pauseBtn.classList.remove('hidden');
                });
            }
            
            if (media && pauseBtn) {
                pauseBtn.addEventListener('click', () => {
                    media.pause();
                    pauseBtn.classList.add('hidden');
                    if (playBtn) playBtn.classList.remove('hidden');
                });
            }
            
            if (media && volumeBtn && muteBtn) {
                volumeBtn.addEventListener('click', () => {
                    media.muted = true;
                    volumeBtn.classList.add('hidden');
                    muteBtn.classList.remove('hidden');
                });
                
                muteBtn.addEventListener('click', () => {
                    media.muted = false;
                    muteBtn.classList.add('hidden');
                    volumeBtn.classList.remove('hidden');
                });
            }
        });
    }

    /**
     * 初始化懒加载
     */
    initLazyLoading() {
        // 图片懒加载
        const images = document.querySelectorAll('img[data-src]');
        const imageObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    img.src = img.dataset.src;
                    img.removeAttribute('data-src');
                    observer.unobserve(img);
                }
            });
        });
        
        images.forEach(img => {
            // 检查元素是否存在再观察
            if (img && typeof img.getBoundingClientRect === 'function') {
                imageObserver.observe(img);
            }
        });
    }

    /**
     * 合并无刷新追加时跨批次的重复日期分组。
     * 分页边界可能把同一天的动态拆到两批，追加后要避免出现两个相同日期节点。
     */
    mergeMicroTimelineDays(scope) {
        const root = scope && typeof scope.querySelector === 'function' ? scope : document;
        const panel = (root.closest && root.closest('#format-posts-panel'))
            || (root.id === 'format-posts-panel' ? root : null)
            || document.querySelector('#format-posts-panel')
            || document;
        const days = Array.from(panel.querySelectorAll('.micro-timeline-day'));
        days.forEach((day, index) => {
            if (index === 0 || !day.isConnected) return;
            if (!day.closest('[data-micro-append-batch]')) return;
            const prev = days[index - 1];
            if (!prev || !prev.isConnected) return;
            const text = (day.textContent || '').trim();
            if (text && text === (prev.textContent || '').trim()) {
                day.remove();
            }
        });
    }

    /**
     * 初始化无限滚动
     */
    initInfiniteScroll() {
        const getLoader = () => document.querySelector('[data-infinite-loader="1"]');
        const hasLoader = !!getLoader();
        if (!hasLoader) return;

        const hasHtmx = window.htmx && typeof window.htmx.process === 'function';

        const processHtmxLoader = () => {
            if (!hasHtmx) return;
            document.querySelectorAll('[data-infinite-loader="1"]').forEach((loader) => {
                if (!loader || loader.dataset.htmxProcessed === '1') return;
                loader.dataset.htmxProcessed = '1';
                window.htmx.process(loader);
            });
        };

        // 优先尝试激活 HTMX loader（某些场景下仅依赖自动扫描可能不触发）
        processHtmxLoader();

        // 当 HTMX 可用时，避免并发 fetch 回退与 HTMX 竞争同一个 loader，
        // 否则可能触发 htmx swapError（目标节点已被替换）。
        if (hasHtmx) {
            document.body.addEventListener('htmx:afterSwap', () => {
                processHtmxLoader();
            });
            return;
        }

        // 安全回退：仅在 HTMX 不可用时使用 fetch 兜底继续加载
        const fallbackLoad = async () => {
            const loader = getLoader();
            if (!loader || loader.dataset.loading === '1') return;
            const rect = loader.getBoundingClientRect();
            if (rect.top > window.innerHeight + 200) return;

            const url = loader.getAttribute('hx-get');
            if (!url) return;
            loader.dataset.loading = '1';
            try {
                const response = await fetch(url, {
                    headers: { 'HX-Request': 'true' },
                    credentials: 'same-origin',
                });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const html = await response.text();
                loader.outerHTML = html;
                this.mergeMicroTimelineDays(document);
                this.initMicroArchiveActions(document);
                this.initReactionWidgets(document);
                this.initLightboxFromDataset(document);
            } catch (error) {
                loader.dataset.loading = '0';
                console.error('加载更多内容失败:', error);
            }
        };

        const onScroll = () => { fallbackLoad(); };
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });
        fallbackLoad();
    }

    appendPosts(posts) {
        const container = document.querySelector('.masonry-grid, .timeline-container');
        if (!container) return;
        
        posts.forEach(post => {
            const postElement = this.createPostElement(post);
            container.appendChild(postElement);
        });
        
        // 重新初始化新添加的元素
        this.initMediaPlayers();
        this.initLazyLoading();
    }

    createPostElement(post) {
        // 这里应该根据post数据创建对应的HTML元素
        // 简化实现，实际应该根据post.format创建不同的卡片
        const div = document.createElement('div');
        div.className = 'modern-card article-card';
        div.innerHTML = `
            <div class="card-body">
                <h3 class="text-xl font-bold mb-2">${post.title}</h3>
                <p class="text-gray-600 mb-4">${post.excerpt || ''}</p>
                <a href="/${post.format_slug}/${post.slug}" class="text-blue-500 hover:text-blue-700">阅读更多</a>
            </div>
        `;
        return div;
    }

    /**
     * 初始化图片画廊
     */
    initImageGallery() {
        // 图片点击放大功能
        document.querySelectorAll('.gallery-image').forEach(img => {
            img.addEventListener('click', () => {
                // 创建模态框显示大图
                const modal = document.createElement('div');
                modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50';
                modal.innerHTML = `
                    <div class="relative">
                        <img src="${img.src}" class="max-w-full max-h-full" alt="放大图片">
                        <button class="absolute top-4 right-4 text-white text-2xl">&times;</button>
                    </div>
                `;
                
                modal.querySelector('button').addEventListener('click', () => {
                    modal.remove();
                });
                
                document.body.appendChild(modal);
            });
        });
    }

    /**
     * 初始化响应式网格
     */
    initResponsiveGrid() {
        // 响应式网格调整
        const adjustGrid = () => {
            const grids = document.querySelectorAll('.responsive-grid');
            grids.forEach(grid => {
                const containerWidth = grid.offsetWidth;
                let columns = 1;
                
                if (containerWidth > 1200) {
                    columns = 4;
                } else if (containerWidth > 900) {
                    columns = 3;
                } else if (containerWidth > 600) {
                    columns = 2;
                }
                
                grid.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
            });
        };
        
        // 初始调整
        adjustGrid();
        
        // 窗口大小改变时调整
        window.addEventListener('resize', adjustGrid);
    }

    /**
     * 响应式图片网格调整
     */
    adjustImageGrid() {
        const imageGrids = document.querySelectorAll('.image-grid');
        
        imageGrids.forEach(grid => {
            if (!grid) return;
            
            const imageCount = parseInt(grid.dataset.imageCount);
            const containerWidth = grid.offsetWidth;
            
            if (containerWidth < 400 && imageCount > 2) {
                grid.style.gridTemplateColumns = 'repeat(2, 1fr)';
            } else if (containerWidth < 300 && imageCount > 1) {
                grid.style.gridTemplateColumns = '1fr';
            }
        });
    }

    // ==================== 互动（点赞/表态） ====================
    initReactionSystem() {
        this.initReactionWidgets(document);
    }

    formatCompactCn(value) {
        const num = Number(value);
        if (!Number.isFinite(num)) return '0';
        const absNum = Math.abs(num);
        if (absNum < 10000) return `${Math.floor(absNum)}`;
        if (absNum < 100000000) return `${(absNum / 10000).toFixed(1).replace(/\.0$/, '')}万`;
        return `${(absNum / 100000000).toFixed(1).replace(/\.0$/, '')}亿`;
    }

    async requestJson(url, options = {}) {
        const response = await fetch(url, {
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {}),
            },
            ...options,
        });
        let payload = {};
        try {
            payload = await response.json();
        } catch (_) {
            payload = {};
        }
        if (!response.ok || !payload || payload.success === false) {
            const message = (payload && payload.detail) ? payload.detail : `请求失败 (${response.status})`;
            throw new Error(message);
        }
        return payload;
    }

    getReactionWidgetTarget(widget) {
        const targetType = (widget.dataset.targetType || '').trim().toLowerCase();
        const targetId = Number(widget.dataset.targetId || 0);
        if (!targetType || !Number.isFinite(targetId) || targetId <= 0) return null;
        return { targetType, targetId };
    }

    reactionSummaryText(summary) {
        const total = Number(summary && summary.total_reaction_count ? summary.total_reaction_count : 0);
        if (total <= 0) return '轻轻点一下，让作者知道你来过。';
        if (total < 5) return `已有 ${total} 人留下心意`;
        return `已有 ${total} 人留下心意 ✦`;
    }

    playReactionFeedback(el) {
        if (!el || typeof el.getBoundingClientRect !== 'function') return;
        const icon = el.querySelector('i, svg');
        if (icon) {
            icon.classList.remove('is-pop');
            // 强制重排，保证连续点击也能重新播放心跳动画
            void icon.offsetWidth;
            icon.classList.add('is-pop');
            window.setTimeout(() => icon.classList.remove('is-pop'), 480);
        }
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const burst = document.createElement('span');
        burst.className = 'micro-burst';
        burst.style.left = `${rect.left + rect.width / 2}px`;
        burst.style.top = `${rect.top + rect.height / 2}px`;
        for (let index = 0; index < 6; index += 1) {
            const particle = document.createElement('span');
            particle.className = 'micro-burst-particle';
            particle.style.setProperty('--burst-angle', `${index * 60}deg`);
            burst.appendChild(particle);
        }
        document.body.appendChild(burst);
        window.setTimeout(() => burst.remove(), 700);
    }

    renderReactionWidget(widget, summary) {
        if (!widget || !summary) return;
        widget.dataset.summary = JSON.stringify(summary);

        const likeBtn = widget.querySelector('[data-reaction-like-btn]');
        const likeCountNode = widget.querySelector('[data-like-count]');
        const likeIcon = widget.querySelector('[data-like-icon]');
        const viewerLiked = !!(summary.viewer && summary.viewer.liked);
        const likeCount = Number(summary.like_count || 0);
        if (likeCountNode) {
            likeCountNode.textContent = likeCount > 0 ? `+${this.formatCompactCn(likeCount)}` : '0';
            likeCountNode.dataset.count = String(likeCount);
        }
        if (likeBtn) {
            likeBtn.dataset.active = viewerLiked ? '1' : '0';
        }
        if (likeIcon) {
            likeIcon.classList.remove('fas', 'far');
            likeIcon.classList.add(viewerLiked ? 'fas' : 'far');
        }

        const reactionMap = summary.reactions || {};
        widget.querySelectorAll('[data-reaction-count]').forEach((node) => {
            const key = node.dataset.reactionCount;
            const value = Number(reactionMap[key] || 0);
            node.textContent = this.formatCompactCn(value);
            node.dataset.count = String(value);
        });

        const totalReactionCount = Number(summary.total_reaction_count || 0);
        widget.querySelectorAll('[data-reaction-total]').forEach((node) => {
            node.dataset.count = String(totalReactionCount);
            if (totalReactionCount > 0) {
                node.textContent = `+${this.formatCompactCn(totalReactionCount)}`;
                node.classList.remove('hidden');
            } else {
                node.textContent = '+0';
                node.classList.add('hidden');
            }
        });

        const viewerReaction = (summary.viewer && summary.viewer.reaction_type) ? summary.viewer.reaction_type : null;
        widget.querySelectorAll('[data-reaction-option]').forEach((btn) => {
            const selected = btn.dataset.reactionOption === viewerReaction;
            btn.dataset.active = selected ? '1' : '0';
        });

        const summaryNode = widget.querySelector('[data-reaction-summary]');
        if (summaryNode) {
            summaryNode.textContent = this.reactionSummaryText(summary);
        }
    }

    async _fetchReactionSummary(cacheKey, target) {
        const url = `/api/v1/reactions/summary?target_type=${encodeURIComponent(target.targetType)}&target_id=${encodeURIComponent(target.targetId)}`;
        try {
            const payload = await this.requestJson(url, { method: 'GET', headers: {} });
            const summary = payload && payload.summary;
            if (summary) this.reactionSummaryCache.set(cacheKey, summary);
            return summary || null;
        } catch (error) {
            console.error('加载互动数据失败:', error);
            return null;
        } finally {
            this.reactionSummaryPending.delete(cacheKey);
        }
    }

    async loadReactionWidgetSummary(widget, force = false) {
        const target = this.getReactionWidgetTarget(widget);
        if (!target) return;
        const cacheKey = `${target.targetType}:${target.targetId}`;
        if (!force && this.reactionSummaryCache.has(cacheKey)) {
            this.renderReactionWidget(widget, this.reactionSummaryCache.get(cacheKey));
            return;
        }
        // 服务端已预渲染摘要时直接使用，避免评论区首屏逐条请求
        if (!force && widget.dataset.summary) {
            try {
                const preset = JSON.parse(widget.dataset.summary);
                if (preset) {
                    this.reactionSummaryCache.set(cacheKey, preset);
                    this.renderReactionWidget(widget, preset);
                    return;
                }
            } catch (_) {
                // 摘要解析失败时回退到接口请求
            }
        }

        // 同一目标可能被多个 widget 或重复初始化同时请求，合并成一次网络调用，
        // 避免移动端首屏十几秒内打出几十次 /reactions/summary 被误判为高频访问。
        let pending = force ? null : this.reactionSummaryPending.get(cacheKey);
        if (!pending) {
            pending = this._fetchReactionSummary(cacheKey, target);
            if (!force) this.reactionSummaryPending.set(cacheKey, pending);
        }
        const summary = await pending;
        if (summary) this.renderReactionWidget(widget, summary);
    }

    initReactionWidgets(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        const widgets = scope.querySelectorAll('[data-reaction-widget]');
        if (!widgets.length) return;

        widgets.forEach((widget) => {
            if (!widget) return;
            if (this.reactionWidgetsBound.has(widget)) {
                // 事件已绑定，仍允许补齐一次摘要（保留首次请求失败后的重试能力）；
                // 同一目标的并发请求会被合并，重复初始化不会打爆接口
                this.loadReactionWidgetSummary(widget, false);
                return;
            }
            this.reactionWidgetsBound.add(widget);

            const menuToggle = widget.querySelector('[data-reaction-menu-toggle]');
            const menu = widget.querySelector('[data-reaction-menu]');
            if (menuToggle && menu) {
                menuToggle.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.toggleReactionMenu(menu, menuToggle);
                });
            }

            const likeBtn = widget.querySelector('[data-reaction-like-btn]');
            if (likeBtn) {
                likeBtn.addEventListener('click', async () => {
                    const target = this.getReactionWidgetTarget(widget);
                    if (!target) return;
                    if (likeBtn.dataset.pending === '1') return;
                    likeBtn.dataset.pending = '1';
                    likeBtn.disabled = true;
                    likeBtn.setAttribute('aria-busy', 'true');
                    try {
                        const payload = await this.requestJson('/api/v1/reactions/like', {
                            method: 'POST',
                            body: JSON.stringify({
                                target_type: target.targetType,
                                target_id: target.targetId,
                            }),
                        });
                        if (payload && payload.summary) {
                            const cacheKey = `${target.targetType}:${target.targetId}`;
                            this.reactionSummaryCache.set(cacheKey, payload.summary);
                            this.renderReactionWidget(widget, payload.summary);
                            if (payload.summary.viewer && payload.summary.viewer.liked) {
                                this.playReactionFeedback(likeBtn);
                            }
                        }
                    } catch (error) {
                        this.showToast(error.message || '点赞失败', 'error', 1300);
                    } finally {
                        likeBtn.dataset.pending = '0';
                        likeBtn.disabled = false;
                        likeBtn.removeAttribute('aria-busy');
                    }
                });
            }

            widget.querySelectorAll('[data-reaction-option]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const target = this.getReactionWidgetTarget(widget);
                    if (!target) return;
                    if (btn.dataset.pending === '1') return;
                    btn.dataset.pending = '1';
                    btn.disabled = true;
                    btn.setAttribute('aria-busy', 'true');
                    const reactionType = btn.dataset.reactionOption || null;
                    try {
                        const payload = await this.requestJson('/api/v1/reactions/react', {
                            method: 'POST',
                            body: JSON.stringify({
                                target_type: target.targetType,
                                target_id: target.targetId,
                                reaction_type: reactionType,
                            }),
                        });
                        if (payload && payload.summary) {
                            const cacheKey = `${target.targetType}:${target.targetId}`;
                            this.reactionSummaryCache.set(cacheKey, payload.summary);
                            this.renderReactionWidget(widget, payload.summary);
                            this.playReactionFeedback(btn);
                        }
                        if (menu) this.closeReactionMenu(menu);
                    } catch (error) {
                        this.showToast(error.message || '表态失败', 'error', 1300);
                    } finally {
                        btn.dataset.pending = '0';
                        btn.disabled = false;
                        btn.removeAttribute('aria-busy');
                    }
                });
            });

            this.loadReactionWidgetSummary(widget, false);
        });
    }

    readCommentIdentity() {
        try {
            const raw = window.localStorage.getItem('rewrz_comment_identity_v1');
            const parsed = raw ? JSON.parse(raw) : null;
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    saveCommentIdentity(identity) {
        try {
            window.localStorage.setItem('rewrz_comment_identity_v1', JSON.stringify(identity));
        } catch (_) {
            // 隐私模式下写入失败时静默忽略
        }
    }

    insertInlineCommentText(textarea, before, after = '', placeholder = '') {
        if (!textarea) return;
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const selected = textarea.value.slice(start, end) || placeholder;
        textarea.value = `${textarea.value.slice(0, start)}${before}${selected}${after}${textarea.value.slice(end)}`;
        const cursor = start + before.length + selected.length + after.length;
        textarea.focus();
        textarea.setSelectionRange(cursor, cursor);
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }

    initInlineCommentForms(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('[data-inline-comment-form]').forEach((form) => {
            if (form.dataset.inlineEnhanced === '1') return;
            form.dataset.inlineEnhanced = '1';

            const identity = this.readCommentIdentity();
            const nameInput = form.querySelector('input[name="author_name"]');
            const emailInput = form.querySelector('input[name="author_email"]');
            const urlInput = form.querySelector('input[name="author_url"]');
            if (nameInput && !nameInput.value && identity.name) nameInput.value = identity.name;
            if (emailInput && !emailInput.value && identity.email) emailInput.value = identity.email;
            if (urlInput && !urlInput.value && identity.url) urlInput.value = identity.url;

            const textarea = form.querySelector('textarea[name="content"]');
            const countNode = form.querySelector('[data-comment-count]');
            const updateCount = () => {
                if (!countNode || !textarea) return;
                countNode.textContent = `${(textarea.value || '').trim().length} 字`;
            };
            if (textarea) {
                textarea.addEventListener('input', updateCount);
                updateCount();
            }

            const markdownTemplates = {
                bold: ['**', '**', '加粗文字'],
                italic: ['*', '*', '斜体文字'],
                code: ['`', '`', '代码'],
                quote: ['> ', '', '引用内容'],
                link: ['[', '](https://example.com)', '链接文字'],
            };
            form.querySelectorAll('[data-md]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const config = markdownTemplates[btn.dataset.md];
                    if (!config) return;
                    this.insertInlineCommentText(textarea, config[0], config[1], config[2]);
                });
            });

            form.querySelectorAll('[data-kaomoji]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    this.insertInlineCommentText(textarea, btn.dataset.kaomoji || '');
                });
            });

            const captchaImage = form.querySelector('[data-captcha-image]');
            if (captchaImage) {
                captchaImage.addEventListener('click', () => {
                    if (captchaImage.dataset.src) {
                        captchaImage.src = `${captchaImage.dataset.src}?t=${Date.now()}`;
                    }
                });
            }

            form.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    if (typeof form.requestSubmit === 'function') {
                        form.requestSubmit();
                    }
                }
            });
        });
    }

    persistInlineCommentIdentity(form) {
        if (!form) return;
        const nameInput = form.querySelector('input[name="author_name"]');
        const emailInput = form.querySelector('input[name="author_email"]');
        if (!nameInput || !emailInput) return;
        const name = (nameInput.value || '').trim();
        const email = (emailInput.value || '').trim();
        if (!name || !email) return;
        const urlInput = form.querySelector('input[name="author_url"]');
        this.saveCommentIdentity({
            name: name.slice(0, 80),
            email: email,
            url: urlInput ? (urlInput.value || '').trim() : '',
        });
    }

    resetInlineCommentForm(form) {
        if (!form) return;
        const content = form.querySelector('textarea[name="content"]');
        if (content) content.value = '';
        const countNode = form.querySelector('[data-comment-count]');
        if (countNode) countNode.textContent = '0 字';

        const captchaBlock = form.querySelector('[data-captcha-block]');
        if (captchaBlock) {
            captchaBlock.hidden = true;
            const input = captchaBlock.querySelector('input[name="captcha"]');
            if (input) input.value = '';
            const image = captchaBlock.querySelector('[data-captcha-image]');
            if (image) image.removeAttribute('src');
        }
    }

    revealInlineCommentCaptcha(form) {
        if (!form) return;
        const block = form.querySelector('[data-captcha-block]');
        if (!block) return;
        block.hidden = false;
        const image = block.querySelector('[data-captcha-image]');
        if (image && image.dataset.src && !image.getAttribute('src')) {
            image.src = `${image.dataset.src}?t=${Date.now()}`;
        }
        const input = block.querySelector('input[name="captcha"]');
        if (input) input.focus({ preventScroll: true });
        block.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    updateInlineCommentCount(postId, delta = 0) {
        if (!postId) return;
        const nodes = document.querySelectorAll(
            `[data-comment-count-for="${postId}"], [data-micro-inline-count="${postId}"]`
        );
        nodes.forEach((node) => {
            const current = parseInt(node.dataset.count || '0', 10) || 0;
            const next = Math.max(0, current + delta);
            node.dataset.count = String(next);
            node.textContent = this.formatCompactCn(next);
        });
    }

    showInlineCommentFeedback(form, message, level = 'info') {
        if (!form) return;
        const postId = form.dataset.postId;
        const feedback = document.querySelector(`[data-inline-comment-feedback="${postId}"]`);
        if (!feedback) return;

        const clsMap = {
            success: 'comments-party__feedback--success',
            warning: 'comments-party__feedback--warning',
            error: 'comments-party__feedback--error',
            info: 'comments-party__feedback--info',
        };
        const cls = clsMap[level] || clsMap.info;
        feedback.innerHTML = `<div class="comments-party__feedback-item ${cls}">${message}</div>`;
    }

    handleInlineCommentBeforeRequest(form) {
        if (!form) return;
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
            btn.disabled = true;
            btn.classList.add('is-pending');
        }
    }

    handleInlineCommentAfterRequest(event, form) {
        const btn = form ? form.querySelector('button[type="submit"]') : null;
        if (btn) {
            btn.disabled = false;
            btn.classList.remove('is-pending');
        }
        if (!event || !event.detail || !event.detail.xhr || !form) return;

        const xhr = event.detail.xhr;
        const text = typeof xhr.responseText === 'string' ? xhr.responseText : '';
        if (xhr.status < 200 || xhr.status >= 300) return;

        if (text.includes('id="comment-')) {
            const postId = form.dataset.postId;
            this.updateInlineCommentCount(postId, 1);
            const empty = document.getElementById(`micro-comments-empty-${postId}`);
            if (empty) empty.remove();
            this.showInlineCommentFeedback(form, '评论发布成功，感谢你的留言 ✨', 'success');
            this.persistInlineCommentIdentity(form);
            this.resetInlineCommentForm(form);
            const panel = document.getElementById(`micro-comments-panel-${postId}`);
            if (panel) this.initReactionWidgets(panel);
        } else if (text.includes('等待审核')) {
            this.showInlineCommentFeedback(form, '评论已提交，审核通过后就会出现在这里。', 'warning');
            this.persistInlineCommentIdentity(form);
            this.resetInlineCommentForm(form);
        } else if (text.includes('评论提交成功')) {
            this.showInlineCommentFeedback(form, '评论已提交成功。', 'success');
            this.persistInlineCommentIdentity(form);
            this.resetInlineCommentForm(form);
        } else {
            this.showInlineCommentFeedback(form, '操作已完成。', 'info');
        }
    }

    handleInlineCommentError(event, form) {
        const btn = form ? form.querySelector('button[type="submit"]') : null;
        if (btn) {
            btn.disabled = false;
            btn.classList.remove('is-pending');
        }
        const xhr = event && event.detail ? event.detail.xhr : null;
        if (xhr && typeof xhr.getResponseHeader === 'function' && xhr.getResponseHeader('X-RewrZ-Captcha-Required') === '1') {
            this.revealInlineCommentCaptcha(form);
        }
        let message = '评论提交失败，请稍后重试。';
        try {
            if (xhr && xhr.responseText) {
                const payload = JSON.parse(xhr.responseText);
                if (payload && payload.detail) message = String(payload.detail);
            }
        } catch (_) {
            // ignore
        }
        this.showInlineCommentFeedback(form, message, 'error');
    }

    // ==================== 诗词功能 ====================
    initPoetryFeatures() {
        this.initPoetryFontSelector();
        this.initPoetrySpeak();
    }

    initPoetryFontSelector() {
        const fontBtns = document.querySelectorAll('.font-btn');
        const contentEl = document.getElementById('poetry-lyrics-content');
        
        if (!contentEl) return;

        fontBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const font = btn.dataset.font;
                
                // 更新按钮状态
                fontBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                // 更新字体
                contentEl.dataset.font = font;
                contentEl.style.fontFamily = font === 'serif' ? '"Noto Serif SC", serif' :
                                              font === 'kai' ? '"KaiTi", "STKaiti", serif' : '';
            });
        });
    }

    initPoetrySpeak() {
        const speakBtn = document.getElementById('poetry-speak-btn');
        const contentEl = document.getElementById('poetry-lyrics-content');
        
        if (!speakBtn || !contentEl) return;

        const unsupportedMessage = '当前浏览器不支持语音朗诵';
        const resetButtonState = () => {
            this.speaking = false;
            speakBtn.innerHTML = '<i class="fas fa-volume-up mr-1"></i>朗诵';
            speakBtn.classList.remove('is-active');
            contentEl.classList.remove('is-speaking');
        };
        const markUnsupported = () => {
            resetButtonState();
            speakBtn.classList.add('is-disabled');
            speakBtn.setAttribute('aria-disabled', 'true');
            speakBtn.title = unsupportedMessage;
        };
        const clearUnsupported = () => {
            speakBtn.classList.remove('is-disabled');
            speakBtn.removeAttribute('aria-disabled');
            speakBtn.title = '朗诵';
        };
        const isSpeechSupported = () => {
            return typeof window !== 'undefined'
                && !!window.speechSynthesis
                && typeof window.speechSynthesis.speak === 'function'
                && typeof window.SpeechSynthesisUtterance === 'function';
        };
        const syncSupportState = () => {
            if (!isSpeechSupported()) {
                this.speechSynthesis = null;
                markUnsupported();
                return false;
            }
            this.speechSynthesis = window.speechSynthesis;
            clearUnsupported();
            return true;
        };

        syncSupportState();

        if (speakBtn.dataset.poetrySpeakBound === '1') {
            return;
        }
        speakBtn.dataset.poetrySpeakBound = '1';

        speakBtn.addEventListener('click', () => {
            if (!syncSupportState()) {
                this.showToast(unsupportedMessage, 'info', 1500);
                return;
            }

            if (this.speaking) {
                this.speechSynthesis.cancel();
                resetButtonState();
                return;
            }

            const text = contentEl.textContent.trim();
            if (!text) {
                this.showToast('未找到可朗诵的正文内容', 'info', 1400);
                return;
            }

            let utterance = null;
            let started = false;
            try {
                utterance = new SpeechSynthesisUtterance(text);
            } catch (_) {
                markUnsupported();
                this.showToast(unsupportedMessage, 'info', 1500);
                return;
            }
            utterance.lang = 'zh-CN';
            utterance.rate = 0.8;
            utterance.pitch = 1;

            utterance.onstart = () => {
                started = true;
                this.speaking = true;
                speakBtn.innerHTML = '<i class="fas fa-stop mr-1"></i>停止';
                speakBtn.classList.add('is-active');
                contentEl.classList.add('is-speaking');
            };

            utterance.onend = () => {
                resetButtonState();
            };

            utterance.onerror = () => {
                resetButtonState();
                const message = isSpeechSupported() ? '语音朗诵启动失败' : unsupportedMessage;
                this.showToast(message, isSpeechSupported() ? 'error' : 'info', 1500);
            };

            try {
                this.speechSynthesis.cancel();
                this.speechSynthesis.speak(utterance);
            } catch (_) {
                markUnsupported();
                this.showToast(unsupportedMessage, 'info', 1500);
                return;
            }

            window.setTimeout(() => {
                const runtimeSpeaking = !!(this.speechSynthesis && this.speechSynthesis.speaking);
                if (!started && !runtimeSpeaking) {
                    markUnsupported();
                    this.showToast(unsupportedMessage, 'info', 1500);
                }
            }, 1200);
        });
    }

    // ==================== 画廊功能 ====================
    initGalleryFeatures() {
        const fullscreenBtn = document.getElementById('gallery-fullscreen-btn');
        const slideshowBtn = document.getElementById('gallery-slideshow-btn');
        const gallery = document.getElementById('photo-gallery');

        if (fullscreenBtn && gallery) {
            fullscreenBtn.addEventListener('click', () => {
                if (document.fullscreenElement) {
                    document.exitFullscreen();
                } else {
                    gallery.requestFullscreen().catch(() => {});
                }
            });
        }

        if (slideshowBtn && gallery) {
            let slideshowInterval = null;
            
            slideshowBtn.addEventListener('click', () => {
                if (slideshowInterval) {
                    clearInterval(slideshowInterval);
                    slideshowInterval = null;
                    slideshowBtn.innerHTML = '<i class="fas fa-play mr-1"></i>幻灯片';
                    return;
                }

                slideshowBtn.innerHTML = '<i class="fas fa-pause mr-1"></i>暂停';
                const images = gallery.querySelectorAll('[data-lightbox-image]');
                let currentIndex = 0;

                const showNext = () => {
                    if (images.length === 0) return;
                    currentIndex = (currentIndex + 1) % images.length;
                    images[currentIndex].click();
                };

                showNext();
                slideshowInterval = setInterval(showNext, 4000);
            });
        }
    }

    // ==================== 视频功能 ====================
    initVideoFeatures() {
        const pipBtn = document.getElementById('video-pip-btn');
        
        if (pipBtn) {
            const pipSupported =
                'pictureInPictureEnabled' in document &&
                typeof document.pictureInPictureEnabled === 'boolean' &&
                'requestPictureInPicture' in HTMLVideoElement.prototype;

            if (!pipSupported) {
                pipBtn.classList.add('opacity-60', 'cursor-not-allowed');
                pipBtn.setAttribute('aria-disabled', 'true');
                pipBtn.title = '当前浏览器不支持画中画';
                return;
            }

            const setPipButtonState = (active) => {
                pipBtn.innerHTML = active
                    ? '<i class="fas fa-compress mr-1"></i>退出画中画'
                    : '<i class="fas fa-clone mr-1"></i>画中画';
            };

            setPipButtonState(false);

            pipBtn.addEventListener('click', async () => {
                const video = document.querySelector('video');
                if (!video) {
                    this.showToast('暂无视频内容');
                    return;
                }

                try {
                    if (document.pictureInPictureElement) {
                        await document.exitPictureInPicture();
                        setPipButtonState(false);
                    } else if (video.readyState >= 1) {
                        await video.requestPictureInPicture();
                        setPipButtonState(true);
                    } else {
                        this.showToast('视频尚未加载完成');
                    }
                } catch (error) {
                    this.showToast('画中画暂不可用');
                    console.error('画中画操作失败:', error);
                }
            });

            document.addEventListener('leavepictureinpicture', () => {
                setPipButtonState(false);
            });
        }
    }

    initSingleImageLongHints() {
        // 单图卡片按 X / 微博的处理方式区分「普通图」与「超长图」：
        // 普通图按原比例完整展示（不再强裁成 16:10），超长截图裁切预览并打「长图」标记，
        // 点击后仍进灯箱按宽度铺满、纵向滚动查看完整内容
        if (this.singleImageHintBound) return;
        this.singleImageHintBound = true;

        const markLongImage = (img) => {
            const naturalWidth = img.naturalWidth || 0;
            const naturalHeight = img.naturalHeight || 0;
            if (!naturalWidth || !naturalHeight) return;
            const host = img.closest('.micro-media-single');
            if (!host) return;
            // 记录原图宽度，供长图预览时限制「不放大超过原始像素」，避免窄长图被拉糊
            host.style.setProperty('--single-natural-width', `${naturalWidth}px`);
            // NSFW 卡片有自己的遮罩角标，不叠加长图标记
            if (img.closest('[data-content-rating="nsfw"]')) return;
            host.dataset.longImage = naturalHeight / naturalWidth >= 2.2 ? '1' : '0';
        };

        // load 事件不冒泡，用捕获阶段统一接管，懒加载与动态插入的图片也能覆盖
        document.addEventListener('load', (event) => {
            const target = event.target;
            if (!(target instanceof HTMLImageElement)) return;
            if (!target.matches('.micro-media-single img')) return;
            markLongImage(target);
        }, true);

        document.querySelectorAll('.micro-media-single img').forEach((img) => {
            if (img.complete && img.naturalWidth) {
                markLongImage(img);
            }
        });
    }

    initLightboxFromDataset(root = document) {
        const lightboxButtons = Array.from(document.querySelectorAll('[data-lightbox-image]'));
        if (!lightboxButtons.length) return;
        ensureLightboxStyles();

        // 先按组收集再按 position 排序压缩成连续数组：
        // 直接用 position 当下标会留下稀疏空洞，翻页走到空洞处就卡住，
        // 表现为「只能往一个方向翻，另一个方向点不动」。
        const collectedGroups = new Map();
        lightboxButtons.forEach((btn, order) => {
            const groupName = btn.dataset.lightboxGroup || `__single_${order}`;
            const rawPosition = Number(btn.dataset.lightboxPosition);
            if (!collectedGroups.has(groupName)) {
                collectedGroups.set(groupName, []);
            }
            collectedGroups.get(groupName).push({
                position: Number.isNaN(rawPosition) ? Number.MAX_SAFE_INTEGER : rawPosition,
                order,
                src: btn.dataset.lightboxImage || '',
                title: btn.dataset.lightboxTitle || '',
                btn,
            });
        });

        const lightboxGroups = new Map();
        collectedGroups.forEach((entries, groupName) => {
            entries.sort((a, b) => (a.position - b.position) || (a.order - b.order));
            const items = [];
            const indexByKey = new Map();
            entries.forEach((entry) => {
                // 同一 position 上的同一张图可能被模板重复挂两次（相册封面 + 「观影模式」入口），
                // 这类重复只保留一张，避免灯箱里出现连续两页完全相同的图
                const dedupeKey = `${entry.position}|${entry.src}`;
                let itemIndex = indexByKey.get(dedupeKey);
                if (itemIndex === undefined) {
                    itemIndex = items.length;
                    indexByKey.set(dedupeKey, itemIndex);
                    items.push({ src: entry.src, title: entry.title });
                }
                // 回写压缩后的连续下标，点击入口直接用它定位，不再依赖原始 position
                entry.btn.dataset.lightboxGroup = groupName;
                entry.btn.dataset.lightboxIndex = String(itemIndex);
            });
            lightboxGroups.set(groupName, items);
        });

        let activeLightbox = null;
        const closeLightbox = () => {
            if (!activeLightbox) return;
            const previouslyFocused = activeLightbox.previouslyFocused;
            activeLightbox.modal.remove();
            document.removeEventListener('keydown', activeLightbox.onKeydown);
            activeLightbox = null;
            document.body.classList.remove('overflow-hidden');
            // 关闭后把焦点还原到打开灯箱前的元素，避免键盘焦点丢失
            if (previouslyFocused && typeof previouslyFocused.focus === 'function' && previouslyFocused.isConnected) {
                previouslyFocused.focus({ preventScroll: true });
            }
        };

        // 依据图片真实比例决定呈现方式：
        // 普通图整体缩放进视口（不拉伸、不留固定黑框），竖长图按宽度铺满、弹层内纵向滚动
        const applyLightboxImageFit = (state) => {
            const image = state.imageEl;
            const scrollEl = state.scrollEl;
            if (!image || !scrollEl) return;
            scrollEl.classList.remove('is-scroll');
            scrollEl.style.removeProperty('--rwlb-natural-width');
            scrollEl.scrollTop = 0;
            const naturalWidth = image.naturalWidth || 0;
            const naturalHeight = image.naturalHeight || 0;
            if (!naturalWidth || !naturalHeight) return;
            if (naturalHeight / naturalWidth >= 2.2) {
                // 长图按原图像素宽度铺满，但不放大超过原始宽度：
                // 又窄又长的图（如 320×2400 的长截图）硬拉到容器宽度只会更糊
                scrollEl.style.setProperty('--rwlb-natural-width', `${naturalWidth}px`);
                scrollEl.classList.add('is-scroll');
            }
        };

        const renderLightboxState = (state) => {
            const groups = lightboxGroups.get(state.group) || [];
            const current = groups[state.index];
            if (!current || !current.src) return;

            // 切图先回到默认呈现，避免上一张的长图滚动模式带到下一张
            if (state.scrollEl) {
                state.scrollEl.classList.remove('is-scroll');
                state.scrollEl.scrollTop = 0;
            }
            state.pendingSrc = current.src;
            state.imageEl.src = current.src;
            state.imageEl.alt = current.title || '';
            state.titleEl.textContent = current.title || '';
            state.counterEl.textContent = `${state.index + 1} / ${groups.length}`;
            state.prevEl.style.visibility = groups.length > 1 ? 'visible' : 'hidden';
            state.nextEl.style.visibility = groups.length > 1 ? 'visible' : 'hidden';
            // 命中缓存时 load 不会再触发，这里补一次尺寸判定
            if (state.imageEl.complete) {
                applyLightboxImageFit(state);
            }
        };

        const openLightbox = (group, index) => {
            const groups = lightboxGroups.get(group) || [];
            if (!groups.length) return;
            const normalizedIndex = Math.max(0, Math.min(index, groups.length - 1));

            const modal = document.createElement('div');
            modal.dataset.lightboxModal = '1';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-label', '图片预览');
            modal.style.cssText = `
                position: fixed;
                inset: 0;
                z-index: 220;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 1rem;
                background: rgba(0, 0, 0, 0.9);
                overscroll-behavior: contain;
                touch-action: pan-y pinch-zoom;
            `;
            // 操作按钮统一 z-index: 3，图片容器 z-index: 1 且不接收指针事件：
            // 否则居中的图片容器会盖住左侧「上一张」按钮，点上去没反应。
            modal.innerHTML = `
                <button type="button" data-close-lightbox aria-label="关闭大图" style="position:absolute;z-index:3;top:1rem;right:1.5rem;border:none;background:transparent;color:#fff;font-size:2.25rem;line-height:1;cursor:pointer;">&times;</button>
                <button type="button" data-lightbox-prev aria-label="上一张" style="position:absolute;z-index:3;left:0.75rem;top:50%;transform:translateY(-50%);border:none;border-radius:0.75rem;background:rgba(0,0,0,0.45);color:#fff;font-size:1.875rem;padding:0.5rem 0.85rem;cursor:pointer;"><i class="fas fa-chevron-left"></i></button>
                <div class="rwlb-stage" data-lightbox-stage>
                    <div class="rwlb-scroll" data-lightbox-scroll>
                        <img class="rwlb-image" data-lightbox-img draggable="false" alt="" />
                    </div>
                    <div class="rwlb-caption" data-lightbox-title></div>
                    <div class="rwlb-counter" data-lightbox-counter></div>
                </div>
                <button type="button" data-lightbox-next aria-label="下一张" style="position:absolute;z-index:3;right:0.75rem;top:50%;transform:translateY(-50%);border:none;border-radius:0.75rem;background:rgba(0,0,0,0.45);color:#fff;font-size:1.875rem;padding:0.5rem 0.85rem;cursor:pointer;"><i class="fas fa-chevron-right"></i></button>
            `;
            document.body.appendChild(modal);
            document.body.classList.add('overflow-hidden');

            const state = {
                modal,
                group,
                index: normalizedIndex,
                imageEl: modal.querySelector('[data-lightbox-img]'),
                scrollEl: modal.querySelector('[data-lightbox-scroll]'),
                titleEl: modal.querySelector('[data-lightbox-title]'),
                counterEl: modal.querySelector('[data-lightbox-counter]'),
                prevEl: modal.querySelector('[data-lightbox-prev]'),
                nextEl: modal.querySelector('[data-lightbox-next]'),
                onKeydown: null,
                pendingSrc: '',
                previouslyFocused: document.activeElement,
            };
            state.imageEl.addEventListener('load', () => {
                // 只有当前这张图加载完成才判定尺寸，避免快速连点菜单时用到上一张的比例
                if (state.pendingSrc && state.imageEl.getAttribute('src') !== state.pendingSrc) return;
                applyLightboxImageFit(state);
            });

            const move = (step) => {
                const items = lightboxGroups.get(group) || [];
                if (items.length <= 1) return;
                state.index = (state.index + step + items.length) % items.length;
                renderLightboxState(state);
            };

            state.prevEl.addEventListener('click', () => move(-1));
            state.nextEl.addEventListener('click', () => move(1));
            modal.querySelector('[data-close-lightbox]').addEventListener('click', closeLightbox);
            modal.addEventListener('click', (event) => {
                if (event.target === modal) closeLightbox();
            });

            // 触屏左右滑动切换，和按钮/键盘保持同一套 move 逻辑
            let swipeStart = null;
            modal.addEventListener('touchstart', (event) => {
                const touch = event.touches && event.touches[0];
                swipeStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
            }, { passive: true });
            modal.addEventListener('touchend', (event) => {
                if (!swipeStart) return;
                const touch = event.changedTouches && event.changedTouches[0];
                const startX = swipeStart.x;
                const startY = swipeStart.y;
                swipeStart = null;
                if (!touch) return;
                const deltaX = touch.clientX - startX;
                const deltaY = touch.clientY - startY;
                // 只认明显的横向滑动，避免把纵向滚动或轻微误触当成翻页
                if (Math.abs(deltaX) < 40 || Math.abs(deltaX) < Math.abs(deltaY)) return;
                move(deltaX > 0 ? -1 : 1);
            }, { passive: true });

            state.onKeydown = (event) => {
                if (!activeLightbox) return;
                if (event.key === 'Escape') {
                    closeLightbox();
                } else if (event.key === 'ArrowLeft') {
                    move(-1);
                } else if (event.key === 'ArrowRight') {
                    move(1);
                } else if (event.key === 'Tab') {
                    // 焦点限制在灯箱内循环，避免 Tab 跑到被遮罩的正文里
                    const focusable = Array.from(
                        modal.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])')
                    ).filter((node) => !node.disabled && node.offsetParent !== null);
                    if (!focusable.length) return;
                    const first = focusable[0];
                    const last = focusable[focusable.length - 1];
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            };
            document.addEventListener('keydown', state.onKeydown);

            activeLightbox = state;
            renderLightboxState(state);
            const closeButton = modal.querySelector('[data-close-lightbox]');
            if (closeButton) closeButton.focus({ preventScroll: true });
        };

        const scope = root && root.querySelectorAll ? root : document;
        const scopedButtons = Array.from(scope.querySelectorAll('[data-lightbox-image]'));
        if (scope && scope.matches && scope.matches('[data-lightbox-image]')) {
            scopedButtons.unshift(scope);
        }

        scopedButtons.forEach((btn) => {
            if (btn.dataset.lightboxBound === '1') return;
            btn.dataset.lightboxBound = '1';
            // 绑定瞬间就把组名与下标固定下来，避免后续重建分组时读到的下标与闭包里的分组不一致
            const groupName = btn.dataset.lightboxGroup || '';
            const startIndex = Number(btn.dataset.lightboxIndex || '0');
            btn.addEventListener('click', (event) => {
                if (event && typeof event.preventDefault === 'function') {
                    event.preventDefault();
                }
                openLightbox(groupName, Number.isNaN(startIndex) ? 0 : startIndex);
            });
        });
    }

    initMicroDetailActions() {
        const microFocusBtn = document.getElementById('micro-focus-btn');
        const microArticle = document.getElementById('micro-article');
        if (microFocusBtn && microArticle) {
            const originalParent = microArticle.parentElement;
            const originalNextSibling = microArticle.nextSibling;
            let fallbackPlaceholder = null;
            let fallbackScrollTop = 0;
            const iconNode = microFocusBtn.querySelector('[data-immersive-icon]');
            const labelNode = microFocusBtn.querySelector('[data-immersive-label]');

            const renderImmersiveState = (active) => {
                microArticle.classList.toggle('is-immersive', active);
                document.body.classList.toggle('micro-immersive-open', active);
                microFocusBtn.classList.toggle('is-active', active);
                microFocusBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
                microFocusBtn.title = active ? '退出沉浸全屏阅读' : '进入沉浸全屏阅读';
                if (iconNode) {
                    iconNode.className = active ? 'fas fa-compress-alt mr-1' : 'fas fa-expand-alt mr-1';
                }
                if (labelNode) {
                    labelNode.textContent = active ? '退出沉浸' : '沉浸';
                }
            };

            const isArticleFullscreen = () => document.fullscreenElement === microArticle;
            const isFallbackImmersive = () => microArticle.classList.contains('is-immersive');

            const mountFallbackOverlay = () => {
                if (!originalParent || fallbackPlaceholder) {
                    return;
                }
                fallbackScrollTop = window.scrollY || window.pageYOffset || 0;
                fallbackPlaceholder = document.createComment('micro-article-immersive-placeholder');
                originalParent.insertBefore(fallbackPlaceholder, microArticle);
                document.body.appendChild(microArticle);
                window.scrollTo({ top: 0, behavior: 'auto' });
            };

            const restoreFallbackOverlay = () => {
                if (!originalParent || !fallbackPlaceholder) {
                    return;
                }
                if (originalNextSibling && originalNextSibling.parentNode === originalParent) {
                    originalParent.insertBefore(microArticle, originalNextSibling);
                } else {
                    originalParent.insertBefore(microArticle, fallbackPlaceholder);
                }
                fallbackPlaceholder.remove();
                fallbackPlaceholder = null;
                window.scrollTo({ top: fallbackScrollTop, behavior: 'auto' });
            };

            const enterImmersive = async () => {
                if (microArticle.requestFullscreen) {
                    try {
                        await microArticle.requestFullscreen();
                        return;
                    } catch (_) {
                        // fallback below
                    }
                }
                mountFallbackOverlay();
                renderImmersiveState(!microArticle.classList.contains('is-immersive'));
            };

            const exitImmersive = async () => {
                if (isArticleFullscreen() && document.exitFullscreen) {
                    try {
                        await document.exitFullscreen();
                        return;
                    } catch (_) {
                        // fallback below
                    }
                }
                renderImmersiveState(false);
                restoreFallbackOverlay();
            };

            microFocusBtn.addEventListener('click', async function() {
                if (isArticleFullscreen() || isFallbackImmersive()) {
                    await exitImmersive();
                    return;
                }
                await enterImmersive();
            });

            document.addEventListener('fullscreenchange', () => {
                const active = isArticleFullscreen();
                renderImmersiveState(active);
                if (!active) {
                    restoreFallbackOverlay();
                }
            });

            renderImmersiveState(false);
        }
    }

    initPoetryAutoScroll() {
        const poetryScrollToggle = document.getElementById('poetry-scroll-toggle');
        const poetryLyricsContent = document.getElementById('poetry-lyrics-content');
        if (!poetryScrollToggle || !poetryLyricsContent) return;

        let poetryTimer = null;
        const stopScroll = () => {
            poetryScrollToggle.dataset.running = '0';
            poetryScrollToggle.classList.remove('is-active');
            poetryScrollToggle.innerHTML = '<i class="fas fa-wave-square mr-1"></i>自动滚动';
            clearInterval(poetryTimer);
            poetryTimer = null;
        };

        poetryScrollToggle.addEventListener('click', function() {
            const running = this.dataset.running === '1';
            if (running) {
                stopScroll();
                return;
            }

            const maxScroll = poetryLyricsContent.scrollHeight - poetryLyricsContent.clientHeight;
            if (maxScroll <= 12) {
                poetryScrollToggle.classList.remove('is-active');
                window.multiFormatInteractions?.showToast?.('正文较短，无需自动滚动', 'info', 1400);
                return;
            }

            this.dataset.running = '1';
            this.classList.add('is-active');
            this.innerHTML = '<i class="fas fa-pause mr-1"></i>暂停滚动';
            poetryTimer = setInterval(() => {
                const maxScroll = poetryLyricsContent.scrollHeight - poetryLyricsContent.clientHeight;
                if (poetryLyricsContent.scrollTop >= maxScroll) {
                    poetryLyricsContent.scrollTop = 0;
                    return;
                }
                poetryLyricsContent.scrollTop += 1;
            }, 28);
        });

        window.addEventListener('pagehide', stopScroll, { once: true });
    }

    initVideoTheaterMode() {
        const videoTheaterToggle = document.getElementById('video-theater-toggle');
        const videoPostShell = document.getElementById('video-post-shell');
        if (!videoTheaterToggle || !videoPostShell) return;

        videoTheaterToggle.addEventListener('click', function() {
            const theater = this.dataset.theater === '1';
            if (theater) {
                this.dataset.theater = '0';
                this.innerHTML = '<i class="fas fa-film mr-1"></i>影院模式';
                document.body.classList.remove('bg-black');
                videoPostShell.classList.remove('ring-2', 'ring-indigo-500/50');
                return;
            }

            this.dataset.theater = '1';
            this.innerHTML = '<i class="fas fa-compress mr-1"></i>退出影院';
            document.body.classList.add('bg-black');
            videoPostShell.classList.add('ring-2', 'ring-indigo-500/50');
        });
    }

    initReadingProgress() {
        const detailPageMarkers = [
            '#micro-article',
            '.photo-album-article',
            '#video-post-shell',
            '#poetry-lyrics-content',
            'nav[aria-label="文章目录"]',
            '.prose.prose-lg',
        ];
        const isDetailPage = detailPageMarkers.some((selector) => document.querySelector(selector));
        if (!isDetailPage) return;

        if (document.getElementById('reading-progress-container')) return;

        const progressContainer = document.createElement('div');
        progressContainer.id = 'reading-progress-container';
        progressContainer.innerHTML = '<div id="reading-progress-bar"></div>';
        document.body.appendChild(progressContainer);

        let progressRafId = null;
        const updateReadingProgress = () => {
            const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
            const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
            const progress = Math.max(0, Math.min(100, (scrollTop / Math.max(scrollHeight, 1)) * 100));
            const progressBar = document.getElementById('reading-progress-bar');
            if (progressBar) {
                progressBar.style.transform = `scaleX(${progress / 100})`;
            }
        };

        const handleScroll = () => {
            if (progressRafId) {
                cancelAnimationFrame(progressRafId);
            }
            progressRafId = requestAnimationFrame(updateReadingProgress);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        window.addEventListener('resize', handleScroll, { passive: true });
        updateReadingProgress();
    }

    initFloatingTocPanels(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        const panels = scope.querySelectorAll('[data-floating-toc]');
        if (!panels.length) return;

        panels.forEach((panel, index) => {
            if (panel.dataset.floatingTocBound === '1') return;
            panel.dataset.floatingTocBound = '1';

            const toggle = panel.querySelector('[data-floating-toc-toggle]');
            if (!toggle) return;

            const tocTitle = panel.dataset.tocTitle || '目录';
            const storageKey = `rewrz_toc_collapsed_${window.location.pathname}_${index}`;

            const applyState = (collapsed) => {
                panel.classList.toggle('is-collapsed', collapsed);
                toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                toggle.setAttribute('aria-label', collapsed ? `展开${tocTitle}` : `收起${tocTitle}`);

                const icon = toggle.querySelector('i');
                if (icon) {
                    icon.classList.toggle('fa-angle-double-right', collapsed);
                    icon.classList.toggle('fa-angle-double-left', !collapsed);
                }

                const label = toggle.querySelector('span');
                if (label) {
                    label.textContent = collapsed ? '目录' : '收起目录';
                }
            };

            let collapsed = panel.classList.contains('is-collapsed');
            try {
                const saved = window.localStorage.getItem(storageKey);
                if (saved === '1') collapsed = true;
                if (saved === '0') collapsed = false;
            } catch (_) {
                // 隐私模式下 localStorage 可能不可用，忽略即可
            }
            applyState(collapsed);

            toggle.addEventListener('click', () => {
                const nextCollapsed = !panel.classList.contains('is-collapsed');
                applyState(nextCollapsed);
                try {
                    window.localStorage.setItem(storageKey, nextCollapsed ? '1' : '0');
                } catch (_) {
                    // localStorage 不可用时不阻塞交互
                }
            });
        });
    }

    initTocHighlight() {
        const tocLinks = document.querySelectorAll('[data-toc-link]');
        if (!tocLinks.length) return;

        if (this.tocHighlightAbortController) {
            this.tocHighlightAbortController.abort();
        }

        const tocLinkEntries = Array.from(tocLinks)
            .map((link) => ({
                id: link.dataset.tocLink,
                link,
                heading: document.getElementById(link.dataset.tocLink),
            }))
            .filter((entry) => entry.id && entry.heading);
        const headings = tocLinkEntries
            .map((entry) => entry.heading)
            .filter(Boolean);
        if (!headings.length) return;

        const linkMap = new Map();
        tocLinkEntries.forEach((entry) => {
            if (!linkMap.has(entry.id)) {
                linkMap.set(entry.id, []);
            }
            linkMap.get(entry.id).push(entry.link);
        });

        const activate = (id) => {
            tocLinks.forEach((link) => {
                const isActive = link.dataset.tocLink === id;
                link.classList.toggle('is-active', isActive);
                if (isActive) {
                    link.setAttribute('aria-current', 'true');
                } else {
                    link.removeAttribute('aria-current');
                }
            });
        };

        const resolveActiveId = () => {
            const activationOffset = window.innerWidth <= 1023 ? 128 : 152;
            let activeId = headings[0].id;

            headings.forEach((heading) => {
                const rect = heading.getBoundingClientRect();
                if (rect.top <= activationOffset) {
                    activeId = heading.id;
                }
            });

            return activeId;
        };

        let rafId = null;
        const updateActiveHeading = () => {
            if (rafId) {
                cancelAnimationFrame(rafId);
            }
            rafId = requestAnimationFrame(() => {
                activate(resolveActiveId());
            });
        };

        this.tocHighlightAbortController = new AbortController();
        const { signal } = this.tocHighlightAbortController;

        window.addEventListener('scroll', updateActiveHeading, { passive: true, signal });
        window.addEventListener('resize', updateActiveHeading, { passive: true, signal });
        window.addEventListener('hashchange', updateActiveHeading, { passive: true, signal });

        updateActiveHeading();
    }

    // ==================== 键盘导航 ====================
    initKeyboardNavigation() {
        document.addEventListener('keydown', (event) => {
            const tagName = (event.target && event.target.tagName) || '';
            const isTypingTarget =
                ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagName) ||
                (event.target && event.target.isContentEditable);
            if (isTypingTarget) return;
            // 组合键留给浏览器与站点快捷键，避免劫持 Ctrl/Cmd+K 等操作
            if (event.ctrlKey || event.metaKey || event.altKey) return;

            if (event.key === 'k') {
                const firstMedia = document.querySelector('video, audio');
                if (!firstMedia) return;
                event.preventDefault();
                if (firstMedia.paused) {
                    firstMedia.play().catch(() => {});
                } else {
                    firstMedia.pause();
                }
            }

            if (event.key === 'm') {
                const firstMedia = document.querySelector('video, audio');
                if (!firstMedia) return;
                firstMedia.muted = !firstMedia.muted;
                this.showToast(firstMedia.muted ? '已静音' : '已取消静音', 'info', 1200);
            }
        });
    }

    showToast(message, type = 'info', duration = 1800) {
        const toast = document.createElement('div');
        toast.className = `multi-format-toast multi-format-toast-${type}`;
        toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
        toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
        toast.setAttribute('aria-atomic', 'true');
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            top: 1.25rem;
            left: 50%;
            transform: translateX(-50%);
            z-index: 100;
            padding: 0.6rem 1rem;
            border-radius: 999px;
            color: var(--color-text);
            font-size: 0.82rem;
            font-weight: 600;
            background: color-mix(in srgb, var(--color-card-bg) 92%, var(--color-text) 8%);
            border: 1px solid var(--color-border);
            box-shadow: var(--ui-shadow-soft, 0 8px 25px color-mix(in srgb, var(--color-text) 18%, transparent));
            opacity: 0;
            transition: opacity 0.2s ease;
            pointer-events: none;
        `;

        if (type === 'error') {
            toast.style.background = 'color-mix(in srgb, var(--color-card-bg) 82%, var(--color-error, #dc2626) 18%)';
            toast.style.borderColor = 'color-mix(in srgb, var(--color-error, #dc2626) 55%, var(--color-border))';
        } else if (type === 'success') {
            toast.style.background = 'color-mix(in srgb, var(--color-card-bg) 82%, var(--color-success, #16a34a) 18%)';
            toast.style.borderColor = 'color-mix(in srgb, var(--color-success, #16a34a) 55%, var(--color-border))';
        }

        document.body.appendChild(toast);
        requestAnimationFrame(() => {
            toast.style.opacity = '1';
        });

        window.setTimeout(() => {
            toast.style.opacity = '0';
            window.setTimeout(() => toast.remove(), 220);
        }, Math.max(800, duration));
    }
}

const bootstrapMultiFormatInteractions = () => {
    if (window.multiFormatInteractions) return;
    try {
        window.multiFormatInteractions = new MultiFormatInteractions();
    } catch (error) {
        console.error('初始化多格式交互系统失败:', error);
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapMultiFormatInteractions, { once: true });
} else {
    bootstrapMultiFormatInteractions();
}

export default MultiFormatInteractions;

