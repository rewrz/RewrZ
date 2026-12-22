/**
 * 齿轮漂浮特效
 * 适合劳动节与工业感场景
 */
class GearIconsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('gear-icons-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        for (let index = 0; index < 14; index += 1) {
            const size = Math.random() * 12 + 18;
            this.items.push({
                x: Math.random() * this.canvas.width,
                y: Math.random() * this.canvas.height,
                size,
                rotation: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 0.9,
                drift: (Math.random() - 0.5) * 21,
            });
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed, frame) => {
            if (frame % 30 === 0) this.refreshTheme();
            this.render(dt);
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
        const base = window.EffectTheme.mix(colors.textMuted, colors.primary, 0.28);
        const color = window.EffectTheme.mix(colors.background, base, isDark ? 0.85 : 0.72);
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 96;
        const ctx = sprite.getContext('2d');
        ctx.translate(48, 48);
        ctx.strokeStyle = window.EffectTheme.rgba(color, 0.85);
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        for (let index = 0; index < 8; index += 1) {
            ctx.rotate(Math.PI / 4);
            ctx.beginPath();
            ctx.moveTo(27, 0);
            ctx.lineTo(40, 0);
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.stroke();
        this.sprite = sprite;
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.items.forEach((item) => {
            item.x *= this.canvas.width / oldWidth;
            item.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.x += item.drift * dt;
            item.rotation += item.spin * dt;
            if (item.x < -40) item.x = this.canvas.width + 40;
            if (item.x > this.canvas.width + 40) item.x = -40;
            const drawSize = item.size * 3.2;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.drawImage(this.sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
    }
}

window.GearIconsEffect = GearIconsEffect;
