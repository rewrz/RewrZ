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
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('rain-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        this.generateRaindrops();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(45, (dt, elapsed, frame) => {
            if (frame % 45 === 0) this.refreshTheme();
            this.render(dt);
        });
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.raindrops = [];
        this.runner = null;
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) return;
        this.themeSignature = tokens.signature;
        const { colors, isDark } = tokens;
        // 雨水为中性自然元素，按主题明暗取色，避免浅色背景上看不见雨丝
        const color = window.EffectTheme.mix(colors.background, colors.textMuted, isDark ? 0.62 : 0.5);
        this.rainColor = window.EffectTheme.rgba(color, isDark ? 0.55 : 0.42);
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
