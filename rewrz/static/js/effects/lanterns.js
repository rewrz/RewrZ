/**
 * 红灯笼特效
 * 用于春节、传统节日等场合
 */
class LanternsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.lanterns = [];
        this.sprite = null;
        this.glowSprite = null;
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('lanterns-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.sprite = this.buildLanternSprite();
        this.glowSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#ffd700'), {
            size: 128,
            stops: [
                [0, window.EffectTheme.parse('#ffff00'), 0.28],
                [0.45, window.EffectTheme.parse('#ffd700'), 0.1],
                [1, window.EffectTheme.parse('#ffd700'), 0],
            ],
        });
        this.generateLanterns();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generateLanterns();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.lanterns = [];
        this.sprite = null;
        this.glowSprite = null;
        this.runner = null;
    }

    buildLanternSprite() {
        // 红灯笼红金配色属于传统固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 200;
        sprite.height = 260;
        const ctx = sprite.getContext('2d');
        const width = 140;
        const height = 170;
        const cx = 100;
        const top = 26;

        const body = ctx.createLinearGradient(cx - width / 2, 0, cx + width / 2, 0);
        body.addColorStop(0, '#FF4444');
        body.addColorStop(0.5, '#FF6666');
        body.addColorStop(1, '#CC2222');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(cx, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#8B4513';
        ctx.fillRect(cx - width * 0.4, top - 10, width * 0.8, 20);
        ctx.fillRect(cx - width * 0.3, top + height - 5, width * 0.6, 15);

        ctx.strokeStyle = '#FFD700';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let index = 0; index < 3; index += 1) {
            const y = top + ((index + 1) * height) / 4;
            ctx.moveTo(cx - width * 0.4, y);
            ctx.lineTo(cx + width * 0.4, y);
        }
        ctx.stroke();

        ctx.fillStyle = '#FFD700';
        ctx.font = '32px serif';
        ctx.textAlign = 'center';
        ctx.fillText('福', cx, top + height / 2 + 11);

        ctx.strokeStyle = '#FFD700';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let index = 0; index < 5; index += 1) {
            const x = cx - width / 4 + (index * width) / 8;
            ctx.moveTo(x, top + height + 10);
            ctx.lineTo(x, top + height + 32);
        }
        ctx.stroke();
        return sprite;
    }

    generateLanterns() {
        this.lanterns = [];
        const count = Math.floor(this.canvas.width / 300) + 1;
        for (let index = 0; index < count; index += 1) {
            this.lanterns.push({
                x: (index + 0.5) * (this.canvas.width / count),
                y: 50 + Math.random() * 100,
                width: 60 + Math.random() * 20,
                height: 80 + Math.random() * 20,
                phase: Math.random() * Math.PI * 2,
                speed: 1.2 + Math.random() * 1.2,
                amplitude: 10 + Math.random() * 10,
            });
        }
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.sprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.lanterns.length; index += 1) {
            const lantern = this.lanterns[index];
            const swingX = Math.sin(elapsed * lantern.speed + lantern.phase) * lantern.amplitude;
            const currentX = lantern.x + swingX;

            ctx.strokeStyle = '#8B4513';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(lantern.x, 0);
            ctx.lineTo(currentX, lantern.y);
            ctx.stroke();

            const drawWidth = lantern.width * (200 / 140);
            const drawHeight = lantern.height * (260 / 170);
            ctx.drawImage(this.sprite, currentX - drawWidth / 2, lantern.y - 20, drawWidth, drawHeight);

            const glowSize = lantern.width * 3.4;
            ctx.globalAlpha = 0.55;
            ctx.drawImage(
                this.glowSprite,
                currentX - glowSize / 2,
                lantern.y + lantern.height / 2 - glowSize / 2,
                glowSize,
                glowSize
            );
            ctx.globalAlpha = 1;
        }
    }
}

window.LanternsEffect = LanternsEffect;
