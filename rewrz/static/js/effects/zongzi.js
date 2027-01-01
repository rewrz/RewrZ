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
        for (let index = 0; index < 22; index += 1) {
            this.items.push(this.createItem(index > 11));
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
        // 粽叶青绿、糯米白与棉线米金属于端午固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 120;
        sprite.height = 120;
        const ctx = sprite.getContext('2d');
        ctx.translate(60, 64);

        // 底部柔和投影
        const shadow = ctx.createRadialGradient(0, 36, 2, 0, 36, 36);
        shadow.addColorStop(0, 'rgba(10, 40, 22, 0.35)');
        shadow.addColorStop(1, 'rgba(10, 40, 22, 0)');
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.ellipse(0, 36, 34, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // 粽叶主体：圆润的三角粽
        const body = ctx.createLinearGradient(-32, -34, 30, 36);
        body.addColorStop(0, '#8ad676');
        body.addColorStop(0.35, '#48ab5c');
        body.addColorStop(0.75, '#2c8547');
        body.addColorStop(1, '#1b5e34');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(0, -40);
        ctx.quadraticCurveTo(14, -22, 34, 22);
        ctx.quadraticCurveTo(36, 36, 18, 36);
        ctx.lineTo(-18, 36);
        ctx.quadraticCurveTo(-36, 36, -34, 22);
        ctx.quadraticCurveTo(-14, -22, 0, -40);
        ctx.closePath();
        ctx.fill();

        // 顶部露出的糯米角
        ctx.fillStyle = '#fbf4dc';
        ctx.beginPath();
        ctx.moveTo(-2, -37);
        ctx.quadraticCurveTo(8, -27, 13, -15);
        ctx.quadraticCurveTo(2, -20, -9, -17);
        ctx.quadraticCurveTo(-7, -28, -2, -37);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(190, 170, 120, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // 米粒纹理
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        [[0, -28], [4, -23], [-3, -22]].forEach(([gx, gy]) => {
            ctx.beginPath();
            ctx.ellipse(gx, gy, 1.5, 2.2, 0.4, 0, Math.PI * 2);
            ctx.fill();
        });

        // 叶片折叠线与叶脉
        ctx.strokeStyle = 'rgba(18, 76, 42, 0.5)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -38);
        ctx.quadraticCurveTo(10, 0, 8, 34);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-6, -22);
        ctx.quadraticCurveTo(-24, 2, -26, 30);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(7, -16);
        ctx.quadraticCurveTo(26, 2, 26, 28);
        ctx.stroke();

        // 叶面高光
        const shine = ctx.createLinearGradient(-30, -26, -4, 10);
        shine.addColorStop(0, 'rgba(235, 255, 225, 0.55)');
        shine.addColorStop(1, 'rgba(235, 255, 225, 0)');
        ctx.fillStyle = shine;
        ctx.beginPath();
        ctx.moveTo(-4, -32);
        ctx.quadraticCurveTo(-16, -10, -26, 16);
        ctx.quadraticCurveTo(-12, 0, -4, -32);
        ctx.closePath();
        ctx.fill();

        // 棉线捆扎与蝴蝶结
        ctx.strokeStyle = '#f2e2b0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-26, 12);
        ctx.quadraticCurveTo(0, 19, 27, 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-18, 26);
        ctx.quadraticCurveTo(2, 31, 20, 25);
        ctx.stroke();
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.quadraticCurveTo(-12, 4, -16, 12);
        ctx.quadraticCurveTo(-10, 18, 0, 17);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 16);
        ctx.quadraticCurveTo(12, 4, 16, 12);
        ctx.quadraticCurveTo(10, 18, 0, 17);
        ctx.stroke();
        ctx.fillStyle = '#fff3cf';
        ctx.beginPath();
        ctx.arc(0, 17, 3, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -50 - Math.random() * 180 : Math.random() * this.canvas.height,
            speed: Math.random() * 48 + 40,
            drift: (Math.random() - 0.5) * 22,
            size: Math.random() * 8 + 15,
            swayAmp: Math.random() * 14 + 8,
            swaySpeed: Math.random() * 0.8 + 0.4,
            flipSpeed: Math.random() * 1.1 + 0.7,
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
            if (item.y > this.canvas.height + 60) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -60) {
                item.x = this.canvas.width + 60;
            } else if (item.x > this.canvas.width + 60) {
                item.x = -60;
            }
            const drawSize = item.size * 2.3;
            // 横向缩放模拟粽叶翻面，配合轻微摆动
            const flip = 0.4 + 0.6 * Math.abs(Math.cos(elapsed * item.flipSpeed + item.phase));
            const tilt = Math.sin(elapsed * item.swaySpeed + item.phase) * 0.35;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(tilt);
            ctx.scale(flip, 1);
            ctx.drawImage(this.sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
    }
}

window.ZongziEffect = ZongziEffect;
