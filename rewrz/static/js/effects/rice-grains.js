/**
 * 米粒飘落特效
 * 适合腊八、细碎粮食与轻颗粒节日氛围
 */
class RiceGrainsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.grains = [];
        this.sprites = [];
        this.runner = null;
        // 米粒谷物色属于固定自然语义色，不随主题变化
        this.palette = ['#f6f0dd', '#ede2bf', '#f8ebcb', '#f3e0a6'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('rice-grains-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.palette.map((hex) => this.buildSprite(hex));
        this.generateGrains();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.grains = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprite(hex) {
        const color = window.EffectTheme.parse(hex);
        const sprite = document.createElement('canvas');
        sprite.width = 32;
        sprite.height = 20;
        const ctx = sprite.getContext('2d');
        ctx.translate(16, 10);
        // 柔光底 + 米粒本体，替代逐帧 shadowBlur
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 15);
        glow.addColorStop(0, window.EffectTheme.rgba(color, 0.45));
        glow.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(-16, -10, 32, 20);
        ctx.fillStyle = window.EffectTheme.rgba(color, 0.95);
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = window.EffectTheme.rgba(window.EffectTheme.mix(color, { r: 255, g: 255, b: 255 }, 0.55), 0.7);
        ctx.beginPath();
        ctx.ellipse(-3, -1.3, 4.5, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createGrain(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -24 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 45 + 27,
            drift: (Math.random() - 0.5) * 42,
            width: Math.random() * 4 + 3,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 3,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
            swayAmp: Math.random() * 18 + 8,
            swaySpeed: Math.random() * 0.9 + 0.4,
            phase: Math.random() * Math.PI * 2,
        };
    }

    generateGrains() {
        this.grains = [];
        for (let index = 0; index < 64; index += 1) {
            this.grains.push(this.createGrain(index > 36));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.grains.forEach((grain) => {
            grain.x *= this.canvas.width / oldWidth;
            grain.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.grains.length; index += 1) {
            const grain = this.grains[index];
            grain.y += grain.speed * dt;
            grain.x += (grain.drift + Math.sin(elapsed * grain.swaySpeed + grain.phase) * grain.swayAmp) * dt;
            grain.rotation += grain.spin * dt;
            if (grain.y > this.canvas.height + 30) {
                Object.assign(grain, this.createGrain(true));
            } else if (grain.x < -40) {
                grain.x = this.canvas.width + 40;
            } else if (grain.x > this.canvas.width + 40) {
                grain.x = -40;
            }
            const drawWidth = grain.width * 3;
            const drawHeight = drawWidth * 0.62;
            ctx.save();
            ctx.translate(grain.x, grain.y);
            ctx.rotate(grain.rotation);
            ctx.drawImage(this.sprites[grain.spriteIndex], -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            ctx.restore();
        }
    }
}

window.RiceGrainsEffect = RiceGrainsEffect;
