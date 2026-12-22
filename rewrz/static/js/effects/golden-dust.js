/**
 * 金色流光特效
 * 适合春节、国庆、庆典与追光类节日场景
 */
class GoldenDustEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.particles = [];
        this.sprites = [];
        this.runner = null;
        // 金色流光为固定金色语义色，不随主题变化
        this.palette = ['#ffd166', '#ffbf3c', '#ffec99', '#fff2c2'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('golden-dust-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.palette.map((hex) => window.EffectTheme.createGlowSprite(
            window.EffectTheme.parse(hex),
            { size: 48 }
        ));
        this.generateParticles();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.particles = [];
        this.sprites = [];
        this.runner = null;
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.particles.forEach((particle) => {
            particle.x *= this.canvas.width / oldWidth;
            particle.y *= this.canvas.height / oldHeight;
        });
    }

    createParticle(fromBottom = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromBottom ? this.canvas.height + Math.random() * 80 : Math.random() * this.canvas.height,
            speed: Math.random() * 45 + 18,
            drift: (Math.random() - 0.5) * 24,
            radius: Math.random() * 2.4 + 1.1,
            alpha: Math.random() * 0.35 + 0.3,
            swayAmp: Math.random() * 12 + 4,
            swaySpeed: Math.random() * 1.2 + 0.4,
            phase: Math.random() * Math.PI * 2,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
        };
    }

    generateParticles() {
        this.particles = [];
        for (let index = 0; index < 40; index += 1) {
            this.particles.push(this.createParticle(index > 20));
        }
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.particles.length; index += 1) {
            const particle = this.particles[index];
            particle.y -= particle.speed * dt;
            particle.x += (particle.drift + Math.sin(elapsed * particle.swaySpeed + particle.phase) * particle.swayAmp) * dt;
            if (particle.y < -50) {
                Object.assign(particle, this.createParticle(true));
            }
            const pulse = 0.85 + Math.sin(elapsed * 2 + particle.phase) * 0.15;
            const size = particle.radius * 12 * pulse;
            ctx.globalAlpha = particle.alpha;
            ctx.drawImage(this.sprites[particle.spriteIndex], particle.x - size / 2, particle.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.GoldenDustEffect = GoldenDustEffect;
