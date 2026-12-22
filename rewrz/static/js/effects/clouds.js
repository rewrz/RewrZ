/**
 * 云雾特效
 * 用于神秘、梦幻氛围等场合
 */

class CloudsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.clouds = [];
        this.sprites = null;
        this.animationId = null;
        this.themeSignature = '';
        this.width = 0;
        this.height = 0;
        this.elapsed = 0;
        this.lastTimestamp = performance.now();
        this.lastRenderAt = 0;
        this.pendingMs = 0;
        this.frameCount = 0;
        this.spriteAspect = 200 / 360;
    }

    init() {
        this.createCanvas();
        this.refreshTheme(true);
        this.generateClouds();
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
        this.clouds = [];
        this.sprites = null;
        this.ctx = null;
    }

    createCanvas() {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'clouds-canvas';
        this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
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
        this.clouds.forEach((cloud) => {
            cloud.x *= ratioX;
            cloud.y *= ratioY;
        });
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) {
            return;
        }
        this.themeSignature = tokens.signature;
        // 云雾取背景与文字色的中间调，并混入少量主色，保证浅色/深色主题下都柔和可见
        const base = window.EffectTheme.mix(
            tokens.colors.background,
            tokens.colors.text,
            tokens.isDark ? 0.46 : 0.3
        );
        this.cloudColor = window.EffectTheme.mix(base, tokens.colors.primary, 0.16);
        this.sprites = [this.buildCloudSprite(0), this.buildCloudSprite(1)];
    }

    buildCloudSprite(variant) {
        const width = 360;
        const height = 200;
        const sprite = document.createElement('canvas');
        sprite.width = width;
        sprite.height = height;
        const ctx = sprite.getContext('2d');
        const color = this.cloudColor;
        // 预渲染云团：逐帧只做一次 drawImage，避免每帧重建大量径向渐变
        const blobs = variant === 0
            ? [[0.24, 0.62, 0.3], [0.42, 0.44, 0.4], [0.6, 0.52, 0.34], [0.77, 0.64, 0.26], [0.5, 0.7, 0.32]]
            : [[0.2, 0.64, 0.28], [0.38, 0.5, 0.36], [0.58, 0.4, 0.42], [0.74, 0.56, 0.32], [0.52, 0.7, 0.3]];
        blobs.forEach(([px, py, pr]) => {
            const cx = px * width;
            const cy = py * height;
            const radius = pr * width;
            const gradient = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
            gradient.addColorStop(0, window.EffectTheme.rgba(color, 0.82));
            gradient.addColorStop(0.5, window.EffectTheme.rgba(color, 0.38));
            gradient.addColorStop(1, window.EffectTheme.rgba(color, 0));
            ctx.fillStyle = gradient;
            ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
        });
        return sprite;
    }

    createCloud() {
        return {
            x: Math.random() * this.width,
            y: Math.random() * this.height,
            size: Math.random() * 220 + 220,
            vx: (Math.random() - 0.5) * 16,
            vy: (Math.random() - 0.5) * 8,
            opacity: Math.random() * 0.16 + 0.16,
            phase: Math.random() * Math.PI * 2,
            variant: Math.random() > 0.5 ? 1 : 0,
        };
    }

    generateClouds() {
        this.clouds = [];
        for (let index = 0; index < 7; index += 1) {
            this.clouds.push(this.createCloud());
        }
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const deltaMs = Math.min(now - this.lastTimestamp, 50);
        this.lastTimestamp = now;
        this.pendingMs += deltaMs;
        // 云雾移动缓慢，限制约 30fps 即可保持柔和观感并减少绘制开销
        if (now - this.lastRenderAt < 32) {
            return;
        }
        this.lastRenderAt = now;
        const stepMs = Math.min(this.pendingMs, 50);
        this.pendingMs = 0;
        const dt = stepMs / 1000;
        this.elapsed += dt;

        this.frameCount += 1;
        if (this.frameCount % 30 === 0) {
            this.refreshTheme();
        }

        const ctx = this.ctx;
        if (!ctx || !this.sprites) {
            return;
        }
        ctx.clearRect(0, 0, this.width, this.height);
        for (let index = 0; index < this.clouds.length; index += 1) {
            const cloud = this.clouds[index];
            const drawWidth = cloud.size;
            const drawHeight = cloud.size * this.spriteAspect;
            const marginX = drawWidth * 0.5;
            const marginY = drawHeight * 0.5;

            cloud.x += cloud.vx * dt;
            cloud.y += cloud.vy * dt;
            if (cloud.x < -marginX) {
                cloud.x = this.width + marginX;
            } else if (cloud.x > this.width + marginX) {
                cloud.x = -marginX;
            }
            if (cloud.y < -marginY) {
                cloud.y = this.height + marginY;
            } else if (cloud.y > this.height + marginY) {
                cloud.y = -marginY;
            }

            const opacity = cloud.opacity + Math.sin(this.elapsed * 0.25 + cloud.phase) * 0.04;
            ctx.globalAlpha = Math.max(0.05, Math.min(0.45, opacity));
            ctx.drawImage(
                this.sprites[cloud.variant],
                cloud.x - drawWidth / 2,
                cloud.y - drawHeight / 2,
                drawWidth,
                drawHeight
            );
        }
        ctx.globalAlpha = 1;
    }
}

// 导出效果类
window.CloudsEffect = CloudsEffect;
