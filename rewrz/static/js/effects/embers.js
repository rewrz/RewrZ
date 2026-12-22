/**
 * 余烬火星特效
 * 适合小年、除夕、暖光与灶火氛围
 */
class EmbersEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.embers = [];
        this.sprites = [];
        this.runner = null;
        // 火星暖色为火焰语义色，不随主题变化
        this.palette = ['#ffb347', '#ff8c42', '#ffd166', '#ff6b35'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('embers-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        // 预渲染火星光点，替代逐帧 shadowBlur
        this.sprites = this.palette.map((hex) => window.EffectTheme.createGlowSprite(
            window.EffectTheme.parse(hex),
            { size: 48 }
        ));
        this.generateEmbers();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.embers = [];
        this.sprites = [];
        this.runner = null;
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.embers.forEach((ember) => {
            ember.x *= this.canvas.width / oldWidth;
            ember.y *= this.canvas.height / oldHeight;
        });
    }

    createEmber(fromBottom = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: fromBottom ? this.canvas.height + Math.random() * 50 : this.canvas.height * (0.35 + Math.random() * 0.65),
            speed: Math.random() * 78 + 33,
            drift: (Math.random() - 0.5) * 36,
            radius: Math.random() * 2.4 + 1.4,
            alpha: Math.random() * 0.48 + 0.22,
            swayAmp: Math.random() * 14 + 6,
            swaySpeed: Math.random() * 1.2 + 0.4,
            phase: Math.random() * Math.PI * 2,
            spriteIndex: Math.floor(Math.random() * this.palette.length),
        };
    }

    generateEmbers() {
        this.embers = [];
        for (let index = 0; index < 36; index += 1) {
            this.embers.push(this.createEmber(index > 15));
        }
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.embers.length; index += 1) {
            const ember = this.embers[index];
            ember.y -= ember.speed * dt;
            ember.x += (ember.drift + Math.sin(elapsed * ember.swaySpeed + ember.phase) * ember.swayAmp) * dt;
            ember.alpha -= 0.13 * dt;
            if (ember.y < -25 || ember.alpha <= 0.05) {
                Object.assign(ember, this.createEmber(true));
            }
            const size = ember.radius * 10;
            ctx.globalAlpha = Math.max(0, ember.alpha);
            ctx.drawImage(this.sprites[ember.spriteIndex], ember.x - size / 2, ember.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.EmbersEffect = EmbersEffect;
