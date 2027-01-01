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
        this.starSprite = null;
        this.glowSprite = null;
        this.lightSprites = [];
        this.runner = null;
        this.nextJingleAt = 0;
        this.jingleAt = -10;
        this.melodyPending = true;
        this.nextMelodyAt = 0;
        // 圣诞树常绿、树干、彩灯与积雪属于固定节日语义色，不随主题变化
        this.lightColors = ['#f94144', '#f9c74f', '#90be6d', '#4cc9f0', '#ff8fab'];
        this.spriteWidth = 440;
        this.spriteHeight = 600;
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('tree-lights-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.treeSprite = this.buildTreeSprite();
        this.starSprite = this.buildStarSprite();
        this.glowSprite = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#ffd166'), {
            size: 128,
            stops: [
                [0, window.EffectTheme.parse('#fff3c4'), 0.26],
                [0.45, window.EffectTheme.parse('#ffd166'), 0.09],
                [1, window.EffectTheme.parse('#ffd166'), 0],
            ],
        });
        this.lightSprites = this.lightColors.map((hex) => window.EffectTheme.createGlowSprite(
            window.EffectTheme.parse(hex),
            { size: 48 }
        ));
        this.nextJingleAt = 2.4 + Math.random() * 2.2;
        this.jingleAt = -10;
        this.melodyPending = true;
        this.nextMelodyAt = 0;
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        };
        this.generateLights();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(elapsed));
        this.runner.start();
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (window.EffectSound && typeof window.EffectSound.stopSample === 'function') {
            window.EffectSound.stopSample('jingle_bells');
        }
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.lights = [];
        this.treeSprite = null;
        this.starSprite = null;
        this.glowSprite = null;
        this.lightSprites = [];
        this.runner = null;
    }

    buildTreeSprite() {
        const width = this.spriteWidth;
        const height = this.spriteHeight;
        const sprite = document.createElement('canvas');
        sprite.width = width;
        sprite.height = height;
        const ctx = sprite.getContext('2d');
        const cx = width / 2;

        // 树底落影
        const groundShadow = ctx.createRadialGradient(cx, 566, 12, cx, 566, 196);
        groundShadow.addColorStop(0, 'rgba(30, 58, 138, 0.26)');
        groundShadow.addColorStop(0.68, 'rgba(30, 58, 138, 0.09)');
        groundShadow.addColorStop(1, 'rgba(30, 58, 138, 0)');
        ctx.fillStyle = groundShadow;
        ctx.fillRect(0, 520, width, 80);

        // 树干：从树冠内部向下延伸进雪堆，避免“半空吊着”的观感
        const trunk = ctx.createLinearGradient(cx - 34, 0, cx + 34, 0);
        trunk.addColorStop(0, '#3b2416');
        trunk.addColorStop(0.32, '#6b4429');
        trunk.addColorStop(0.55, '#8a5a37');
        trunk.addColorStop(0.78, '#5c3a22');
        trunk.addColorStop(1, '#33200f');
        ctx.fillStyle = trunk;
        ctx.beginPath();
        ctx.moveTo(cx - 24, 420);
        ctx.lineTo(cx + 24, 420);
        ctx.quadraticCurveTo(cx + 27, 496, cx + 38, 548);
        ctx.quadraticCurveTo(cx + 44, 576, cx + 60, 580);
        ctx.lineTo(cx - 60, 580);
        ctx.quadraticCurveTo(cx - 44, 576, cx - 38, 548);
        ctx.quadraticCurveTo(cx - 27, 496, cx - 24, 420);
        ctx.closePath();
        ctx.fill();
        // 树皮纹理
        ctx.strokeStyle = 'rgba(40, 24, 12, 0.35)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        [-12, -2, 9, 18].forEach((offset, index) => {
            ctx.beginPath();
            ctx.moveTo(cx + offset, 446 + index * 8);
            ctx.quadraticCurveTo(cx + offset + (index % 2 === 0 ? -3 : 3), 505, cx + offset * 1.25, 558 + index * 3);
            ctx.stroke();
        });
        // 树干受光边
        ctx.strokeStyle = 'rgba(196, 140, 92, 0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx + 8, 430);
        ctx.quadraticCurveTo(cx + 12, 504, cx + 23, 554);
        ctx.stroke();

        // 树底积雪，让圣诞树稳稳立在地面上
        const snow = ctx.createLinearGradient(cx, 536, cx, 596);
        snow.addColorStop(0, '#ffffff');
        snow.addColorStop(0.62, '#eef6ff');
        snow.addColorStop(1, '#c3daf3');
        ctx.fillStyle = snow;
        ctx.beginPath();
        ctx.ellipse(cx, 570, 170, 27, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.ellipse(cx - 30, 558, 96, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // 四层树冠，自下而上叠放
        const tiers = [
            { top: 300, base: 468, half: 194, dark: '#123d26', mid: '#1c6238', light: '#2e8b52' },
            { top: 222, base: 398, half: 162, dark: '#123f27', mid: '#1e6a3c', light: '#329457' },
            { top: 142, base: 318, half: 130, dark: '#14452b', mid: '#217340', light: '#35a05e' },
            { top: 62, base: 234, half: 96, dark: '#154a2d', mid: '#237c45', light: '#38aa63' },
        ];

        const drawTier = (tier) => {
            const { top, base, half, dark, mid, light } = tier;
            const tierHeight = base - top;

            // 枝层落影，增加厚度
            ctx.fillStyle = 'rgba(6, 30, 18, 0.32)';
            ctx.beginPath();
            ctx.ellipse(cx, base + 4, half * 0.86, 15, 0, 0, Math.PI * 2);
            ctx.fill();

            const gradient = ctx.createLinearGradient(cx - half, top, cx + half, base);
            gradient.addColorStop(0, dark);
            gradient.addColorStop(0.48, mid);
            gradient.addColorStop(0.72, light);
            gradient.addColorStop(1, dark);
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.moveTo(cx, top);
            // 右侧斜边
            ctx.quadraticCurveTo(cx + half * 0.42, top + tierHeight * 0.5, cx + half, base - 8);
            // 底部波浪形枝丫
            const lobes = 5;
            for (let index = 0; index < lobes; index += 1) {
                const x0 = cx + half - (2 * half * index) / lobes;
                const x1 = cx + half - (2 * half * (index + 1)) / lobes;
                const midX = (x0 + x1) / 2;
                const endY = base - 8 + (index % 2 === 0 ? 8 : 0);
                ctx.quadraticCurveTo(midX, base + 20 - (index % 2) * 4, x1, endY);
            }
            // 左侧斜边回到树尖
            ctx.quadraticCurveTo(cx - half * 0.42, top + tierHeight * 0.5, cx, top);
            ctx.closePath();
            ctx.fill();

            // 以下细节只绘制在树冠轮廓内
            ctx.save();
            ctx.clip();
            // 枝叶亮面
            ctx.strokeStyle = 'rgba(176, 236, 190, 0.2)';
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            for (let index = 0; index < 7; index += 1) {
                const t = (index + 1) / 8;
                const y = top + tierHeight * (0.22 + t * 0.66);
                const span = half * Math.pow(t, 0.9) * 0.82;
                ctx.beginPath();
                ctx.moveTo(cx, y - tierHeight * 0.1);
                ctx.quadraticCurveTo(cx + span * 0.55, y + 4, cx + span, y + 12);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx, y - tierHeight * 0.1);
                ctx.quadraticCurveTo(cx - span * 0.55, y + 4, cx - span, y + 12);
                ctx.stroke();
            }
            // 枝叶上的积雪
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
            ctx.lineWidth = 4;
            for (let index = 0; index < 4; index += 1) {
                const t = 0.3 + index * 0.18;
                const y = top + tierHeight * t;
                const span = half * Math.pow(t, 0.95) * 0.72;
                ctx.beginPath();
                ctx.moveTo(cx - span, y + 14);
                ctx.quadraticCurveTo(cx - span * 0.62, y + 2, cx - span * 0.32, y + 10);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(cx + span * 0.18, y + 12);
                ctx.quadraticCurveTo(cx + span * 0.5, y + 2, cx + span * 0.82, y + 14);
                ctx.stroke();
            }
            ctx.restore();
        };
        tiers.forEach(drawTier);

        // 金色珠串彩带
        const garlands = [
            { y: 196, half: 62, sag: 14 },
            { y: 278, half: 92, sag: 20 },
            { y: 354, half: 116, sag: 24 },
            { y: 430, half: 146, sag: 28 },
        ];
        ctx.lineCap = 'round';
        garlands.forEach(({ y, half, sag }) => {
            ctx.strokeStyle = 'rgba(244, 208, 111, 0.7)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(cx - half, y);
            ctx.quadraticCurveTo(cx, y + sag * 2, cx + half, y);
            ctx.stroke();
            for (let index = 1; index < 12; index += 1) {
                const t = index / 12;
                const x = cx - half + half * 2 * t;
                const py = y + 4 * sag * t * (1 - t);
                ctx.fillStyle = index % 2 === 0 ? '#ffe9a8' : '#f5c14f';
                ctx.beginPath();
                ctx.arc(x, py + 1, 3.4, 0, Math.PI * 2);
                ctx.fill();
            }
        });

        // 树上的彩球挂饰
        const drawOrnament = (x, y, radius, color) => {
            const gradient = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.35, 1, x, y, radius * 1.15);
            gradient.addColorStop(0, '#fff8e1');
            gradient.addColorStop(0.32, color);
            gradient.addColorStop(1, 'rgba(70, 24, 16, 0.88)');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
            // 金属挂帽
            ctx.fillStyle = '#f4d35e';
            ctx.fillRect(x - radius * 0.28, y - radius - 2.5, radius * 0.56, 4);
            // 高光点
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.beginPath();
            ctx.arc(x - radius * 0.34, y - radius * 0.34, radius * 0.2, 0, Math.PI * 2);
            ctx.fill();
        };
        const ornaments = [
            [186, 188, 9, '#e63946'], [252, 200, 8, '#f4d35e'],
            [160, 272, 10, '#e63946'], [286, 282, 9, '#4cc9f0'],
            [208, 306, 8, '#f4d35e'], [138, 352, 11, '#f4d35e'],
            [302, 356, 10, '#e63946'], [180, 384, 9, '#4cc9f0'],
            [246, 392, 8, '#f4d35e'], [108, 424, 11, '#e63946'],
            [190, 434, 9, '#ff8fab'], [268, 428, 10, '#f4d35e'],
            [334, 438, 11, '#e63946'],
        ];
        ornaments.forEach(([x, y, radius, color]) => drawOrnament(x, y, radius, color));

        // 树下礼物盒：进一步压住树脚，丰富节日氛围
        const drawGift = (x, y, w, h, bodyColor, bodyDark, ribbonColor) => {
            const box = ctx.createLinearGradient(x, y, x + w, y + h);
            box.addColorStop(0, bodyColor);
            box.addColorStop(1, bodyDark);
            ctx.fillStyle = 'rgba(15, 30, 60, 0.18)';
            ctx.beginPath();
            ctx.ellipse(x + w / 2, y + h + 2, w * 0.62, 7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = box;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, 5);
            ctx.fill();
            ctx.fillStyle = ribbonColor;
            ctx.fillRect(x + w / 2 - 4, y, 8, h);
            ctx.fillRect(x, y + h * 0.36, w, 7);
            // 蝴蝶结
            ctx.strokeStyle = ribbonColor;
            ctx.lineWidth = 3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x + w / 2, y);
            ctx.quadraticCurveTo(x + w / 2 - 14, y - 13, x + w / 2 - 4, y - 4);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x + w / 2, y);
            ctx.quadraticCurveTo(x + w / 2 + 14, y - 13, x + w / 2 + 4, y - 4);
            ctx.stroke();
        };
        drawGift(68, 516, 62, 50, '#e63946', '#a91515', '#f4d35e');
        drawGift(306, 522, 58, 46, '#2a9d8f', '#17665e', '#f4d35e');
        return sprite;
    }

    buildStarSprite() {
        const sprite = document.createElement('canvas');
        sprite.width = 88;
        sprite.height = 88;
        const ctx = sprite.getContext('2d');
        ctx.translate(44, 44);
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 42);
        glow.addColorStop(0, 'rgba(255, 248, 210, 0.8)');
        glow.addColorStop(0.5, 'rgba(255, 209, 102, 0.28)');
        glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(-44, -44, 88, 88);
        const fill = ctx.createLinearGradient(0, -22, 0, 20);
        fill.addColorStop(0, '#fffbe0');
        fill.addColorStop(0.5, '#ffd166');
        fill.addColorStop(1, '#e8a317');
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let index = 0; index < 10; index += 1) {
            const radius = index % 2 === 0 ? 22 : 9.5;
            const angle = -Math.PI / 2 + (Math.PI * index) / 5;
            const x = Math.cos(angle) * radius;
            const y = Math.sin(angle) * radius;
            if (index === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 248, 210, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        return sprite;
    }

    getTreeLayout() {
        const width = this.canvas.width;
        const height = this.canvas.height;
        // 树高随视口收敛，同时保证整棵树完整落在视口内并贴住底边
        const maxByHeight = height * 0.58;
        const maxByWidth = width * 0.92 * (this.spriteHeight / this.spriteWidth);
        const treeHeight = Math.max(220, Math.min(maxByHeight, maxByWidth, 520));
        const scale = treeHeight / this.spriteHeight;
        const drawWidth = this.spriteWidth * scale;
        const baseY = height + 4;
        const treeX = Math.max(drawWidth * 0.5 + 6, Math.min(width * 0.15, drawWidth * 0.62, 240));
        return {
            treeX,
            baseY,
            treeHeight,
            scale,
            drawWidth,
            drawY: baseY - treeHeight,
        };
    }

    generateLights() {
        // 灯串记录的是精灵坐标系位置，渲染时按当前布局换算，缩放窗口也不会错位
        const cx = this.spriteWidth / 2;
        const rows = [
            { y: 100, half: 20, count: 2 },
            { y: 146, half: 40, count: 3 },
            { y: 192, half: 54, count: 3 },
            { y: 248, half: 68, count: 4 },
            { y: 300, half: 86, count: 4 },
            { y: 352, half: 100, count: 5 },
            { y: 400, half: 108, count: 5 },
            { y: 442, half: 134, count: 6 },
            { y: 462, half: 148, count: 5 },
        ];
        this.lights = [];
        rows.forEach((row, rowIndex) => {
            for (let index = 0; index < row.count; index += 1) {
                const offset = row.count === 1 ? 0 : (index / (row.count - 1) - 0.5) * 2;
                this.lights.push({
                    sx: cx + offset * row.half,
                    sy: row.y + (Math.random() - 0.5) * 8,
                    spriteIndex: (rowIndex + index) % this.lightColors.length,
                    phase: Math.random() * Math.PI * 2,
                    speed: Math.random() * 1.8 + 1.1,
                });
            }
        });
    }

    render(elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.treeSprite) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        const { treeX, treeHeight, scale, drawWidth, drawY } = this.getTreeLayout();
        const left = treeX - drawWidth / 2;
        const toScreenX = (sx) => left + sx * (drawWidth / this.spriteWidth);
        const toScreenY = (sy) => drawY + sy * (treeHeight / this.spriteHeight);

        // 树后暖光
        const glowSize = treeHeight * 1.02;
        const glowY = toScreenY(300);
        ctx.globalAlpha = 0.34 + Math.sin(elapsed * 1.4) * 0.07;
        ctx.drawImage(this.glowSprite, treeX - glowSize / 2, glowY - glowSize / 2, glowSize, glowSize);
        ctx.globalAlpha = 1;

        // 树体（树干、树冠、积雪、礼物盒与挂饰）
        ctx.drawImage(this.treeSprite, left, drawY, drawWidth, treeHeight);

        // 树顶星
        const starSize = 80 * scale;
        const starPulse = 0.9 + Math.sin(elapsed * 2.2) * 0.1;
        const starX = toScreenX(this.spriteWidth / 2);
        const starY = toScreenY(44);
        ctx.globalAlpha = 0.95;
        ctx.drawImage(
            this.starSprite,
            starX - (starSize * starPulse) / 2,
            starY - (starSize * starPulse) / 2,
            starSize * starPulse,
            starSize * starPulse
        );

        // 闪烁灯串；铃音响起时整串灯同步亮一下
        const jingleBoost = Math.max(0, 1 - (elapsed - this.jingleAt) / 0.6);
        for (let index = 0; index < this.lights.length; index += 1) {
            const light = this.lights[index];
            const pulse = 0.6 + Math.sin(elapsed * light.speed + light.phase) * 0.4;
            const size = 40 * scale * (0.78 + pulse * 0.32 + jingleBoost * 0.16);
            const x = toScreenX(light.sx);
            const y = toScreenY(light.sy);
            ctx.globalAlpha = Math.min(1, 0.55 + pulse * 0.45 + jingleBoost * 0.2);
            ctx.drawImage(this.lightSprites[light.spriteIndex], x - size / 2, y - size / 2, size, size);
        }
        ctx.globalAlpha = 1;

        // 与灯串闪烁同步的圣诞音效：经典《Jingle Bells》旋律 + 轻快雪橇铃
        if (window.EffectSound) {
            const pan = Math.max(-0.6, Math.min(0.6, (treeX / this.canvas.width) * 2 - 1));
            const sound = window.EffectSound;
            if (this.melodyPending) {
                // 首次用户交互解锁音频后立刻播放一曲，之后每隔二十多秒再响一轮
                if (sound.isUnlocked && sound.isUnlocked()) {
                    this.melodyPending = false;
                    sound.play('jingle_bells', { pan });
                    this.jingleAt = elapsed;
                    this.nextMelodyAt = elapsed + 21 + Math.random() * 6;
                    this.nextJingleAt = elapsed + 7.5 + Math.random() * 2;
                }
            } else if (elapsed >= this.nextMelodyAt) {
                sound.play('jingle_bells', { pan });
                this.jingleAt = elapsed;
                this.nextMelodyAt = elapsed + 21 + Math.random() * 6;
            }
            if (!this.melodyPending && elapsed >= this.nextJingleAt) {
                sound.play('jingles', { pan });
                this.jingleAt = elapsed;
                this.nextJingleAt = elapsed + 5 + Math.random() * 3.5;
            }
        }
    }
}

window.TreeLightsEffect = TreeLightsEffect;
