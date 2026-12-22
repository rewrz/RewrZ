/**
 * 羽毛飘落特效
 * 适合七夕与轻柔浪漫场景
 */
class FeathersEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('feathers-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        for (let index = 0; index < 32; index += 1) {
            this.items.push(this.createItem(index > 14));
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
        // 羽毛为中性浅色，随主题调整明暗保证浅色背景可见
        const color = window.EffectTheme.mix(colors.background, colors.text, isDark ? 0.78 : 0.32);
        const spine = window.EffectTheme.mix(color, colors.primary, 0.35);
        const sprite = document.createElement('canvas');
        sprite.width = 40;
        sprite.height = 64;
        const ctx = sprite.getContext('2d');
        ctx.strokeStyle = window.EffectTheme.rgba(color, 0.9);
        ctx.fillStyle = window.EffectTheme.rgba(color, 0.45);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(20, 4);
        ctx.quadraticCurveTo(2, 28, 20, 60);
        ctx.quadraticCurveTo(38, 28, 20, 4);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(20, 4);
        ctx.lineTo(20, 60);
        ctx.stroke();
        ctx.strokeStyle = window.EffectTheme.rgba(spine, 0.65);
        ctx.lineWidth = 0.8;
        for (let y = 12; y < 54; y += 6) {
            const half = 13 * Math.sin((Math.PI * (y - 4)) / 56);
            ctx.beginPath();
            ctx.moveTo(20, y);
            ctx.lineTo(20 + half, y + 3);
            ctx.moveTo(20, y);
            ctx.lineTo(20 - half * 0.9, y + 2.5);
            ctx.stroke();
        }
        this.sprite = sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 44 + 20,
            drift: (Math.random() - 0.5) * 24,
            size: Math.random() * 12 + 12,
            tilt: (Math.random() - 0.5) * 1.2,
            swaySpeed: Math.random() * 0.5 + 0.25,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.35 + 0.55,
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
            item.x += (item.drift + Math.sin(elapsed * item.swaySpeed + item.phase) * 16) * dt;
            if (item.y > this.canvas.height + 36) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -40) {
                item.x = this.canvas.width + 40;
            } else if (item.x > this.canvas.width + 40) {
                item.x = -40;
            }
            const width = item.size * 0.7;
            const height = item.size * 1.15;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.tilt + Math.sin(elapsed * item.swaySpeed + item.phase) * 0.35);
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(this.sprite, -width / 2, -height / 2, width, height);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.FeathersEffect = FeathersEffect;
