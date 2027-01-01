/**
 * 爱心飘动特效
 * 适合情人节、七夕与温柔节庆场景
 */
class HeartsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.hearts = [];
        this.sprites = [];
        this.runner = null;
        // 爱心红粉色系为情感语义色，不随主题变化
        this.colors = ['#ff5c8a', '#ff7aa2', '#ff9cbc', '#ffc1d6'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('hearts-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.colors.map((hex) => this.buildSprite(hex));
        this.generateHearts();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.hearts = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprite(hex) {
        const size = 72;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const color = window.EffectTheme.parse(hex);
        const light = window.EffectTheme.mix(color, { r: 255, g: 255, b: 255 }, 0.55);
        const dark = window.EffectTheme.mix(color, { r: 120, g: 20, b: 60 }, 0.35);
        ctx.translate(36, 38);
        // 柔和光晕
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
        glow.addColorStop(0, window.EffectTheme.rgba(color, 0.28));
        glow.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(-36, -38, 72, 72);
        // 饱满心形与渐变高光
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.bezierCurveTo(0, 4, -16, -4, -16, -16);
        ctx.bezierCurveTo(-16, -29, -2, -32, 0, -21);
        ctx.bezierCurveTo(2, -32, 16, -29, 16, -16);
        ctx.bezierCurveTo(16, -4, 0, 4, 0, 12);
        ctx.closePath();
        const fill = ctx.createLinearGradient(-14, -26, 12, 12);
        fill.addColorStop(0, window.EffectTheme.rgba(light, 1));
        fill.addColorStop(0.45, window.EffectTheme.rgba(color, 1));
        fill.addColorStop(1, window.EffectTheme.rgba(dark, 0.96));
        ctx.fillStyle = fill;
        ctx.fill();
        // 左上高光
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-7, -17, 4, 5.5, -0.5, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createHeart(x, y, fromBottom = false) {
        return {
            x,
            y: fromBottom ? this.canvas.height + 30 + Math.random() * 90 : y,
            vx: (Math.random() - 0.5) * 54,
            speed: Math.random() * 48 + 33,
            drift: Math.random() * 1.2 + 0.5,
            size: Math.random() * 10 + 14,
            alpha: Math.random() * 0.35 + 0.45,
            swayAmp: Math.random() * 12 + 5,
            phase: Math.random() * Math.PI * 2,
            spriteIndex: Math.floor(Math.random() * this.colors.length),
        };
    }

    generateHearts() {
        this.hearts = [];
        for (let index = 0; index < 26; index += 1) {
            const x = Math.random() * this.canvas.width;
            const y = Math.random() * this.canvas.height;
            this.hearts.push(this.createHeart(x, y, false));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.hearts.forEach((heart) => {
            heart.x *= this.canvas.width / oldWidth;
            heart.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.hearts.length; index += 1) {
            const heart = this.hearts[index];
            heart.y -= heart.speed * dt;
            heart.x += (heart.vx + Math.sin(elapsed * heart.drift + heart.phase) * heart.swayAmp) * dt;
            heart.alpha -= 0.048 * dt;
            if (heart.y < -40 || heart.alpha <= 0.08) {
                Object.assign(heart, this.createHeart(Math.random() * this.canvas.width, 0, true));
            }
            const size = heart.size * 1.9;
            ctx.globalAlpha = Math.max(0, Math.min(1, heart.alpha));
            ctx.drawImage(this.sprites[heart.spriteIndex], heart.x - size / 2, heart.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.HeartsEffect = HeartsEffect;
