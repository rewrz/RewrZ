/**
 * 气球上升特效
 * 适合儿童节、生日与欢乐庆典场景
 */
class BalloonsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.balloons = [];
        this.sprites = [];
        this.runner = null;
        this.themeSignature = '';
        // 气球本体颜色属于节日语义色，不跟随主题改变
        this.palette = ['#ff6b6b', '#ffd166', '#4ecdc4', '#6ea8fe', '#c77dff', '#ff8fab'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('balloons-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        this.generateBalloons();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed, frame) => {
            if (frame % 30 === 0) this.refreshTheme();
            this.render(dt, elapsed);
        });
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.balloons = [];
        this.sprites = [];
        this.runner = null;
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) return;
        this.themeSignature = tokens.signature;
        const highlight = tokens.isDark ? tokens.colors.text : tokens.colors.cardBg;
        this.sprites = this.palette.map((hex) => this.buildSprite(hex, highlight));
    }

    buildSprite(hex, highlight) {
        const color = window.EffectTheme.parse(hex);
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 128;
        const ctx = sprite.getContext('2d');
        const cx = 48;
        const cy = 56;
        const rx = 32;
        const ry = 40;
        const gradient = ctx.createRadialGradient(cx - rx * 0.32, cy - ry * 0.36, 2, cx, cy, ry);
        gradient.addColorStop(0, window.EffectTheme.rgba(window.EffectTheme.mix(color, highlight, 0.72), 1));
        gradient.addColorStop(0.28, window.EffectTheme.rgba(color, 1));
        gradient.addColorStop(1, window.EffectTheme.rgba(window.EffectTheme.mix(color, { r: 0, g: 0, b: 0 }, 0.18), 0.95));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(cx, cy + ry);
        ctx.lineTo(cx - 5, cy + ry + 10);
        ctx.lineTo(cx + 5, cy + ry + 10);
        ctx.closePath();
        ctx.fill();
        return sprite;
    }

    createBalloon(fromBottom = false) {
        const scale = Math.random() * 0.5 + 0.55;
        return {
            x: Math.random() * this.canvas.width,
            y: fromBottom ? this.canvas.height + 90 + Math.random() * 120 : Math.random() * this.canvas.height,
            scale,
            speed: (Math.random() * 22 + 22) * scale,
            drift: (Math.random() - 0.5) * 14,
            swaySpeed: Math.random() * 0.6 + 0.35,
            phase: Math.random() * Math.PI * 2,
            stringLength: (Math.random() * 24 + 22) * scale,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
        };
    }

    generateBalloons() {
        this.balloons = [];
        for (let index = 0; index < 16; index += 1) {
            this.balloons.push(this.createBalloon(index > 8));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        const ratioX = this.canvas.width / oldWidth;
        const ratioY = this.canvas.height / oldHeight;
        this.balloons.forEach((balloon) => {
            balloon.x *= ratioX;
            balloon.y *= ratioY;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprites.length) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.balloons.length; index += 1) {
            const balloon = this.balloons[index];
            balloon.y -= balloon.speed * dt;
            if (balloon.y < -160) {
                Object.assign(balloon, this.createBalloon(true));
            }
            const swayX = Math.sin(elapsed * balloon.swaySpeed + balloon.phase) * 9 * balloon.scale;
            const x = balloon.x + swayX;
            const sprite = this.sprites[balloon.spriteIndex];
            const width = 96 * balloon.scale;
            const height = 128 * balloon.scale;
            ctx.drawImage(sprite, x - width / 2, balloon.y, width, height);

            // 气球线
            ctx.strokeStyle = window.EffectTheme.rgba(window.EffectTheme.getTokens().colors.textMuted, 0.4);
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(x, balloon.y + height * 0.86);
            ctx.quadraticCurveTo(
                x + swayX * 0.4,
                balloon.y + height + balloon.stringLength * 0.55,
                x + Math.sin(elapsed * 1.1 + balloon.phase) * 8,
                balloon.y + height + balloon.stringLength
            );
            ctx.stroke();
        }
    }
}

window.BalloonsEffect = BalloonsEffect;
