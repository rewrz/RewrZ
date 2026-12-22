/**
 * 爆竹特效
 * 用于新年、庆祝等场合
 */
class FirecrackersEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.crackers = [];
        this.sparks = [];
        this.glowSprites = new Map();
        this.runner = null;
        this.intervalId = null;
        // 爆竹火花红、橙、黄、白为固定火焰语义色
        this.colors = ['#ff4444', '#ff8800', '#ffff00', '#ffffff'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('firecrackers-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.runner = window.EffectTheme.createRunner(45, (dt) => this.render(dt));
        this.runner.start();

        this.intervalId = setInterval(() => {
            this.createFirecracker();
        }, Math.random() * 2000 + 1000);
        this.createFirecracker();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.crackers = [];
        this.sparks = [];
        this.glowSprites.clear();
        this.ctx = null;
        this.runner = null;
    }

    getGlowSprite(hex) {
        if (!this.glowSprites.has(hex)) {
            const color = window.EffectTheme.parse(hex);
            this.glowSprites.set(hex, window.EffectTheme.createGlowSprite(color, { size: 48 }));
        }
        return this.glowSprites.get(hex);
    }

    createFirecracker() {
        if (!this.canvas) return;
        const x = Math.random() * this.canvas.width;
        const y = this.canvas.height - 50;
        const bursts = Math.floor(5 + Math.random() * 10);
        for (let index = 0; index < bursts; index += 1) {
            setTimeout(() => {
                if (!this.ctx) return;
                this.explode(x + (Math.random() - 0.5) * 100, y - Math.random() * 200);
            }, index * (50 + Math.random() * 100));
        }
    }

    explode(x, y) {
        const sparkCount = Math.floor(15 + Math.random() * 15);
        for (let index = 0; index < sparkCount; index += 1) {
            const angle = (Math.PI * 2 * index) / sparkCount + (Math.random() - 0.5) * 0.5;
            const velocity = Math.random() * 460 + 220;
            const color = this.colors[Math.floor(Math.random() * this.colors.length)];
            this.sparks.push({
                x,
                y,
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity,
                color,
                sprite: this.getGlowSprite(color),
                life: 1,
                decay: Math.random() * 0.6 + 0.5,
                size: Math.random() * 3 + 2.5,
                trail: [],
            });
        }
        const flashColor = this.colors[3];
        this.crackers.push({
            x,
            y,
            size: 20 + Math.random() * 30,
            life: 1,
            decay: 4.5,
            sprite: this.getGlowSprite(flashColor),
        });
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (let index = this.crackers.length - 1; index >= 0; index -= 1) {
            const cracker = this.crackers[index];
            const size = cracker.size * (1.5 - cracker.life * 0.5) * 2.6;
            ctx.globalAlpha = Math.max(0, cracker.life);
            ctx.drawImage(cracker.sprite, cracker.x - size / 2, cracker.y - size / 2, size, size);
            cracker.life -= cracker.decay * dt;
            if (cracker.life <= 0) this.crackers.splice(index, 1);
        }

        for (let index = this.sparks.length - 1; index >= 0; index -= 1) {
            const spark = this.sparks[index];
            spark.trail.push({ x: spark.x, y: spark.y, life: spark.life });
            if (spark.trail.length > 8) spark.trail.shift();

            for (let j = 0; j < spark.trail.length; j += 1) {
                const point = spark.trail[j];
                const ratio = j / spark.trail.length;
                ctx.globalAlpha = Math.max(0, point.life * ratio * 0.6);
                ctx.fillStyle = spark.color;
                ctx.beginPath();
                ctx.arc(point.x, point.y, spark.size * ratio * 0.8, 0, Math.PI * 2);
                ctx.fill();
            }

            spark.x += spark.vx * dt;
            spark.y += spark.vy * dt;
            spark.vy += 460 * dt;
            spark.vx *= Math.pow(0.97, dt * 60);
            spark.life -= spark.decay * dt;

            if (spark.life <= 0) {
                this.sparks.splice(index, 1);
                continue;
            }
            const size = spark.size * 3.2;
            ctx.globalAlpha = spark.life;
            ctx.drawImage(spark.sprite, spark.x - size / 2, spark.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.FirecrackersEffect = FirecrackersEffect;
