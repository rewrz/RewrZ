/**
 * 圣诞树灯串特效
 * 适合圣诞节与节庆灯饰场景
 */
class TreeLightsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.lights = [];
        this.treeSprite = null;
        this.lightSprites = [];
        this.runner = null;
        // 圣诞树常绿与彩灯红黄绿蓝属于固定节日语义色，不随主题变化
        this.lightColors = ['#f94144', '#f9c74f', '#90be6d', '#4cc9f0'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('tree-lights-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.treeSprite = this.buildTreeSprite();
        this.lightSprites = this.lightColors.map((hex) => window.EffectTheme.createGlowSprite(
            window.EffectTheme.parse(hex),
            { size: 48 }
        ));
        this.generateLights();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.generateLights();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.lights = [];
        this.treeSprite = null;
        this.lightSprites = [];
        this.runner = null;
    }

    buildTreeSprite() {
        const sprite = document.createElement('canvas');
        sprite.width = 220;
        sprite.height = 240;
        const ctx = sprite.getContext('2d');
        ctx.translate(110, 200);
        ctx.fillStyle = 'rgba(32, 94, 55, 0.5)';
        ctx.beginPath();
        ctx.moveTo(0, -180);
        ctx.lineTo(-90, 0);
        ctx.lineTo(90, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(103, 76, 56, 0.6)';
        ctx.fillRect(-10, 0, 20, 34);
        return sprite;
    }

    generateLights() {
        const cx = this.canvas.width * 0.12;
        const cy = this.canvas.height * 0.78;
        this.lights = [];
        for (let row = 0; row < 7; row += 1) {
            const count = 3 + row;
            for (let index = 0; index < count; index += 1) {
                this.lights.push({
                    x: cx + (index - (count - 1) / 2) * 18,
                    y: cy - row * 22,
                    spriteIndex: Math.floor(Math.random() * this.lightColors.length),
                    phase: Math.random() * Math.PI * 2,
                    speed: Math.random() * 1.8 + 1,
                });
            }
        }
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.treeSprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        const cx = this.canvas.width * 0.12;
        const cy = this.canvas.height * 0.78;
        ctx.drawImage(this.treeSprite, cx - 110, cy - 200, 220, 240);
        for (let index = 0; index < this.lights.length; index += 1) {
            const light = this.lights[index];
            const pulse = 0.6 + Math.sin(elapsed * light.speed + light.phase) * 0.4;
            const size = 26 * (0.75 + pulse * 0.35);
            ctx.globalAlpha = 0.55 + pulse * 0.45;
            ctx.drawImage(this.lightSprites[light.spriteIndex], light.x - size / 2, light.y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;
    }
}

window.TreeLightsEffect = TreeLightsEffect;
