/**
 * 阳光特效
 * 用于温暖、希望、积极氛围等场合
 */
class SunshineEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.rays = [];
        this.particles = [];
        this.sunSprite = null;
        this.raySprite = null;
        this.particleSprite = null;
        this.runner = null;
        // 太阳与阳光暖色为固定自然语义色，不随主题变化
        this.sunColors = ['#FFFF99', '#FFD700', '#FFA500'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('sunshine-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.buildSprites();
        this.generateRays();
        this.generateParticles();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generateRays();
            this.generateParticles();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.rays = [];
        this.particles = [];
        this.sunSprite = null;
        this.raySprite = null;
        this.particleSprite = null;
        this.runner = null;
    }

    buildSprites() {
        const light = window.EffectTheme.parse(this.sunColors[0]);
        const mid = window.EffectTheme.parse(this.sunColors[1]);
        const deep = window.EffectTheme.parse(this.sunColors[2]);

        // 太阳光晕与主体合并为一张精灵
        const sun = document.createElement('canvas');
        sun.width = 256;
        sun.height = 256;
        const sctx = sun.getContext('2d');
        const glow = sctx.createRadialGradient(128, 128, 0, 128, 128, 128);
        glow.addColorStop(0, window.EffectTheme.rgba(light, 0.3));
        glow.addColorStop(0.5, window.EffectTheme.rgba(mid, 0.2));
        glow.addColorStop(1, window.EffectTheme.rgba(light, 0));
        sctx.fillStyle = glow;
        sctx.fillRect(0, 0, 256, 256);
        const disc = sctx.createRadialGradient(128, 128, 0, 128, 128, 42);
        disc.addColorStop(0, this.sunColors[0]);
        disc.addColorStop(0.7, this.sunColors[1]);
        disc.addColorStop(1, this.sunColors[2]);
        sctx.fillStyle = disc;
        sctx.beginPath();
        sctx.arc(128, 128, 42, 0, Math.PI * 2);
        sctx.fill();
        this.sunSprite = sun;

        // 单条阳光射线精灵，逐帧旋转复用
        const ray = document.createElement('canvas');
        ray.width = 512;
        ray.height = 96;
        const rctx = ray.getContext('2d');
        const rg = rctx.createLinearGradient(0, 0, 480, 0);
        rg.addColorStop(0, window.EffectTheme.rgba(light, 0.3));
        rg.addColorStop(0.3, window.EffectTheme.rgba(mid, 0.22));
        rg.addColorStop(0.7, window.EffectTheme.rgba(deep, 0.1));
        rg.addColorStop(1, window.EffectTheme.rgba(light, 0));
        rctx.fillStyle = rg;
        rctx.beginPath();
        rctx.moveTo(0, 36);
        rctx.lineTo(480, 12);
        rctx.lineTo(480, 84);
        rctx.lineTo(0, 60);
        rctx.closePath();
        rctx.fill();
        this.raySprite = ray;

        this.particleSprite = window.EffectTheme.createGlowSprite(mid, {
            size: 32,
            coreColor: light,
        });
    }

    generateRays() {
        this.rays = [];
        const rayCount = 12;
        for (let index = 0; index < rayCount; index += 1) {
            this.rays.push({
                angle: (index / rayCount) * Math.PI * 2,
                length: Math.random() * 200 + 300,
                width: Math.random() * 30 + 20,
                speed: (Math.random() * 0.01 + 0.006) * 60,
            });
        }
    }

    generateParticles() {
        this.particles = [];
        for (let index = 0; index < 42; index += 1) {
            this.particles.push({
                x: Math.random() * this.canvas.width,
                y: Math.random() * this.canvas.height,
                vx: (Math.random() - 0.5) * 60,
                vy: (Math.random() - 0.5) * 60,
                size: Math.random() * 3 + 1.5,
                opacity: Math.random() * 0.55 + 0.25,
            });
        }
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx || !this.sunSprite || !this.raySprite) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const centerX = width * 0.8;
        const centerY = height * 0.2;
        ctx.clearRect(0, 0, width, height);

        for (let index = 0; index < this.rays.length; index += 1) {
            const ray = this.rays[index];
            ray.angle += ray.speed * dt;
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(ray.angle);
            ctx.drawImage(this.raySprite, 0, -ray.width / 2, ray.length, ray.width);
            ctx.restore();
        }

        ctx.drawImage(this.sunSprite, centerX - 128, centerY - 128, 256, 256);

        for (let index = 0; index < this.particles.length; index += 1) {
            const particle = this.particles[index];
            particle.x += particle.vx * dt;
            particle.y += particle.vy * dt;
            if (particle.x < 0) {
                particle.x = 0;
                particle.vx = Math.abs(particle.vx);
            } else if (particle.x > width) {
                particle.x = width;
                particle.vx = -Math.abs(particle.vx);
            }
            if (particle.y < 0) {
                particle.y = 0;
                particle.vy = Math.abs(particle.vy);
            } else if (particle.y > height) {
                particle.y = height;
                particle.vy = -Math.abs(particle.vy);
            }
            const size = particle.size * 6;
            ctx.globalAlpha = particle.opacity;
            ctx.drawImage(this.particleSprite, particle.x - size / 2, particle.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.SunshineEffect = SunshineEffect;
