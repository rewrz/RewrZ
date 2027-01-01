/**
 * 特效音效管理器
 * 主要音效使用 CC0 授权的真实录音（见下方来源清单），
 * 提示音等辅助音采用 Web Audio 合成。
 * 浏览器自动播放策略要求首次用户交互后才能出声，未解锁前静默跳过。
 *
 * 音频素材来源（均为 Freesound CC0 1.0 公共领域录音，已裁剪并统一响度）：
 * - firework-launch.mp3: ReadeOnly "rocket-whistle.wav" (freesound.org/s/186933)
 * - firework-boom-1.mp3: contramundum "Fire.mp3" (freesound.org/s/388200)
 * - firework-boom-2.mp3: FartMuffin "firework.mp3" (freesound.org/s/579504)
 * - firework-boom-3.mp3: danlucaz "Fireworks #1" (freesound.org/s/569846)
 * - firework-crackle.mp3: el_boss "Firework Whistlers" (freesound.org/s/588199)
 * - firecracker-1.mp3: j1987 "Firecracker" (freesound.org/s/140711)
 * - firecracker-2/3.mp3: j1987 "rope firecracker" (freesound.org/s/140710)
 * - firecracker-4.mp3: ikbenraar "firecracker tablet.aif" (freesound.org/s/126566)
 * - jingle-bells.mp3: JohnsonBrandEditing "Toy xzylaphone music jingle Bells" (freesound.org/s/243372)
 * - sleigh-bells.mp3: Zott820 "Sleigh Bells" (freesound.org/s/261006)
 */
