/**
 * 水墨蟠龙特效
 * 墨龙潜游于祥云浓雾之间，若隐若现、吞云吐雾；
 * 一刻不停：龙身修长，沿弧线主脊头领身随、S 形连绵摆动，多式飞掠路线轮换——
 * 升龙掠云、回旋盘绕、冲天而起、自天俯冲、低掠潜行，每趟方向、弧线、疾徐各异，飞真出画面再入画。
 * 画法取水墨一路：墨分五色、灰墨晕染、留白祥云、枯笔飞白、朱砂点睛；
 * 随动态主题明暗自适应——浅色主题为宣纸墨色，深色主题反白为月白墨色。
 */
class DragonShapeEffect {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.runner = null;
        this.segments = 120;
        this.palette = null;
        this.cloudSprites = [];
        this.mistSprites = [];
        this.pearlGlow = null;
        this.farClouds = [];
        this.frontClouds = [];
        this.wisps = [];
        this.breath = [];
        this.breathCarry = 0;
        // 飞行路线状态：按弧长跟随，每趟切换不同姿态与方向
        this.route = null;
        this.routeTime = 0;
        this.routeIndex = 0;
        this.routeTemplates = [
            // 升龙：自左下角腾起，穿云跨过全屏，向右上飞出
            [[0.0, 0.9], [0.2, 0.78], [0.44, 0.6], [0.68, 0.42], [0.86, 0.24], [1.0, 0.06]],
            // 回旋：自右上角回身掠入，向左下盘绕而出
            [[1.0, 0.06], [0.8, 0.22], [0.58, 0.42], [0.36, 0.64], [0.16, 0.82], [0.0, 0.92]],
            // 冲天：自右下角低掠而入，昂首直冲画面顶端
            [[1.0, 0.92], [0.74, 0.84], [0.5, 0.74], [0.32, 0.54], [0.24, 0.28], [0.28, -0.08]],
            // 降龙：自画面上方俯冲而下，掠过下半屏向右缘飞出
            [[0.1, -0.08], [0.2, 0.14], [0.36, 0.38], [0.56, 0.6], [0.78, 0.76], [1.0, 0.86]],
            // 潜行：自右侧中下潜入，横贯中下部向左上方绕出
            [[1.0, 0.78], [0.76, 0.68], [0.52, 0.72], [0.3, 0.6], [0.12, 0.42], [0.0, 0.26]],
            // 探海：自左侧中部入画，先下探再昂首向右上掀起
            [[0.0, 0.28], [0.22, 0.46], [0.46, 0.68], [0.7, 0.66], [0.88, 0.46], [1.0, 0.24]],
            // 游龙：自左下低掠向右下，沿底部起伏横游
            [[0.0, 0.84], [0.26, 0.72], [0.5, 0.82], [0.74, 0.74], [0.9, 0.6], [1.0, 0.46]],
            // 云游：自顶部中段盘旋而下，折返向左下飞离
            [[0.52, -0.08], [0.56, 0.1], [0.62, 0.3], [0.46, 0.48], [0.24, 0.62], [0.06, 0.78], [-0.04, 0.9]],
        ];
    }

    init() {
        this.canvas = window.EffectTheme.createCanvas('dragon-shape-canvas', 9997);
        this.ctx = this.canvas.getContext('2d');
        this.palette = null;
        this.pearlGlow = null;
        this.buildPaletteFromTheme();
        this.handleWindowResize = () => {
            if (!this.canvas) return;
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
            this.layoutScene();
        };
        this.layoutScene();
        this.runner = window.EffectTheme.createRunner(30, (dt, elapsed) => this.render(dt, elapsed));
        this.runner.start();
    }

    // ========== 墨色与主题 ==========

    createPalette(isDark) {
        const mix = (rgb, alpha) => `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
        const ink = isDark
            ? { deep: '246,244,238', bold: '214,218,226', mid: '152,160,178', soft: '110,118,138' }
            : { deep: '20,18,16', bold: '46,42,38', mid: '88,82,76', soft: '132,124,116' };
        const paper = isDark ? '208,214,228' : '252,250,243';
        const shade = isDark ? '92,100,120' : '170,162,150';
        const wash = isDark ? '6,8,14' : '26,23,20';
        const accent = isDark ? '228,92,74' : '170,38,32';
        const accentSoft = isDark ? '242,150,128' : '214,96,78';
        return {
            isDark,
            inkC: (tone, alpha) => mix(ink[tone] || ink.mid, alpha),
            paperC: (alpha) => mix(paper, alpha),
            shadeC: (alpha) => mix(shade, alpha),
            washC: (alpha) => mix(wash, alpha),
            accentC: (alpha) => mix(accent, alpha),
            accentSoftC: (alpha) => mix(accentSoft, alpha),
            // 基础墨色 RGB，供墨晕笔触精灵（createInkStamp）着色使用
            rgb: { deep: ink.deep, bold: ink.bold, mid: ink.mid, soft: ink.soft, paper, shade, wash, accent, accentSoft },
            // 龙身与头爪：半透明灰墨底，靠浓淡墨色塑体积，不再用白色管身
            fill: isDark ? mix(ink.mid, 0.56) : mix(ink.mid, 0.6),
            toothFill: mix(paper, isDark ? 0.88 : 0.9),
        };
    }

    buildPaletteFromTheme() {
        const tokens = window.EffectTheme.getTokens();
        const isDark = Boolean(tokens && tokens.isDark);
        this.palette = this.createPalette(isDark);
        this.buildSprites();
    }

    ensurePalette() {
        const tokens = window.EffectTheme.getTokens();
        const isDark = Boolean(tokens && tokens.isDark);
        if (this.palette && this.palette.isDark === isDark) return;
        this.palette = this.createPalette(isDark);
        this.buildSprites();
    }

    buildSprites() {
        if (!this.palette) return;
        this.cloudSprites = [11, 29, 47, 73].map((seed) => this.createCloudSprite(seed));
        this.mistSprites = [5, 17, 31].map((seed) => this.createMistSprite(seed));
        // 墨晕笔触：沿龙骨一节节按笔点染，边缘自然洇开，不用硬边色块
        const rgb = this.palette.rgb;
        const isDark = this.palette.isDark;
        this.inkStamps = {
            deep: this.createInkStamp(rgb.deep, 7),
            bold: this.createInkStamp(rgb.bold, 13),
            mid: this.createInkStamp(rgb.mid, 19),
            soft: this.createInkStamp(rgb.soft, 29),
            // 深色主题反白作画：背部“浓墨”改用亮墨叠染，不再用近黑压暗
            wash: this.createInkStamp(isDark ? rgb.bold : rgb.wash, 37),
            paper: this.createInkStamp(rgb.paper, 43),
        };
        if (!this.pearlGlow) {
            this.pearlGlow = window.EffectTheme.createGlowSprite(window.EffectTheme.parse('#fff4d6'), {
                size: 160,
                stops: [
                    [0, window.EffectTheme.parse('#fffdf2'), 0.5],
                    [0.36, window.EffectTheme.parse('#fff4d6'), 0.2],
                    [1, window.EffectTheme.parse('#fff4d6'), 0],
                ],
            });
        }
    }

    // ========== 工具方法 ==========

    createRng(seed) {
        let state = (Math.floor(seed) * 1664525 + 1013904223) >>> 0;
        return () => {
            state = (state * 1664525 + 1013904223) >>> 0;
            return state / 4294967296;
        };
    }

    noise(seed) {
        const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
        return value - Math.floor(value);
    }

    /**
     * 以多边形模拟毛笔线条：沿曲线采样并按宽度变化生成带状笔触，实现起笔粗、收笔尖的笔意
     */
    paintBrush(ctx, points, halfWidths, color) {
        const count = points.length;
        if (count < 2) return;
        const leftX = new Array(count);
        const leftY = new Array(count);
        const rightX = new Array(count);
        const rightY = new Array(count);
        for (let index = 0; index < count; index += 1) {
            const prev = points[Math.max(0, index - 1)];
            const next = points[Math.min(count - 1, index + 1)];
            let dx = next.x - prev.x;
            let dy = next.y - prev.y;
            const len = Math.hypot(dx, dy) || 1;
            dx /= len;
            dy /= len;
            const nx = -dy;
            const ny = dx;
            const width = halfWidths[index];
            leftX[index] = points[index].x + nx * width;
            leftY[index] = points[index].y + ny * width;
            rightX[index] = points[index].x - nx * width;
            rightY[index] = points[index].y - ny * width;
        }
        ctx.beginPath();
        ctx.moveTo(leftX[0], leftY[0]);
        for (let index = 1; index < count; index += 1) ctx.lineTo(leftX[index], leftY[index]);
        for (let index = count - 1; index >= 0; index -= 1) ctx.lineTo(rightX[index], rightY[index]);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }

    brushCubic(ctx, x0, y0, c1x, c1y, c2x, c2y, x3, y3, w0, w1, color, steps = 12) {
        const points = [];
        const halfWidths = [];
        for (let index = 0; index <= steps; index += 1) {
            const t = index / steps;
            const mt = 1 - t;
            const x = mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x3;
            const y = mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y3;
            points.push({ x, y });
            halfWidths.push(Math.max(0, (w0 + (w1 - w0) * t) * 0.5));
        }
        this.paintBrush(ctx, points, halfWidths, color);
    }

    brushSpiral(ctx, cx, cy, startR, endR, startAngle, sweep, w0, w1, color, steps = 18) {
        const points = [];
        const halfWidths = [];
        for (let index = 0; index <= steps; index += 1) {
            const t = index / steps;
            const angle = startAngle + sweep * t;
            const radius = startR + (endR - startR) * Math.pow(t, 0.85);
            points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
            halfWidths.push(Math.max(0, (w0 + (w1 - w0) * t) * 0.5));
        }
        this.paintBrush(ctx, points, halfWidths, color);
    }

    // ========== 祥云与雾精灵 ==========

    /**
     * 生成一团边缘柔和、浓淡不匀的墨晕笔触精灵：由若干偏心径向渐变叠成，
     * 用作躯干、四肢、尾鬃的“点染”笔触，避免出现硬描边和规则色块
     */
    createInkStamp(rgb, seed) {
        const S = 96;
        const stamp = document.createElement('canvas');
        stamp.width = S;
        stamp.height = S;
        const ctx = stamp.getContext('2d');
        const rng = this.createRng(seed);
        for (let index = 0; index < 7; index += 1) {
            const angle = rng() * Math.PI * 2;
            const dist = rng() * S * 0.11;
            const cx = S / 2 + Math.cos(angle) * dist;
            const cy = S / 2 + Math.sin(angle) * dist;
            const radius = S * (0.33 + rng() * 0.13);
            const gradient = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
            gradient.addColorStop(0, `rgba(${rgb}, 0.5)`);
            gradient.addColorStop(0.55, `rgba(${rgb}, 0.3)`);
            gradient.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fill();
        }
        return stamp;
    }

    createCloudSprite(seed) {
        const P = this.palette;
        const W = 360;
        const H = 260;
        const sprite = document.createElement('canvas');
        sprite.width = W;
        sprite.height = H;
        const ctx = sprite.getContext('2d');
        const rng = this.createRng(seed);
        const jitter = (blob, amount) => ({
            x: blob.x + (rng() - 0.5) * amount,
            y: blob.y + (rng() - 0.5) * amount * 0.6,
            r: blob.r * (0.92 + rng() * 0.16),
        });
        const baseBlobs = [
            { x: 96, y: 148, r: 50 },
            { x: 146, y: 136, r: 58 },
            { x: 204, y: 138, r: 56 },
            { x: 258, y: 148, r: 46 },
        ].map((blob) => jitter(blob, 22));
        const topBlobs = [
            { x: 130, y: 108, r: 37 },
            { x: 184, y: 94, r: 43 },
            { x: 236, y: 110, r: 35 },
        ].map((blob) => jitter(blob, 18));
        const edgeBlobs = [
            { x: 64, y: 162, r: 29 },
            { x: 294, y: 164, r: 27 },
        ].map((blob) => jitter(blob, 14));
        const all = [...baseBlobs, ...topBlobs, ...edgeBlobs];

        // 淡墨晕边：云朵外缘的墨气，浅色背景上也能立住轮廓
        all.forEach((blob) => {
            const cx = blob.x + 6;
            const cy = blob.y + 10;
            const outer = blob.r * 1.36;
            const gradient = ctx.createRadialGradient(cx, cy, blob.r * 0.3, cx, cy, outer);
            gradient.addColorStop(0, P.inkC('soft', P.isDark ? 0.18 : 0.2));
            gradient.addColorStop(0.6, P.inkC('soft', P.isDark ? 0.08 : 0.09));
            gradient.addColorStop(1, P.inkC('soft', 0));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(cx, cy, outer, 0, Math.PI * 2);
            ctx.fill();
        });

        // 云底墨色分染，压出体积
        all.forEach((blob) => {
            const cx = blob.x + 4;
            const cy = blob.y + blob.r * 0.22;
            const outer = blob.r * 1.02;
            const gradient = ctx.createRadialGradient(cx, cy, blob.r * 0.15, cx, cy, outer);
            gradient.addColorStop(0, P.shadeC(0.34));
            gradient.addColorStop(0.62, P.shadeC(0.17));
            gradient.addColorStop(1, P.shadeC(0));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(cx, cy, outer, 0, Math.PI * 2);
            ctx.fill();
        });

        // 留白云体（偏左上受光）
        all.forEach((blob) => {
            const inner = blob.r * 0.12;
            const gradient = ctx.createRadialGradient(
                blob.x - blob.r * 0.06,
                blob.y - blob.r * 0.1,
                inner,
                blob.x,
                blob.y,
                blob.r * 0.99
            );
            gradient.addColorStop(0, P.paperC(0.72));
            gradient.addColorStop(0.48, P.paperC(0.62));
            gradient.addColorStop(0.8, P.paperC(0.38));
            gradient.addColorStop(1, P.paperC(0));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(blob.x, blob.y, blob.r * 0.99, 0, Math.PI * 2);
            ctx.fill();
        });

        // 祥云云头：自外向内回卷的墨线勾云，卷到云心，形如如意云头
        const curlBlobs = [topBlobs[1], rng() > 0.5 ? topBlobs[0] : topBlobs[2]];
        curlBlobs.forEach((blob, index) => {
            const startAngle = Math.PI * (1.02 + (rng() - 0.5) * 0.12);
            const sweep = Math.PI * (1.62 + rng() * 0.16);
            this.brushSpiral(
                ctx,
                blob.x - blob.r * 0.04,
                blob.y + blob.r * 0.14,
                blob.r * 0.82,
                blob.r * 0.14,
                startAngle,
                sweep,
                blob.r * 0.085,
                blob.r * 0.015,
                P.inkC('mid', index === 0 ? 0.38 : 0.26)
            );
        });

        // 云脚长笔与飞白短线
        this.brushCubic(ctx, 58, 176, 120, 210, 230, 206, 306, 170, 6, 1.2, P.inkC('soft', 0.32));
        this.brushCubic(ctx, 88, 196, 140, 212, 196, 210, 236, 196, 3.6, 0.6, P.inkC('soft', 0.22));
        this.brushCubic(ctx, 150, 68, 176, 54, 206, 56, 230, 72, 4, 0.8, P.inkC('soft', 0.28));

        return sprite;
    }

    createMistSprite(seed) {
        const P = this.palette;
        const W = 320;
        const H = 160;
        const sprite = document.createElement('canvas');
        sprite.width = W;
        sprite.height = H;
        const ctx = sprite.getContext('2d');
        const rng = this.createRng(seed);
        ctx.save();
        ctx.translate(W / 2, H / 2);
        // 缩放后所有雾团都落在精灵画布内，避免边缘被裁出竖直硬边
        ctx.scale(0.72, 0.52);
        // 淡墨底晕
        for (let index = 0; index < 3; index += 1) {
            const cx = (index - 1) * 74 + (rng() - 0.5) * 24;
            const cy = 8 + (rng() - 0.5) * 14;
            const outer = 88 + rng() * 26;
            const gradient = ctx.createRadialGradient(cx, cy + 8, outer * 0.1, cx, cy + 8, outer);
            gradient.addColorStop(0, P.shadeC(P.isDark ? 0.4 : 0.26));
            gradient.addColorStop(0.65, P.shadeC(0.12));
            gradient.addColorStop(1, P.shadeC(0));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(cx, cy + 8, outer, 0, Math.PI * 2);
            ctx.fill();
        }
        // 纸色雾气
        for (let index = 0; index < 4; index += 1) {
            const cx = (index - 1.5) * 58 + (rng() - 0.5) * 22;
            const cy = -6 + (rng() - 0.5) * 18;
            const outer = 82 + rng() * 30;
            const gradient = ctx.createRadialGradient(cx - outer * 0.1, cy - outer * 0.12, outer * 0.08, cx, cy, outer);
            gradient.addColorStop(0, P.paperC(P.isDark ? 0.56 : 0.62));
            gradient.addColorStop(0.55, P.paperC(P.isDark ? 0.4 : 0.46));
            gradient.addColorStop(1, P.paperC(0));
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(cx, cy, outer, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        return sprite;
    }

    // ========== 场景布局 ==========

    layoutScene() {
        if (!this.canvas) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const minDim = Math.min(width, height);
        const spriteCount = this.cloudSprites.length || 1;
        this.breath = [];
        this.breathCarry = 0;

        // 远景淡云：缓缓横移的远山云雾
        this.farClouds = [];
        for (let index = 0; index < 4; index += 1) {
            const size = minDim * (0.34 + Math.random() * 0.22);
            this.farClouds.push({
                x: Math.random() * (width + size),
                y: height * (0.1 + Math.random() * 0.32),
                size,
                speed: 5 + Math.random() * 9,
                alpha: 0.24 + Math.random() * 0.12,
                sprite: index % spriteCount,
                wobble: Math.random() * Math.PI * 2,
            });
        }

        // 前景祥云：沿飞掠云路错落铺开，龙穿云而过时若隐若现
        const frontLayout = [
            { fx: 0.04, fy: 0.26, size: 0.36, drift: 0.022, speed: 0.15 },
            { fx: 0.18, fy: 0.16, size: 0.44, drift: 0.03, speed: 0.15 },
            { fx: 0.34, fy: 0.25, size: 0.44, drift: 0.028, speed: 0.13 },
            { fx: 0.5, fy: 0.12, size: 0.42, drift: 0.026, speed: 0.16 },
            { fx: 0.66, fy: 0.14, size: 0.42, drift: 0.024, speed: 0.14 },
            { fx: 0.84, fy: 0.22, size: 0.4, drift: 0.022, speed: 0.15 },
            { fx: 0.1, fy: 0.58, size: 0.38, drift: 0.02, speed: 0.1 },
            { fx: 0.44, fy: 0.52, size: 0.4, drift: 0.026, speed: 0.12 },
            { fx: 0.82, fy: 0.56, size: 0.38, drift: 0.022, speed: 0.11 },
            { fx: 0.2, fy: 0.84, size: 0.4, drift: 0.025, speed: 0.08 },
            { fx: 0.68, fy: 0.86, size: 0.4, drift: 0.028, speed: 0.09 },
        ];
        this.frontClouds = frontLayout.map((item, index) => ({
            fx: item.fx,
            fy: item.fy,
            size: item.size,
            drift: item.drift,
            speed: item.speed,
            phase: Math.random() * Math.PI * 2,
            sprite: index % spriteCount,
            alpha: 0.54 + Math.random() * 0.08,
        }));

        // 前景飘雾：轻轻掠过龙身与画面
        this.wisps = [];
        for (let index = 0; index < 4; index += 1) {
            this.wisps.push({
                x: Math.random() * width,
                y: height * (0.18 + Math.random() * 0.38),
                size: minDim * (0.42 + Math.random() * 0.32),
                speed: 9 + Math.random() * 12,
                alpha: 0.24 + Math.random() * 0.12,
                sprite: index % 3,
                wobble: Math.random() * Math.PI * 2,
            });
        }

        // 重新铺设画布后重建当前飞行路线
        this.route = null;
        this.routeTime = 0;
        this.buildRoute();
    }

    // ========== 飞行路线（沿弧长主脊：头领、身随、尾收） ==========

    getBodyLength(width) {
        // 龙身修长：约 1.2 倍屏宽，最长 1500px
        return Math.max(720, Math.min(width * 1.2, 1500));
    }

    normalize(dx, dy) {
        const len = Math.hypot(dx, dy) || 1;
        return { x: dx / len, y: dy / len };
    }

    buildRoute() {
        if (!this.canvas) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const templates = this.routeTemplates;
        const template = templates[this.routeIndex % templates.length];
        const bodyLength = this.getBodyLength(width);
        const headReach = Math.max(220, Math.min(width * 0.28, 300));
        const waypoints = template.map(([fx, fy], index) => {
            const inner = index > 0 && index < template.length - 1;
            return {
                x: fx * width + (inner ? (Math.random() - 0.5) * width * 0.04 : 0),
                y: fy * height + (inner ? (Math.random() - 0.5) * height * 0.035 : 0),
            };
        });
        const first = waypoints[0];
        const second = waypoints[1];
        const last = waypoints[waypoints.length - 1];
        const prev = waypoints[waypoints.length - 2];
        const inDir = this.normalize(second.x - first.x, second.y - first.y);
        const outDir = this.normalize(last.x - prev.x, last.y - prev.y);
        // 入画前与离场后的直线延长：保证整条龙真进真出画面，同时缩短画外空白、让龙一刻不停
        const entryMargin = 170;
        const exitMargin = bodyLength + 240;
        const startPoint = { x: first.x - inDir.x * entryMargin, y: first.y - inDir.y * entryMargin };
        const endPoint = { x: last.x + outDir.x * exitMargin, y: last.y + outDir.y * exitMargin };

        const dense = [];
        const pushPoint = (x, y) => {
            const tail = dense[dense.length - 1];
            if (tail && Math.hypot(x - tail.x, y - tail.y) < 4) return;
            dense.push({ x, y });
        };
        // 入画直线
        const entrySteps = Math.max(4, Math.ceil(entryMargin / 24));
        for (let index = 0; index <= entrySteps; index += 1) {
            const t = index / entrySteps;
            pushPoint(startPoint.x + (first.x - startPoint.x) * t, startPoint.y + (first.y - startPoint.y) * t);
        }
        // 云中曲线：Catmull-Rom 穿过各控制点
        const splineSteps = 18;
        for (let index = 0; index < waypoints.length - 1; index += 1) {
            const p0 = waypoints[Math.max(0, index - 1)];
            const p1 = waypoints[index];
            const p2 = waypoints[index + 1];
            const p3 = waypoints[Math.min(waypoints.length - 1, index + 2)];
            for (let step = 0; step < splineSteps; step += 1) {
                const t = step / splineSteps;
                const t2 = t * t;
                const t3 = t2 * t;
                const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t
                    + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
                    + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
                const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t
                    + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2
                    + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
                pushPoint(x, y);
            }
        }
        pushPoint(last.x, last.y);
        // 出场直线
        const exitSteps = Math.max(8, Math.ceil(exitMargin / 24));
        for (let index = 1; index <= exitSteps; index += 1) {
            const t = index / exitSteps;
            pushPoint(last.x + (endPoint.x - last.x) * t, last.y + (endPoint.y - last.y) * t);
        }
        // 累计弧长
        const cum = [0];
        for (let index = 1; index < dense.length; index += 1) {
            const prevPoint = dense[index - 1];
            const point = dense[index];
            cum.push(cum[index - 1] + Math.hypot(point.x - prevPoint.x, point.y - prevPoint.y));
        }
        const totalArc = cum[cum.length - 1];
        // 疾徐有致：每趟速度略有不同
        const speed = Math.max(320, Math.min(560, width * 0.44 + Math.random() * 70));
        const firstDir = this.normalize(dense[1].x - dense[0].x, dense[1].y - dense[0].y);
        const lastDir = this.normalize(
            dense[dense.length - 1].x - dense[dense.length - 2].x,
            dense[dense.length - 1].y - dense[dense.length - 2].y
        );
        this.route = {
            pts: dense,
            cum,
            total: totalArc,
            speed,
            duration: totalArc / speed,
            bodyLength,
            startDir: firstDir,
            endDir: lastDir,
        };
        this.routeTime = 0;
    }

    sampleRoute(route, arc) {
        const pts = route.pts;
        const lastIndex = pts.length - 1;
        if (arc <= 0) {
            const p = pts[0];
            return {
                x: p.x + route.startDir.x * arc,
                y: p.y + route.startDir.y * arc,
                dx: route.startDir.x,
                dy: route.startDir.y,
            };
        }
        if (arc >= route.total) {
            const p = pts[lastIndex];
            const extra = arc - route.total;
            return {
                x: p.x + route.endDir.x * extra,
                y: p.y + route.endDir.y * extra,
                dx: route.endDir.x,
                dy: route.endDir.y,
            };
        }
        const cum = route.cum;
        let lo = 0;
        let hi = lastIndex;
        while (lo < hi - 1) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] <= arc) lo = mid;
            else hi = mid;
        }
        const a0 = cum[lo];
        const a1 = cum[hi];
        const t = a1 > a0 ? (arc - a0) / (a1 - a0) : 0;
        const p0 = pts[lo];
        const p1 = pts[hi];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy) || 1;
        return {
            x: p0.x + dx * t,
            y: p0.y + dy * t,
            dx: dx / len,
            dy: dy / len,
        };
    }

    updateRoute(dt) {
        if (!this.route) this.buildRoute();
        if (!this.route) return;
        this.routeTime += dt;
        if (this.routeTime >= this.route.duration) {
            this.routeIndex = (this.routeIndex + 1) % this.routeTemplates.length;
            this.buildRoute();
        }
    }

    // ========== 龙骨与躯干 ==========

    computeSpine(elapsed) {
        const width = this.canvas.width;
        const height = this.canvas.height;
        const minDim = Math.min(width, height);
        const total = this.segments;
        const route = this.route;
        if (!route) return null;
        const u = Math.max(0, Math.min(1, this.routeTime / route.duration));
        // 由远及近再掠远：掠过中段时略大略清晰
        const nearness = 0.78 + 0.22 * Math.sin(Math.PI * u);
        const base = Math.max(16, Math.min(28, minDim * 0.031)) * (0.68 + 0.32 * nearness);
        const length = route.bodyLength * (0.76 + 0.24 * nearness);
        const amp = Math.min(height * 0.125, 120) * (0.7 + 0.3 * nearness);
        const headArc = this.routeTime * route.speed;
        const points = [];
        for (let index = 0; index <= total; index += 1) {
            const s = index / total;
            // 头领身随尾收：每一节都落在龙头此前掠过的弧线上
            const track = this.sampleRoute(route, headArc - s * length);
            // 沿主脊 S 形连绵摆动，越往尾部摆幅越大；尾段微微下沉
            const wave = Math.sin(s * Math.PI * 3.4 - elapsed * 2.8) * amp * (0.16 + 0.84 * s)
                + Math.sin(s * Math.PI * 5.3 - elapsed * 1.9 + 1.1) * amp * 0.26 * (0.25 + 0.75 * s);
            const droop = s * s * height * 0.04;
            const x = track.x - track.dy * wave;
            const y = track.y + track.dx * wave + droop;
            // 修长身形：颈略收、肩胸微丰，向尾部渐细，尾端收成细尖
            let radius;
            if (s < 0.16) {
                radius = base * (1.12 + 0.22 * Math.sin((s / 0.16) * Math.PI));
            } else {
                radius = base * 1.34 * Math.pow(1 - (s - 0.16) / 0.84, 0.82);
            }
            radius = Math.max(base * 0.11, radius * (1 + Math.sin(s * 24 - elapsed * 3.2) * 0.035));
            points.push({ x, y, s, r: radius });
        }
        // 计算切线与朝上的背脊法线
        for (let index = 0; index <= total; index += 1) {
            const prev = points[Math.max(0, index - 1)];
            const next = points[Math.min(total, index + 1)];
            let tx = prev.x - next.x;
            let ty = prev.y - next.y;
            const len = Math.hypot(tx, ty) || 1;
            tx /= len;
            ty /= len;
            let nx = -ty;
            let ny = tx;
            if (ny > 0) {
                nx = -nx;
                ny = -ny;
            }
            const point = points[index];
            point.tx = tx;
            point.ty = ty;
            point.nx = nx;
            point.ny = ny;
        }
        return { points, base, total, nearness };
    }

    // ========== 墨韵绘制：背鬃、墨晕躯干、鳞纹 ==========

    drawManeRidge(ctx, points, base, elapsed) {
        const P = this.palette;
        const total = points.length - 1;
        // 背鬃随风后掠：颈部最长最密，向尾部渐疏渐短；每簇一长一短，笔笔收尖
        let index = 2;
        while (index < total * 0.86) {
            const p = points[index];
            const s = p.s;
            const neck = Math.exp(-Math.pow((s - 0.13) / 0.15, 2));
            const taper = 1 - s * 0.5;
            const baseLen = p.r * (1.45 + neck * 1.15) * taper;
            const strand = (lengthK, liftK, alphaK, tone) => {
                const len = baseLen * lengthK * (0.82 + 0.34 * this.noise(index * 2.9 + 1.4));
                const wave = Math.sin(elapsed * 2.7 - index * 0.36 + lengthK * 1.7) * len * 0.24;
                const rootX = p.x + p.nx * p.r * 0.8;
                const rootY = p.y + p.ny * p.r * 0.8;
                // 先离背向上拱起，再顺风向后掠下，收成细尖
                const c1x = rootX - p.tx * len * 0.2 + p.nx * len * liftK;
                const c1y = rootY - p.ty * len * 0.2 + p.ny * len * liftK;
                const c2x = rootX - p.tx * len * 0.68 + p.nx * len * liftK * 0.78 + p.nx * wave * 0.4;
                const c2y = rootY - p.ty * len * 0.68 + p.ny * len * liftK * 0.78 + p.ny * wave * 0.4;
                const tipX = rootX - p.tx * len * 1.1 + p.nx * len * liftK * 0.12 + p.nx * wave;
                const tipY = rootY - p.ty * len * 1.1 + p.ny * len * liftK * 0.12 + p.ny * wave;
                const rootWidth = p.r * (0.26 + neck * 0.1);
                this.brushCubic(ctx, rootX, rootY, c1x, c1y, c2x, c2y, tipX, tipY, rootWidth, 0, P.inkC(tone, alphaK), 14);
            };
            const toneNoise = this.noise(index * 3.3 + 2.2);
            const tone = toneNoise > 0.68 ? 'bold' : (toneNoise > 0.4 ? 'mid' : 'soft');
            strand(1, 0.42, 0.46, tone);
            // 长鬃旁再添一笔短鬃，错落如焰
            if (this.noise(index * 5.7 + 0.8) > 0.32) {
                strand(0.68, 0.62, 0.36, 'soft');
            }
            index += 1 + Math.floor(this.noise(index * 1.9 + 5.5) * 3);
        }
    }

    /**
     * 以枯笔分段勾勒轮廓：一笔之内提按有致、浓淡不匀，笔与笔之间偶有断处，
     * 取代一圈死板的硬描边
     */
    drawBrushEdge(ctx, points, sign, factor, tone, alphaBase, widthK, margin = 1) {
        const P = this.palette;
        const total = points.length - 1;
        const last = total - margin;
        let index = margin;
        while (index < last - 2) {
            const run = 5 + Math.floor(this.noise(index * 1.37 + sign * 3.1 + 0.6) * 9);
            const end = Math.min(last, index + run);
            const chunk = [];
            const half = [];
            for (let k = index; k <= end; k += 1) {
                const p = points[k];
                chunk.push({
                    x: p.x + p.nx * p.r * sign * factor,
                    y: p.y + p.ny * p.r * sign * factor,
                });
                const local = (k - index) / Math.max(1, end - index);
                const press = Math.sin(local * Math.PI);
                half.push(Math.max(0.35, p.r * widthK * (0.32 + 0.68 * press) * (0.74 + 0.5 * this.noise(k * 5.3 + 1.1))));
            }
            const alpha = Math.min(0.82, alphaBase * (0.55 + 0.45 * this.noise(index * 9.1 + 4.4)));
            this.paintBrush(ctx, chunk, half, P.inkC(tone, alpha));
            index = end + 1 + Math.floor(this.noise(index * 2.3 + 7.7) * 3);
        }
    }

    /**
     * 鳞纹：只在躯干偏背侧零星点出几簇淡墨鳞弧，半藏于墨晕里，
     * 不再铺满整条龙身
     */
    drawScaleClusters(ctx, points) {
        const P = this.palette;
        const total = points.length - 1;
        ctx.lineCap = 'round';
        // 仅在中段躯干偏背侧零星点出几簇鳞纹，避开细颈与尾梢，免得排成网格
        let index = Math.round(total * 0.2);
        while (index < total * 0.8) {
            const count = 2 + Math.floor(this.noise(index * 2.3 + 1.9) * 1.9);
            const laneBase = 0.1 + this.noise(index * 4.7 + 2.2) * 0.4;
            for (let k = 0; k < count; k += 1) {
                // 每片位置、大小、弧度、浓淡各不相同，避免排成规整网格
                const offset = (k - (count - 1) / 2) * (1.8 + this.noise(index * 3.9 + k) * 1.6);
                const spot = points[Math.max(1, Math.min(total - 1, Math.round(index + offset)))];
                const lane = Math.max(0, Math.min(0.82, laneBase + (this.noise(index * 3.1 + k * 2.7 + 4.4) - 0.5) * 0.36));
                const cx = spot.x + spot.nx * spot.r * lane;
                const cy = spot.y + spot.ny * spot.r * lane;
                const rr = spot.r * (0.15 + this.noise(index * 1.9 + k * 3.3) * 0.17);
                const spin = (this.noise(index * 4.4 + k * 1.7) - 0.5) * 0.5;
                const angle = Math.atan2(spot.ty, spot.tx) + Math.PI + spin;
                const sweep = Math.PI * (0.42 + this.noise(index + k * 1.3) * 0.5);
                const alpha = (0.09 + this.noise(index * 6.2 + k) * 0.11) * (lane > 0.4 ? 1.2 : 0.9);
                const tone = P.isDark
                    ? (lane > 0.45 ? 'deep' : 'bold')
                    : (lane > 0.45 ? 'wash' : 'mid');
                ctx.strokeStyle = P.inkC(tone, Math.min(0.28, alpha));
                ctx.lineWidth = Math.max(0.8, spot.r * (0.045 + this.noise(index * 2.1 + k) * 0.03));
                ctx.beginPath();
                ctx.arc(cx, cy, rr, angle - sweep * 0.5, angle + sweep * 0.5);
                ctx.stroke();
            }
            index += count * 2 + 11 + Math.floor(this.noise(index * 6.1 + 3.3) * 13);
        }
    }

    drawBody(ctx, points, base) {
        const P = this.palette;
        const S = this.inkStamps;
        const total = points.length - 1;
        if (!S) return;

        // 沿龙骨逐节点染墨晕：每层用不同浓淡与落点叠出体积，边缘自然晕开
        // 深色主题反白后灰墨在暗底上显轻，整体加一层墨量
        const gain = P.isDark ? 1.35 : 1;
        const layer = (sprite, offset, widthK, lengthK, alpha, step) => {
            if (!sprite) return;
            const baseAlpha = ctx.globalAlpha;
            for (let index = 0; index <= total; index += step) {
                const p = points[index];
                const wob = 0.72 + 0.56 * this.noise(index * 3.7 + offset * 5.1 + 2.3);
                ctx.save();
                ctx.translate(p.x + p.nx * p.r * offset, p.y + p.ny * p.r * offset);
                ctx.rotate(Math.atan2(p.ty, p.tx));
                ctx.scale(p.r * lengthK, p.r * widthK);
                ctx.globalAlpha = baseAlpha * alpha * gain * wob;
                ctx.drawImage(sprite, -1, -1, 2, 2);
                ctx.restore();
            }
            ctx.globalAlpha = baseAlpha;
        };

        // 淡墨外晕：墨气洇出轮廓之外
        layer(S.soft, 0, 2.05, 1.5, 0.085, 1);
        // 中墨铺底
        layer(S.mid, 0.04, 1.22, 1.2, 0.075, 1);
        // 背脊浓墨：压向背侧，向腹侧渐淡，自然分出浓淡阴阳
        layer(S.wash, 0.55, 0.8, 1.12, 0.075, 1);
        // 腹部留白：淡墨轻扫，提亮腹侧
        layer(S.paper, -0.68, 0.58, 1.1, 0.08, 1);

        // 背脊枯笔浓墨勾线、腹缘淡墨随笔
        this.drawBrushEdge(ctx, points, 1, 1.02, P.isDark ? 'bold' : 'deep', 0.42, 0.1, 0);
        this.drawBrushEdge(ctx, points, -1, 0.99, 'mid', 0.24, 0.055, 2);

        // 鳞纹与飞白
        this.drawScaleClusters(ctx, points);
        ctx.lineCap = 'round';
        ctx.strokeStyle = P.inkC('soft', 0.2);
        for (let index = 6; index < total * 0.9; index += 7) {
            const p = points[index];
            const h = this.noise(index * 7.13 + 1.7);
            const offset = (0.18 + h * 0.5) * p.r;
            const bx = p.x + p.nx * offset;
            const by = p.y + p.ny * offset;
            const len = p.r * (1.4 + this.noise(index * 5.3 + 2.1) * 1.4);
            ctx.lineWidth = Math.max(0.8, p.r * 0.07);
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.quadraticCurveTo(
                bx - p.tx * len * 0.5 + p.nx * (h - 0.5) * p.r * 0.3,
                by - p.ty * len * 0.5 + p.ny * (h - 0.5) * p.r * 0.3,
                bx - p.tx * len,
                by - p.ty * len
            );
            ctx.stroke();
        }
    }

    drawLimb(ctx, p, base, elapsed, phase, far) {
        const P = this.palette;
        // 向后、向腹侧两个方向，腿爪顺风行于云中
        const backX = -p.tx;
        const backY = -p.ty;
        const downX = -p.nx;
        const downY = -p.ny;
        const scale = far ? 0.84 : 1;
        const swing = 0.5 + 0.5 * Math.sin(elapsed * 2.0 + phase);
        // 肩 → 肘 → 腕：圆转的弧势，肘弯向后上方收起、腕再向后探出钩爪
        const sx = p.x + downX * p.r * (far ? 0.55 : 0.78) - p.tx * base * (far ? 0.55 : 0.2);
        const sy = p.y + downY * p.r * (far ? 0.55 : 0.78) - p.ty * base * (far ? 0.55 : 0.2);
        const bend = (0.52 + swing * 0.34) * scale;
        const ex = sx + backX * base * (1.45 + swing * 0.22) * scale + downX * base * bend;
        const ey = sy + backY * base * (1.45 + swing * 0.22) * scale + downY * base * bend;
        const reach = (1.02 - swing * 0.22) * scale;
        const drop = (0.72 - swing * 0.24) * scale;
        const wx = ex + backX * base * reach + downX * base * drop;
        const wy = ey + backY * base * reach + downY * base * drop;

        const alpha = far ? 0.6 : 0.85;
        const bowAX = -downX * base * 0.16;
        const bowAY = -downY * base * 0.16;
        const bowBX = downX * base * 0.26 * scale;
        const bowBY = downY * base * 0.26 * scale;

        // 沿腿骨弧线连点数团墨晕：肩粗腕细、圆转过渡，代替直管描边
        const stampCurve = (x0, y0, bowX, bowY, x1, y1, w0, w1, sprite, layerAlpha) => {
            if (!sprite) return;
            const baseAlpha = ctx.globalAlpha;
            const steps = 9;
            for (let k = 0; k <= steps; k += 1) {
                const t = k / steps;
                const mt = 1 - t;
                const c1x = x0 + (x1 - x0) * 0.34 + bowX;
                const c1y = y0 + (y1 - y0) * 0.34 + bowY;
                const c2x = x0 + (x1 - x0) * 0.76 + bowX * 0.55;
                const c2y = y0 + (y1 - y0) * 0.76 + bowY * 0.55;
                const x = mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x1;
                const y = mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y1;
                const dx = 3 * mt * mt * (c1x - x0) + 6 * mt * t * (c2x - c1x) + 3 * t * t * (x1 - c2x);
                const dy = 3 * mt * mt * (c1y - y0) + 6 * mt * t * (c2y - c1y) + 3 * t * t * (y1 - c2y);
                const w = (w0 + (w1 - w0) * t) * 0.5;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(Math.atan2(dy, dx));
                ctx.scale(Math.max(w * 0.9, 2), Math.max(w * 0.66, 2));
                ctx.globalAlpha = baseAlpha * layerAlpha;
                ctx.drawImage(sprite, -1, -1, 2, 2);
                ctx.restore();
            }
        };
        const midStamp = this.inkStamps && this.inkStamps[far ? 'soft' : 'mid'];
        const darkStamp = this.inkStamps && this.inkStamps[far ? 'mid' : 'wash'];
        stampCurve(sx, sy, bowAX, bowAY, ex, ey, base * 1.3 * scale, base * 0.86 * scale, midStamp, alpha * 0.6);
        stampCurve(ex, ey, bowBX, bowBY, wx, wy, base * 0.84 * scale, base * 0.48 * scale, midStamp, alpha * 0.6);
        // 浓墨沿上缘提暗面
        stampCurve(sx, sy, bowAX, bowAY, ex, ey, base * 0.64 * scale, base * 0.4 * scale, darkStamp, alpha * 0.4);
        stampCurve(ex, ey, bowBX, bowBY, wx, wy, base * 0.4 * scale, base * 0.22 * scale, darkStamp, alpha * 0.4);

        // 肘后飘鬃：两笔向后掠出，带风摆动
        for (let index = 0; index < 2; index += 1) {
            const wave = Math.sin(elapsed * 2.6 + phase + index * 0.9) * base * 0.2;
            const len = base * (1.65 - index * 0.28) * scale;
            const fan = (index - 0.5) * base * 0.46;
            this.brushCubic(
                ctx, ex, ey,
                ex + backX * len * 0.3 + downX * fan * 0.3, ey + backY * len * 0.3 + downY * fan * 0.3,
                ex + backX * len * 0.7 + downX * fan * 0.8 + backX * wave * 0.4,
                ey + backY * len * 0.7 + downY * fan * 0.8 + backY * wave * 0.4,
                ex + backX * len + downX * fan * 1.1 + backX * wave,
                ey + backY * len + downY * fan * 1.1 + backY * wave,
                base * 0.26 * scale, 0, P.inkC(index === 0 ? 'mid' : 'soft', alpha * 0.62)
            );
        }

        // 掌垫：一团墨晕，取代原本的圆形关节
        const pawStamp = this.inkStamps && this.inkStamps[far ? 'soft' : 'mid'];
        if (pawStamp) {
            const baseAlpha = ctx.globalAlpha;
            ctx.save();
            ctx.translate(wx, wy);
            ctx.rotate(Math.atan2(backY, backX));
            ctx.scale(base * 0.86 * scale, base * 0.66 * scale);
            ctx.globalAlpha = baseAlpha * alpha * 0.9;
            ctx.drawImage(pawStamp, -1, -1, 2, 2);
            ctx.restore();
        }

        // 鹰爪：四趾钩爪，由粗渐细，爪尖内扣
        const clawBase = Math.atan2(backY * 0.82 + downY * 0.5, backX * 0.82 + downX * 0.5);
        const clawColor = P.inkC(far ? 'mid' : 'deep', far ? 0.58 : 0.86);
        for (let index = 0; index < 4; index += 1) {
            const spread = (index - 1.5) * 0.36;
            const angle = clawBase + spread;
            const len = base * (far ? 1.0 : 1.4) * (index === 0 || index === 3 ? 1.16 : 0.96) * scale;
            const ox = wx + Math.cos(angle) * base * 0.32 * scale;
            const oy = wy + Math.sin(angle) * base * 0.32 * scale;
            const curl = index < 1.5 ? 0.9 : -0.9;
            const midAngle = angle + curl * 0.55;
            const hook = angle + curl;
            this.brushCubic(
                ctx, ox, oy,
                ox + Math.cos(angle) * len * 0.36, oy + Math.sin(angle) * len * 0.36,
                ox + Math.cos(midAngle) * len * 0.78, oy + Math.sin(midAngle) * len * 0.78,
                ox + Math.cos(hook) * len * 0.84, oy + Math.sin(hook) * len * 0.84,
                base * 0.3 * scale, 0, clawColor, 10
            );
        }
    }

    drawTail(ctx, tail, prev, base, elapsed) {
        const P = this.palette;
        const angle = Math.atan2(tail.y - prev.y, tail.x - prev.x);
        ctx.save();
        ctx.translate(tail.x, tail.y);
        ctx.rotate(angle);
        // 尾端一团淡墨托底，再散开几笔水墨火焰尾鬃
        const tailStamp = this.inkStamps && this.inkStamps.mid;
        if (tailStamp) {
            const baseAlpha = ctx.globalAlpha;
            ctx.save();
            ctx.scale(base * 0.9, base * 0.62);
            ctx.globalAlpha = baseAlpha * 0.5;
            ctx.drawImage(tailStamp, -0.2, -1, 1.75, 2);
            ctx.restore();
        }
        for (let index = 0; index < 7; index += 1) {
            const spread = (index - 3) / 3;
            const wave = Math.sin(elapsed * 3.2 + index * 0.9) * 0.32;
            const sway = Math.sin(elapsed * 2.3 + index * 1.3 + 0.7) * 0.18;
            const len = base * (2.4 + (1 - Math.abs(spread)) * 1.3) + tail.r * 2.4;
            const rootWidth = Math.max(tail.r * 1.0, base * 0.34);
            const p0 = [0, spread * tail.r * 0.68];
            const c1 = [len * 0.34, spread * tail.r * 1.0 + wave * tail.r * 0.4];
            const c2 = [len * 0.68, spread * tail.r * 1.35 + sway * tail.r * 0.8 + wave * tail.r * 0.9];
            const p3 = [len, spread * tail.r * (1.9 + sway) + wave * tail.r * 1.5];
            const tone = index % 3 === 1 ? 'bold' : (index % 3 === 0 ? 'mid' : 'soft');
            const alpha = index % 3 === 1 ? 0.55 : (index % 3 === 0 ? 0.5 : 0.42);
            this.brushCubic(
                ctx, p0[0], p0[1], c1[0], c1[1], c2[0], c2[1], p3[0], p3[1],
                rootWidth, 0, P.inkC(tone, alpha)
            );
        }
        ctx.restore();
    }

    // ========== 龙头 ==========

    drawMane(ctx, u, elapsed, alpha, far) {
        const P = this.palette;
        const roots = far
            ? [
                { x: -0.3, y: -0.64, dir: -0.62, len: 1.5, w: 0.13, tone: 'soft' },
                { x: -0.48, y: -0.24, dir: -0.2, len: 1.8, w: 0.15, tone: 'mid' },
                { x: -0.52, y: 0.26, dir: 0.32, len: 1.45, w: 0.13, tone: 'soft' },
            ]
            : [
                { x: -0.16, y: -0.68, dir: -1.05, len: 1.45, w: 0.13, tone: 'mid' },
                { x: -0.32, y: -0.56, dir: -0.62, len: 1.95, w: 0.16, tone: 'bold' },
                { x: -0.44, y: -0.34, dir: -0.34, len: 2.15, w: 0.17, tone: 'mid' },
                { x: -0.54, y: -0.1, dir: -0.08, len: 2.25, w: 0.17, tone: 'mid' },
                { x: -0.6, y: 0.14, dir: 0.2, len: 2.0, w: 0.16, tone: 'soft' },
                { x: -0.58, y: 0.38, dir: 0.46, len: 1.7, w: 0.14, tone: 'mid' },
                { x: -0.48, y: 0.58, dir: 0.72, len: 1.35, w: 0.12, tone: 'soft' },
            ];
        const toneAlpha = { deep: 0.7, bold: 0.56, mid: 0.48, soft: 0.38 };
        roots.forEach((root, index) => {
            const wave = Math.sin(elapsed * 3.0 + index * 0.8 + (far ? 0.7 : 0)) * 0.42;
            const p0x = root.x * u;
            const p0y = root.y * u;
            // 先向后上方扬起，再顺风垂成 S 形发丝
            const c1x = (root.x - root.len * 0.3) * u;
            const c1y = (root.y + root.dir * 0.26 - Math.abs(root.dir) * 0.08 + wave * 0.16) * u;
            const c2x = (root.x - root.len * 0.62) * u;
            const c2y = (root.y + root.dir * 0.8 + wave * 0.66) * u;
            const p3x = (root.x - root.len * 1.04) * u;
            const p3y = (root.y + root.dir * 1.25 + wave * 1.25) * u;
            const color = P.inkC(root.tone, (toneAlpha[root.tone] || 0.5) * alpha);
            this.brushCubic(ctx, p0x, p0y, c1x, c1y, c2x, c2y, p3x, p3y, u * root.w, 0, color, 14);
        });
    }

    drawAntler(ctx, u, alpha = 1) {
        const P = this.palette;
        ctx.save();
        ctx.globalAlpha = ctx.globalAlpha * alpha;
        // 鹿角以稍浓的墨笔写出：主干从额顶向后上方弯出，前、后各分一叉，笔笔收尖
        this.brushCubic(ctx, u * 0.08, u * -0.74, u * -0.34, u * -1.3, u * -1.05, u * -1.66, u * -1.72, u * -1.52, u * 0.5, u * 0.06, P.inkC('bold', 0.72));
        this.brushCubic(ctx, u * -0.3, u * -1.22, u * -0.36, u * -1.6, u * -0.42, u * -1.86, u * -0.28, u * -2.04, u * 0.3, u * 0.03, P.inkC('deep', 0.6));
        this.brushCubic(ctx, u * -0.84, u * -1.54, u * -0.96, u * -1.84, u * -1.12, u * -2.02, u * -1.34, u * -2.1, u * 0.28, u * 0.03, P.inkC('deep', 0.56));
        // 主干向光面淡墨提亮
        this.brushCubic(ctx, u * 0.02, u * -0.8, u * -0.4, u * -1.36, u * -1.02, u * -1.66, u * -1.6, u * -1.56, u * 0.14, u * 0.02, P.inkC('soft', 0.34));
        ctx.restore();
    }

    drawHead(ctx, head, next, elapsed, base) {
        const P = this.palette;
        const u = base * 2.05;
        const breath = Math.sin(elapsed * 1.9);
        const jawOpen = 0.27 + breath * 0.045 + Math.sin(elapsed * 3.4) * 0.02;
        const jc = Math.cos(jawOpen);
        const js = Math.sin(jawOpen);
        const hingeX = u * 0.05;
        const hingeY = u * 0.16;
        const jawPoint = (lx, ly) => ({
            x: hingeX + lx * jc - ly * js,
            y: hingeY + lx * js + ly * jc,
        });
        // 墨晕点染工具：在局部坐标里按椭圆落一团墨
        const stampAt = (x, y, rx, ry, rot, sprite, alpha) => {
            if (!sprite) return;
            const baseAlpha = ctx.globalAlpha;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.scale(rx, ry);
            ctx.globalAlpha = baseAlpha * alpha;
            ctx.drawImage(sprite, -1, -1, 2, 2);
            ctx.restore();
        };

        ctx.save();
        ctx.translate(head.x, head.y);
        // 以“前向 + 背脊朝上”为局部坐标系：向左飞时龙首依旧昂首朝上，不会翻成仰腹
        ctx.transform(head.tx, head.ty, -head.nx, -head.ny, 0, 0);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // 远侧龙角（在头后，墨色略淡）
        ctx.save();
        ctx.translate(-u * 0.22, -u * 0.04);
        ctx.scale(0.86, 0.86);
        this.drawAntler(ctx, u, 0.4);
        ctx.restore();

        // 远侧鬃毛
        this.drawMane(ctx, u, elapsed, 0.46, true);

        // 颊侧飘鬃：细笔数缕，随风后掠
        const cheekStrands = [
            { x: -0.3, y: 0.02, dir: 0.1, len: 1.0, w: 0.12, tone: 'bold' },
            { x: -0.32, y: 0.18, dir: 0.28, len: 0.95, w: 0.12, tone: 'mid' },
            { x: -0.3, y: 0.34, dir: 0.48, len: 0.86, w: 0.11, tone: 'mid' },
            { x: -0.24, y: 0.48, dir: 0.68, len: 0.72, w: 0.1, tone: 'soft' },
        ];
        cheekStrands.forEach((strand, index) => {
            const wave = Math.sin(elapsed * 3.2 + index * 1.1) * 0.34;
            this.brushCubic(
                ctx,
                strand.x * u, strand.y * u,
                (strand.x - strand.len * 0.3) * u, (strand.y + strand.dir * 0.28 + wave * 0.16) * u,
                (strand.x - strand.len * 0.68) * u, (strand.y + strand.dir * 0.76 + wave * 0.7) * u,
                (strand.x - strand.len) * u, (strand.y + strand.dir * 1.32 + wave * 1.25) * u,
                u * strand.w, 0, P.inkC(strand.tone, 0.46), 14
            );
        });

        // 口腔：焦墨一团
        const jawA = jawPoint(u * 0.05, 0);
        const jawB = jawPoint(u * 0.8, u * 0.06);
        const jawC = jawPoint(u * 1.4, u * 0.02);
        ctx.fillStyle = P.washC(0.76);
        ctx.beginPath();
        ctx.moveTo(0, u * 0.1);
        ctx.quadraticCurveTo(u * 0.8, u * 0.16, u * 1.76, u * -0.1);
        ctx.lineTo(jawC.x, jawC.y);
        ctx.quadraticCurveTo(jawB.x, jawB.y + u * 0.05, jawA.x, jawA.y);
        ctx.closePath();
        ctx.fill();

        // 舌头：朱砂淡染
        const tongueP1 = jawPoint(u * 0.62, u * 0.08);
        const tongueP2 = jawPoint(u * 1.02, u * 0.08);
        const tongueTip = jawPoint(u * 1.2, u * 0.1);
        const tongueWave = Math.sin(elapsed * 3.6) * 0.07;
        this.brushCubic(
            ctx,
            u * 0.18, u * 0.22,
            tongueP1.x, tongueP1.y - u * 0.14 + tongueWave * u,
            tongueP2.x, tongueP2.y - u * 0.06 - tongueWave * u * 0.6,
            tongueTip.x, tongueTip.y - u * 0.02 + tongueWave * u * 0.4,
            u * 0.19, u * 0.03, P.accentSoftC(0.74)
        );
        this.brushCubic(
            ctx,
            u * 0.3, u * 0.2,
            tongueP1.x, tongueP1.y - u * 0.13 + tongueWave * u * 0.8,
            tongueP2.x, tongueP2.y - u * 0.07 - tongueWave * u * 0.4,
            tongueTip.x - u * 0.08, tongueTip.y - u * 0.03,
            u * 0.035, u * 0.01, P.accentC(0.46)
        );

        // 下颌（绕关节开合）：软墨染底，下缘以浓墨一笔带过
        ctx.save();
        ctx.translate(hingeX, hingeY);
        ctx.rotate(jawOpen);
        const traceJaw = () => {
            ctx.beginPath();
            ctx.moveTo(-u * 0.16, u * -0.02);
            ctx.quadraticCurveTo(u * 0.72, u * 0.16, u * 1.36, u * 0.03);
            ctx.quadraticCurveTo(u * 1.54, u * 0.1, u * 1.4, u * 0.2);
            ctx.quadraticCurveTo(u * 0.7, u * 0.4, -u * 0.14, u * 0.24);
            ctx.closePath();
        };
        traceJaw();
        ctx.fillStyle = P.fill;
        ctx.fill();
        ctx.save();
        traceJaw();
        ctx.clip();
        const jawWash = ctx.createLinearGradient(0, u * 0.02, 0, u * 0.44);
        jawWash.addColorStop(0, P.washC(0));
        jawWash.addColorStop(1, P.washC(P.isDark ? 0.44 : 0.34));
        ctx.fillStyle = jawWash;
        ctx.fillRect(-u * 0.3, u * -0.1, u * 2.0, u * 0.6);
        ctx.restore();
        this.brushCubic(ctx, -u * 0.1, u * 0.25, u * 0.34, u * 0.4, u * 0.9, u * 0.38, u * 1.38, u * 0.21, u * 0.14, u * 0.04, P.inkC('deep', 0.58));
        this.brushCubic(ctx, u * 1.38, u * 0.21, u * 1.48, u * 0.15, u * 1.53, u * 0.1, u * 1.5, u * 0.04, u * 0.05, u * 0.015, P.inkC('deep', 0.48));

        // 下排软齿：只在前端点出两枚小钩牙，淡染不勾硬线
        const lowerFangs = [
            [1.2, 0.015, 0.13, 0.11],
            [0.9, 0.015, 0.1, 0.09],
        ];
        lowerFangs.forEach(([tx, ty, len, width]) => {
            const tipX = u * (tx - 0.02);
            const tipY = u * (ty - len);
            ctx.beginPath();
            ctx.moveTo(u * (tx - width * 0.5), u * ty);
            ctx.quadraticCurveTo(u * (tx - width * 0.26), u * (ty - len * 0.55), tipX, tipY);
            ctx.quadraticCurveTo(u * (tx + width * 0.26), u * (ty - len * 0.5), u * (tx + width * 0.5), u * (ty + 0.01));
            ctx.closePath();
            ctx.fillStyle = P.toothFill;
            ctx.fill();
        });

        // 颔下龙须（随下颌飘动）
        const beardRoots = [
            [0.34, 0.4, 0.68, 0.2],
            [0.62, 0.46, 0.8, 0.22],
            [0.9, 0.42, 0.86, 0.23],
            [1.14, 0.32, 0.72, 0.18],
        ];
        beardRoots.forEach(([bx, by, len, width], index) => {
            const wave = Math.sin(elapsed * 3.2 + index * 0.9) * 0.3;
            const tone = index % 2 === 0 ? 'bold' : 'soft';
            this.brushCubic(
                ctx,
                bx * u, by * u,
                (bx - len * 0.1) * u, (by + len * 0.36 + wave * 0.2) * u,
                (bx - len * 0.34) * u, (by + len * 0.78 + wave * 0.7) * u,
                (bx - len * 0.8) * u, (by + len * 1.0 + wave * 1.2) * u,
                u * width, 0, P.inkC(tone, 0.48)
            );
        });
        ctx.restore();

        // 头部主体：以墨晕点染塑体积，不再平涂加硬描边
        const S = this.inkStamps || {};
        // 中墨头形：后脑一团、颊部一团、鼻梁两团、鼻头一团
        stampAt(-u * 0.32, -u * 0.3, u * 0.66, u * 0.56, -0.18, S.mid, 0.68);
        stampAt(u * 0.06, u * -0.02, u * 0.72, u * 0.34, 0.06, S.mid, 0.58);
        stampAt(u * 0.4, -u * 0.44, u * 0.72, u * 0.44, 0.1, S.mid, 0.6);
        stampAt(u * 1.08, -u * 0.44, u * 0.64, u * 0.32, 0.28, S.mid, 0.58);
        stampAt(u * 1.6, -u * 0.36, u * 0.28, u * 0.24, 0, S.mid, 0.62);
        // 后脑淡墨压暗
        stampAt(-u * 0.36, -u * 0.2, u * 0.46, u * 0.42, -0.2, S.wash, 0.36);
        // 鼻梁留白提亮
        stampAt(u * 0.98, -u * 0.6, u * 0.58, u * 0.14, 0.12, S.paper, 0.38);

        // 龙首上缘：三笔提按，浓淡相间，取代一圈硬轮廓
        this.brushCubic(ctx, -u * 0.9, u * 0.06, -u * 0.96, -u * 0.58, -u * 0.52, -u * 0.86, -u * 0.14, -u * 0.98, u * 0.14, u * 0.2, P.inkC('deep', 0.56));
        this.brushCubic(ctx, -u * 0.14, -u * 0.98, u * 0.22, -u * 1.02, u * 0.8, -u * 0.78, u * 1.38, -u * 0.62, u * 0.2, u * 0.1, P.inkC('bold', 0.54));
        this.brushCubic(ctx, u * 1.38, -u * 0.62, u * 1.66, -u * 0.66, u * 1.88, -u * 0.56, u * 1.86, -u * 0.32, u * 0.1, u * 0.04, P.inkC('deep', 0.5));
        // 颊后缘与上唇缘：淡墨细笔
        this.brushCubic(ctx, -u * 0.9, u * 0.18, -u * 0.64, u * 0.38, -u * 0.34, u * 0.36, -u * 0.06, u * 0.14, u * 0.09, u * 0.03, P.inkC('mid', 0.4));
        this.brushCubic(ctx, u * 0.02, u * 0.12, u * 0.36, u * 0.18, u * 1.1, u * 0.06, u * 1.78, -u * 0.1, u * 0.08, u * 0.025, P.inkC('mid', 0.44));

        // 鼻头云纹卷曲与鼻孔
        this.brushSpiral(ctx, u * 1.56, u * -0.44, u * 0.13, u * 0.04, Math.PI * 0.75, Math.PI * 1.3, u * 0.06, u * 0.015, P.inkC('deep', 0.68));
        ctx.fillStyle = P.washC(0.78);
        ctx.beginPath();
        ctx.ellipse(u * 1.68, u * -0.36, u * 0.055, u * 0.036, -0.3, 0, Math.PI * 2);
        ctx.fill();
        // 鼻梁皱纹
        ctx.strokeStyle = P.inkC('mid', 0.4);
        ctx.lineWidth = u * 0.038;
        ctx.beginPath();
        ctx.moveTo(u * 0.98, -u * 0.56);
        ctx.quadraticCurveTo(u * 1.06, -u * 0.42, u * 1.0, -u * 0.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(u * 1.12, -u * 0.52);
        ctx.quadraticCurveTo(u * 1.2, -u * 0.38, u * 1.14, -u * 0.26);
        ctx.stroke();
        // 颊部咬肌墨线
        this.brushCubic(ctx, -u * 0.5, -u * 0.36, -u * 0.3, -u * 0.12, -u * 0.12, u * 0.02, u * 0.0, u * 0.05, u * 0.1, u * 0.02, P.inkC('mid', 0.42));
        // 口角纹
        ctx.strokeStyle = P.inkC('deep', 0.56);
        ctx.lineWidth = u * 0.05;
        ctx.beginPath();
        ctx.arc(u * 0.02, u * 0.1, u * 0.15, -Math.PI * 0.15, Math.PI * 0.55);
        ctx.stroke();

        // 上排钩牙：仅前端两枚，淡染不勾硬线
        const gumY = (x) => 0.12 + 0.15 * Math.sin(Math.min(1, x / 1.78) * Math.PI) - 0.22 * (x / 1.78);
        const upperFangs = [
            [1.58, 0.26, 0.12],
            [1.06, 0.15, 0.1],
        ];
        upperFangs.forEach(([tx, len, width]) => {
            const ty = gumY(tx);
            ctx.beginPath();
            ctx.moveTo(u * (tx - width * 0.5), u * ty);
            ctx.quadraticCurveTo(u * (tx - width * 0.22), u * (ty + len * 0.55), u * (tx + 0.03), u * (ty + len));
            ctx.quadraticCurveTo(u * (tx + width * 0.3), u * (ty + len * 0.5), u * (tx + width * 0.5), u * (ty - 0.02));
            ctx.closePath();
            ctx.fillStyle = P.toothFill;
            ctx.fill();
        });

        // 眼窝墨染
        ctx.save();
        ctx.translate(u * 0.36, -u * 0.52);
        ctx.rotate(-0.24);
        ctx.fillStyle = P.washC(P.isDark ? 0.34 : 0.22);
        ctx.beginPath();
        ctx.ellipse(0, 0, u * 0.33, u * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        // 眼白
        ctx.beginPath();
        ctx.moveTo(-u * 0.21, u * 0.02);
        ctx.quadraticCurveTo(-u * 0.02, -u * 0.145, u * 0.225, -u * 0.025);
        ctx.quadraticCurveTo(u * 0.02, u * 0.145, -u * 0.21, u * 0.02);
        ctx.closePath();
        ctx.fillStyle = P.paperC(0.94);
        ctx.fill();
        // 朱砂虹膜与竖瞳
        ctx.fillStyle = P.accentC(0.95);
        ctx.beginPath();
        ctx.arc(u * 0.025, 0, u * 0.085, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.washC(0.94);
        ctx.beginPath();
        ctx.ellipse(u * 0.035, 0, u * 0.028, u * 0.072, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.paperC(0.92);
        ctx.beginPath();
        ctx.arc(u * 0.058, -u * 0.032, u * 0.022, 0, Math.PI * 2);
        ctx.fill();
        // 上眼睑压笔
        this.brushCubic(ctx, -u * 0.255, u * 0.025, -u * 0.085, -u * 0.185, u * 0.135, -u * 0.165, u * 0.285, -u * 0.02, u * 0.115, u * 0.045, P.washC(0.88));
        // 下眼睑细笔
        this.brushCubic(ctx, -u * 0.22, u * 0.045, -u * 0.04, u * 0.14, u * 0.13, u * 0.1, u * 0.25, 0.0, u * 0.048, u * 0.018, P.washC(0.5));
        ctx.restore();

        // 火焰眉：主笔浓墨上扬，次笔淡墨相随
        this.brushCubic(ctx, u * 0.64, -u * 0.78, u * 0.28, -u * 1.02, -u * 0.28, -u * 1.06, -u * 0.9, -u * 0.98, u * 0.18, u * 0.02, P.inkC('deep', 0.76));
        this.brushCubic(ctx, u * 0.48, -u * 0.82, u * 0.18, -u * 1.1, -u * 0.24, -u * 1.18, -u * 0.66, -u * 1.18, u * 0.11, u * 0.012, P.inkC('bold', 0.54));
        this.brushCubic(ctx, u * 0.82, -u * 0.72, u * 0.58, -u * 0.9, u * 0.28, -u * 0.92, u * 0.08, -u * 0.86, u * 0.075, u * 0.02, P.inkC('bold', 0.42));
        // 眉尾上扬火苗
        this.brushCubic(ctx, -u * 0.46, -u * 0.98, -u * 0.58, -u * 1.1, -u * 0.72, -u * 1.2, -u * 0.86, -u * 1.3, u * 0.08, 0.008 * u, P.inkC('bold', 0.48));

        // 近侧鬃毛
        this.drawMane(ctx, u, elapsed, 1, false);

        // 近侧龙角：压在鬃毛之上，轮廓才立得住
        this.drawAntler(ctx, u, 1);

        // 长龙须：自鼻侧向前飘出，末端回锋，绝不绕成圆圈
        const whiskA = Math.sin(elapsed * 2.8);
        const whiskB = Math.cos(elapsed * 2.4 + 0.8);
        this.brushCubic(
            ctx,
            u * 1.72, -u * 0.28,
            u * 2.16, -u * (0.78 + whiskA * 0.1),
            u * 2.68, -u * (0.5 + whiskA * 0.2),
            u * 3.06, -u * (0.08 + whiskA * 0.26),
            u * 0.075, 0.008 * u, P.inkC('deep', 0.62)
        );
        this.brushCubic(
            ctx,
            u * 1.62, -u * 0.02,
            u * 2.04, u * (0.34 + whiskB * 0.1),
            u * 2.48, u * (0.62 + whiskB * 0.18),
            u * 2.8, u * (0.4 + whiskB * 0.24),
            u * 0.065, 0.008 * u, P.inkC('bold', 0.52)
        );

        ctx.restore();
    }

    drawPearl(ctx, head, next, base, elapsed) {
        const P = this.palette;
        const u = base * 2.05;
        const localX = u * 3.2;
        const localY = u * (-0.68 + Math.sin(elapsed * 2.8) * 0.16);
        // 与龙首同一局部坐标系：前向为 x，腹侧为 y
        const px = head.x + head.tx * localX - head.nx * localY;
        const py = head.y + head.ty * localX - head.ny * localY;
        const radius = u * 0.48;
        const previousAlpha = ctx.globalAlpha;

        const glowSize = u * 4.4;
        ctx.globalAlpha = previousAlpha * (0.42 + Math.sin(elapsed * 3.6) * 0.1);
        ctx.drawImage(this.pearlGlow, px - glowSize / 2, py - glowSize / 2, glowSize, glowSize);
        ctx.globalAlpha = previousAlpha;

        const orb = ctx.createRadialGradient(
            px - radius * 0.34, py - radius * 0.36, radius * 0.08,
            px, py, radius * 1.05
        );
        orb.addColorStop(0, '#fffef9');
        orb.addColorStop(0.5, '#f8f1df');
        orb.addColorStop(1, '#ddcfb4');
        ctx.fillStyle = orb;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        // 龙珠淡墨勾边与流转纹
        ctx.strokeStyle = P.inkC('mid', 0.5);
        ctx.lineWidth = Math.max(1.2, radius * 0.07);
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.stroke();
        this.brushSpiral(
            ctx, px, py, radius * 0.72, radius * 0.3,
            elapsed * 1.8, Math.PI * 1.15,
            radius * 0.16, radius * 0.03, P.inkC('soft', 0.45)
        );

        // 珠旁一点墨点云勾
        ctx.fillStyle = P.inkC('soft', 0.4);
        ctx.beginPath();
        ctx.arc(px + Math.cos(elapsed * 1.6) * radius * 1.5, py - radius * 1.15, Math.max(1, radius * 0.075), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px - radius * 1.2, py + Math.sin(elapsed * 1.8) * radius * 0.5, Math.max(1, radius * 0.055), 0, Math.PI * 2);
        ctx.fill();
    }

    // ========== 吞云吐雾 ==========

    updateBreath(dt, elapsed, mouthX, mouthY, angle, u, nearness = 1) {
        this.breathCarry += dt * 11 * (0.15 + 0.85 * nearness);
        while (this.breathCarry >= 1) {
            this.breathCarry -= 1;
            if (this.breath.length >= 58) this.breath.shift();
            const spread = (Math.random() - 0.5) * 0.5;
            const dir = angle + spread;
            const speed = 130 + Math.random() * 130;
            const defined = Math.random() < 0.16;
            this.breath.push({
                x: mouthX + (Math.random() - 0.5) * u * 0.35,
                y: mouthY + (Math.random() - 0.5) * u * 0.35,
                vx: Math.cos(dir) * speed,
                vy: Math.sin(dir) * speed - 12 - Math.random() * 22,
                radius: u * (0.24 + Math.random() * 0.2),
                grow: u * (0.55 + Math.random() * 0.5),
                age: 0,
                ttl: 2.0 + Math.random() * 1.3,
                swirl: (Math.random() - 0.5) * 2.4,
                phase: Math.random() * Math.PI * 2,
                defined,
                sprite: Math.floor(Math.random() * (defined ? this.cloudSprites.length : this.mistSprites.length)),
            });
        }
        const drag = Math.exp(-1.1 * dt);
        for (let index = this.breath.length - 1; index >= 0; index -= 1) {
            const puff = this.breath[index];
            puff.age += dt;
            if (puff.age >= puff.ttl) {
                this.breath.splice(index, 1);
                continue;
            }
            puff.vx *= drag;
            puff.vy = puff.vy * drag - 10 * dt;
            puff.x += (puff.vx + Math.sin(elapsed * 0.9 + puff.phase) * puff.swirl * 5) * dt;
            puff.y += puff.vy * dt;
            const remaining = 1 - puff.age / puff.ttl;
            puff.radius = Math.min(u * 2.5, puff.radius + puff.grow * dt * (0.55 + remaining * 0.55));
        }
    }

    drawBreath(ctx) {
        if (!this.cloudSprites.length || !this.mistSprites.length) return;
        const baseAlpha = ctx.globalAlpha;
        for (let index = 0; index < this.breath.length; index += 1) {
            const puff = this.breath[index];
            const remaining = 1 - puff.age / puff.ttl;
            const fadeIn = Math.min(1, puff.age / 0.16);
            const alpha = fadeIn * Math.pow(remaining, 1.15) * (puff.defined ? 0.66 : 0.4);
            const size = puff.radius * (puff.defined ? 2.7 : 2.9);
            const height = size * (puff.defined ? 0.7222 : 0.5);
            ctx.globalAlpha = baseAlpha * alpha;
            if (puff.defined) {
                ctx.drawImage(
                    this.cloudSprites[puff.sprite % this.cloudSprites.length],
                    puff.x - size / 2, puff.y - height / 2, size, height
                );
            } else {
                ctx.drawImage(
                    this.mistSprites[puff.sprite % this.mistSprites.length],
                    puff.x - size / 2, puff.y - height / 2, size, height
                );
            }
        }
        ctx.globalAlpha = baseAlpha;
    }

    // ========== 云海与飘雾 ==========

    drawFarClouds(ctx, dt, elapsed) {
        if (!this.cloudSprites.length) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const baseAlpha = ctx.globalAlpha;
        // 深色底上浅色云雾更抢眼，压淡一些免得盖住页面
        const themeScale = this.palette && this.palette.isDark ? 0.7 : 1;
        for (let index = 0; index < this.farClouds.length; index += 1) {
            const cloud = this.farClouds[index];
            cloud.x -= cloud.speed * dt;
            const drawWidth = cloud.size;
            const drawHeight = drawWidth * 0.7222;
            if (cloud.x < -drawWidth * 0.6) {
                cloud.x = width + drawWidth * 0.6;
                cloud.y = height * (0.1 + Math.random() * 0.32);
            }
            const y = cloud.y + Math.sin(elapsed * 0.5 + cloud.wobble) * cloud.size * 0.08;
            const breathe = cloud.alpha * (0.9 + Math.sin(elapsed * 0.7 + cloud.wobble) * 0.1);
            ctx.globalAlpha = baseAlpha * breathe * themeScale;
            ctx.drawImage(
                this.cloudSprites[cloud.sprite % this.cloudSprites.length],
                cloud.x - drawWidth / 2, y - drawHeight / 2, drawWidth, drawHeight
            );
        }
        ctx.globalAlpha = baseAlpha;
    }

    drawFrontClouds(ctx, elapsed) {
        if (!this.cloudSprites.length) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const minDim = Math.min(width, height);
        const baseAlpha = ctx.globalAlpha;
        const themeScale = this.palette && this.palette.isDark ? 0.62 : 1;
        for (let index = 0; index < this.frontClouds.length; index += 1) {
            const cloud = this.frontClouds[index];
            const driftX = Math.sin(elapsed * cloud.speed + cloud.phase) * width * cloud.drift * 2
                + Math.sin(elapsed * cloud.speed * 2.7 + cloud.phase * 1.7) * width * cloud.drift * 0.5;
            const x = cloud.fx * width + driftX;
            const y = cloud.fy * height + Math.sin(elapsed * cloud.speed * 0.8 + cloud.phase * 0.6) * height * 0.018;
            const size = minDim * cloud.size * (1 + Math.sin(elapsed * 0.4 + cloud.phase) * 0.03);
            const drawHeight = size * 0.7222;
            ctx.globalAlpha = baseAlpha * cloud.alpha * themeScale;
            ctx.drawImage(
                this.cloudSprites[cloud.sprite % this.cloudSprites.length],
                x - size / 2, y - drawHeight / 2, size, drawHeight
            );
        }
        ctx.globalAlpha = baseAlpha;
    }

    drawWisps(ctx, dt, elapsed) {
        if (!this.mistSprites.length) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        const baseAlpha = ctx.globalAlpha;
        const themeScale = this.palette && this.palette.isDark ? 0.7 : 1;
        for (let index = 0; index < this.wisps.length; index += 1) {
            const wisp = this.wisps[index];
            wisp.x -= wisp.speed * dt;
            const drawWidth = wisp.size;
            const drawHeight = drawWidth * 0.5;
            if (wisp.x < -drawWidth) {
                wisp.x = width + drawWidth * 0.5;
                wisp.y = height * (0.18 + Math.random() * 0.38);
            }
            const y = wisp.y + Math.sin(elapsed * 0.45 + wisp.wobble) * wisp.size * 0.06;
            ctx.globalAlpha = baseAlpha * wisp.alpha * (0.82 + Math.sin(elapsed * 0.6 + wisp.wobble) * 0.18) * themeScale;
            ctx.drawImage(
                this.mistSprites[wisp.sprite % this.mistSprites.length],
                wisp.x - drawWidth / 2, y - drawHeight / 2, drawWidth, drawHeight
            );
        }
        ctx.globalAlpha = baseAlpha;
    }

    // ========== 主循环 ==========

    render(dt, elapsed) {
        const ctx = this.ctx;
        if (!ctx || !this.canvas) return;
        this.ensurePalette();
        if (!this.cloudSprites.length || !this.mistSprites.length || !this.pearlGlow) return;
        const width = this.canvas.width;
        const height = this.canvas.height;
        ctx.clearRect(0, 0, width, height);

        // 远景淡云
        this.drawFarClouds(ctx, dt, elapsed);

        this.updateRoute(dt);
        const spine = this.computeSpine(elapsed);
        if (!spine) return;
        const { points, base, total, nearness } = spine;
        const head = points[0];
        const next = points[1];
        const tail = points[total];
        const tailPrev = points[total - 1];
        const forwardAngle = Math.atan2(head.ty, head.tx);
        const u = base * 2.05;

        // 墨龙整体半透明且压得很淡：隐于云雾，只露出少许墨痕；飞离时渐淡
        ctx.save();
        ctx.globalAlpha = 0.1 + 0.3 * nearness;
        // 远侧双腿（在龙身之后，墨色偏淡）
        this.drawLimb(ctx, points[Math.round(total * 0.24)], base, elapsed, 2.2, true);
        this.drawLimb(ctx, points[Math.round(total * 0.6)], base, elapsed, 4.4, true);

        // 近侧双腿（肩根藏于龙身之后）
        this.drawLimb(ctx, points[Math.round(total * 0.16)], base, elapsed, 0, false);
        this.drawLimb(ctx, points[Math.round(total * 0.52)], base, elapsed, 2.15, false);

        // 龙身：背鬃 → 尾鬃 → 墨晕躯干
        this.drawManeRidge(ctx, points, base, elapsed);
        this.drawTail(ctx, tail, tailPrev, base, elapsed);
        this.drawBody(ctx, points, base);
        ctx.restore();

        // 龙头与龙珠微微显露，略清晰于躯干，但仍若隐若现
        ctx.save();
        ctx.globalAlpha = 0.14 + 0.38 * nearness;
        this.drawHead(ctx, head, next, elapsed, base);
        this.drawPearl(ctx, head, next, base, elapsed);
        ctx.restore();

        // 吞云吐雾：龙口不断吐出半透明墨云，远飞时吐息渐弱
        const mouthX = head.x + head.tx * u * 1.66 - head.nx * u * 0.16;
        const mouthY = head.y + head.ty * u * 1.66 - head.ny * u * 0.16;
        this.updateBreath(dt, elapsed, mouthX, mouthY, forwardAngle, u, nearness);
        ctx.save();
        ctx.globalAlpha = 0.2 + 0.52 * nearness;
        this.drawBreath(ctx);
        ctx.restore();

        // 前景祥云与飘雾：半掩龙身，若隐若现
        ctx.save();
        ctx.globalAlpha = 0.9;
        this.drawFrontClouds(ctx, elapsed);
        ctx.restore();
        this.drawWisps(ctx, dt, elapsed);
    }

    stop() {
        if (this.runner) this.runner.stop();
        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.ctx = null;
        this.runner = null;
        this.palette = null;
        this.cloudSprites = [];
        this.mistSprites = [];
        this.pearlGlow = null;
        this.farClouds = [];
        this.frontClouds = [];
        this.wisps = [];
        this.breath = [];
        this.inkStamps = null;
        this.route = null;
        this.routeTime = 0;
    }
}

window.DragonShapeEffect = DragonShapeEffect;
