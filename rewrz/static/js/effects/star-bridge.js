/**
 * 星桥特效
 * 适合七夕与星桥场景
 */
class StarBridgeEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.points = [];
        this.sprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('star-bridge-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        this.generatePoints();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generatePoints();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.points = [];
        this.sprite = null;
        this.runner = null;
    }

    buildSprite() {
        // 鹊桥暖金星光属于节日语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 64;
        sprite.height = 64;
        const ctx = sprite.getContext('2d');
        const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        glow.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
        glow.addColorStop(0.2, 'rgba(255, 233, 166, 0.7)');
        glow.addColorStop(0.55, 'rgba(255, 227, 157, 0.22)');
        glow.addColorStop(1, 'rgba(255, 227, 157, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = 'rgba(255, 248, 224, 0.95)';
        ctx.beginPath();
        ctx.arc(32, 32, 3.5, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    generatePoints() {
        this.points = [];
        const width = this.canvas.width;
        const height = this.canvas.height;
        for (let index = 0; index < 26; index += 1) {
            const t = index / 25;
            this.points.push({
                x: width * 0.15 + t * width * 0.7,
                y: height * 0.68 - Math.sin(t * Math.PI) * height * 0.16,
                size: Math.random() * 2 + 1.5,
                phase: Math.random() * Math.PI * 2,
            });
        }
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.strokeStyle = 'rgba(255, 233, 166, 0.34)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        this.points.forEach((point, index) => {
            if (index === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
        });
        ctx.stroke();
        for (let index = 0; index < this.points.length; index += 1) {
            const point = this.points[index];
            const flicker = 0.8 + Math.sin(elapsed * 2.2 + point.phase + index) * 0.2;
            const size = point.size * 6 * flicker;
            ctx.globalAlpha = 0.9;
            ctx.drawImage(this.sprite, point.x - size / 2, point.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.StarBridgeEffect = StarBridgeEffect;
