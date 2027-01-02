/**
 * 倒计时横幅特效
 * 适合元旦、跨年与倒数场景
 */
class CountdownBannerEffect {
    constructor() {
        this.container = null;
        this.intervalId = null;
        this.lunarFormatter = null;
        this.siteTimeZone = String(window.__SITE_TIMEZONE__ || 'Asia/Shanghai').trim() || 'Asia/Shanghai';
        this.lastTickSecond = null;
        this.celebrated = false;
    }

    playSound(name, options = {}) {
        if (window.EffectSound) {
            window.EffectSound.play(name, options);
        }
    }

    init() {
        this.container = document.createElement('div');
        this.container.id = 'countdown-banner-effect';
        // 横幅底色与文字走动态主题变量，避免深色主题下出现刺眼固定色块
        this.container.style.cssText = `
            position: fixed;
            top: 18px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10000;
            pointer-events: none;
            padding: 12px 18px;
            border-radius: 999px;
            border: 1px solid var(--color-border);
            border-color: color-mix(in srgb, var(--color-primary) 38%, var(--color-border));
            background: var(--color-card-bg);
            background: color-mix(in srgb, var(--color-card-bg) 84%, transparent);
            color: var(--color-primary);
            box-shadow: 0 14px 34px var(--color-card-shadow);
            font-size: 14px;
            font-weight: 600;
            letter-spacing: 0.08em;
            backdrop-filter: blur(10px);
        `;
        try {
            this.lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
                timeZone: this.siteTimeZone,
                month: 'numeric',
                day: 'numeric',
            });
        } catch (_) {
            // 配置的时区名非法时回退服务器默认时区，避免倒计时整体失效
            this.siteTimeZone = 'Asia/Shanghai';
            try {
                this.lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
                    timeZone: this.siteTimeZone,
                    month: 'numeric',
                    day: 'numeric',
                });
            } catch (_) {
                this.lunarFormatter = null;
            }
        }
        document.body.appendChild(this.container);
        this.render();
        this.intervalId = window.setInterval(() => this.render(), 1000);
    }

    getLunarDate(date) {
        if (!this.lunarFormatter) return null;
        try {
            const parts = this.lunarFormatter.formatToParts(date);
            let month = null;
            let day = null;
            parts.forEach((part) => {
                if (part.type !== 'month' && part.type !== 'day') return;
                const matched = String(part.value).match(/\d+/);
                if (!matched) return;
                if (part.type === 'month') month = Number(matched[0]);
                if (part.type === 'day') day = Number(matched[0]);
            });
            return month !== null && day !== null ? { month, day } : null;
        } catch (_) {
            return null;
        }
    }

    // 按站点时区拆分日期时间字段，避免访客或服务器本地时区影响倒计时归属日
    getSiteParts(date) {
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: this.siteTimeZone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hourCycle: 'h23',
            }).formatToParts(date);
            const values = {};
            parts.forEach((part) => {
                if (part.type !== 'literal') values[part.type] = Number(part.value);
            });
            if (values.year && values.month && values.day) return values;
        } catch (_) {
            // 回退到浏览器本地字段
        }
        return {
            year: date.getFullYear(),
            month: date.getMonth() + 1,
            day: date.getDate(),
            hour: date.getHours(),
            minute: date.getMinutes(),
            second: date.getSeconds(),
        };
    }

    // 计算站点时区下指定本地时刻对应的 UTC 时间戳
    siteLocalToTimestamp(year, month, day, hour, minute = 0, second = 0) {
        const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
        let ts = utcGuess;
        for (let i = 0; i < 3; i += 1) {
            const p = this.getSiteParts(new Date(ts));
            const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
            const offsetMs = localAsUtc - ts;
            ts = utcGuess - offsetMs;
        }
        return ts;
    }

    isLunarNewYearsEve(now) {
        // 明天是农历正月初一，则今天为除夕（按站点时区判断）
        const parts = this.getSiteParts(now);
        const tomorrow = new Date(this.siteLocalToTimestamp(parts.year, parts.month, parts.day + 1, 12, 0, 0));
        const lunar = this.getLunarDate(tomorrow);
        return Boolean(lunar && lunar.month === 1 && lunar.day === 1);
    }

    formatRemaining(target, now) {
        const diff = Math.max(0, target.getTime() - now.getTime());
        const hours = String(Math.floor(diff / 3600000)).padStart(2, '0');
        const minutes = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
        const seconds = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    }

    showMessage(message) {
        if (!this.container) return;
        this.container.hidden = false;
        if (this.container.textContent !== message) {
            this.container.textContent = message;
        }
    }

    hide() {
        if (!this.container) return;
        this.container.hidden = true;
        this.container.textContent = '';
    }

    render() {
        if (!this.container) return;
        const now = new Date();
        const siteParts = this.getSiteParts(now);
        const month = siteParts.month - 1;
        const day = siteParts.day;

        const showCountdown = (label, target) => {
            this.showMessage(`${label} ${this.formatRemaining(target, now)}`);
            // 最后 10 秒逐秒滴答提示，跨年瞬间更有仪式感
            const totalSeconds = Math.ceil(Math.max(0, target.getTime() - now.getTime()) / 1000);
            if (totalSeconds > 0 && totalSeconds <= 10 && this.lastTickSecond !== totalSeconds) {
                this.lastTickSecond = totalSeconds;
                this.playSound('tick', { freq: 900 + (10 - totalSeconds) * 55 });
            }
            if (totalSeconds > 10) {
                this.lastTickSecond = null;
            }
        };

        // 元旦当天只显示新年祝福，不再显示通往下一年的长倒计时
        if (month === 0 && day === 1) {
            this.showMessage('Happy New Year');
            if (!this.celebrated) {
                this.celebrated = true;
                this.playSound('celebrate');
            }
            return;
        }
        this.celebrated = false;

        // 12 月 31 日跨年夜：倒计时到站点时区次年 1 月 1 日 00:00
        if (month === 11 && day === 31) {
            const target = new Date(this.siteLocalToTimestamp(siteParts.year + 1, 1, 1, 0, 0, 0));
            showCountdown('跨年倒计时', target);
            return;
        }

        // 农历除夕：倒计时到站点时区次日春节 00:00
        if (this.isLunarNewYearsEve(now)) {
            const target = new Date(this.siteLocalToTimestamp(siteParts.year, siteParts.month, siteParts.day + 1, 0, 0, 0));
            showCountdown('新春倒计时', target);
            return;
        }

        // 其他日期不显示误导性的长倒计时
        this.lastTickSecond = null;
        this.hide();
    }

    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        if (this.container) {
            this.container.remove();
            this.container = null;
        }
    }
}

window.CountdownBannerEffect = CountdownBannerEffect;
