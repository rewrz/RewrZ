/**
 * 烟花特效
 * 用于节日庆典、新年等喜庆场合
 */
class FireworksEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.fireworks = [];
        this.particles = [];
        this.glowSprites = new Map();
        this.runner = null;
        this.intervalId = null;
        // 烟花多色为节日语义色，不随主题变化
        this.colors = [
            '#ff1744', '#ff9800', '#ffeb3b', '#4caf50',
            '#2196f3', '#9c27b0', '#e91e63', '#00bcd4',
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('fireworks-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.runner = window.EffectTheme.createRunner(45, (dt) => this.render(dt));
        this.runner.start();

        // 每2-4秒发射一次烟花
        this.intervalId = setInterval(() => {
            this.createFirework();
        }, Math.random() * 2000 + 2000);
        this.createFirework();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.fireworks = [];
        this.particles = [];
        this.glowSprites.clear();
        this.runner = null;
    }

    getGlowSprite(hex) {
        if (!this.glowSprites.has(hex)) {
            const color = window.EffectTheme.parse(hex);
            this.glowSprites.set(hex, window.EffectTheme.createGlowSprite(color, { size: 48 }));
        }
        return this.glowSprites.get(hex);
    }

    createFirework() {
        if (!this.canvas) return;
        this.fireworks.push({
            x: Math.random() * this.canvas.width,
            y: this.canvas.height,
            targetY: Math.random() * this.canvas.height * 0.5 + 50,
            vx: (Math.random() - 0.5) * 180,
            vy: -(Math.random() * 420 + 480),
            color: this.colors[Math.floor(Math.random() * this.colors.length)],
            trail: [],
        });
    }

    createExplosion(x, y, color) {
        const count = Math.floor(30 + Math.random() * 20);
        const sprite = this.getGlowSprite(color);
        for (let index = 0; index < count; index += 1) {
            const angle = (Math.PI * 2 * index) / count;
            const velocity = Math.random() * 320 + 110;
            this.particles.push({
                x,
                y,
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity,
                sprite,
                alpha: 1,
                decay: Math.random() * 0.7 + 0.5,
                size: Math.random() * 4 + 3,
            });
        }
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (let index = this.fireworks.length - 1; index >= 0; index -= 1) {
            const firework = this.fireworks[index];
            // 更新位置
            firework.x += firework.vx * dt;
            firework.y += firework.vy * dt;
            firework.vy += 420 * dt;
            firework.trail.push({ x: firework.x, y: firework.y });
            if (firework.trail.length > 10) firework.trail.shift();

            ctx.strokeStyle = firework.color;
            ctx.lineWidth = 2;
            ctx.globalAlpha = 0.7;
            ctx.beginPath();
            for (let j = 0; j < firework.trail.length; j += 1) {
                const point = firework.trail[j];
                if (j === 0) ctx.moveTo(point.x, point.y);
                else ctx.lineTo(point.x, point.y);
            }
            ctx.stroke();

            if (firework.y <= firework.targetY || firework.vy >= 0) {
                this.createExplosion(firework.x, firework.y, firework.color);
                this.fireworks.splice(index, 1);
            }
        }

        for (let index = this.particles.length - 1; index >= 0; index -= 1) {
            const particle = this.particles[index];
            particle.x += particle.vx * dt;
            particle.y += particle.vy * dt;
            particle.vy += 180 * dt;
            particle.alpha -= particle.decay * dt;
            if (particle.alpha <= 0) {
                this.particles.splice(index, 1);
                continue;
            }
            const size = particle.size * 2.4 * (0.5 + particle.alpha * 0.55);
            ctx.globalAlpha = particle.alpha;
            ctx.drawImage(particle.sprite, particle.x - size / 2, particle.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.FireworksEffect = FireworksEffect;
