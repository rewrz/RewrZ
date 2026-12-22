/**
 * 柳絮飘落特效
 * 适合清明与轻柔追思场景
 */
class WillowCatkinsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('willow-catkins-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        for (let index = 0; index < 44; index += 1) {
            this.items.push(this.createItem(index > 16));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed, frame) => {
            if (frame % 30 === 0) this.refreshTheme();
            this.render(dt, elapsed);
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
        const color = window.EffectTheme.mix(colors.background, colors.text, isDark ? 0.78 : 0.3);
        const glowColor = window.EffectTheme.mix(color, colors.background, isDark ? 0.25 : 0.5);
        const sprite = document.createElement('canvas');
        sprite.width = 48;
        sprite.height = 56;
        const ctx = sprite.getContext('2d');
        ctx.translate(24, 28);
        const halo = ctx.createRadialGradient(0, 6, 0, 0, 6, 20);
        halo.addColorStop(0, window.EffectTheme.rgba(glowColor, 0.45));
        halo.addColorStop(1, window.EffectTheme.rgba(glowColor, 0));
        ctx.fillStyle = halo;
        ctx.fillRect(-24, -22, 48, 56);
        ctx.strokeStyle = window.EffectTheme.rgba(color, 0.65);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(0, 6);
        ctx.stroke();
        ctx.fillStyle = window.EffectTheme.rgba(color, 0.8);
        ctx.beginPath();
        ctx.arc(0, 8, 5.5, 0, Math.PI * 2);
        ctx.fill();
        this.sprite = sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 140 : Math.random() * this.canvas.height,
            speed: Math.random() * 54 + 21,
            drift: (Math.random() - 0.5) * 42,
            size: Math.random() * 8 + 6,
            swayAmp: Math.random() * 28 + 12,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.3 + 0.62,
        };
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

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.y += item.speed * dt;
            item.x += (item.drift + Math.sin(elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            if (item.y > this.canvas.height + 30) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -50) {
                item.x = this.canvas.width + 50;
            } else if (item.x > this.canvas.width + 50) {
                item.x = -50;
            }
            const drawWidth = item.size * 1.6;
            const drawHeight = item.size * 2.4;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(Math.sin(elapsed * item.swaySpeed + item.phase) * 0.5);
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(this.sprite, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.WillowCatkinsEffect = WillowCatkinsEffect;
