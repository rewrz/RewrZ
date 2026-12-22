/**
 * 河灯漂浮特效
 * 适合中元与水面静景场景
 */
class LotusLightsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('lotus-lights-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 12; index += 1) {
            this.items.push({
                x: Math.random() * this.canvas.width,
                y: this.canvas.height * (0.72 + Math.random() * 0.18),
                size: Math.random() * 8 + 16,
                driftSpeed: Math.random() * 0.7 + 0.3,
                phase: Math.random() * Math.PI * 2,
                amplitude: Math.random() * 16 + 8,
            });
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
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
        // 河灯暖光与粉色莲花为固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 128;
        sprite.height = 128;
        const ctx = sprite.getContext('2d');
        const center = 64;

        const glow = ctx.createRadialGradient(center, center, 0, center, center, center);
        glow.addColorStop(0, 'rgba(255, 214, 136, 0.55)');
        glow.addColorStop(0.45, 'rgba(255, 190, 120, 0.18)');
        glow.addColorStop(1, 'rgba(255, 190, 120, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 128, 128);

        ctx.fillStyle = 'rgba(250, 184, 160, 0.72)';
        for (let index = 0; index < 6; index += 1) {
            ctx.save();
            ctx.translate(center, center);
            ctx.rotate((Math.PI * 2 * index) / 6);
            ctx.beginPath();
            ctx.ellipse(0, 20, 10, 21, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.fillStyle = 'rgba(255, 214, 136, 0.95)';
        ctx.beginPath();
        ctx.arc(center, center, 7, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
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

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            const x = item.x + Math.sin(elapsed * item.driftSpeed + item.phase) * item.amplitude;
            const y = item.y + Math.sin(elapsed * 0.8 + item.phase) * 3;
            const drawSize = item.size * 3.6;
            ctx.drawImage(this.sprite, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize);
        }
    }
}

window.LotusLightsEffect = LotusLightsEffect;
