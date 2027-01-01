/**
 * 烟花特效
 * 用于节日庆典、新年等喜庆场合
 */
class FireworksEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.rockets = [];
        this.particles = [];
        this.flashes = [];
        this.glowSprites = new Map();
        this.runner = null;
        this.nextLaunchAt = 0.35;
        // 烟花多色为节日语义色，不随主题变化
        this.palettes = [
            ['#ff3b5c', '#ffd166'],
            ['#ff7a2f', '#ffe29a'],
            ['#ffd166', '#fff3cc'],
            ['#3ec6ff', '#a7ecff'],
            ['#7b61ff', '#ff5fd2'],
            ['#4fd66b', '#ffe988'],
            ['#ff5fd2', '#ffd166'],
            ['#ff2e63', '#ffffff'],
            ['#38d9d0', '#ffef9f'],
            ['#ffb703', '#ff5400'],
            ['#dfe9ff', '#ffffff'],
        ];
        this.goldPalette = ['#ffd166', '#ffe6a3', '#fff4d6', '#ffb347'];
        this.heartPalette = ['#ff4d7d', '#ff8fb1', '#ffd166'];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('fireworks-canvas', 9999);
        this.ctx = this.canvas.getContext('2d');
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.runner = window.EffectTheme.createRunner(45, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
        // 开场连放三发，避免等待过久显得冷清
        this.launchShell(0);
        this.launchShell(0.12);
        this.launchShell(0.28);
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.rockets = [];
        this.particles = [];
        this.flashes = [];
        this.glowSprites.clear();
        this.runner = null;
    }

    getGlowSprite(hex) {
        if (!this.glowSprites.has(hex)) {
            const color = window.EffectTheme.parse(hex);
            const highlight = window.EffectTheme.mix(color, { r: 255, g: 255, b: 255 }, 0.72);
            const sprite = document.createElement('canvas');
            sprite.width = 64;
            sprite.height = 64;
            const ctx = sprite.getContext('2d');
            const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            gradient.addColorStop(0, window.EffectTheme.rgba(highlight, 1));
            gradient.addColorStop(0.2, window.EffectTheme.rgba(highlight, 0.98));
            gradient.addColorStop(0.42, window.EffectTheme.rgba(color, 0.9));
            gradient.addColorStop(0.68, window.EffectTheme.rgba(color, 0.42));
            gradient.addColorStop(1, window.EffectTheme.rgba(color, 0));
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, 64, 64);
            this.glowSprites.set(hex, sprite);
        }
        return this.glowSprites.get(hex);
    }

    pickShellType() {
        const roll = Math.random() * 100;
        if (roll < 24) return 'peony';
        if (roll < 46) return 'chrysanthemum';
        if (roll < 61) return 'ring';
        if (roll < 73) return 'double';
        if (roll < 83) return 'willow';
        if (roll < 91) return 'palm';
        if (roll < 96) return 'heart';
        return 'crackle';
    }

    pickPalette(type) {
        if (type === 'heart') return this.heartPalette;
        if (type === 'willow') return this.goldPalette;
        return this.palettes[Math.floor(Math.random() * this.palettes.length)];
    }

    launchShell(delay = 0) {
        if (!this.canvas) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const minDim = Math.min(width, height);
        const sizeFactor = Math.max(0.62, minDim / 900);
        const type = this.pickShellType();
        const palette = this.pickPalette(type);

        // 大中小三层规格，主要保证大烟花足够醒目
        let radius = sizeFactor * (270 + Math.random() * 160);
        const sizeRoll = Math.random();
        if (sizeRoll < 0.22) {
            radius *= 1.28;
        } else if (sizeRoll < 0.36) {
            radius *= 0.78;
        }
        if (type === 'willow' || type === 'palm') radius *= 1.08;
        radius = Math.max(160, Math.min(radius, minDim * 0.46));

        const targetX = width * (0.15 + Math.random() * 0.7);
        const targetY = height * (0.12 + Math.random() * 0.36);
        const startX = Math.max(width * 0.05, Math.min(width * 0.95, targetX - (Math.random() - 0.5) * width * 0.2));
        const startY = height + 12;
        const controlX = startX + (targetX - startX) * 0.45 + (Math.random() - 0.5) * width * 0.1;
        const controlY = startY + (targetY - startY) * 0.42;

        this.rockets.push({
            startX,
            startY,
            controlX,
            controlY,
            targetX,
            targetY,
            x: startX,
            y: startY,
            prevX: startX,
            prevY: startY,
            elapsed: 0,
            duration: 0.62 + Math.random() * 0.32,
            delay,
            color: palette[0],
            palette: palette.slice(),
            type,
            radius,
        });

        // 发射升空音效与延迟连发对齐
        if (window.EffectSound) {
            window.EffectSound.play('firework_launch', {
                pan: ((targetX / width) * 2 - 1) * 0.7,
                delay,
            });
        }
    }

    spawnParticle(config) {
        this.particles.push({
            x: config.x,
            y: config.y,
            vx: config.vx,
            vy: config.vy,
            drag: config.drag,
            gravity: config.gravity,
            age: 0,
            ttl: config.ttl,
            size: config.size,
            sprite: this.getGlowSprite(config.color),
            alpha: config.alpha === undefined ? 0.92 : config.alpha,
            twinkle: Boolean(config.twinkle),
            twinkleSpeed: config.twinkleSpeed || 0,
            phase: config.phase || 0,
        });
    }

    createExplosion(x, y, shell) {
        const palette = shell.palette;
        const radius = shell.radius;
        const dotScale = Math.max(0.78, Math.min(1.28, radius / 310));
        const randomColor = () => palette[Math.floor(Math.random() * palette.length)];

        // 与爆闪同步的爆炸音效，按水平位置声像定位
        if (window.EffectSound) {
            const pan = Math.max(-0.85, Math.min(0.85, (x / this.canvas.width) * 2 - 1));
            const size = Math.max(0.7, Math.min(1.45, radius / 330));
            window.EffectSound.play('firework_boom', { pan, size });
            if (shell.type === 'crackle') {
                window.EffectSound.play('firework_crackle', { pan, delay: 0.3 });
            }
        }

        // 爆心闪光与外层亮白光团
        this.flashes.push({
            x,
            y,
            size: radius * 1.85,
            life: 0.4,
            ttl: 0.4,
            sprite: this.getGlowSprite(palette[0]),
        });
        this.flashes.push({
            x,
            y,
            size: radius * 0.95,
            life: 0.22,
            ttl: 0.22,
            sprite: this.getGlowSprite('#fff6e5'),
        });

        if (shell.type === 'peony') {
            const count = Math.round(78 + radius * 0.18);
            const drag = 1.85;
            const gravity = 78;
            for (let index = 0; index < count; index += 1) {
                const angle = (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.22;
                const speed = radius * drag * (0.28 + 0.72 * Math.sqrt(Math.random()));
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag,
                    gravity,
                    ttl: 1.25 + Math.random() * 0.55,
                    size: (7.2 + Math.random() * 3.6) * dotScale,
                    color: randomColor(),
                });
            }
            return;
        }

        if (shell.type === 'chrysanthemum') {
            const count = Math.round(88 + radius * 0.2);
            const drag = 1.68;
            const gravity = 112;
            for (let index = 0; index < count; index += 1) {
                const angle = (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.16;
                const speed = radius * drag * (0.3 + 0.7 * Math.sqrt(Math.random()));
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag,
                    gravity,
                    ttl: 1.5 + Math.random() * 0.7,
                    size: (7.0 + Math.random() * 3.4) * dotScale,
                    color: Math.random() < 0.76 ? palette[0] : palette[1],
                    twinkle: Math.random() < 0.18,
                    twinkleSpeed: 14 + Math.random() * 10,
                    phase: Math.random() * Math.PI * 2,
                });
            }
            // 内层花蕊
            const coreCount = 24;
            for (let index = 0; index < coreCount; index += 1) {
                const angle = (Math.PI * 2 * index) / coreCount;
                const speed = radius * 0.62 * (0.7 + Math.random() * 0.3);
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag: 2.1,
                    gravity: 60,
                    ttl: 0.9 + Math.random() * 0.35,
                    size: (6.0 + Math.random() * 2.8) * dotScale,
                    color: palette[1],
                });
            }
            return;
        }

        if (shell.type === 'ring') {
            const count = 66 + Math.floor(Math.random() * 14);
            const squash = 0.72 + Math.random() * 0.28;
            const tilt = (Math.random() - 0.5) * 0.45;
            const drag = 1.75;
            for (let index = 0; index < count; index += 1) {
                const angle = (Math.PI * 2 * index) / count;
                const dirX = Math.cos(angle);
                const dirY = Math.sin(angle) * squash;
                const rotatedX = dirX * Math.cos(tilt) - dirY * Math.sin(tilt);
                const rotatedY = dirX * Math.sin(tilt) + dirY * Math.cos(tilt);
                const speed = radius * drag * (0.96 + Math.random() * 0.07);
                this.spawnParticle({
                    x, y,
                    vx: rotatedX * speed,
                    vy: rotatedY * speed,
                    drag,
                    gravity: 28,
                    ttl: 1.35 + Math.random() * 0.45,
                    size: (7.4 + Math.random() * 3.0) * dotScale,
                    color: index % 2 === 0 ? palette[0] : palette[1],
                    twinkle: Math.random() < 0.22,
                    twinkleSpeed: 12 + Math.random() * 8,
                    phase: Math.random() * Math.PI * 2,
                });
            }
            return;
        }

        if (shell.type === 'double') {
            // 外层彩环
            const outerCount = 58;
            const dragOuter = 1.72;
            for (let index = 0; index < outerCount; index += 1) {
                const angle = (Math.PI * 2 * index) / outerCount;
                const speed = radius * dragOuter * (0.95 + Math.random() * 0.06);
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag: dragOuter,
                    gravity: 32,
                    ttl: 1.35 + Math.random() * 0.4,
                    size: (7.4 + Math.random() * 2.8) * dotScale,
                    color: palette[0],
                    twinkle: Math.random() < 0.2,
                    twinkleSpeed: 13 + Math.random() * 8,
                    phase: Math.random() * Math.PI * 2,
                });
            }
            // 内层花团
            const innerCount = 48;
            const innerRadius = radius * 0.48;
            const dragInner = 1.95;
            for (let index = 0; index < innerCount; index += 1) {
                const angle = (Math.PI * 2 * index) / innerCount + (Math.random() - 0.5) * 0.2;
                const speed = innerRadius * dragInner * (0.35 + 0.65 * Math.sqrt(Math.random()));
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag: dragInner,
                    gravity: 58,
                    ttl: 1.0 + Math.random() * 0.4,
                    size: (6.2 + Math.random() * 2.8) * dotScale,
                    color: palette[1],
                });
            }
            return;
        }

        if (shell.type === 'willow') {
            const count = Math.round(72 + radius * 0.14);
            const drag = 1.18;
            const gravity = 152;
            for (let index = 0; index < count; index += 1) {
                const angle = (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.28;
                const speed = radius * drag * (0.42 + 0.58 * Math.sqrt(Math.random()));
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag,
                    gravity,
                    ttl: 2.2 + Math.random() * 0.85,
                    size: (6.4 + Math.random() * 2.8) * dotScale,
                    color: randomColor(),
                    twinkle: Math.random() < 0.28,
                    twinkleSpeed: 8 + Math.random() * 7,
                    phase: Math.random() * Math.PI * 2,
                });
            }
            return;
        }

        if (shell.type === 'palm') {
            const arms = 22 + Math.floor(Math.random() * 6);
            const drag = 1.48;
            for (let index = 0; index < arms; index += 1) {
                const angle = (Math.PI * 2 * index) / arms + (Math.random() - 0.5) * 0.18;
                const speed = radius * drag * (0.82 + Math.random() * 0.2);
                const dx = Math.cos(angle);
                const dy = Math.sin(angle);
                this.spawnParticle({
                    x, y,
                    vx: dx * speed,
                    vy: dy * speed,
                    drag,
                    gravity: 118,
                    ttl: 1.55 + Math.random() * 0.45,
                    size: (9.6 + Math.random() * 3.8) * dotScale,
                    color: palette[0],
                });
                // 每条主枝再带出几粒闪烁碎星
                for (let spark = 0; spark < 4; spark += 1) {
                    const offset = (Math.random() - 0.5) * 0.16;
                    const sparkSpeed = speed * (0.92 + Math.random() * 0.16);
                    this.spawnParticle({
                        x, y,
                        vx: Math.cos(angle + offset) * sparkSpeed,
                        vy: Math.sin(angle + offset) * sparkSpeed,
                        drag: 1.6,
                        gravity: 126,
                        ttl: 1.1 + Math.random() * 0.6,
                        size: (5.2 + Math.random() * 2.8) * dotScale,
                        color: palette[1],
                        twinkle: true,
                        twinkleSpeed: 16 + Math.random() * 10,
                        phase: Math.random() * Math.PI * 2,
                    });
                }
            }
            return;
        }

        if (shell.type === 'heart') {
            const count = 76 + Math.floor(Math.random() * 18);
            const drag = 1.78;
            for (let index = 0; index < count; index += 1) {
                const t = (Math.PI * 2 * index) / count;
                const hx = 16 * Math.pow(Math.sin(t), 3);
                const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
                const nx = hx / 16;
                const ny = hy / 17;
                const spread = 0.95 + Math.random() * 0.08;
                const speed = radius * drag * spread;
                this.spawnParticle({
                    x, y,
                    vx: nx * speed,
                    vy: ny * speed,
                    drag,
                    gravity: 42,
                    ttl: 1.45 + Math.random() * 0.5,
                    size: (7.2 + Math.random() * 3.2) * dotScale,
                    color: index % 3 === 0 ? palette[2] : (index % 2 === 0 ? palette[0] : palette[1]),
                });
            }
            // 中心小光团
            for (let index = 0; index < 20; index += 1) {
                const angle = (Math.PI * 2 * index) / 16;
                const speed = radius * 0.42 * (0.7 + Math.random() * 0.3);
                this.spawnParticle({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag: 2.05,
                    gravity: 55,
                    ttl: 0.9 + Math.random() * 0.3,
                    size: (6.0 + Math.random() * 2.4) * dotScale,
                    color: palette[2],
                });
            }
            return;
        }

        // 碎星闪烁型
        const count = Math.round(94 + radius * 0.15);
        const drag = 1.9;
        for (let index = 0; index < count; index += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = radius * drag * (0.2 + 0.8 * Math.sqrt(Math.random()));
            this.spawnParticle({
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                drag,
                gravity: 58,
                ttl: 1.15 + Math.random() * 0.95,
                size: (6.4 + Math.random() * 3.0) * dotScale,
                color: randomColor(),
                twinkle: true,
                twinkleSpeed: 12 + Math.random() * 12,
                phase: Math.random() * Math.PI * 2,
            });
        }
    }

    updateRockets(dt, ctx) {
        for (let index = this.rockets.length - 1; index >= 0; index -= 1) {
            const rocket = this.rockets[index];
            if (rocket.delay > 0) {
                rocket.delay -= dt;
                continue;
            }
            rocket.elapsed += dt;
            const u = Math.min(1, rocket.elapsed / rocket.duration);
            const inv = 1 - u;
            const x = inv * inv * rocket.startX + 2 * inv * u * rocket.controlX + u * u * rocket.targetX;
            const y = inv * inv * rocket.startY + 2 * inv * u * rocket.controlY + u * u * rocket.targetY;
            rocket.prevX = rocket.x;
            rocket.prevY = rocket.y;
            rocket.x = x;
            rocket.y = y;

            // 升空尾迹与弹体亮光
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = rocket.color;
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(rocket.prevX, rocket.prevY);
            ctx.lineTo(x, y);
            ctx.stroke();
            const headSprite = this.getGlowSprite(rocket.color);
            const headSize = 15;
            ctx.drawImage(headSprite, x - headSize / 2, y - headSize / 2, headSize, headSize);

            // 升空途中偶尔掉落细小火星
            if (Math.random() < 0.35) {
                this.spawnParticle({
                    x,
                    y,
                    vx: (Math.random() - 0.5) * 40,
                    vy: 20 + Math.random() * 50,
                    drag: 1.4,
                    gravity: 70,
                    ttl: 0.35 + Math.random() * 0.25,
                    size: 3.2,
                    color: '#ffd166',
                    alpha: 0.7,
                });
            }

            if (u >= 1) {
                this.createExplosion(rocket.targetX, rocket.targetY, rocket);
                this.rockets.splice(index, 1);
            }
        }
    }

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx) return;
        const width = this.canvas.width;
        const height = this.canvas.height;

        // 按时间淡出旧画布留下柔和拖尾，比逐粒子缓存轨迹更省开销
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const fade = Math.min(0.4, 1 - Math.exp(-dt * 6.2));
        ctx.fillStyle = `rgba(0, 0, 0, ${fade.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        if (elapsed >= this.nextLaunchAt) {
            this.launchShell(0);
            // 偶尔连发形成小高潮
            if (Math.random() < 0.34) {
                const extra = Math.random() < 0.35 ? 2 : 1;
                for (let index = 0; index < extra; index += 1) {
                    this.launchShell(0.04 + index * (0.12 + Math.random() * 0.1));
                }
            }
            this.nextLaunchAt = elapsed + 0.42 + Math.random() * 0.58;
        }

        ctx.globalCompositeOperation = 'lighter';

        // 爆心闪光
        for (let index = this.flashes.length - 1; index >= 0; index -= 1) {
            const flash = this.flashes[index];
            flash.life -= dt;
            if (flash.life <= 0) {
                this.flashes.splice(index, 1);
                continue;
            }
            const ratio = Math.max(0, flash.life / flash.ttl);
            const size = flash.size * (1.15 - ratio * 0.35);
            ctx.globalAlpha = ratio * ratio * 0.9;
            ctx.drawImage(flash.sprite, flash.x - size / 2, flash.y - size / 2, size, size);
        }

        this.updateRockets(dt, ctx);

        // 爆炸火花
        for (let index = this.particles.length - 1; index >= 0; index -= 1) {
            const particle = this.particles[index];
            const damping = Math.exp(-particle.drag * dt);
            particle.vx *= damping;
            particle.vy = particle.vy * damping + particle.gravity * dt;
            particle.x += particle.vx * dt;
            particle.y += particle.vy * dt;
            particle.age += dt;
            const remaining = 1 - particle.age / particle.ttl;
            if (remaining <= 0 || particle.y > height + 120 || particle.x < -160 || particle.x > width + 160) {
                this.particles.splice(index, 1);
                continue;
            }
            let alpha = particle.alpha * Math.pow(remaining, 0.72);
            if (particle.twinkle) {
                const flicker = 0.55 + 0.45 * Math.sin(particle.age * particle.twinkleSpeed + particle.phase);
                alpha *= Math.max(0.15, flicker);
            }
            if (alpha <= 0.012) continue;
            const size = particle.size * (0.62 + remaining * 0.62);
            ctx.globalAlpha = Math.min(1, alpha);
            ctx.drawImage(particle.sprite, particle.x - size / 2, particle.y - size / 2, size, size);
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
}

window.FireworksEffect = FireworksEffect;
