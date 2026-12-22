/**
 * 龙形轮廓特效
 * 适合龙抬头与传统龙元素场景
 */
class DragonShapeEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('dragon-shape-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
        this.runner.start();
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const offset = elapsed * 1.2;
        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.translate(width * 0.18, height * 0.28);
        // 金龙暖色为传统语义色，不随主题变化
        ctx.strokeStyle = 'rgba(245, 190, 72, 0.55)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let x = 0; x < width * 0.55; x += 8) {
            const y = Math.sin((x * 0.02) + offset) * 34 + Math.sin((x * 0.04) + offset * 0.6) * 12;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 220, 120, 0.68)';
        ctx.beginPath();
        ctx.arc(width * 0.55, Math.sin(offset) * 20, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.runner = null;
    }
}

window.DragonShapeEffect = DragonShapeEffect;
