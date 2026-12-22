/**
 * 樱花飞舞特效
 * 用于春季、浪漫场合
 */
class SakuraEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.petals = [];
        this.sprites = [];
        this.runner = null;
        // 樱花粉色系属于固定植物语义色，不随主题变化
        this.colors = [
            '#ffb3d9', '#ffc0cb', '#ffb6c1', '#ffd1dc',
            '#ffe4e1', '#fff0f5', '#f8f8ff', '#ffffff',
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('sakura-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.colors.map((hex) => this.buildSprite(hex));
        this.generatePetals();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.petals = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprite(hex) {
        const sprite = document.createElement('canvas');
        sprite.width = 48;
        sprite.height = 48;
        const ctx = sprite.getContext('2d');
        ctx.translate(24, 24);
        const size = 16;
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.moveTo(0, size * 0.3);
        ctx.bezierCurveTo(-size * 0.5, -size * 0.3, -size, -size * 0.3, -size * 0.5, 0);
        ctx.bezierCurveTo(-size, size * 0.3, -size * 0.5, size * 0.6, 0, size);
        ctx.bezierCurveTo(size * 0.5, size * 0.6, size, size * 0.3, size * 0.5, 0);
        ctx.bezierCurveTo(size, -size * 0.3, size * 0.5, -size * 0.3, 0, size * 0.3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 182, 193, 0.5)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.2);
        ctx.lineTo(0, size * 0.8);
        ctx.stroke();
        return sprite;
    }

    createPetal(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 70 + 50,
            drift: (Math.random() - 0.5) * 56,
            rotation: Math.random() * 360,
            rotationSpeed: (Math.random() - 0.5) * 240,
            spriteIndex: Math.floor(Math.random() * this.colors.length),
            size: Math.random() * 8 + 5,
            opacity: Math.random() * 0.75 + 0.25,
            swayAmp: Math.random() * 24 + 10,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
        };
    }

    generatePetals() {
        this.petals = [];
        for (let index = 0; index < 46; index += 1) {
            this.petals.push(this.createPetal(false));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.petals.forEach((petal) => {
            petal.x *= this.canvas.width / oldWidth;
            petal.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.petals.length; index += 1) {
            const petal = this.petals[index];
            petal.x += (petal.drift + Math.sin(elapsed * petal.swaySpeed + petal.phase) * petal.swayAmp) * dt;
            petal.y += petal.speed * dt;
            petal.rotation += petal.rotationSpeed * dt;
            if (petal.y > this.canvas.height + 50) {
                Object.assign(petal, this.createPetal(true));
            } else if (petal.x < -60) {
                petal.x = this.canvas.width + 60;
            } else if (petal.x > this.canvas.width + 60) {
                petal.x = -60;
            }
            const drawSize = petal.size * 2.5;
            ctx.save();
            ctx.translate(petal.x, petal.y);
            ctx.rotate((petal.rotation * Math.PI) / 180);
            ctx.globalAlpha = petal.opacity;
            ctx.drawImage(this.sprites[petal.spriteIndex], -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.SakuraEffect = SakuraEffect;
