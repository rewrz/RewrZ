/**
 * 元宝飘落特效
 * 适合破五、财运与新春场景
 */
class IngotsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.glowSprite = null;
        this.sparkleSprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('ingots-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildSprite();
        this.glowSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#ffd166'), {
            size: 64,
            stops: [
                [0, window.EffectTheme.parse('#fff3c4'), 0.35],
                [0.45, window.EffectTheme.parse('#ffd166'), 0.12],
                [1, window.EffectTheme.parse('#ffd166'), 0],
            ],
        });
        this.sparkleSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#fff6d5'), {
            size: 32,
            coreColor: { r: 255, g: 255, b: 255 },
        });
        for (let index = 0; index < 24; index += 1) {
            this.items.push(this.createIngot(index > 10));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.items = [];
        this.sprite = null;
        this.glowSprite = null;
        this.sparkleSprite = null;
        this.runner = null;
    }

    buildSprite() {
        // 金元宝的金色为固定语义色，不随主题变化
        const color = window.EffectTheme.parse('#f6c453');
        const highlight = window.EffectTheme.mix(color, { r: 255, g: 248, b: 210 }, 0.68);
        const deep = window.EffectTheme.mix(color, { r: 145, g: 92, b: 10 }, 0.4);
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 76;
        const ctx = sprite.getContext('2d');
        ctx.translate(48, 40);

        ctx.fillStyle = window.EffectTheme.rgba(deep, 1);
        ctx.beginPath();
        ctx.moveTo(-34, 6);
        ctx.quadraticCurveTo(-15, -20, 0, -7);
        ctx.quadraticCurveTo(15, -20, 34, 6);
        ctx.quadraticCurveTo(14, 24, 0, 17);
        ctx.quadraticCurveTo(-14, 24, -34, 6);
        ctx.fill();

        const body = ctx.createLinearGradient(0, -16, 0, 22);
        body.addColorStop(0, '#ffe28a');
        body.addColorStop(0.48, '#f6c453');
        body.addColorStop(1, '#c98a1b');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(-30, 3);
        ctx.quadraticCurveTo(-13, -18, 0, -6);
        ctx.quadraticCurveTo(13, -18, 30, 3);
        ctx.quadraticCurveTo(12, 19, 0, 13);
        ctx.quadraticCurveTo(-12, 19, -30, 3);
        ctx.fill();

        // 高光与金边
        ctx.fillStyle = window.EffectTheme.rgba(highlight, 0.7);
        ctx.beginPath();
        ctx.ellipse(-10, -7, 8, 4.2, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 250, 220, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-27, 3);
        ctx.quadraticCurveTo(-12, -15, 0, -4);
        ctx.quadraticCurveTo(12, -15, 27, 3);
        ctx.stroke();
        return sprite;
    }

    createIngot(fromTop = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -30 - Math.random() * 140 : Math.random() * this.canvas.height,
            speed: Math.random() * 68 + 44,
            vx: (Math.random() - 0.5) * 30,
            size: Math.random() * 9 + 13,
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 1.1,
            flip: Math.random() < 0.5 ? -1 : 1,
            swayAmp: Math.random() * 10 + 4,
            swaySpeed: Math.random() * 0.7 + 0.3,
            phase: Math.random() * Math.PI * 2,
        };
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.items.forEach((item) => {
            item.x *= this.canvas.width / oldWidth;
            item.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.y += item.speed * dt;
            item.x += (item.vx + Math.sin(elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 40) {
                Object.assign(item, this.createIngot(true));
            }
            const drawSize = item.size * 2.6;
            const glowSize = drawSize * 1.5;
            ctx.globalAlpha = 0.22 + Math.sin(elapsed * 2 + item.phase) * 0.06;
            ctx.drawImage(this.glowSprite, item.x - glowSize / 2, item.y - glowSize / 2, glowSize, glowSize);
            ctx.globalAlpha = 1;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(Math.sin(item.rotation) * 0.5);
            ctx.scale(item.flip, 1);
            ctx.drawImage(this.sprite, -drawSize / 2, -drawSize * 0.42, drawSize, drawSize * 0.84);
            ctx.restore();
            // 偶尔闪烁的高光点
            const shine = Math.sin(elapsed * 3.2 + item.phase * 1.7);
            if (shine > 0.72) {
                const sparkleSize = drawSize * 0.55 * (shine - 0.72) / 0.28;
                ctx.globalAlpha = 0.85;
                ctx.drawImage(
                    this.sparkleSprite,
                    item.x - drawSize * 0.16 - sparkleSize / 2,
                    item.y - drawSize * 0.28 - sparkleSize / 2,
                    sparkleSize,
                    sparkleSize
                );
                ctx.globalAlpha = 1;
            }
        }
    }
}

window.IngotsEffect = IngotsEffect;
