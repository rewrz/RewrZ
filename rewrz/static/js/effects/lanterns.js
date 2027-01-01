/**
 * 红灯笼特效
 * 用于春节、传统节日等场合
 */
class LanternsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.lanterns = [];
        this.sprites = [];
        this.glowSprite = null;
        this.runner = null;
        this.characters = ['福', '春', '吉', '喜'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('lanterns-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.characters.map((char) => this.buildLanternSprite(char));
        this.glowSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#ffd700'), {
            size: 128,
            stops: [
                [0, window.EffectTheme.parse('#fff2a8'), 0.36],
                [0.45, window.EffectTheme.parse('#ffd700'), 0.14],
                [1, window.EffectTheme.parse('#ffd700'), 0],
            ],
        });
        this.generateLanterns();
        this.nextChimeAt = 3 + Math.random() * 3;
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
        this.sprites = [];
        this.glowSprite = null;
        this.runner = null;
    }

    buildLanternSprite(character) {
        // 红灯笼红金配色属于传统固定语义色，不随主题变化
        const sprite = document.createElement('canvas');
        sprite.width = 220;
        sprite.height = 300;
        const ctx = sprite.getContext('2d');
        const cx = 110;
        const centerY = 132;
        const rx = 76;
        const ry = 86;
        const top = centerY - ry;
        const bottom = centerY + ry;

        // 灯笼主体：红底带高光与暗部
        const body = ctx.createRadialGradient(cx - 26, centerY - 30, 8, cx, centerY, rx * 1.25);
        body.addColorStop(0, '#ff9b82');
        body.addColorStop(0.32, '#ff5252');
        body.addColorStop(0.72, '#dc2626');
        body.addColorStop(1, '#9f1212');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(cx, centerY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // 纵向金线灯骨
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.5)';
        ctx.lineWidth = 2;
        [-0.62, -0.3, 0.3, 0.62].forEach((ratio) => {
            ctx.beginPath();
            ctx.ellipse(cx, centerY, rx * Math.abs(ratio), ry, 0, 0, Math.PI * 2);
            ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(120, 20, 20, 0.28)';
        ctx.lineWidth = 1.5;
        [0.42, 0.72].forEach((ratio) => {
            ctx.beginPath();
            ctx.ellipse(cx, centerY, rx * ratio, ry, 0, 0, Math.PI * 2);
            ctx.stroke();
        });

        // 上下金盖
        const capGradient = ctx.createLinearGradient(cx - 48, 0, cx + 48, 0);
        capGradient.addColorStop(0, '#b8860b');
        capGradient.addColorStop(0.5, '#ffe58a');
        capGradient.addColorStop(1, '#c9971c');
        ctx.fillStyle = capGradient;
        ctx.beginPath();
        ctx.roundRect(cx - 46, top - 16, 92, 20, 6);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(cx - 42, bottom - 4, 84, 18, 6);
        ctx.fill();

        // 顶部挂环
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, top - 24, 8, Math.PI, Math.PI * 2);
        ctx.stroke();

        // 中央金字与金圈
        ctx.fillStyle = 'rgba(255, 215, 0, 0.92)';
        ctx.beginPath();
        ctx.arc(cx, centerY, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(cx, centerY, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe27a';
        ctx.font = 'bold 36px "Microsoft YaHei", "PingFang SC", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(character, cx, centerY + 2);

        // 底部流苏
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (let index = 0; index < 7; index += 1) {
            const x = cx - 30 + index * 10;
            const length = 34 + (index % 2 === 0 ? 10 : 0);
            ctx.beginPath();
            ctx.moveTo(x, bottom + 16);
            ctx.quadraticCurveTo(x + (index - 3) * 2.2, bottom + 16 + length * 0.55, x + (index - 3) * 3, bottom + 16 + length);
            ctx.stroke();
        }
        ctx.fillStyle = '#ffe58a';
        ctx.beginPath();
        ctx.arc(cx, bottom + 18, 7, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    generateLanterns() {
        this.lanterns = [];
        const count = Math.max(3, Math.floor(this.canvas.width / 260));
        for (let index = 0; index < count; index += 1) {
            const width = 74 + Math.random() * 34;
            this.lanterns.push({
                anchorX: (index + 0.5) * (this.canvas.width / count) + (Math.random() - 0.5) * 40,
                y: 46 + Math.random() * 110,
                width,
                scale: width / 152,
                variant: index % this.sprites.length,
                phase: Math.random() * Math.PI * 2,
                speed: 0.9 + Math.random() * 0.9,
                amplitude: 8 + Math.random() * 10,
            });
        }
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || this.sprites.length === 0) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.lanterns.length; index += 1) {
            const lantern = this.lanterns[index];
            const swing = Math.sin(elapsed * lantern.speed + lantern.phase) * lantern.amplitude;
            const currentX = lantern.anchorX + swing;
            const drawWidth = 220 * lantern.scale;
            const drawHeight = 300 * lantern.scale;
            const drawX = currentX - drawWidth / 2;
            const drawY = lantern.y - 30 * lantern.scale;
            const centerY = lantern.y + 102 * lantern.scale;

            // 先画柔和暖光，再画灯笼本体，避免光晕盖住金色纹样
            const glowSize = drawWidth * 2.1;
            ctx.globalAlpha = 0.4 + Math.sin(elapsed * 1.3 + lantern.phase) * 0.08;
            ctx.drawImage(
                this.glowSprite,
                currentX - glowSize / 2,
                centerY - glowSize / 2,
                glowSize,
                glowSize
            );
            ctx.globalAlpha = 1;

            // 吊绳
            ctx.strokeStyle = 'rgba(107, 62, 31, 0.82)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(lantern.anchorX, 0);
            ctx.quadraticCurveTo(lantern.anchorX + swing * 0.35, lantern.y * 0.5, currentX, lantern.y - 20 * lantern.scale);
            ctx.stroke();

            ctx.drawImage(
                this.sprites[lantern.variant],
                drawX,
                drawY,
                drawWidth,
                drawHeight
            );
        }

        // 灯笼轻晃时偶尔响起柔和风铃，营造传统节日氛围
        if (this.nextChimeAt > 0 && elapsed >= this.nextChimeAt) {
            this.nextChimeAt = elapsed + 6 + Math.random() * 4;
            if (window.EffectSound) {
                window.EffectSound.play('wind_chime', { pan: -0.5 + Math.random() });
            }
        }
    }
}

window.LanternsEffect = LanternsEffect;
