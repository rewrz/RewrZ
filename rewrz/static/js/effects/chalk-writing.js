/**
 * 粉笔字横幅特效
 * 适合教师节场景
 */
class ChalkWritingEffect {
    constructor() {
        this.container = null;
        this.intervalId = null;
        this.messages = ['老师，您辛苦了', '桃李满天下', '致敬每一位引路人'];
        this.index = 0;
    }

    init() {
        this.container = document.createElement('div');
        this.container.id = 'chalk-writing-effect';
        // 界面提示条跟随动态主题色，深浅主题下都保持可读
        this.container.style.cssText = `
            position: fixed;
            top: 22px;
            right: 24px;
            z-index: 10000;
            pointer-events: none;
            padding: 14px 18px;
            min-width: 220px;
            border-radius: 18px;
            border: 1px solid var(--color-border);
            background: var(--color-card-bg);
            background: color-mix(in srgb, var(--color-card-bg) 88%, transparent);
            color: var(--color-text);
            box-shadow: 0 16px 36px var(--color-card-shadow);
            font-size: 18px;
            font-family: 'KaiTi', 'STKaiti', serif;
            letter-spacing: 0.08em;
            backdrop-filter: blur(10px);
        `;
        document.body.appendChild(this.container);
        this.render();
        this.intervalId = window.setInterval(() => this.render(), 2600);
    }

    render() {
        if (!this.container) return;
        this.container.textContent = this.messages[this.index % this.messages.length];
        this.index += 1;
    }

    stop() {
        if (this.intervalId) clearInterval(this.intervalId);
        if (this.container) this.container.remove();
        this.container = null;
        this.intervalId = null;
    }
}

window.ChalkWritingEffect = ChalkWritingEffect;
