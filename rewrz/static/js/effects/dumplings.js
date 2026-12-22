/**
 * 饺子飘落特效
 * 适合冬至与北方团圆场景
 */

class DumplingsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprite = null;
        this.animationId = null;
        this.themeSignature = '';
        this.width = 0;
        this.height = 0;
        this.elapsed = 0;
        this.lastTimestamp = performance.now();
        this.lastRenderAt = 0;
        this.pendingMs = 0;
        this.frameCount = 0;
        this.itemCount = 20;
    }

    init() {
        this.createCanvas();
        this.refreshTheme(true);
        for (let index = 0; index < this.itemCount; index += 1) {
            this.items.push(this.createItem(false));
        }
        this.lastTimestamp = performance.now();
        this.animate();
    }

    stop() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        if (this.canvas) {
            this.canvas.remove();
            this.canvas = null;
        }
        this.items = [];
        this.sprite = null;
        this.ctx = null;
    }

    createCanvas() {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'dumplings-canvas';
        this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998;';
        this.ctx = this.canvas.getContext('2d');
        document.body.appendChild(this.canvas);
        this.resizeCanvas();
        this.handleWindowResize = () => this.resizeCanvas();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.width || window.innerWidth;
        const oldHeight = this.height || window.innerHeight;
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        const ratioX = oldWidth > 0 ? this.width / oldWidth : 1;
        const ratioY = oldHeight > 0 ? this.height / oldHeight : 1;
        this.items.forEach((item) => {
            item.x *= ratioX;
            item.y *= ratioY;
        });
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) {
            return;
        }
        this.themeSignature = tokens.signature;
        const { colors, isDark } = tokens;
        // 饺子主体取浅色面皮基调：浅色主题偏卡片白，深色主题偏文字浅色，保证两种主题下都有轮廓感
        const body = isDark
            ? window.EffectTheme.mix(colors.background, colors.text, 0.58)
            : window.EffectTheme.mix(colors.background, colors.cardBg, 0.85);
        this.spriteColors = {
            body,
            highlight: isDark
                ? window.EffectTheme.mix(body, colors.text, 0.45)
                : window.EffectTheme.mix(body, colors.cardBg, 0.7),
            shade: window.EffectTheme.mix(body, colors.background, isDark ? 0.35 : 0.12),
            outline: window.EffectTheme.mix(body, colors.text, isDark ? 0.4 : 0.35),
            crease: window.EffectTheme.mix(body, colors.text, isDark ? 0.3 : 0.22),
        };
        this.sprite = this.buildSprite();
    }

    buildSprite() {
        const size = 128;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const colors = this.spriteColors;
        const cx = size / 2;
        const cy = size / 2 + 6;
        const w = 48;
        const h = 32;

        const bodyPath = () => {
            ctx.beginPath();
            ctx.moveTo(cx - w, cy + h * 0.25);
            ctx.bezierCurveTo(cx - w * 0.92, cy - h * 0.55, cx - w * 0.45, cy - h, cx, cy - h);
            ctx.bezierCurveTo(cx + w * 0.45, cy - h, cx + w * 0.92, cy - h * 0.55, cx + w, cy + h * 0.25);
            ctx.bezierCurveTo(cx + w * 0.55, cy + h * 0.85, cx - w * 0.55, cy + h * 0.85, cx - w, cy + h * 0.25);
            ctx.closePath();
        };

        const fill = ctx.createLinearGradient(0, cy - h, 0, cy + h);
        fill.addColorStop(0, window.EffectTheme.rgba(colors.highlight, 1));
        fill.addColorStop(0.55, window.EffectTheme.rgba(colors.body, 1));
        fill.addColorStop(1, window.EffectTheme.rgba(colors.shade, 1));
        ctx.fillStyle = fill;
        bodyPath();
        ctx.fill();

        ctx.strokeStyle = window.EffectTheme.rgba(colors.outline, 0.55);
        ctx.lineWidth = 3;
        bodyPath();
        ctx.stroke();

        // 顶部褶皱
        ctx.strokeStyle = window.EffectTheme.rgba(colors.outline, 0.42);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        [-0.62, -0.32, 0, 0.32, 0.62].forEach((ratio) => {
            const x = cx + ratio * w * 0.85;
            const topY = cy - h * Math.sqrt(Math.max(0.15, 1 - ratio * ratio * 0.85));
            const bend = ratio >= 0 ? 1 : -1;
            ctx.beginPath();
            ctx.moveTo(x, topY + 3);
            ctx.quadraticCurveTo(x + bend * 5, topY + 11, x + bend * 2, topY + 17);
            ctx.stroke();
        });

        // 底部收口弧线
        ctx.strokeStyle = window.EffectTheme.rgba(colors.crease, 0.28);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.62, cy + h * 0.58);
        ctx.quadraticCurveTo(cx, cy + h * 0.8, cx + w * 0.62, cy + h * 0.58);
        ctx.stroke();
        return sprite;
    }

    createItem(fromTop = false) {
        return {
            x: Math.random() * this.width,
            y: fromTop ? -30 - Math.random() * 80 : Math.random() * this.height,
            size: Math.random() * 12 + 12,
            speed: Math.random() * 32 + 28,
            rotation: (Math.random() - 0.5) * 1.2,
            spin: (Math.random() - 0.5) * 0.9,
            drift: (Math.random() - 0.5) * 16,
            swayAmp: Math.random() * 12 + 6,
            swaySpeed: 0.4 + Math.random() * 0.5,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.2 + 0.76,
        };
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const deltaMs = Math.min(now - this.lastTimestamp, 50);
        this.lastTimestamp = now;
        this.pendingMs += deltaMs;
        // 限制约 60fps，避免高刷屏做无效重绘
        if (now - this.lastRenderAt < 15) {
            return;
        }
        this.lastRenderAt = now;
        const stepMs = Math.min(this.pendingMs, 50);
        this.pendingMs = 0;
        const dt = stepMs / 1000;
        this.elapsed += dt;

        this.frameCount += 1;
        if (this.frameCount % 60 === 0) {
            this.refreshTheme();
        }

        const ctx = this.ctx;
        const sprite = this.sprite;
        if (!ctx || !sprite) {
            return;
        }
        ctx.clearRect(0, 0, this.width, this.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.y += item.speed * dt;
            item.rotation += item.spin * dt;
            item.x += (item.drift + Math.sin(this.elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            if (item.y > this.height + 40) {
                Object.assign(item, this.createItem(true));
            } else if (item.x < -50) {
                item.x = this.width + 50;
            } else if (item.x > this.width + 50) {
                item.x = -50;
            }
            const drawSize = item.size * 2.4;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(item.rotation);
            ctx.globalAlpha = item.alpha;
            ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.DumplingsEffect = DumplingsEffect;
