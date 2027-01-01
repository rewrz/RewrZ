/**
 * 打雷特效
 * 用于暴雨、戏剧性氛围等场合
 */
class ThunderEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.lightnings = [];
        this.runner = null;
        this.intervalId = null;
        this.timeoutId = null;
        this.flashOverlay = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('thunder-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.createFlashOverlay();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.runner = window.EffectTheme.createRunner(30, (dt) => this.render(dt));
        this.runner.start();

        // 每3-8秒打一次雷
        this.intervalId = setInterval(() => {
            this.createLightning();
        }, Math.random() * 5000 + 3000);
        this.timeoutId = setTimeout(() => {
            this.createLightning();
            this.timeoutId = null;
        }, 1000);
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
        }
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        if (this.flashOverlay) {
            this.flashOverlay.remove();
            this.flashOverlay = null;
        }
        this.lightnings = [];
        this.runner = null;
    }

    createFlashOverlay() {
        this.flashOverlay = document.createElement('div');
        this.flashOverlay.id = 'thunder-flash';
        // 闪电白光是固定天气语义效果，不随主题变色
        this.flashOverlay.style.cssText = `
            position: fixed;
            inset: 0;
            background: white;
            opacity: 0;
            pointer-events: none;
            z-index: 9998;
            transition: opacity 90ms ease-out;
        `;
        document.body.appendChild(this.flashOverlay);
    }

    createLightning() {
        if (!this.canvas || !this.flashOverlay) return;
        const startX = Math.random() * this.canvas.width;
        const endX = startX + (Math.random() - 0.5) * 200;
        const endY = this.canvas.height * (0.3 + Math.random() * 0.4);
        const lightning = {
            points: this.generateLightningPath(startX, 0, endX, endY),
            life: 1,
            decay: 2.8,
            branches: [],
        };
        const branchCount = Math.floor(Math.random() * 3) + 1;
        for (let index = 0; index < branchCount; index += 1) {
            const branchPoint = Math.floor(lightning.points.length * (0.3 + Math.random() * 0.4));
            const point = lightning.points[branchPoint];
            if (point) {
                const branchEndX = point.x + (Math.random() - 0.5) * 150;
                const branchEndY = point.y + Math.random() * 100 + 50;
                lightning.branches.push(this.generateLightningPath(point.x, point.y, branchEndX, branchEndY));
            }
        }
        this.lightnings.push(lightning);
        this.flash();
        // 闪电后紧接雷声，按闪电位置区分左右并与闪光稍有延迟差
        if (window.EffectSound) {
            const pan = Math.max(-0.7, Math.min(0.7, ((startX / this.canvas.width) * 2 - 1) * 0.8));
            window.EffectSound.play('thunder', { pan, delay: 0.12 + Math.random() * 0.35 });
        }
    }

    generateLightningPath(startX, startY, endX, endY) {
        const points = [];
        const segments = 20;
        for (let index = 0; index <= segments; index += 1) {
            const t = index / segments;
            const x = startX + (endX - startX) * t + (Math.random() - 0.5) * 30;
            const y = startY + (endY - startY) * t + (Math.random() - 0.5) * 20;
            points.push({ x, y });
        }
        return points;
    }

    flash() {
        if (!this.flashOverlay) return;
        this.flashOverlay.style.opacity = '0.8';
        setTimeout(() => {
            if (this.flashOverlay) this.flashOverlay.style.opacity = '0';
        }, 100);
        setTimeout(() => {
            if (!this.flashOverlay) return;
            this.flashOverlay.style.opacity = '0.6';
            setTimeout(() => {
                if (this.flashOverlay) this.flashOverlay.style.opacity = '0';
            }, 50);
        }, 200);
    }

    strokePath(points) {
        const ctx = this.ctx;
        ctx.beginPath();
        for (let index = 0; index < points.length; index += 1) {
            const point = points[index];
            if (index === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
        }
        ctx.stroke();
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = this.lightnings.length - 1; index >= 0; index -= 1) {
            const lightning = this.lightnings[index];
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            // 用两层描边替代 shadowBlur，保持发光观感且不触发画布阴影模糊
            ctx.globalAlpha = Math.max(0, lightning.life) * 0.4;
            ctx.strokeStyle = '#87CEEB';
            ctx.lineWidth = 10;
            this.strokePath(lightning.points);
            lightning.branches.forEach((branch) => this.strokePath(branch));

            ctx.globalAlpha = Math.max(0, lightning.life);
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.6;
            this.strokePath(lightning.points);
            lightning.branches.forEach((branch) => this.strokePath(branch));

            lightning.life -= lightning.decay * dt;
            if (lightning.life <= 0) this.lightnings.splice(index, 1);
        }
        ctx.globalAlpha = 1;
    }
}

window.ThunderEffect = ThunderEffect;
