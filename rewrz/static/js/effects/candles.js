/**
 * 精美蜡烛摇曳特效
 * 用于纪念日、哀悼等肃穆场合
 */
class CandlesEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.candles = [];
        this.waxDrops = [];
        this.particles = [];
        this.flameSprite = null;
        this.glowSprite = null;
        this.runner = null;
        // 烛火暖色与蜡烛本体为写实语义色，不随主题变色
        this.flamePalette = ['#ff8c42', '#ff6b35', '#d63031', '#ffd93d', '#fff3a0'];
        this.waxPalette = [
            { r: 255, g: 248, b: 220 },
            { r: 245, g: 222, b: 179 },
            { r: 255, g: 239, b: 213 },
            { r: 250, g: 235, b: 215 },
            { r: 255, g: 228, b: 196 },
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('candles-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.buildSprites();
        this.generateCandles();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generateCandles();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.candles = [];
        this.waxDrops = [];
        this.particles = [];
        this.flameSprite = null;
        this.glowSprite = null;
        this.runner = null;
    }

    buildSprites() {
        const flame = document.createElement('canvas');
        flame.width = 64;
        flame.height = 96;
        const fctx = flame.getContext('2d');
        const outer = fctx.createRadialGradient(32, 48, 2, 32, 48, 30);
        outer.addColorStop(0, this.flamePalette[0]);
        outer.addColorStop(0.7, this.flamePalette[1]);
        outer.addColorStop(1, this.flamePalette[2]);
        fctx.fillStyle = outer;
        fctx.beginPath();
        fctx.ellipse(32, 48, 14, 30, 0, 0, Math.PI * 2);
        fctx.fill();
        const middle = fctx.createRadialGradient(32, 50, 1, 32, 50, 22);
        middle.addColorStop(0, this.flamePalette[3]);
        middle.addColorStop(0.6, this.flamePalette[0]);
        middle.addColorStop(1, window.EffectTheme.rgba(window.EffectTheme.parse(this.flamePalette[1]), 0.8));
        fctx.fillStyle = middle;
        fctx.beginPath();
        fctx.ellipse(32, 50, 10, 24, 0, 0, Math.PI * 2);
        fctx.fill();
        const core = fctx.createRadialGradient(32, 52, 1, 32, 52, 17);
        core.addColorStop(0, this.flamePalette[4]);
        core.addColorStop(0.5, this.flamePalette[3]);
        core.addColorStop(1, window.EffectTheme.rgba(window.EffectTheme.parse(this.flamePalette[3]), 0.6));
        fctx.fillStyle = core;
        fctx.beginPath();
        fctx.ellipse(32, 52, 5.5, 17, 0, 0, Math.PI * 2);
        fctx.fill();
        this.flameSprite = flame;

        this.glowSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse(this.flamePalette[0]), {
            size: 128,
            stops: [
                [0, window.EffectTheme.parse(this.flamePalette[0]), 0.15],
                [0.3, window.EffectTheme.parse(this.flamePalette[1]), 0.08],
                [1, window.EffectTheme.parse(this.flamePalette[1]), 0],
            ],
        });
    }

    generateCandles() {
        this.candles = [];
        this.waxDrops = [];
        const addCandle = (x) => {
            const height = 60 + Math.random() * 40;
            this.candles.push({
                x,
                y: this.canvas.height - 60 - Math.random() * 40,
                height,
                width: 10 + Math.random() * 6,
                flameHeight: 15 + Math.random() * 10,
                flameWidth: 6 + Math.random() * 3,
                flameOffset: 0,
                flickerSpeed: 0.015 + Math.random() * 0.02,
                flickerIntensity: 0.8 + Math.random() * 0.4,
                baseFlameHeight: 15 + Math.random() * 10,
                waxColor: this.waxPalette[Math.floor(Math.random() * this.waxPalette.length)],
                lastWaxDrop: 0,
                phase: Math.random() * Math.PI * 2,
            });
        };
        addCandle(30 + Math.random() * 20);
        addCandle(70 + Math.random() * 20);
        addCandle(this.canvas.width - 30 - Math.random() * 20);
        addCandle(this.canvas.width - 70 - Math.random() * 20);
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        this.candles.forEach((candle) => {
            const flicker1 = Math.sin(elapsed * candle.flickerSpeed * 60 + candle.phase) * candle.flickerIntensity;
            const flicker2 = Math.sin(elapsed * candle.flickerSpeed * 80 + 1.5 + candle.phase) * candle.flickerIntensity * 0.7;
            const flicker3 = Math.sin(elapsed * candle.flickerSpeed * 100 + 3 + candle.phase) * candle.flickerIntensity * 0.5;
            candle.flameOffset = (flicker1 + flicker2 + flicker3) * 2;
            candle.flameHeight = candle.baseFlameHeight + (flicker1 + flicker2) * 3;

            const wax = candle.waxColor;
            const left = candle.x - candle.width / 2;
            const top = candle.y - candle.height;
            // 蜡烛主体：平涂 + 明暗两侧，避免逐帧创建线性渐变
            ctx.fillStyle = `rgb(${wax.r}, ${wax.g}, ${wax.b})`;
            ctx.fillRect(left, top, candle.width, candle.height);
            ctx.fillStyle = `rgba(${Math.max(0, wax.r - 26)}, ${Math.max(0, wax.g - 26)}, ${Math.max(0, wax.b - 26)}, 0.55)`;
            ctx.fillRect(left, top, candle.width * 0.3, candle.height);
            ctx.fillStyle = `rgba(255, 255, 255, 0.35)`;
            ctx.fillRect(left + candle.width * 0.72, top, candle.width * 0.28, candle.height);
            ctx.fillStyle = `rgba(${Math.max(0, wax.r - 34)}, ${Math.max(0, wax.g - 34)}, ${Math.max(0, wax.b - 34)}, 1)`;
            ctx.fillRect(left, top, candle.width, 6);

            // 烛芯
            ctx.fillStyle = '#2c1810';
            ctx.fillRect(candle.x - 0.5, top - 3, 1, 8);

            const flameX = candle.x + candle.flameOffset;
            const flameY = candle.y - candle.height - candle.flameHeight;

            // 光晕 + 火焰精灵
            const glowSize = 190;
            ctx.globalAlpha = 0.85;
            ctx.drawImage(this.glowSprite, flameX - glowSize / 2, flameY - glowSize / 2, glowSize, glowSize);
            const flameW = candle.flameWidth * 4.6;
            const flameH = candle.flameHeight * 2.9;
            ctx.globalAlpha = 1;
            ctx.drawImage(this.flameSprite, flameX - flameW / 2, flameY - flameH * 0.46, flameW, flameH);

            // 蜡滴
            if (Math.random() < 0.12 * dt && elapsed * 1000 - candle.lastWaxDrop > 3000) {
                this.waxDrops.push({
                    x: candle.x + (Math.random() - 0.5) * candle.width,
                    y: top + 5,
                    speed: (Math.random() * 30 + 30),
                    size: 2 + Math.random() * 3,
                    color: candle.waxColor,
                    life: 1,
                });
                candle.lastWaxDrop = elapsed * 1000;
            }
            // 火星粒子
            if (Math.random() < 18 * dt) {
                const color = Math.random() > 0.7 ? this.flamePalette[4] : this.flamePalette[1];
                this.particles.push({
                    x: flameX + (Math.random() - 0.5) * 6,
                    y: flameY + Math.random() * 10,
                    vx: (Math.random() - 0.5) * 30,
                    vy: -30 - Math.random() * 90,
                    size: 1 + Math.random() * 2,
                    life: 1,
                    decay: 1.2 + Math.random() * 1.8,
                    color,
                });
            }
        });

        this.waxDrops = this.waxDrops.filter((drop) => {
            drop.y += drop.speed * dt;
            drop.life -= 0.3 * dt;
            if (drop.life <= 0 || drop.y >= this.canvas.height) return false;
            ctx.fillStyle = `rgba(${drop.color.r}, ${drop.color.g}, ${drop.color.b}, ${drop.life})`;
            ctx.beginPath();
            ctx.arc(drop.x, drop.y, drop.size, 0, Math.PI * 2);
            ctx.fill();
            return true;
        });

        this.particles = this.particles.filter((particle) => {
            particle.x += particle.vx * dt;
            particle.y += particle.vy * dt;
            particle.vy -= 60 * dt;
            particle.life -= particle.decay * dt;
            if (particle.life <= 0) return false;
            ctx.globalAlpha = Math.max(0, particle.life);
            ctx.fillStyle = particle.color;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, particle.size * particle.life, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            return true;
        });
    }
}

window.CandlesEffect = CandlesEffect;
