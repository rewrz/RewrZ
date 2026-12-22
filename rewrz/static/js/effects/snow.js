/**
 * 雪花飘落特效
 * 用于冬季、圣诞节等场合
 */

class SnowEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.flakes = [];
        this.animationId = null;
        this.sprite = null;
        this.themeSignature = '';
        this.width = 0;
        this.height = 0;
        this.elapsed = 0;
        this.lastTimestamp = performance.now();
        this.lastRenderAt = 0;
        this.pendingMs = 0;
        this.frameCount = 0;
        this.maxFlakes = 72;
    }

    init() {
        this.createCanvas();
        this.refreshTheme(true);
        this.generateFlakes();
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
        this.flakes = [];
        this.sprite = null;
        this.ctx = null;
    }

    createCanvas() {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'snow-canvas';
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
        this.flakes.forEach((flake) => {
            flake.x *= ratioX;
            flake.y *= ratioY;
        });
    }

    refreshTheme(force = false) {
        const tokens = window.EffectTheme.getTokens(force);
        if (!force && tokens.signature === this.themeSignature) {
            return;
        }
        this.themeSignature = tokens.signature;
        // 浅色主题下纯白雪片几乎不可见，统一取主题主色与背景色的中间调保证对比度
        this.flakeColor = window.EffectTheme.mix(
            tokens.colors.background,
            tokens.colors.primary,
            tokens.isDark ? 0.68 : 0.5
        );
        this.sprite = this.buildFlakeSprite();
    }

    buildFlakeSprite() {
        const size = 48;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        const radius = size * 0.34;
        const color = this.flakeColor;

        // 柔光底
        const glow = ctx.createRadialGradient(center, center, 0, center, center, center);
        glow.addColorStop(0, window.EffectTheme.rgba(color, 0.5));
        glow.addColorStop(0.55, window.EffectTheme.rgba(color, 0.14));
        glow.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, size, size);

        // 六角枝干
        ctx.strokeStyle = window.EffectTheme.rgba(color, 0.95);
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        for (let index = 0; index < 6; index += 1) {
            const angle = (Math.PI / 3) * index;
            const dx = Math.cos(angle);
            const dy = Math.sin(angle);
            ctx.beginPath();
            ctx.moveTo(center - dx * radius, center - dy * radius);
            ctx.lineTo(center + dx * radius, center + dy * radius);
            ctx.stroke();

            const branchLength = radius * 0.42;
            const bx = center + dx * radius * 0.62;
            const by = center + dy * radius * 0.62;
            [-1, 1].forEach((direction) => {
                const branchAngle = angle + direction * Math.PI / 4;
                ctx.beginPath();
                ctx.moveTo(bx, by);
                ctx.lineTo(bx + Math.cos(branchAngle) * branchLength, by + Math.sin(branchAngle) * branchLength);
                ctx.stroke();
            });
        }

        ctx.fillStyle = window.EffectTheme.rgba(color, 1);
        ctx.beginPath();
        ctx.arc(center, center, radius * 0.22, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    createFlake(fromTop) {
        const depth = Math.random() * 0.65 + 0.35;
        return {
            x: Math.random() * this.width,
            y: fromTop ? -24 : Math.random() * this.height,
            depth,
            size: 7 + depth * 19,
            speed: 18 + depth * 52,
            drift: (Math.random() - 0.5) * 18,
            swayAmp: 6 + depth * 16,
            swaySpeed: 0.5 + Math.random() * 0.8,
            phase: Math.random() * Math.PI * 2,
            opacity: 0.28 + depth * 0.52,
        };
    }

    generateFlakes() {
        this.flakes = [];
        for (let index = 0; index < this.maxFlakes; index += 1) {
            this.flakes.push(this.createFlake(false));
        }
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const deltaMs = Math.min(now - this.lastTimestamp, 50);
        this.lastTimestamp = now;
        this.pendingMs += deltaMs;
        // 高刷屏限制在约 60fps，避免无意义的高频重绘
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
        for (let index = 0; index < this.flakes.length; index += 1) {
            const flake = this.flakes[index];
            flake.y += flake.speed * dt;
            flake.x += (flake.drift + Math.sin(this.elapsed * flake.swaySpeed + flake.phase) * flake.swayAmp) * dt;
            if (flake.y > this.height + 24) {
                Object.assign(flake, this.createFlake(true));
            } else if (flake.x < -32) {
                flake.x = this.width + 32;
            } else if (flake.x > this.width + 32) {
                flake.x = -32;
            }
            ctx.globalAlpha = flake.opacity;
            ctx.drawImage(
                sprite,
                flake.x - flake.size / 2,
                flake.y - flake.size / 2,
                flake.size,
                flake.size
            );
        }
        ctx.globalAlpha = 1;
    }
}

// 导出效果类
window.SnowEffect = SnowEffect;
