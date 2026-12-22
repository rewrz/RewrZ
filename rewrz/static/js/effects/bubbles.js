/**
 * 气泡特效
 * 适合儿童节、夏季与轻盈氛围
 */
class BubblesEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.bubbles = [];
        this.sprite = null;
        this.runner = null;
        this.themeSignature = '';
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('bubbles-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.refreshTheme(true);
        this.generateBubbles();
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
        this.bubbles = [];
        this.sprite = null;
        this.runner = null;
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) return;
        this.themeSignature = tokens.signature;
        const { colors, isDark } = tokens;
        const lightBase = isDark ? colors.text : colors.cardBg;
        const rimColor = window.EffectTheme.mix(lightBase, colors.primary, isDark ? 0.4 : 0.42);
        const fillColor = window.EffectTheme.mix(colors.background, colors.primary, isDark ? 0.18 : 0.12);
        this.rimColor = rimColor;

        // 预渲染气泡精灵：浅色主题也能看清轮廓，避免逐帧描边与高光
        const size = 96;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        const radius = size / 2 - 2;
        const body = ctx.createRadialGradient(center - radius * 0.25, center - radius * 0.3, radius * 0.1, center, center, radius);
        body.addColorStop(0, window.EffectTheme.rgba(fillColor, 0.12));
        body.addColorStop(0.72, window.EffectTheme.rgba(fillColor, 0.22));
        body.addColorStop(0.93, window.EffectTheme.rgba(rimColor, 0.62));
        body.addColorStop(1, window.EffectTheme.rgba(rimColor, 0));
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(center, center, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = window.EffectTheme.rgba(lightBase, 0.75);
        ctx.beginPath();
        ctx.arc(center - radius * 0.3, center - radius * 0.34, radius * 0.16, 0, Math.PI * 2);
        ctx.fill();
        this.sprite = sprite;
    }

    createBubble(fromBottom = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromBottom ? this.canvas.height + Math.random() * 60 : Math.random() * this.canvas.height,
            radius: Math.random() * 16 + 6,
            speed: Math.random() * 42 + 18,
            drift: (Math.random() - 0.5) * 14,
            swayAmp: Math.random() * 8 + 4,
            swaySpeed: Math.random() * 0.5 + 0.25,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.26 + 0.28,
        };
    }

    generateBubbles() {
        this.bubbles = [];
        for (let index = 0; index < 32; index += 1) {
            this.bubbles.push(this.createBubble(index > 18));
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
        this.bubbles.forEach((bubble) => {
            bubble.x *= ratioX;
            bubble.y *= ratioY;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.bubbles.length; index += 1) {
            const bubble = this.bubbles[index];
            bubble.y -= bubble.speed * dt;
            bubble.x += (bubble.drift + Math.sin(elapsed * bubble.swaySpeed + bubble.phase) * bubble.swayAmp) * dt;
            if (bubble.y < -40) {
                Object.assign(bubble, this.createBubble(true));
            } else if (bubble.x < -40) {
                bubble.x = this.canvas.width + 40;
            } else if (bubble.x > this.canvas.width + 40) {
                bubble.x = -40;
            }
            const size = bubble.radius * 2.6;
            ctx.globalAlpha = bubble.alpha;
            ctx.drawImage(this.sprite, bubble.x - size / 2, bubble.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.BubblesEffect = BubblesEffect;
