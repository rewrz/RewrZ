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
        this.pieceCount = 56;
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

    createPiece(spreadAbove = false) {
        const color = this.colors[Math.floor(Math.random() * this.colors.length)];
        const shape = Math.random() > 0.5 ? 'rect' : 'circle';
        return {
            x: Math.random() * this.canvas.width,
            // 初始时分散在屏幕上方，之后只从顶部小范围补充，避免整屏同时飘落显得过密
            y: spreadAbove
                ? -30 - Math.random() * this.canvas.height
                : -20 - Math.random() * 70,
            vx: (Math.random() - 0.5) * 46,
            vy: Math.random() * 50 + 65,
            rotation: Math.random() * 360,
            rotationSpeed: (Math.random() - 0.5) * 90,
            sprite: this.sprites.get(`${color}|${shape}`),
            size: Math.random() * 7 + 5,
            phase: Math.random() * Math.PI * 2,
        };
    }

    generateConfetti() {
        this.confetti = [];
        for (let index = 0; index < this.pieceCount; index += 1) {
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
            // 轻缓下坠并限制最大速度，避免长时间后越落越快显得杂乱
            piece.vy = Math.min(piece.vy + 60 * dt, 190);
            piece.x += (piece.vx + Math.sin(piece.phase + piece.y * 0.012) * 16) * dt;
            piece.y += piece.vy * dt;
            piece.rotation += piece.rotationSpeed * dt;
            if (piece.y > this.canvas.height + 40) {
                Object.assign(piece, this.createPiece(false));
            }
            ctx.save();
            const drawSize = piece.size * 2.2;
            ctx.translate(piece.x, piece.y);
            ctx.rotate(piece.rotation * Math.PI / 180);
            ctx.drawImage(piece.sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
    }
}

window.ConfettiEffect = ConfettiEffect;
