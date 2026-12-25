/**
 * 星光特效
 * 适合七夕、中秋、圣诞与夜景节庆
 */
class StarsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.stars = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('stars-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        this.generateStars();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generateStars();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => {
            this.render(elapsed);
        });
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.stars = [];
        this.sprite = null;
        this.runner = null;
    }

    buildSprite() {
        // 星光固定为暖金与暖白，不随动态主题变色
        const starColor = { r: 255, g: 231, b: 168 };
        const coreColor = { r: 255, g: 247, b: 227 };
        const sprite = document.createElement('canvas');
        sprite.width = 64;
        sprite.height = 64;
        const ctx = sprite.getContext('2d');
        const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, window.EffectTheme.rgba(coreColor, 0.9));
        glow.addColorStop(0.18, window.EffectTheme.rgba(starColor, 0.55));
        glow.addColorStop(0.5, window.EffectTheme.rgba(starColor, 0.16));
        glow.addColorStop(1, window.EffectTheme.rgba(starColor, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 64, 64);
        ctx.strokeStyle = window.EffectTheme.rgba(coreColor, 0.42);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(8, 32);
        ctx.lineTo(56, 32);
        ctx.moveTo(32, 8);
        ctx.lineTo(32, 56);
        ctx.stroke();
        ctx.fillStyle = window.EffectTheme.rgba(coreColor, 0.95);
        ctx.beginPath();
        ctx.arc(32, 32, 2.6, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    generateStars() {
        this.stars = [];
        const count = Math.max(40, Math.floor(this.canvas.width / 24));
        for (let index = 0; index < count; index += 1) {
            this.stars.push({
                x: Math.random() * this.canvas.width,
                y: Math.random() * this.canvas.height * 0.72,
                radius: Math.random() * 1.8 + 0.8,
                alpha: Math.random() * 0.55 + 0.25,
                pulse: Math.random() * 1.6 + 0.6,
                phase: Math.random() * Math.PI * 2,
            });
        }
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.stars.length; index += 1) {
            const star = this.stars[index];
            const flicker = 0.72 + Math.sin(elapsed * star.pulse + star.phase) * 0.28;
            const size = star.radius * 9 * flicker;
            ctx.globalAlpha = star.alpha * (0.82 + flicker * 0.18);
            ctx.drawImage(this.sprite, star.x - size / 2, star.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.StarsEffect = StarsEffect;