window.EffectSound = (() => {
    const STORAGE_KEY = 'rewrz:effect-sound-enabled';
    const SAMPLE_ROOT = '/static/audio/effects/';
    // 音效文件同样带文件时间戳版本号，避免浏览器或 CDN 继续使用缓存的旧录音
    const sampleUrl = (file) => {
        const versions = window.__STATIC_ASSET_VERSIONS__ || {};
        const version = versions[`audio/effects/${file}`];
        return version ? `${SAMPLE_ROOT}${file}?v=${encodeURIComponent(version)}` : `${SAMPLE_ROOT}${file}`;
    };

    // 同名音效最小触发间隔（毫秒），避免高频事件叠加成噪音
    const MIN_GAP = {
        firework_launch: 40,
        firework_boom: 60,
        firework_crackle: 70,
        firecracker: 16,
        jingles: 400,
        jingle_bells: 1500,
        chime: 180,
        wind_chime: 300,
        drum: 120,
        splash: 220,
        thunder: 600,
        tick: 180,
        celebrate: 800,
    };

    // 真实录音配置：files 中随机抽取一条，rate 为随机变速范围，volume 为相对主音量增益
    const SAMPLE_CONFIG = {
        firework_launch: {
            files: ['firework-launch.mp3'],
            volume: 0.42,
            rate: [0.92, 1.08],
            maxVoices: 4,
        },
        firework_boom: {
            files: ['firework-boom-1.mp3', 'firework-boom-2.mp3', 'firework-boom-3.mp3'],
            volume: 0.85,
            rate: [0.9, 1.08],
            maxVoices: 5,
        },
        firework_crackle: {
            files: ['firework-crackle.mp3'],
            volume: 0.5,
            rate: [0.95, 1.05],
            maxVoices: 3,
        },
        firecracker: {
            files: ['firecracker-1.mp3', 'firecracker-2.mp3', 'firecracker-3.mp3', 'firecracker-4.mp3'],
            volume: 0.72,
            rate: [0.88, 1.16],
            maxVoices: 8,
        },
        jingles: {
            files: ['sleigh-bells.mp3'],
            volume: 0.3,
            rate: [0.95, 1.05],
            maxVoices: 2,
        },
        jingle_bells: {
            files: ['jingle-bells.mp3'],
            volume: 0.62,
            rate: [1, 1],
            maxVoices: 1,
        },
    };

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    let enabled = true;
    try {
        enabled = window.localStorage.getItem(STORAGE_KEY) !== '0';
    } catch (_) {
        enabled = true;
    }

    let audioCtx = null;
    let masterGain = null;
    let noiseBuffer = null;
    let unlocked = false;
    const lastPlayed = Object.create(null);
    const desiredAmbients = new Set();
    const activeAmbients = new Map();
    const sampleData = new Map();
    const decodedSamples = new Map();
    const activeVoices = new Map();
    const activeSources = new Map();
    let preloadStarted = false;
    let decodeStarted = false;

    let toggleButton = null;
    let toggleVisible = false;

    const fetchSample = (url) => {
        if (!sampleData.has(url)) {
            sampleData.set(url, fetch(url).then((response) => {
                if (!response.ok) throw new Error('音效资源加载失败');
                return response.arrayBuffer();
            }).catch(() => null));
        }
        return sampleData.get(url);
    };

    const preloadSamples = () => {
        if (preloadStarted) return;
        preloadStarted = true;
        Object.values(SAMPLE_CONFIG).forEach((config) => {
            config.files.forEach((file) => {
                fetchSample(sampleUrl(file));
            });
        });
    };

    const decodeAllSamples = () => {
        if (decodeStarted || !audioCtx) return;
        decodeStarted = true;
        Object.entries(SAMPLE_CONFIG).forEach(([name, config]) => {
            const list = [];
            decodedSamples.set(name, list);
            config.files.forEach((file) => {
                fetchSample(sampleUrl(file)).then((data) => {
                    if (!data || !audioCtx) return null;
                    return audioCtx.decodeAudioData(data.slice(0)).then((buffer) => {
                        list.push(buffer);
                        return buffer;
                    });
                }).catch(() => null);
            });
        });
    };

    const ensureContext = () => {
        if (!enabled) return null;
        preloadSamples();
        if (audioCtx) {
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            return audioCtx;
        }
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try {
            audioCtx = new Ctor();
            const compressor = audioCtx.createDynamicsCompressor();
            compressor.threshold.value = -18;
            compressor.knee.value = 24;
            compressor.ratio.value = 6;
            compressor.attack.value = 0.004;
            compressor.release.value = 0.25;
            masterGain = audioCtx.createGain();
            masterGain.gain.value = 0.72;
            masterGain.connect(compressor);
            compressor.connect(audioCtx.destination);
            // 复用一段 2 秒白噪声，作为提示音与雨声的基底
            const length = Math.floor(audioCtx.sampleRate * 2);
            noiseBuffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let index = 0; index < length; index += 1) {
                data[index] = Math.random() * 2 - 1;
            }
            decodeAllSamples();
        } catch (_) {
            audioCtx = null;
            masterGain = null;
            noiseBuffer = null;
            return null;
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    };

    const route = (ctx, node, pan) => {
        if (typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.value = clamp(Number(pan) || 0, -1, 1);
            node.connect(panner);
            panner.connect(masterGain);
            return panner;
        }
        node.connect(masterGain);
        return node;
    };

    const cleanupNode = (node, tail) => {
        try {
            node.disconnect();
            if (tail && tail !== node) tail.disconnect();
        } catch (_) {
            // 忽略已断开节点
        }
    };

    const tone = (ctx, config) => {
        const start = config.start === undefined ? ctx.currentTime : config.start;
        const duration = config.dur || 0.3;
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = config.type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, config.from), start);
        if (config.to && config.to !== config.from) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, config.to), start + duration);
        }
        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0002, config.gain || 0.05), start + (config.attack || 0.01));
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gainNode);
        const tail = route(ctx, gainNode, config.pan);
        osc.start(start);
        osc.stop(start + duration + 0.05);
        osc.onended = () => cleanupNode(gainNode, tail);
    };

    const noise = (ctx, config) => {
        if (!noiseBuffer) return;
        const start = config.start === undefined ? ctx.currentTime : config.start;
        const duration = config.dur || 0.2;
        const source = ctx.createBufferSource();
        source.buffer = noiseBuffer;
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = config.filter || 'bandpass';
        filter.Q.value = config.q === undefined ? 0.8 : config.q;
        filter.frequency.setValueAtTime(Math.max(30, config.from || 1000), start);
        if (config.to && config.to !== config.from) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(30, config.to), start + duration);
        }
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.exponentialRampToValueAtTime(Math.max(0.0002, config.gain || 0.05), start + (config.attack || 0.005));
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        source.connect(filter);
        filter.connect(gainNode);
        const tail = route(ctx, gainNode, config.pan);
        source.start(start);
        source.stop(start + duration + 0.05);
        source.onended = () => cleanupNode(gainNode, tail);
    };

    // 采样音效无法覆盖时的辅助合成音
    const PRESETS = {
        chime(ctx, options, start) {
            const pan = options.pan || 0;
            const notes = [880, 997, 1175, 1319, 1568];
            const base = notes[Math.floor(Math.random() * notes.length)] * (Number(options.pitch) || 1);
            tone(ctx, { type: 'sine', from: base, to: base, dur: 1.2, gain: 0.042, attack: 0.008, pan, start });
            tone(ctx, { type: 'sine', from: base * 2.01, to: base * 2.01, dur: 0.7, gain: 0.016, attack: 0.005, pan, start });
            tone(ctx, { type: 'sine', from: base * 2.99, to: base * 2.99, dur: 0.35, gain: 0.008, attack: 0.004, pan, start });
        },
        wind_chime(ctx, options, start) {
            const pan = options.pan || 0;
            const notes = [1319, 1568, 1976, 2349];
            [0, 0.35, 0.8].forEach((offset, index) => {
                const base = notes[(index + Math.floor(Math.random() * 2)) % notes.length];
                tone(ctx, { type: 'sine', from: base, to: base, dur: 1.4, gain: 0.02, attack: 0.01, pan, start: start + offset });
                tone(ctx, { type: 'sine', from: base * 2.4, to: base * 2.4, dur: 0.5, gain: 0.007, attack: 0.005, pan, start: start + offset });
            });
        },
        drum(ctx, options, start) {
            const pan = options.pan || 0;
            const pitch = Number(options.pitch) || 1;
            tone(ctx, { type: 'sine', from: 132 * pitch, to: 56 * pitch, dur: 0.3, gain: 0.2, attack: 0.004, pan, start });
            tone(ctx, { type: 'triangle', from: 196 * pitch, to: 96 * pitch, dur: 0.12, gain: 0.06, attack: 0.002, pan, start });
            noise(ctx, { dur: 0.07, gain: 0.05, filter: 'lowpass', from: 420, to: 180, q: 0.6, attack: 0.002, pan, start });
        },
        splash(ctx, options, start) {
            const pan = options.pan || 0;
            noise(ctx, { dur: 0.5, gain: 0.05, filter: 'bandpass', from: 1300, to: 420, q: 0.9, attack: 0.03, pan, start });
            noise(ctx, { dur: 0.25, gain: 0.03, filter: 'highpass', from: 1800, q: 0.6, attack: 0.02, pan, start: start + 0.05 });
        },
        thunder(ctx, options, start) {
            const pan = options.pan || 0;
            const delay = Math.max(0, Number(options.delay) || 0);
            const at = start + delay;
            noise(ctx, { dur: 0.14, gain: 0.28, filter: 'bandpass', from: 1400, to: 500, q: 0.7, attack: 0.002, pan, start: at });
            noise(ctx, { dur: 2.6, gain: 0.42, filter: 'lowpass', from: 240, to: 55, q: 0.8, attack: 0.04, pan, start: at + 0.04 });
            tone(ctx, { type: 'sine', from: 62, to: 28, dur: 1.4, gain: 0.26, attack: 0.02, pan, start: at + 0.04 });
            noise(ctx, { dur: 1.6, gain: 0.12, filter: 'lowpass', from: 140, to: 70, q: 0.6, attack: 0.4, pan: pan * 0.6, start: at + 0.9 });
        },
        tick(ctx, options, start) {
            const pan = options.pan || 0;
            const freq = Number(options.freq) || 980;
            tone(ctx, { type: 'sine', from: freq, to: freq, dur: 0.08, gain: 0.055, attack: 0.002, pan, start });
            tone(ctx, { type: 'triangle', from: freq * 2, to: freq * 2, dur: 0.04, gain: 0.018, attack: 0.001, pan, start });
        },
        celebrate(ctx, options, start) {
            const pan = options.pan || 0;
            // 简短上行铃音，庆祝新年到来
            const notes = [523.25, 659.25, 783.99, 1046.5];
            notes.forEach((freq, index) => {
                const at = start + index * 0.16;
                tone(ctx, { type: 'triangle', from: freq, to: freq, dur: 0.75, gain: 0.055, attack: 0.006, pan, start: at });
                tone(ctx, { type: 'sine', from: freq * 2, to: freq * 2, dur: 0.5, gain: 0.02, attack: 0.004, pan, start: at });
            });
        },
    };

    const playSample = (name, options) => {
        const config = SAMPLE_CONFIG[name];
        const list = decodedSamples.get(name);
        if (!config || !list || list.length === 0 || !audioCtx || !masterGain) {
            return false;
        }
        const active = activeVoices.get(name) || 0;
        if (active >= (config.maxVoices || 6)) {
            return true;
        }
        const source = audioCtx.createBufferSource();
        source.buffer = list[Math.floor(Math.random() * list.length)];
        const range = config.rate || [1, 1];
        const pitch = options.pitch === undefined ? 1 : clamp(Number(options.pitch) || 1, 0.75, 1.35);
        source.playbackRate.value = (range[0] + Math.random() * (range[1] - range[0])) * pitch;
        const gainNode = audioCtx.createGain();
        const scale = options.volume !== undefined
            ? clamp(Number(options.volume) || 0, 0, 2)
            : (options.size !== undefined ? clamp(Number(options.size) || 1, 0.55, 1.25) : 1);
        gainNode.gain.value = Math.max(0, (config.volume || 0.6) * scale);
        source.connect(gainNode);
        const tail = route(audioCtx, gainNode, options.pan);
        activeVoices.set(name, active + 1);
        if (!activeSources.has(name)) activeSources.set(name, new Set());
        activeSources.get(name).add(source);
        source.onended = () => {
            activeVoices.set(name, Math.max(0, (activeVoices.get(name) || 1) - 1));
            const set = activeSources.get(name);
            if (set) set.delete(source);
            cleanupNode(gainNode, tail);
        };
        const delay = Math.max(0, Number(options.delay) || 0);
        try {
            source.start(audioCtx.currentTime + delay);
        } catch (_) {
            cleanupNode(gainNode, tail);
            return true;
        }
        return true;
    };

    const stopSample = (name) => {
        const set = activeSources.get(name);
        if (!set) return;
        Array.from(set).forEach((source) => {
            try { source.stop(); } catch (_) { /* 已停止时忽略 */ }
        });
        activeSources.delete(name);
        activeVoices.set(name, 0);
    };

    const startAmbientNode = (name) => {
        if (!enabled || name !== 'rain') return;
        if (!unlocked || activeAmbients.has(name)) return;
        const ctx = ensureContext();
        if (!ctx || !noiseBuffer) return;
        try {
            const source = ctx.createBufferSource();
            source.buffer = noiseBuffer;
            source.loop = true;
            const highpass = ctx.createBiquadFilter();
            highpass.type = 'highpass';
            highpass.frequency.value = 500;
            highpass.Q.value = 0.5;
            const lowpass = ctx.createBiquadFilter();
            lowpass.type = 'lowpass';
            lowpass.frequency.value = 4200;
            lowpass.Q.value = 0.5;
            const gainNode = ctx.createGain();
            gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 1.2);
            source.connect(highpass);
            highpass.connect(lowpass);
            lowpass.connect(gainNode);
            gainNode.connect(masterGain);
            source.start();
            activeAmbients.set(name, { source, gainNode });
        } catch (_) {
            // 环境音创建失败时保持静默
        }
    };

    const stopAmbientNode = (name) => {
        const node = activeAmbients.get(name);
        if (!node) return;
        activeAmbients.delete(name);
        if (!audioCtx) return;
        try {
            const now = audioCtx.currentTime;
            node.gainNode.gain.cancelScheduledValues(now);
            node.gainNode.gain.setValueAtTime(Math.max(0.0001, node.gainNode.gain.value), now);
            node.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
            node.source.stop(now + 0.9);
        } catch (_) {
            // 节点已停止时忽略
        }
    };

    const setAmbient = (name, on) => {
        if (on) {
            desiredAmbients.add(name);
            preloadSamples();
            startAmbientNode(name);
        } else {
            desiredAmbients.delete(name);
            stopAmbientNode(name);
        }
    };

    const onGesture = () => {
        const wasUnlocked = unlocked;
        const ctx = ensureContext();
        if (!ctx) return;
        unlocked = true;
        if (!wasUnlocked) {
            desiredAmbients.forEach((name) => startAmbientNode(name));
        }
    };

    ['pointerdown', 'keydown', 'touchstart', 'click'].forEach((type) => {
        window.addEventListener(type, onGesture, { passive: true, capture: true });
    });

    const play = (name, options = {}) => {
        if (!enabled) return;
        if (SAMPLE_CONFIG[name]) {
            const ctx = ensureContext();
            if (!ctx || ctx.state !== 'running') return;
            const nowMs = performance.now();
            const gap = MIN_GAP[name] || 25;
            if (lastPlayed[name] && nowMs - lastPlayed[name] < gap) return;
            lastPlayed[name] = nowMs;
            // 采样尚未解码完成时静默跳过，避免退回失真的合成音
            playSample(name, options);
            return;
        }
        const preset = PRESETS[name];
        if (!preset) return;
        const ctx = ensureContext();
        if (!ctx || ctx.state !== 'running') return;
        const nowMs = performance.now();
        const gap = MIN_GAP[name] || 30;
        if (lastPlayed[name] && nowMs - lastPlayed[name] < gap) return;
        lastPlayed[name] = nowMs;
        const delay = Math.max(0, Number(options.delay) || 0);
        try {
            preset(ctx, options, ctx.currentTime + delay);
        } catch (_) {
            // 单个音效失败不影响页面
        }
    };

    const updateButton = () => {
        if (!toggleButton) return;
        toggleButton.hidden = !toggleVisible;
        toggleButton.setAttribute('aria-label', enabled ? '关闭特效音效' : '开启特效音效');
        toggleButton.title = enabled ? '特效音效：开（点击静音）' : '特效音效：关（点击开启）';
        toggleButton.dataset.enabled = enabled ? '1' : '0';
        const waves = toggleButton.querySelector('.sound-wave');
        const mute = toggleButton.querySelector('.sound-mute');
        if (waves) waves.style.display = enabled ? '' : 'none';
        if (mute) mute.style.display = enabled ? 'none' : '';
        toggleButton.style.opacity = enabled ? '0.92' : '0.72';
    };

    const ensureButton = () => {
        if (toggleButton) return toggleButton;
        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'effect-sound-toggle';
        // 按钮跟随动态主题变量，深浅主题下都协调
        button.style.cssText = [
            'position:fixed',
            'left:16px',
            'bottom:16px',
            'z-index:10002',
            'width:38px',
            'height:38px',
            'padding:0',
            'border-radius:999px',
            'display:flex',
            'align-items:center',
            'justify-content:center',
            'cursor:pointer',
            'border:1px solid var(--color-border)',
            'background:color-mix(in srgb, var(--color-card-bg) 86%, transparent)',
            'color:var(--color-primary)',
            'box-shadow:0 8px 22px var(--color-card-shadow)',
            'backdrop-filter:blur(8px)',
            '-webkit-backdrop-filter:blur(8px)',
            'transition:opacity 0.2s ease, transform 0.15s ease',
        ].join(';');
        button.innerHTML = `
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 9h3.5L12 5v14l-4.5-4H4z" fill="currentColor" stroke="none"/>
                <path class="sound-wave" d="M15.5 8.5a5 5 0 0 1 0 7"/>
                <path class="sound-wave" d="M18.2 6a8.5 8.5 0 0 1 0 12"/>
                <path class="sound-mute" d="M16 9l5 6M21 9l-5 6"/>
            </svg>
        `;
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            toggle();
        });
        document.body.appendChild(button);
        toggleButton = button;
        updateButton();
        return button;
    };

    const setVisible = (visible) => {
        toggleVisible = Boolean(visible);
        if (toggleVisible) {
            ensureButton();
            preloadSamples();
        }
        updateButton();
    };

    const setEnabled = (next) => {
        enabled = Boolean(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
        } catch (_) {
            // 隐私模式下无法持久化时仅本次生效
        }
        if (enabled) {
            const ctx = ensureContext();
            if (ctx) {
                unlocked = true;
                desiredAmbients.forEach((name) => startAmbientNode(name));
            }
        } else {
            Array.from(activeAmbients.keys()).forEach((name) => stopAmbientNode(name));
            Array.from(activeSources.keys()).forEach((name) => stopSample(name));
        }
        updateButton();
    };

    const toggle = () => {
        setEnabled(!enabled);
        if (enabled) {
            play('tick', { freq: 1180 });
        }
    };

    return {
        play,
        stopSample,
        preload: preloadSamples,
        setAmbient,
        setEnabled,
        toggle,
        setVisible,
        isEnabled: () => enabled,
        isUnlocked: () => Boolean(unlocked && audioCtx && audioCtx.state === 'running'),
        getContextState: () => (audioCtx ? audioCtx.state : 'none'),
    };
})();
