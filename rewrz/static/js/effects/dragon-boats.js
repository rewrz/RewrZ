/**
 * 龙舟横渡特效
 * 适合端午节场景
 */
class DragonBoatsEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.boats = [];
        this.runner = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('dragon-boats-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.resetBoats();
        this.nextDrumAt = 0.25;
        this.nextSplashAt = 0.9;
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.resetBoats();
        };
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    resetBoats() {
        const width = this.canvas.width;
        const height = this.canvas.height;
        this.boats = [
            { x: -180, y: height * 0.64, speed: 82, scale: 1.15, phase: 0.4 },
            { x: width + 200, y: height * 0.42, speed: -64, scale: 0.88, phase: 2.1 },
        ];
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.boats = [];
        this.runner = null;
    }

    drawBoat(boat, elapsed) {
        const ctx = this.ctx;
        const bob = Math.sin(elapsed * 2 + boat.phase) * 4;
        const strokePhase = elapsed * 3.2 + boat.phase;
        ctx.save();
        ctx.translate(boat.x, boat.y + bob);
        ctx.scale(boat.scale * (boat.speed > 0 ? 1 : -1), boat.scale);

        // 船后水波
        ctx.strokeStyle = 'rgba(120, 200, 230, 0.42)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let index = 0; index < 3; index += 1) {
            const offset = (elapsed * 34 + index * 42) % 130;
            ctx.globalAlpha = 0.45 - offset / 300;
            ctx.beginPath();
            ctx.moveTo(-78 - offset, 18 + index * 5);
            ctx.quadraticCurveTo(-95 - offset, 12 + index * 5, -112 - offset, 18 + index * 5);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // 龙舟红木色与金色属于传统语义色，不随主题变化
        const hull = ctx.createLinearGradient(-90, -16, 80, 20);
        hull.addColorStop(0, '#6f1d36');
        hull.addColorStop(0.5, '#a3284e');
        hull.addColorStop(1, '#d14b6e');
        ctx.fillStyle = hull;
        ctx.beginPath();
        ctx.moveTo(-92, -4);
        ctx.quadraticCurveTo(-30, -28, 58, -10);
        ctx.quadraticCurveTo(88, 2, 96, -18);
        ctx.quadraticCurveTo(84, 20, 40, 20);
        ctx.quadraticCurveTo(-36, 24, -92, -4);
        ctx.closePath();
        ctx.fill();

        // 船身金纹
        ctx.strokeStyle = 'rgba(240, 201, 77, 0.75)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-76, -1);
        ctx.quadraticCurveTo(-18, -18, 54, -4);
        ctx.stroke();
        ctx.fillStyle = 'rgba(240, 201, 77, 0.6)';
        for (let index = 0; index < 4; index += 1) {
            ctx.beginPath();
            ctx.arc(-48 + index * 28, 3 + (index % 2) * 3, 4.2, 0, Math.PI * 2);
            ctx.fill();
        }

        // 龙头
        ctx.fillStyle = '#8b1e3f';
        ctx.beginPath();
        ctx.moveTo(74, -8);
        ctx.quadraticCurveTo(88, -42, 110, -34);
        ctx.quadraticCurveTo(104, -22, 114, -16);
        ctx.quadraticCurveTo(100, -8, 94, 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f0c94d';
        ctx.beginPath();
        ctx.arc(102, -24, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f0c94d';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(96, -32);
        ctx.quadraticCurveTo(92, -44, 82, -46);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(108, -34);
        ctx.quadraticCurveTo(122, -44, 128, -38);
        ctx.stroke();

        // 龙尾
        ctx.fillStyle = '#8b1e3f';
        ctx.beginPath();
        ctx.moveTo(-84, -6);
        ctx.quadraticCurveTo(-108, -30, -118, -18);
        ctx.quadraticCurveTo(-104, -8, -104, 2);
        ctx.quadraticCurveTo(-96, 2, -88, 10);
        ctx.closePath();
        ctx.fill();

        // 划桨手与船桨
        for (let index = 0; index < 6; index += 1) {
            const x = -46 + index * 20;
            const y = -12 - (index % 2) * 2;
            const stroke = Math.sin(strokePhase + index * 0.45);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(-0.45 + stroke * 0.35);
            ctx.strokeStyle = '#e9d8a6';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(0, 2);
            ctx.lineTo(-12, 26);
            ctx.stroke();
            ctx.fillStyle = '#f0c94d';
            ctx.beginPath();
            ctx.ellipse(-13, 28, 4.2, 7, 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = index % 2 === 0 ? '#ffd166' : '#ff8fab';
            ctx.beginPath();
            ctx.arc(0, -5, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 船头小鼓
        ctx.fillStyle = '#f0c94d';
        ctx.beginPath();
        ctx.arc(32, -15, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(32, -15, 4.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.boats.forEach((boat) => {
            boat.x += boat.speed * dt;
            if (boat.speed > 0 && boat.x > this.canvas.width + 240) boat.x = -240;
            if (boat.speed < 0 && boat.x < -240) boat.x = this.canvas.width + 240;
            this.drawBoat(boat, elapsed);
        });

        // 与划桨节奏同步的鼓点与水声
        if (window.EffectSound) {
            if (elapsed >= this.nextDrumAt) {
                const mainBoat = this.boats[0];
                const pan = mainBoat
                    ? Math.max(-0.8, Math.min(0.8, (mainBoat.x / this.canvas.width) * 2 - 1))
                    : 0;
                window.EffectSound.play('drum', { pan, pitch: 0.92 + Math.random() * 0.16 });
                this.nextDrumAt = elapsed + 0.52;
            }
            if (elapsed >= this.nextSplashAt) {
                const boat = this.boats[Math.floor(Math.random() * this.boats.length)];
                const pan = boat
                    ? Math.max(-0.8, Math.min(0.8, (boat.x / this.canvas.width) * 2 - 1))
                    : 0;
                window.EffectSound.play('splash', { pan });
                this.nextSplashAt = elapsed + 1.8 + Math.random() * 1.2;
            }
        }
    }
}

window.DragonBoatsEffect = DragonBoatsEffect;
