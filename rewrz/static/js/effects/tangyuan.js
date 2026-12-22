/**
 * 汤圆漂浮特效
 * 适合元宵与团圆场景
 */
class TangyuanEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('tangyuan-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        for (let index = 0; index < 18; index += 1) {
            this.items.push(this.createTangyuan());
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed, frame) => {
            if (frame % 30 === 0) this.refreshTheme();
            this.render(elapsed);
        });
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) return;
        this.themeSignature = tokens.signature;
        const { colors, isDark } = tokens;
        // 汤圆本体为白色糯米语义色；用主题文字色做淡淡轮廓，浅色背景上也能辨认
        const body = tokens.isDark ? window.EffectTheme.mix(colors.background, colors.text, 0.72) : '#fff9ef';
        const shade = tokens.isDark
            ? window.EffectTheme.mix(body, colors.background, 0.3)
            : window.EffectTheme.mix(window.EffectTheme.parse('#fff9ef'), colors.text, 0.12);
        const outline = window.EffectTheme.rgba(colors.text, isDark ? 0.16 : 0.28);
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 96;
        const ctx = sprite.getContext('2d');
        const center = 48;
        const radius = 30;
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(center, center, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = window.EffectTheme.rgba(shade, 0.5);
        ctx.beginPath();
        ctx.arc(center + radius * 0.3, center + radius * 0.34, radius * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(center - radius * 0.32, center - radius * 0.36, radius * 0.28, radius * 0.2, -0.5, 0, Math.PI * 2);
        ctx.fill();
        this.sprite = sprite;
    }

    createTangyuan() {
        return {
            anchorX: Math.random() * this.canvas.width,
            anchorY: Math.random() * this.canvas.height,
            radius: Math.random() * 8 + 12,
            speed: Math.random() * 0.5 + 0.3,
            phase: Math.random() * Math.PI * 2,
            bobAmp: Math.random() * 10 + 8,
        };
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.items.forEach((item) => {
            item.anchorX *= this.canvas.width / oldWidth;
            item.anchorY *= this.canvas.height / oldHeight;
        });
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            const x = item.anchorX + Math.sin(elapsed * item.speed + item.phase) * 14;
            const y = item.anchorY + Math.cos(elapsed * item.speed * 0.7 + item.phase) * item.bobAmp;
            const drawSize = item.radius * 2.6;
            ctx.globalAlpha = 0.92;
            ctx.drawImage(this.sprite, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize);
        }
        ctx.globalAlpha = 1;
    }
}

window.TangyuanEffect = TangyuanEffect;
