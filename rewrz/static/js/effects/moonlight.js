/**
 * 月光特效
 * 适合中秋、冬至与夜景静态氛围
 */

class MoonlightEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.haloSprite = null;
        this.moonSprite = null;
        this.starSprite = null;
        this.stars = [];
        this.animationId = null;
        this.width = 0;
        this.height = 0;
        this.elapsed = 0;
        this.lastTimestamp = performance.now();
        this.lastRenderAt = 0;
        this.pendingMs = 0;
    }

    init() {
        this.createCanvas();
        this.haloSprite = this.buildHaloSprite();
        this.moonSprite = this.buildMoonSprite();
        this.starSprite = this.buildStarSprite();
        this.generateStars();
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
        this.haloSprite = null;
        this.moonSprite = null;
        this.starSprite = null;
        this.ctx = null;
    }

    createCanvas() {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'moonlight-canvas';
        this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9996;';
        this.ctx = this.canvas.getContext('2d');
        document.body.appendChild(this.canvas);
        this.resizeCanvas();
        this.handleWindowResize = () => this.resizeCanvas();
    }

    resizeCanvas() {
        if (!this.canvas) return;
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
    }

    buildHaloSprite() {
        const size = 256;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        // 月光暖金色固定，不随动态主题变色
        const color = { r: 255, g: 244, b: 190 };
        const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
        gradient.addColorStop(0, window.EffectTheme.rgba(color, 0.45));
        gradient.addColorStop(0.28, window.EffectTheme.rgba(color, 0.2));
        gradient.addColorStop(0.62, window.EffectTheme.rgba(color, 0.06));
        gradient.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        return sprite;
    }

    buildMoonSprite() {
        const size = 128;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        const radius = 48;
        const highlight = { r: 255, g: 253, b: 240 };
        const body = { r: 255, g: 241, b: 191 };
        const edge = { r: 245, g: 219, b: 143 };

        const gradient = ctx.createRadialGradient(
            center - radius * 0.28,
            center - radius * 0.28,
            radius * 0.12,
            center,
            center,
            radius
        );
        gradient.addColorStop(0, window.EffectTheme.rgba(highlight, 1));
        gradient.addColorStop(0.58, window.EffectTheme.rgba(body, 1));
        gradient.addColorStop(1, window.EffectTheme.rgba(edge, 1));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(center, center, radius, 0, Math.PI * 2);
        ctx.fill();

        // 月海暗纹
        const craters = [
            [-radius * 0.22, -radius * 0.08, radius * 0.16],
            [radius * 0.2, radius * 0.1, radius * 0.12],
            [radius * 0.02, -radius * 0.27, radius * 0.09],
        ];
        ctx.fillStyle = 'rgba(220, 199, 138, 0.24)';
        craters.forEach(([offsetX, offsetY, craterRadius]) => {
            ctx.beginPath();
            ctx.arc(center + offsetX, center + offsetY, craterRadius, 0, Math.PI * 2);
            ctx.fill();
        });
        return sprite;
    }

    buildStarSprite() {
        const size = 16;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        const color = { r: 255, g: 243, b: 210 };
        const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
        gradient.addColorStop(0, window.EffectTheme.rgba(color, 0.95));
        gradient.addColorStop(0.32, window.EffectTheme.rgba(color, 0.55));
        gradient.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        return sprite;
    }

    generateStars() {
        this.stars = [];
        for (let index = 0; index < 14; index += 1) {
            this.stars.push({
                nx: 0.04 + Math.random() * 0.92,
                ny: 0.04 + Math.random() * 0.56,
                size: Math.random() * 4 + 2.5,
                phase: Math.random() * Math.PI * 2,
                speed: Math.random() * 0.8 + 0.35,
                alpha: Math.random() * 0.5 + 0.35,
            });
        }
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const deltaMs = Math.min(now - this.lastTimestamp, 50);
        this.lastTimestamp = now;
        this.pendingMs += deltaMs;
        // 月光变化极慢，30fps 足够且能显著降低开销
        if (now - this.lastRenderAt < 32) {
            return;
        }
        this.lastRenderAt = now;
        const stepMs = Math.min(this.pendingMs, 50);
        this.pendingMs = 0;
        this.elapsed += stepMs / 1000;

        const ctx = this.ctx;
        if (!ctx || !this.moonSprite || !this.haloSprite || !this.starSprite) {
            return;
        }
        const width = this.width;
        const height = this.height;
        ctx.clearRect(0, 0, width, height);

        // 星点
        for (let index = 0; index < this.stars.length; index += 1) {
            const star = this.stars[index];
            const twinkle = 0.55 + Math.sin(this.elapsed * star.speed + star.phase) * 0.45;
            const alpha = star.alpha * twinkle;
            if (alpha <= 0.02) continue;
            ctx.globalAlpha = alpha;
            const x = star.nx * width;
            const y = star.ny * height;
            ctx.drawImage(this.starSprite, x - star.size / 2, y - star.size / 2, star.size, star.size);
        }

        const moonX = Math.max(width * 0.82, 70);
        const moonY = Math.max(height * 0.18, 70);
        const radius = Math.max(38, Math.min(width, height) * 0.055);

        // 光晕呼吸
        const haloSize = radius * 7;
        ctx.globalAlpha = 0.62 + Math.sin(this.elapsed * 0.8) * 0.18;
        ctx.drawImage(this.haloSprite, moonX - haloSize / 2, moonY - haloSize / 2, haloSize, haloSize);

        const moonSize = radius * (128 / 48);
        ctx.globalAlpha = 1;
        ctx.drawImage(this.moonSprite, moonX - moonSize / 2, moonY - moonSize / 2, moonSize, moonSize);
    }
}

window.MoonlightEffect = MoonlightEffect;
