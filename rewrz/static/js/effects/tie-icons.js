/**
 * 领带漂浮特效
 * 适合父亲节场景
 */
class TieIconsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprites = [];
        this.runner = null;
        // 领带固定为经典蓝、深蓝、墨绿与石青配色，不随动态主题变色
        this.palette = ['#2563eb', '#1d4ed8', '#0f766e', '#334155'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('tie-icons-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.palette.map((hex) => this.buildSprite(hex));
        for (let index = 0; index < 24; index += 1) {
            this.items.push(this.createItem(index > 10));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt) => {
            this.render(dt);
        });
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.items = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprite(color) {
        const sprite = document.createElement('canvas');
        sprite.width = 64;
        sprite.height = 96;
        const ctx = sprite.getContext('2d');
        const size = 26;
        ctx.translate(32, 46);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.55, -size * 0.3);
        ctx.lineTo(0, size * 1.2);
        ctx.lineTo(-size * 0.55, -size * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-size * 0.25, -size * 1.25, size * 0.5, size * 0.45);
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 160 : Math.random() * this.canvas.height,
            speed: Math.random() * 60 + 27,
            drift: (Math.random() - 0.5) * 24,
            rotation: (Math.random() - 0.5) * 0.35,
            spin: (Math.random() - 0.5) * 0.5,
            size: Math.random() * 8 + 16,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
            alpha: Math.random() * 0.2 + 0.78,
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
        if (!ctx || !this.sprites.length) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.y += item.speed * dt;
            item.x += item.drift * dt;
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 50) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -50) {
                item.x = this.canvas.width + 50;
            } else if (item.x > this.canvas.width + 50) {
                item.x = -50;
            }
            const drawSize = item.size * 2.4;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(this.sprites[item.spriteIndex], -drawSize / 2, -drawSize * 0.72, drawSize, drawSize * 1.45);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.TieIconsEffect = TieIconsEffect;
