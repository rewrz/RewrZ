/**
 * 落叶纷飞特效
 * 用于秋季主题、季节变换等场合
 */
class LeavesEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.leaves = [];
        this.sprites = [];
        this.runner = null;
        // 秋叶自然色系属于固定语义色，不随主题变化
        this.colors = [
            '#d2691e', '#cd853f', '#daa520', '#b8860b',
            '#ff8c00', '#ff7f50', '#dc143c', '#8b4513',
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('leaves-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.buildSprites();
        this.generateLeaves();
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.leaves = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprites() {
        const size = 64;
        this.sprites = [];
        this.colors.forEach((hex, colorIndex) => {
            for (let type = 0; type < 3; type += 1) {
                const sprite = document.createElement('canvas');
                sprite.width = size;
                sprite.height = size;
                const ctx = sprite.getContext('2d');
                ctx.translate(32, 32);
                const s = 24;
                ctx.fillStyle = hex;
                if (type === 0) {
                    ctx.beginPath();
                    ctx.ellipse(0, 0, s, s * 0.6, 0, 0, Math.PI * 2);
                    ctx.fill();
                } else if (type === 1) {
                    ctx.beginPath();
                    ctx.moveTo(0, -s);
                    ctx.lineTo(s * 0.3, -s * 0.3);
                    ctx.lineTo(s * 0.8, -s * 0.5);
                    ctx.lineTo(s * 0.5, 0);
                    ctx.lineTo(s * 0.8, s * 0.5);
                    ctx.lineTo(s * 0.3, s * 0.3);
                    ctx.lineTo(0, s);
                    ctx.lineTo(-s * 0.3, s * 0.3);
                    ctx.lineTo(-s * 0.8, s * 0.5);
                    ctx.lineTo(-s * 0.5, 0);
                    ctx.lineTo(-s * 0.8, -s * 0.5);
                    ctx.lineTo(-s * 0.3, -s * 0.3);
                    ctx.closePath();
                    ctx.fill();
                } else {
                    ctx.beginPath();
                    ctx.moveTo(0, s * 0.3);
                    ctx.bezierCurveTo(-s * 0.5, -s * 0.3, -s, -s * 0.3, -s * 0.5, 0);
                    ctx.bezierCurveTo(-s, s * 0.3, -s * 0.5, s * 0.6, 0, s);
                    ctx.bezierCurveTo(s * 0.5, s * 0.6, s, s * 0.3, s * 0.5, 0);
                    ctx.bezierCurveTo(s, -s * 0.3, s * 0.5, -s * 0.3, 0, s * 0.3);
                    ctx.fill();
                }
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, -s * 0.8);
                ctx.lineTo(0, s * 0.8);
                ctx.stroke();
                ctx.lineWidth = 0.6;
                for (let i = -2; i <= 2; i += 1) {
                    if (i === 0) continue;
                    ctx.beginPath();
                    ctx.moveTo(0, i * s * 0.2);
                    ctx.lineTo(s * 0.3 * Math.sign(i), i * s * 0.2 + s * 0.1);
                    ctx.stroke();
                }
                this.sprites.push(sprite);
            }
        });
    }

    createLeaf(fromTop = false) {
        const colorIndex = Math.floor(Math.random() * this.colors.length);
        const type = Math.floor(Math.random() * 3);
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * 120 : Math.random() * this.canvas.height,
            speed: Math.random() * 70 + 55,
            drift: (Math.random() - 0.5) * 70,
            rotation: Math.random() * 360,
            rotationSpeed: (Math.random() - 0.5) * 260,
            size: Math.random() * 12 + 8,
            opacity: Math.random() * 0.8 + 0.2,
            swayAmp: Math.random() * 28 + 12,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
            spriteIndex: colorIndex * 3 + type,
        };
    }

    generateLeaves() {
        this.leaves = [];
        for (let index = 0; index < 46; index += 1) {
            this.leaves.push(this.createLeaf(false));
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.leaves.forEach((leaf) => {
            leaf.x *= this.canvas.width / oldWidth;
            leaf.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.leaves.length; index += 1) {
            const leaf = this.leaves[index];
            leaf.x += (leaf.drift + Math.sin(elapsed * leaf.swaySpeed + leaf.phase) * leaf.swayAmp) * dt;
            leaf.y += leaf.speed * dt;
            leaf.rotation += leaf.rotationSpeed * dt;
            if (leaf.y > this.canvas.height + 50) {
                Object.assign(leaf, this.createLeaf(true));
            } else if (leaf.x < -60) {
                leaf.x = this.canvas.width + 60;
            } else if (leaf.x > this.canvas.width + 60) {
                leaf.x = -60;
            }
            const drawSize = leaf.size * 2.4;
            ctx.save();
            ctx.translate(leaf.x, leaf.y);
            ctx.rotate((leaf.rotation * Math.PI) / 180);
            ctx.globalAlpha = leaf.opacity;
            ctx.drawImage(this.sprites[leaf.spriteIndex], -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }
}

window.LeavesEffect = LeavesEffect;
