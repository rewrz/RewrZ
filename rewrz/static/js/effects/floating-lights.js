/**
 * 漂浮光点特效
 * 适合中元、中秋、冬夜等静态氛围场景
 */

class FloatingLightsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.lights = [];
        this.sprites = [];
        this.animationId = null;
        this.width = 0;
        this.height = 0;
        this.elapsed = 0;
        this.lastTimestamp = performance.now();
        this.lastRenderAt = 0;
        this.pendingMs = 0;
        this.lightCount = 22;
        // 光点固定为暖金灯光色，不随主题改变
        this.palette = ['#ffdca8', '#ffefc9', '#ffe0a3', '#fff4d8'];
    }

    init() {
        this.createCanvas();
        const core = { r: 255, g: 252, b: 235 };
        this.sprites = this.palette.map((hex) => this.buildLightSprite(window.EffectTheme.parse(hex), core));
        this.generateLights();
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
        this.lights = [];
        this.sprites = [];
        this.ctx = null;
    }

    createCanvas() {
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'floating-lights-canvas';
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
        this.lights.forEach((light) => {
            light.x *= ratioX;
            light.y *= ratioY;
        });
    }

    buildLightSprite(color, core) {
        const size = 96;
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const ctx = sprite.getContext('2d');
        const center = size / 2;
        const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
        gradient.addColorStop(0, window.EffectTheme.rgba(core, 1));
        gradient.addColorStop(0.14, window.EffectTheme.rgba(core, 0.82));
        gradient.addColorStop(0.34, window.EffectTheme.rgba(color, 0.42));
        gradient.addColorStop(0.62, window.EffectTheme.rgba(color, 0.1));
        gradient.addColorStop(1, window.EffectTheme.rgba(color, 0));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        return sprite;
    }

    createLight(reset = false) {
        return {
            x: Math.random() * this.width,
            y: reset ? this.height + Math.random() * 60 : Math.random() * this.height,
            radius: Math.random() * 8 + 5,
            speed: Math.random() * 18 + 8,
            drift: (Math.random() - 0.5) * 12,
            swayAmp: Math.random() * 12 + 4,
            swaySpeed: Math.random() * 0.5 + 0.25,
            phase: Math.random() * Math.PI * 2,
            alpha: Math.random() * 0.34 + 0.4,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
        };
    }

    generateLights() {
        this.lights = [];
        for (let index = 0; index < this.lightCount; index += 1) {
            this.lights.push(this.createLight(false));
        }
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const deltaMs = Math.min(now - this.lastTimestamp, 50);
        this.lastTimestamp = now;
        this.pendingMs += deltaMs;
        // 光点上升很慢，30fps 足够顺滑
        if (now - this.lastRenderAt < 32) {
            return;
        }
        this.lastRenderAt = now;
        const stepMs = Math.min(this.pendingMs, 50);
        this.pendingMs = 0;
        const dt = stepMs / 1000;
        this.elapsed += dt;

        const ctx = this.ctx;
        if (!ctx || this.sprites.length === 0) {
            return;
        }
        ctx.clearRect(0, 0, this.width, this.height);
        for (let index = 0; index < this.lights.length; index += 1) {
            const light = this.lights[index];
            light.x += (light.drift + Math.sin(this.elapsed * light.swaySpeed + light.phase) * light.swayAmp) * dt;
            light.y -= light.speed * dt;
            if (light.y < -40) {
                Object.assign(light, this.createLight(true));
            } else if (light.x < -40) {
                light.x = this.width + 40;
            } else if (light.x > this.width + 40) {
                light.x = -40;
            }
            const size = light.radius * 5.2;
            ctx.globalAlpha = light.alpha;
            ctx.drawImage(
                this.sprites[light.spriteIndex],
                light.x - size / 2,
                light.y - size / 2,
                size,
                size
            );
        }
        ctx.globalAlpha = 1;
    }
}

window.FloatingLightsEffect = FloatingLightsEffect;
