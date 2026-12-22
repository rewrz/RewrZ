/**
 * 桂花飘落特效
 * 适合中秋与秋夜香气场景
 */
class OsmanthusEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('osmanthus-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 56; index += 1) {
            this.items.push(this.createItem(index > 26));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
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
        // 桂花金黄属于固定植物语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 32;
        sprite.height = 32;
        const ctx = sprite.getContext('2d');
        ctx.translate(16, 16);
        ctx.fillStyle = 'rgba(245, 203, 92, 0.92)';
        for (let index = 0; index < 4; index += 1) {
            ctx.save();
            ctx.rotate((Math.PI / 2) * index);
            ctx.beginPath();
            ctx.ellipse(0, 6.5, 4.8, 7.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.fillStyle = 'rgba(214, 158, 46, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -20 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 54 + 27,
            drift: (Math.random() - 0.5) * 30,
            size: Math.random() * 2 + 2.2,
            swayAmp: Math.random() * 24 + 10,
            swaySpeed: Math.random() * 0.9 + 0.4,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.35 + 0.6,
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
            item.x += (item.drift + Math.sin(elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            item.y += item.speed * dt;
            if (item.y > this.canvas.height + 24) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -30) {
                item.x = this.canvas.width + 30;
            } else if (item.x > this.canvas.width + 30) {
                item.x = -30;
            }
            const drawSize = item.size * 4.2;
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(this.sprite, item.x - drawSize / 2, item.y - drawSize / 2, drawSize, drawSize);
        }
        ctx.globalAlpha = 1;
    }
}

window.OsmanthusEffect = OsmanthusEffect;
