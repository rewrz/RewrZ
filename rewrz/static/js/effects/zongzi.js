/**
 * 粽子飘落特效
 * 适合端午节场景
 */
class ZongziEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('zongzi-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 26; index += 1) {
            this.items.push(this.createItem(index > 12));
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
        // 粽叶青绿与棉线米金属于端午固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 96;
        const ctx = sprite.getContext('2d');
        ctx.translate(48, 52);
        const size = 28;
        const leaf = ctx.createLinearGradient(-size, -size, size, size);
        leaf.addColorStop(0, '#3aa85a');
        leaf.addColorStop(1, '#237a3b');
        ctx.fillStyle = leaf;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size, size * 0.6);
        ctx.lineTo(-size, size * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 72, 38, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(0, size * 0.6);
        ctx.stroke();
        ctx.strokeStyle = '#e9d8a6';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-size * 0.55, -size * 0.1);
        ctx.lineTo(size * 0.55, size * 0.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-size * 0.5, size * 0.36);
        ctx.lineTo(size * 0.5, size * 0.36);
        ctx.stroke();
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 140 : Math.random() * this.canvas.height,
            speed: Math.random() * 72 + 42,
            drift: (Math.random() - 0.5) * 30,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 1.4,
            size: Math.random() * 8 + 12,
            swayAmp: Math.random() * 12 + 6,
            swaySpeed: Math.random() * 0.7 + 0.35,
            phase: Math.random() * Math.PI * 2,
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
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 50) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -50) {
                item.x = this.canvas.width + 50;
            } else if (item.x > this.canvas.width + 50) {
                item.x = -50;
            }
            const drawSize = item.size * 2.6;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.drawImage(this.sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
    }
}

window.ZongziEffect = ZongziEffect;
