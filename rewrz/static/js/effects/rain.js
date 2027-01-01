/**
 * 下雨特效
 * 用于雨季、忧郁氛围等场合
 */
class RainEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.raindrops = [];
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('rain-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        // 雨丝固定为浅天蓝色，不随动态主题变色
        this.rainColor = 'rgba(135, 206, 235, 0.6)';
        this.generateRaindrops();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(45, (dt) => {
            this.render(dt);
        });
        this.runner.start();
        // 与雨丝同步的循环雨声环境音
        if (window.EffectSound) {
            window.EffectSound.setAmbient('rain', true);
        }
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (window.EffectSound) {
            window.EffectSound.setAmbient('rain', false);
        }
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.raindrops = [];
        this.runner = null;
    }

    createDrop(fromTop = false) {
        return {
            x: Math.random() * (this.canvas.width + 120),
            y: fromTop ? -50 - Math.random() * this.canvas.height : Math.random() * this.canvas.height,
            length: Math.random() * 20 + 10,
            speed: Math.random() * 480 + 300,
        };
    }

    generateRaindrops() {
        this.raindrops = [];
        for (let index = 0; index < 160; index += 1) {
            this.raindrops.push(this.createDrop(true));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.raindrops.forEach((drop) => {
            drop.x *= this.canvas.width / oldWidth;
            drop.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.strokeStyle = this.rainColor;
        ctx.lineWidth = 1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let index = 0; index < this.raindrops.length; index += 1) {
            const drop = this.raindrops[index];
            drop.y += drop.speed * dt;
            drop.x -= 60 * dt;
            if (drop.y > this.canvas.height + 50) {
                Object.assign(drop, this.createDrop(true));
            }
            ctx.moveTo(drop.x, drop.y);
            ctx.lineTo(drop.x - 2, drop.y + drop.length);
        }
        ctx.stroke();
    }
}

window.RainEffect = RainEffect;
