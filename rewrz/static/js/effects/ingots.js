/**
 * 元宝飘落特效
 * 适合破五、财运与新春场景
 */
class IngotsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('ingots-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 24; index += 1) {
            this.items.push(this.createIngot(index > 10));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt) => this.render(dt));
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

    buildSprite() {
        // 金元宝的金色为固定语义色，不随主题变化
        const color = window.EffectTheme.parse('#f6c453');
        const highlight = window.EffectTheme.mix(color, { r: 255, g: 245, b: 200 }, 0.55);
        const sprite = document.createElement('canvas');
        sprite.width = 80;
        sprite.height = 64;
        const ctx = sprite.getContext('2d');
        ctx.translate(40, 34);
        ctx.fillStyle = window.EffectTheme.rgba(color, 1);
        ctx.beginPath();
        ctx.moveTo(-30, 0);
        ctx.quadraticCurveTo(-13.5, -18, 0, -6);
        ctx.quadraticCurveTo(13.5, -18, 30, 0);
        ctx.quadraticCurveTo(12, 19.5, 0, 13.5);
        ctx.quadraticCurveTo(-12, 19.5, -30, 0);
        ctx.fill();
        ctx.fillStyle = window.EffectTheme.rgba(highlight, 0.55);
        ctx.beginPath();
        ctx.ellipse(-9, -7.5, 7.5, 4.2, -0.35, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createIngot(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 140 : Math.random() * this.canvas.height,
            speed: Math.random() * 78 + 48,
            vx: (Math.random() - 0.5) * 30,
            size: Math.random() * 8 + 14,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 1.2,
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

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.x += item.vx * dt;
            item.y += item.speed * dt;
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 40) {
                Object.assign(item, this.createIngot(true));
            }
            const drawSize = item.size * 2.6;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.drawImage(this.sprite, -drawSize / 2, -drawSize * 0.4, drawSize, drawSize * 0.8);
            ctx.restore();
        }
    }
}

window.IngotsEffect = IngotsEffect;
