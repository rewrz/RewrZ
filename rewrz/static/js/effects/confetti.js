/**
 * 彩带飞舞特效
 * 用于庆祝活动、生日等欢乐场合
 */
class ConfettiEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.confetti = [];
        this.sprites = new Map();
        this.runner = null;
        // 节日彩纸的喜庆多色属于固定语义色，不随主题变化
        this.colors = [
            '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4',
            '#feca57', '#ff9ff3', '#54a0ff', '#5f27cd',
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('confetti-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.buildSprites();
        this.generateConfetti();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(45, (dt) => this.render(dt));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.confetti = [];
        this.sprites.clear();
        this.runner = null;
    }

    buildSprites() {
        const size = 48;
        this.colors.forEach((hex) => {
            ['rect', 'circle'].forEach((shape) => {
                const sprite = document.createElement('canvas');
                sprite.width = size;
                sprite.height = size;
                const ctx = sprite.getContext('2d');
                ctx.fillStyle = hex;
                if (shape === 'rect') {
                    ctx.fillRect(size / 2 - 12, size / 2 - 6, 24, 12);
                } else {
                    ctx.beginPath();
                    ctx.arc(size / 2, size / 2, 10, 0, Math.PI * 2);
                    ctx.fill();
                }
                this.sprites.set(`${hex}|${shape}`, sprite);
            });
        });
    }

    createPiece(fromTop = true) {
        const color = this.colors[Math.floor(Math.random() * this.colors.length)];
        const shape = Math.random() > 0.5 ? 'rect' : 'circle';
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * this.canvas.height : Math.random() * this.canvas.height,
            vx: (Math.random() - 0.5) * 120,
            vy: Math.random() * 140 + 100,
            rotation: Math.random() * 360,
            rotationSpeed: (Math.random() - 0.5) * 360,
            sprite: this.sprites.get(`${color}|${shape}`),
            size: Math.random() * 8 + 5,
            phase: Math.random() * Math.PI * 2,
        };
    }

    generateConfetti() {
        this.confetti = [];
        for (let index = 0; index < 140; index += 1) {
            this.confetti.push(this.createPiece(true));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }

    render(dt) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.confetti.length; index += 1) {
            const piece = this.confetti[index];
            piece.vy += 260 * dt;
            piece.x += (piece.vx + Math.sin(piece.phase + piece.y * 0.01) * 26) * dt;
            piece.y += piece.vy * dt;
            piece.rotation += piece.rotationSpeed * dt;
            if (piece.y > this.canvas.height + 50) {
                Object.assign(piece, this.createPiece(true));
            }
            ctx.save();
            const drawSize = piece.size * 2.4;
            ctx.translate(piece.x, piece.y);
            ctx.rotate(piece.rotation * Math.PI / 180);
            ctx.drawImage(piece.sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
    }
}

window.ConfettiEffect = ConfettiEffect;
