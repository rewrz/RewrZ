/**
 * 红包飘落特效
 * 适合春节、新春与喜庆红包场景
 */
class RedPacketsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('red-packets-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        for (let index = 0; index < 28; index += 1) {
            this.items.push(this.createPacket(index > 12));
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
        // 红包必须是红底金字，属于固定语义色，不能跟随主题变成黄包绿包
        const sprite = document.createElement('canvas');
        sprite.width = 80;
        sprite.height = 108;
        const ctx = sprite.getContext('2d');
        ctx.fillStyle = '#d62828';
        ctx.fillRect(10, 8, 60, 92);
        ctx.fillStyle = '#f4d35e';
        ctx.fillRect(10, 14, 60, 8);
        ctx.beginPath();
        ctx.arc(40, 44, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d62828';
        ctx.font = 'bold 15px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('福', 40, 45);
        return sprite;
    }

    createPacket(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * 160 : Math.random() * this.canvas.height,
            speed: Math.random() * 72 + 60,
            vx: (Math.random() - 0.5) * 36,
            width: Math.random() * 10 + 18,
            height: Math.random() * 10 + 26,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 1.5,
            swayAmp: Math.random() * 14 + 6,
            swaySpeed: Math.random() * 0.8 + 0.35,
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
            item.x += (item.vx + Math.sin(elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 50) {
                Object.assign(item, this.createPacket(true));
            }
            const drawWidth = item.width * 2.1;
            const drawHeight = item.height * 2.1;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.drawImage(this.sprite, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            ctx.restore();
        }
    }
}

window.RedPacketsEffect = RedPacketsEffect;
