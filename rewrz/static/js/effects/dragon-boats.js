/**
 * 龙舟横渡特效
 * 适合端午节场景
 */
class DragonBoatsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.boats = [];
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('dragon-boats-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.boats = [
            { x: -160, y: this.canvas.height * 0.72, speed: 84, scale: 1 },
            { x: this.canvas.width + 160, y: this.canvas.height * 0.56, speed: -66, scale: 0.82 },
        ];
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.boats.forEach((boat, index) => {
                boat.y = this.canvas.height * (index === 0 ? 0.72 : 0.56);
            });
        };
        this.runner = window.EffectTheme.createRunner(30, (dt) => this.render(dt));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.boats = [];
        this.runner = null;
    }

    drawBoat(boat) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(boat.x, boat.y);
        ctx.scale(boat.scale * (boat.speed > 0 ? 1 : -1), boat.scale);
        // 龙舟红木色与金色属于传统语义色，不随主题变化
        ctx.fillStyle = '#8b1e3f';
        ctx.beginPath();
        ctx.moveTo(-80, 0);
        ctx.quadraticCurveTo(-10, -24, 72, 0);
        ctx.quadraticCurveTo(-8, 22, -80, 0);
        ctx.fill();
        ctx.fillStyle = '#f0c94d';
        ctx.beginPath();
        ctx.arc(-72, -8, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-12, -26, 3, 22);
        ctx.fillRect(12, -24, 3, 20);
        ctx.restore();
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.boats.forEach((boat) => {
            boat.x += boat.speed * dt;
            if (boat.speed > 0 && boat.x > this.canvas.width + 200) boat.x = -200;
            if (boat.speed < 0 && boat.x < -200) boat.x = this.canvas.width + 200;
            this.drawBoat(boat);
        });
    }
}

window.DragonBoatsEffect = DragonBoatsEffect;
