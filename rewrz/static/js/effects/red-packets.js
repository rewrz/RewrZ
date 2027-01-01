/**
 * 红包飘落特效
 * 适合春节、新春与喜庆红包场景
 */
class RedPacketsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.items = [];
        this.sprites = [];
        this.runner = null;
        this.characters = ['福', '春', '财', '吉'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('red-packets-canvas', 9998);
        this.ctx = this.canvas.getContext('2d');
        this.sprites = this.characters.map((char) => this.buildSprite(char));
        for (let index = 0; index < 26; index += 1) {
            this.items.push(this.createPacket(index > 11));
        }
        this.handleWindowResize = () => this.resizeCanvas();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.items = [];
        this.sprites = [];
        this.runner = null;
    }

    buildSprite(character) {
        // 红包必须是红底金字，属于固定语义色，不能跟随主题变成黄包绿包
        const sprite = document.createElement('canvas');
        sprite.width = 96;
        sprite.height = 128;
        const ctx = sprite.getContext('2d');

        const body = ctx.createLinearGradient(14, 8, 82, 122);
        body.addColorStop(0, '#f04444');
        body.addColorStop(0.55, '#d62828');
        body.addColorStop(1, '#a91515');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.roundRect(12, 8, 72, 112, 7);
        ctx.fill();

        // 金色描边与折角
        ctx.strokeStyle = 'rgba(244, 211, 94, 0.9)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(16, 12, 64, 104, 5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(244, 211, 94, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(48, 8, 30, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();

        // 封口金条
        ctx.fillStyle = '#f4d35e';
        ctx.beginPath();
        ctx.roundRect(24, 16, 48, 9, 4);
        ctx.fill();

        // 中央金印与吉字
        const seal = ctx.createRadialGradient(44, 52, 2, 48, 62, 22);
        seal.addColorStop(0, '#ffe9a3');
        seal.addColorStop(1, '#f4c542');
        ctx.fillStyle = seal;
        ctx.beginPath();
        ctx.arc(48, 62, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b91c1c';
        ctx.font = 'bold 23px "Microsoft YaHei", "PingFang SC", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(character, 48, 63);

        // 底部吉祥纹
        ctx.strokeStyle = 'rgba(244, 211, 94, 0.5)';
        ctx.lineWidth = 1.4;
        for (let index = 0; index < 3; index += 1) {
            const y = 96 + index * 5;
            ctx.beginPath();
            ctx.moveTo(28, y);
            ctx.quadraticCurveTo(48, y + 4, 68, y);
            ctx.stroke();
        }
        return sprite;
    }

    createPacket(fromTop = false) {
        const width = 18 + Math.random() * 10;
        return {
            x: Math.random() * this.canvas.width,
            y: fromTop ? -40 - Math.random() * 160 : Math.random() * this.canvas.height,
            speed: Math.random() * 62 + 52,
            vx: (Math.random() - 0.5) * 32,
            width,
            height: width * (128 / 96),
            rotation: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 1.15,
            swayAmp: Math.random() * 14 + 6,
            swaySpeed: Math.random() * 0.8 + 0.35,
            phase: Math.random() * Math.PI * 2,
            spriteIndex: Math.floor(Math.random() * this.characters.length),
        };
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const oldWidth = this.canvas.width || window.innerWidth;
        const oldHeight = this.canvas.height || window.innerHeight;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.items.forEach((item) => {
            item.x *= this.canvas.width / oldWidth;
            item.y *= this.canvas.height / oldHeight;
        });
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || this.sprites.length === 0) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        for (let index = 0; index < this.items.length; index += 1) {
            const item = this.items[index];
            item.y += item.speed * dt;
            item.x += (item.vx + Math.sin(elapsed * item.swaySpeed + item.phase) * item.swayAmp) * dt;
            item.rotation += item.spin * dt;
            if (item.y > this.canvas.height + 50) {
                Object.assign(item, this.createPacket(true));
            }
            const drawWidth = item.width * 2.15;
            const drawHeight = item.height * 2.15;
            // 用横向缩放模拟红包翻转，增加立体感
            const flip = 0.45 + Math.abs(Math.cos(elapsed * item.swaySpeed + item.phase)) * 0.55;
            ctx.save();
            ctx.translate(item.x, item.y);
            ctx.rotate(Math.sin(item.rotation) * 0.45);
            ctx.scale(flip, 1);
            ctx.drawImage(this.sprites[item.spriteIndex], -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
            ctx.restore();
        }
    }
}

window.RedPacketsEffect = RedPacketsEffect;
