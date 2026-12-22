/**
 * 花瓣飘落特效
 * 用于纪念、追思等温馨场合
 */
class PetalsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.petals = [];
        this.sprites = [];
        this.runner = null;
        // 花瓣柔和色系属于花朵自然语义色，不随主题变化
        this.colors = [
            '#ffb3ba', '#ffdfba', '#ffffba', '#baffc9',
            '#bae1ff', '#e6ccff', '#ffc9de', '#c9ffba',
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('petals-canvas', 9999);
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
        sprite.height = 32;
        const ctx = sprite.getContext('2d');
        ctx.translate(24, 16);
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 10.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.1)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(14, 0);
        ctx.stroke();
        return sprite;
    }

    createPetal(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 80 + 45,
            drift: (Math.random() - 0.5) * 60,
            rotation: Math.random() * 360,
            rotationSpeed: (Math.random() - 0.5) * 220,
            spriteIndex: Math.floor(Math.random() * this.colors.length),
            size: Math.random() * 8 + 8,
            opacity: Math.random() * 0.75 + 0.25,
            swayAmp: Math.random() * 24 + 10,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
        };
    }

    generatePetals() {
        this.petals = [];
        for (let index = 0; index < 68; index += 1) {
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
            const width = petal.size * 2.2;
            const height = petal.size * 1.45;
            ctx.save();
            ctx.translate(petal.x, petal.y);
            ctx.rotate((petal.rotation * Math.PI) / 180);
            ctx.globalAlpha = petal.opacity;
            ctx.drawImage(this.sprites[petal.spriteIndex], -width / 2, -height / 2, width, height);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.PetalsEffect = PetalsEffect;
