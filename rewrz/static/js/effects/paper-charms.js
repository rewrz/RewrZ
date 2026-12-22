/**
 * 纸符飘落特效
 * 适合中元与肃穆传统场景
 */
class PaperCharmsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('paper-charms-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 28; index += 1) {
            this.items.push(this.createItem(index > 10));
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
        // 黄裱纸与朱砂墨色属于祭祀纸符固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 48;
        sprite.height = 64;
        const ctx = sprite.getContext('2d');
        ctx.fillStyle = 'rgba(242, 214, 173, 0.88)';
        ctx.fillRect(8, 6, 32, 52);
        ctx.strokeStyle = 'rgba(180, 140, 88, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(8.5, 6.5, 31, 51);
        ctx.fillStyle = 'rgba(120, 72, 32, 0.62)';
        ctx.fillRect(23, 12, 2, 40);
        ctx.fillRect(18, 20, 12, 1.6);
        ctx.fillRect(18, 34, 12, 1.6);
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 140 : Math.random() * this.canvas.height,
            speed: Math.random() * 54 + 27,
            drift: (Math.random() - 0.5) * 26,
            width: Math.random() * 8 + 14,
            height: Math.random() * 14 + 22,
            rotation: (Math.random() - 0.5) * 0.35,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.25 + 0.68,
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
            item.x += (item.drift + Math.sin(elapsed * item.swaySpeed + item.phase) * 16) * dt;
            item.y += item.speed * dt;
            if (item.y > this.canvas.height + 40) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -50) {
                item.x = this.canvas.width + 50;
            } else if (item.x > this.canvas.width + 50) {
                item.x = -50;
            }
            const drawWidth = item.width * 1.7;
            const drawHeight = item.height * 1.35;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation + Math.sin(elapsed * item.swaySpeed + item.phase) * 0.22);
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(this.sprite, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.PaperCharmsEffect = PaperCharmsEffect;
