/**
 * 倒计时横幅特效
 * 适合元旦、跨年与倒数场景
 */
class CountdownBannerEffect {
    constructor() {
        this.container = null;
        this.intervalId = null;
    }

    init() {
        this.container = document.createElement('div');
        this.container.id = 'countdown-banner-effect';
        // 横幅底色与文字走动态主题变量，避免深色主题下出现刺眼固定色块
        this.container.style.cssText = `
            position: fixed;
            top: 18px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10000;
            pointer-events: none;
            padding: 12px 18px;
            border-radius: 999px;
            border: 1px solid var(--color-border);
            border-color: color-mix(in srgb, var(--color-primary) 38%, var(--color-border));
            background: var(--color-card-bg);
            background: color-mix(in srgb, var(--color-card-bg) 84%, transparent);
            color: var(--color-primary);
            box-shadow: 0 14px 34px var(--color-card-shadow);
            font-size: 14px;
            font-weight: 600;
            letter-spacing: 0.08em;
            backdrop-filter: blur(10px);
        `;
        document.body.appendChild(this.container);
        this.render();
        this.intervalId = window.setInterval(() => this.render(), 1000);
    }

    render() {
        if (!this.container) return;
        const now = new Date();
        const nextYear = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
        const diff = Math.max(0, nextYear.getTime() - now.getTime());
        const hours = String(Math.floor(diff / 3600000)).padStart(2, '0');
        const minutes = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
        const seconds = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
        this.container.textContent = `跨年倒计时 ${hours}:${minutes}:${seconds}`;
    }

    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        if (this.container) {
            this.container.remove();
            this.container = null;
        }
    }
}

window.CountdownBannerEffect = CountdownBannerEffect;
