/**
 * 爆竹（鞭炮）特效
 * 悬挂的红色鞭炮串逐节燃放，配合纸屑、硝烟与同步爆响
 * 适合春节、新年与庆祝场景
 */
class FirecrackersEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.strings = [];
        this.sparks = [];
        this.flashes = [];
        this.scraps = [];
        this.smokes = [];
        this.glowSprites = new Map();
        this.runner = null;
        this.nextSpawnAt = 0.15;
        this.spawnCount = 0;
        // 鞭炮红纸、金线与火花红橙黄白属于固定火焰语义色，不随主题变化
        this.colors = ['#ff3b30', '#ff7a00', '#ffd60a', '#fff6d5', '#ff2e63'];
        this.crackerSprite = null;
        this.knotSprite = null;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('firecrackers-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.crackerSprite = this.buildCrackerSprite();
        this.knotSprite = this.buildKnotSprite();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.strings = [];
            this.sparks = [];
            this.flashes = [];
            this.scraps = [];
            this.smokes = [];
            this.nextSpawnAt = 0.15;
        };
        this.runner = window.EffectTheme.createRunner(45, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.strings = [];
        this.sparks = [];
        this.flashes = [];
        this.scraps = [];
        this.smokes = [];
        this.glowSprites.clear();
        this.crackerSprite = null;
        this.knotSprite = null;
        this.ctx = null;
        this.runner = null;
    }

    buildCrackerSprite() {
        const sprite = document.createElement('canvas');
        sprite.width = 30;
        sprite.height = 44;
        const ctx = sprite.getContext('2d');
        const body = ctx.createLinearGradient(6, 0, 24, 0);
        body.addColorStop(0, '#ff7a6b');
        body.addColorStop(0.45, '#e02424');
        body.addColorStop(1, '#8f1414');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.roundRect(6, 6, 18, 34, 5);
        ctx.fill();
        // 上下金箍
        ctx.fillStyle = '#f4d35e';
        ctx.fillRect(6, 11, 18, 3.5);
        ctx.fillRect(6, 31, 18, 3.5);
        // 表面高光
        ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
        ctx.beginPath();
        ctx.roundRect(9, 9, 3.5, 26, 2);
        ctx.fill();
        return sprite;
    }

    buildKnotSprite() {
        const sprite = document.createElement('canvas');
        sprite.width = 72;
        sprite.height = 28;
        const ctx = sprite.getContext('2d');
        // 顶部金色横杆
        const bar = ctx.createLinearGradient(0, 6, 72, 22);
        bar.addColorStop(0, '#b8860b');
        bar.addColorStop(0.45, '#ffe58a');
        bar.addColorStop(1, '#c9971c');
        ctx.fillStyle = bar;
        ctx.beginPath();
        ctx.roundRect(8, 10, 56, 10, 5);
        ctx.fill();
        // 中央红宝石与中国结
        ctx.fillStyle = '#d62828';
        ctx.beginPath();
        ctx.moveTo(36, 4);
        ctx.lineTo(46, 15);
        ctx.lineTo(36, 26);
        ctx.lineTo(26, 15);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffe58a';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffe58a';
        ctx.beginPath();
        ctx.arc(36, 15, 3, 0, Math.PI * 2);
        ctx.fill();
        return sprite;
    }

    getGlowSprite(hex) {
        if (!this.glowSprites.has(hex)) {
            const color = window.EffectTheme.parse(hex);
            const highlight = window.EffectTheme.mix(color, { r: 255, g: 255, b: 255 }, 0.45);
            this.glowSprites.set(hex, window.EffectTheme.createGlowSprite(color, {
                size: 48,
                coreColor: highlight,
            }));
        }
        return this.glowSprites.get(hex);
    }

    spawnString(elapsed) {
        if (!this.canvas || this.strings.length >= 3) {
            this.nextSpawnAt = elapsed + 0.8;
            return;
        }
        const width = this.canvas.width;
        const height = this.canvas.height;
        const margin = Math.max(70, width * 0.1);
        const spread = Math.max(1, width - margin * 2);
        const x = margin + Math.random() * spread;
        const length = Math.min(height * 0.42, 220 + Math.random() * 160);
        const crackerCount = Math.max(8, Math.floor(length / 26));
        const crackers = [];
        for (let index = 0; index < crackerCount; index += 1) {
            const t = crackerCount === 1 ? 0 : index / (crackerCount - 1);
            const side = index % 2 === 0 ? 1 : -1;
            crackers.push({
                offset: 24 + t * (length - 34),
                side,
                angle: side * (0.35 + Math.random() * 0.25),
                scale: 0.82 + Math.random() * 0.3,
                exploded: false,
            });
        }
        this.strings.push({
            x,
            startAt: elapsed,
            length,
            crackers,
            doneAt: null,
            fade: 1,
            seed: Math.random() * 10,
        });
        this.spawnCount += 1;
        // 开场两条错峰燃放，之后保持间隔
        this.nextSpawnAt = elapsed + (this.spawnCount === 1 ? 0.7 : 2.2 + Math.random() * 1.6);
    }

    explode(x, y, scale, width) {
        const pan = Math.max(-0.8, Math.min(0.8, (x / width) * 2 - 1));
        if (window.EffectSound) {
            window.EffectSound.play('firecracker', { pan, pitch: 0.85 + Math.random() * 0.4 });
        }
        this.flashes.push({
            x,
            y,
            size: (54 + Math.random() * 30) * scale,
            life: 0.2,
            ttl: 0.2,
            sprite: this.getGlowSprite(this.colors[2]),
        });
        this.flashes.push({
            x,
            y,
            size: (26 + Math.random() * 14) * scale,
            life: 0.14,
            ttl: 0.14,
            sprite: this.getGlowSprite('#fff6d5'),
        });
        const sparkCount = Math.floor((16 + Math.random() * 10) * scale);
        for (let index = 0; index < sparkCount; index += 1) {
            const angle = Math.random() * Math.PI * 2;
            const velocity = (Math.random() * 230 + 80) * scale;
            const color = index % 4 === 0 ? '#fff6d5' : this.colors[Math.floor(Math.random() * this.colors.length)];
            this.sparks.push({
                x,
                y,
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity - 30 * scale,
                color,
                sprite: this.getGlowSprite(color),
                age: 0,
                ttl: 0.4 + Math.random() * 0.45,
                size: (3.0 + Math.random() * 2.6) * scale,
            });
        }
        // 红纸碎屑
        const scrapCount = 6 + Math.floor(Math.random() * 5);
        for (let index = 0; index < scrapCount; index += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 60 + Math.random() * 170;
            this.scraps.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 40,
                rotation: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 10,
                size: 3 + Math.random() * 4,
                color: Math.random() < 0.72 ? '#e02424' : '#f4d35e',
                age: 0,
                ttl: 0.8 + Math.random() * 0.6,
                flip: Math.random() * Math.PI * 2,
            });
        }
        // 硝烟
        for (let index = 0; index < 2; index += 1) {
            this.smokes.push({
                x: x + (Math.random() - 0.5) * 14,
                y: y + (Math.random() - 0.5) * 10,
                vx: (Math.random() - 0.5) * 16,
                vy: -16 - Math.random() * 18,
                radius: 8 + Math.random() * 8,
                grow: 18 + Math.random() * 14,
                age: 0,
                ttl: 0.8 + Math.random() * 0.5,
            });
        }
    }

    drawString(ctx, string, age, elapsed) {
        const x = string.x;
        const burnDuration = (string.length - 16) / 170;
        const progress = Math.min(1, age / burnDuration);
        const burned = Math.min(string.length, 16 + progress * (string.length - 16));
        const burning = progress < 1;

        ctx.save();
        ctx.globalAlpha = Math.max(0, string.fade);
        // 顶部挂钩横杆
        if (this.knotSprite) {
            ctx.drawImage(this.knotSprite, x - 36, -8, 72, 28);
        }
        // 绳线：整根底绳 + 已燃段金色亮线
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(90, 44, 22, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, string.length + 6);
        ctx.stroke();
        if (burned > 12) {
            ctx.strokeStyle = 'rgba(255, 196, 92, 0.78)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(x, 12);
            ctx.lineTo(x, burned);
            ctx.stroke();
        }
        // 未燃鞭炮
        if (this.crackerSprite) {
            for (let index = 0; index < string.crackers.length; index += 1) {
                const cracker = string.crackers[index];
                if (cracker.exploded) continue;
                const sway = Math.sin(elapsed * 1.6 + string.seed + index * 0.4) * 0.05;
                ctx.save();
                ctx.translate(x + cracker.side * 5, cracker.offset);
                ctx.rotate(cracker.angle + sway * cracker.side);
                const scale = cracker.scale;
                ctx.drawImage(this.crackerSprite, -15 * scale, 0, 30 * scale, 44 * scale);
                ctx.restore();
            }
        }
        // 燃点火花
        if (burning) {
            const sparkSize = 34 + Math.sin(elapsed * 30) * 8;
            const glow = this.getGlowSprite('#fff6d5');
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.max(0, string.fade) * 0.95;
            ctx.drawImage(glow, x - sparkSize / 2, burned - sparkSize / 2, sparkSize, sparkSize);
        }
        ctx.restore();
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        const width = this.canvas.width;
        const height = this.canvas.height;

        // 轻微淡出旧画布，让迸射火星带上短拖尾
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const fade = Math.min(0.42, 1 - Math.exp(-dt * 14));
        ctx.fillStyle = `rgba(0, 0, 0, ${fade.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        if (elapsed >= this.nextSpawnAt) {
            this.spawnString(elapsed);
        }

        // 更新鞭炮串并逐节引爆
        for (let index = this.strings.length - 1; index >= 0; index -= 1) {
            const string = this.strings[index];
            const age = elapsed - string.startAt;
            if (age < 0) continue;
            const burnDuration = (string.length - 16) / 170;
            const progress = Math.min(1, age / burnDuration);
            const front = 16 + progress * (string.length - 16);
            for (let c = 0; c < string.crackers.length; c += 1) {
                const cracker = string.crackers[c];
                if (cracker.exploded || front < cracker.offset) continue;
                cracker.exploded = true;
                this.explode(string.x + cracker.side * 9, cracker.offset, cracker.scale, width);
            }
            const allDone = string.crackers.every((cracker) => cracker.exploded);
            if (allDone && string.doneAt === null) {
                string.doneAt = elapsed;
            }
            if (string.doneAt !== null) {
                string.fade = 1 - (elapsed - string.doneAt) / 0.45;
                if (string.fade <= 0) {
                    this.strings.splice(index, 1);
                    continue;
                }
            }
            this.drawString(ctx, string, age, elapsed);
        }

        // 硝烟（先画，位于火星与闪光之后）
        for (let index = this.smokes.length - 1; index >= 0; index -= 1) {
            const smoke = this.smokes[index];
            smoke.age += dt;
            const remaining = 1 - smoke.age / smoke.ttl;
            if (remaining <= 0) {
                this.smokes.splice(index, 1);
                continue;
            }
            smoke.x += smoke.vx * dt;
            smoke.y += smoke.vy * dt;
            const radius = smoke.radius + smoke.grow * (1 - remaining);
            const alpha = Math.pow(remaining, 1.4) * 0.2;
            const gradient = ctx.createRadialGradient(smoke.x, smoke.y, 0, smoke.x, smoke.y, radius);
            gradient.addColorStop(0, `rgba(224, 220, 212, ${alpha.toFixed(3)})`);
            gradient.addColorStop(1, 'rgba(224, 220, 212, 0)');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(smoke.x, smoke.y, radius, 0, Math.PI * 2);
            ctx.fill();
        }

        // 红纸碎屑
        for (let index = this.scraps.length - 1; index >= 0; index -= 1) {
            const scrap = this.scraps[index];
            scrap.age += dt;
            const remaining = 1 - scrap.age / scrap.ttl;
            if (remaining <= 0 || scrap.y > height + 40) {
                this.scraps.splice(index, 1);
                continue;
            }
            scrap.vy += 320 * dt;
            scrap.vx *= Math.pow(0.97, dt * 60);
            scrap.x += scrap.vx * dt;
            scrap.y += scrap.vy * dt;
            scrap.rotation += scrap.spin * dt;
            scrap.flip += dt * 7;
            ctx.save();
            ctx.globalAlpha = Math.min(1, remaining * 1.8);
            ctx.translate(scrap.x, scrap.y);
            ctx.rotate(scrap.rotation);
            ctx.scale(Math.cos(scrap.flip) * 0.8 + 0.2, 1);
            ctx.fillStyle = scrap.color;
            ctx.fillRect(-scrap.size / 2, -scrap.size / 3, scrap.size, scrap.size * 0.66);
            ctx.restore();
        }

        ctx.globalCompositeOperation = 'lighter';

        // 爆闪
        for (let index = this.flashes.length - 1; index >= 0; index -= 1) {
            const flash = this.flashes[index];
            flash.life -= dt;
            if (flash.life <= 0) {
                this.flashes.splice(index, 1);
                continue;
            }
            const ratio = Math.max(0, flash.life / flash.ttl);
            const size = flash.size * (1.1 - ratio * 0.25);
            ctx.globalAlpha = ratio * ratio * 0.95;
            ctx.drawImage(flash.sprite, flash.x - size / 2, flash.y - size / 2, size, size);
        }

        // 火星
        for (let index = this.sparks.length - 1; index >= 0; index -= 1) {
            const spark = this.sparks[index];
            spark.vy += 420 * dt;
            spark.vx *= Math.pow(0.965, dt * 60);
            spark.vy *= Math.pow(0.985, dt * 60);
            spark.x += spark.vx * dt;
            spark.y += spark.vy * dt;
            spark.age += dt;
            const remaining = 1 - spark.age / spark.ttl;
            if (remaining <= 0 || spark.y > height + 80 || spark.x < -80 || spark.x > width + 80) {
                this.sparks.splice(index, 1);
                continue;
            }
            const alpha = Math.pow(remaining, 0.65);
            if (alpha <= 0.02) continue;
            const size = spark.size * (0.65 + remaining * 0.85);
            ctx.globalAlpha = alpha;
            ctx.drawImage(spark.sprite, spark.x - size / 2, spark.y - size / 2, size, size);
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
}

window.FirecrackersEffect = FirecrackersEffect;
