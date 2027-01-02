const AVAILABLE_THEMES = ['light', 'dark', 'nature', 'ocean', 'sunset', 'sakura', 'galaxy', 'mint'];
// 游客主题偏好也写入本地 Cookie：服务端渲染时读取，刷新/跳页不再回退默认主题
const THEME_PREFERENCE_COOKIE = 'rewrz_theme';
const THEME_UI_META = {
  light: { name: '浅色', icon: 'fa-sun' },
  dark: { name: '深色', icon: 'fa-moon' },
  nature: { name: '自然', icon: 'fa-leaf' },
  ocean: { name: '海洋', icon: 'fa-water' },
  sunset: { name: '夕阳', icon: 'fa-cloud-sun' },
  sakura: { name: '樱花', icon: 'fa-heart' },
  galaxy: { name: '星空', icon: 'fa-star' },
  mint: { name: '薄荷', icon: 'fa-seedling' },
};
const DARK_MODE_THEMES = new Set(['dark', 'galaxy']);

// 与后端 build_theme_contrast_tokens 同口径：即时预览预设主题时同步算出对比度安全的按钮/文字色
function parseHexRgb(value) {
  const raw = String(value || '').trim().replace(/^#/, '');
  const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

function relLuminance(rgb) {
  const lin = rgb.map((ch) => {
    const c = ch / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function wcagContrast(a, b) {
  const ra = parseHexRgb(a), rb = parseHexRgb(b);
  if (!ra || !rb) return 1;
  const la = relLuminance(ra), lb = relLuminance(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mixHex(a, b, weightA) {
  const ra = parseHexRgb(a), rb = parseHexRgb(b);
  if (!ra || !rb) return a;
  const w = Math.max(0, Math.min(1, weightA));
  const hex = ra.map((ch, i) => {
    const v = Math.round(ch * w + rb[i] * (1 - w));
    return v.toString(16).padStart(2, '0');
  }).join('');
  return '#' + hex;
}

function deriveContrastTokens(variables) {
  const primary = variables['--color-primary'];
  const cardBg = variables['--color-card-bg'];
  const textColor = variables['--color-text'] || '#0f172a';
  if (!parseHexRgb(primary) || !parseHexRgb(cardBg)) return {};
  const onLight = '#ffffff', onDark = '#1a1626';
  let solid = primary, onSolid = onLight;
  if (wcagContrast(primary, onLight) >= 4.6) {
    solid = primary; onSolid = onLight;
  } else if (wcagContrast(primary, onDark) >= 4.6) {
    solid = primary; onSolid = onDark;
  } else {
    let darkCand = primary, darkStep = 99, lightCand = primary, lightStep = 99;
    for (let i = 1; i <= 40; i++) {
      const s = i * 0.025, c = mixHex('#000000', primary, s);
      if (wcagContrast(c, onLight) >= 4.7) { darkCand = c; darkStep = s; break; }
    }
    for (let i = 1; i <= 40; i++) {
      const s = i * 0.025, c = mixHex('#ffffff', primary, s);
      if (wcagContrast(c, onDark) >= 4.9) { lightCand = c; lightStep = s; break; }
    }
    if (darkStep <= lightStep + 0.12) { solid = darkCand; onSolid = onLight; }
    else { solid = lightCand; onSolid = onDark; }
  }
  let ink = primary;
  for (let i = 1; i <= 40; i++) {
    ink = mixHex(textColor, primary, i * 0.025);
    if (wcagContrast(ink, cardBg) >= 5.8) break;
  }
  return { '--color-primary-solid': solid, '--color-on-primary': onSolid, '--color-primary-ink': ink };
}

const THEME_VARIABLE_PRESETS = {
  light: {
    '--color-primary': '#6366f1',
    '--color-primary-hover': '#4f46e5',
    '--color-secondary': '#475569',
    '--color-background': '#ffffff',
    '--color-background-alt': '#f8fafc',
    '--color-text': '#0f172a',
    '--color-text-light': '#475569',
    '--color-text-muted': '#64748b',
    '--color-border': '#cbd5e1',
    '--color-border-light': '#e2e8f0',
    '--color-card-bg': '#ffffff',
    '--color-card-shadow': 'rgba(99, 102, 241, 0.1)',
    '--color-nav-bg': 'rgba(255, 255, 255, 0.85)',
    '--color-footer-bg': '#f8fafc',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  dark: {
    '--color-primary': '#818cf8',
    '--color-primary-hover': '#6366f1',
    '--color-secondary': '#cbd5e1',
    '--color-background': '#0f172a',
    '--color-background-alt': '#1e293b',
    '--color-text': '#f1f5f9',
    '--color-text-light': '#dbe4f0',
    '--color-text-muted': '#94a3b8',
    '--color-border': '#334155',
    '--color-border-light': '#475569',
    '--color-card-bg': '#1e293b',
    '--color-card-shadow': 'rgba(129, 140, 248, 0.15)',
    '--color-nav-bg': 'rgba(15, 23, 42, 0.85)',
    '--color-footer-bg': '#1e293b',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  nature: {
    '--color-primary': '#10b981',
    '--color-primary-hover': '#059669',
    '--color-secondary': '#166534',
    '--color-background': '#f0fdf4',
    '--color-background-alt': '#dcfce7',
    '--color-text': '#14532d',
    '--color-text-light': '#166534',
    '--color-text-muted': '#15803d',
    '--color-border': '#86efac',
    '--color-border-light': '#dcfce7',
    '--color-card-bg': '#ffffff',
    '--color-card-shadow': 'rgba(16, 185, 129, 0.1)',
    '--color-nav-bg': 'rgba(240, 253, 244, 0.9)',
    '--color-footer-bg': '#dcfce7',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  ocean: {
    '--color-primary': '#0ea5e9',
    '--color-primary-hover': '#0284c7',
    '--color-secondary': '#0f766e',
    '--color-background': '#f0f9ff',
    '--color-background-alt': '#e0f2fe',
    '--color-text': '#0c4a6e',
    '--color-text-light': '#075985',
    '--color-text-muted': '#0369a1',
    '--color-border': '#7dd3fc',
    '--color-border-light': '#e0f2fe',
    '--color-card-bg': '#ffffff',
    '--color-card-shadow': 'rgba(14, 165, 233, 0.1)',
    '--color-nav-bg': 'rgba(240, 249, 255, 0.9)',
    '--color-footer-bg': '#e0f2fe',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  sunset: {
    '--color-primary': '#ea8a12',
    '--color-primary-hover': '#c96a08',
    '--color-secondary': '#9a3412',
    '--color-background': '#fff7e6',
    '--color-background-alt': '#fde7bd',
    '--color-text': '#6f2f0f',
    '--color-text-light': '#92400e',
    '--color-text-muted': '#b45309',
    '--color-border': '#f2b26b',
    '--color-border-light': '#f7d7a4',
    '--color-card-bg': '#fffdf9',
    '--color-card-shadow': 'rgba(234, 138, 18, 0.14)',
    '--color-nav-bg': 'rgba(255, 247, 230, 0.92)',
    '--color-footer-bg': '#fde7bd',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  sakura: {
    '--color-primary': '#e34f96',
    '--color-primary-hover': '#c92d77',
    '--color-secondary': '#9d174d',
    '--color-background': '#fff4f8',
    '--color-background-alt': '#f9dde9',
    '--color-text': '#6d173b',
    '--color-text-light': '#84214c',
    '--color-text-muted': '#a63a68',
    '--color-border': '#ee9fc3',
    '--color-border-light': '#f6d6e5',
    '--color-card-bg': '#fffdfd',
    '--color-card-shadow': 'rgba(227, 79, 150, 0.14)',
    '--color-nav-bg': 'rgba(255, 244, 248, 0.93)',
    '--color-footer-bg': '#f9dde9',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
  galaxy: {
    '--color-primary': '#b26bff',
    '--color-primary-hover': '#9747f0',
    '--color-secondary': '#ddd6fe',
    '--color-background': '#0a0a18',
    '--color-background-alt': '#17162d',
    '--color-text': '#f6efff',
    '--color-text-light': '#ddd3fb',
    '--color-text-muted': '#bba9f7',
    '--color-border': '#6d55c6',
    '--color-border-light': '#2d2553',
    '--color-card-bg': '#18172c',
    '--color-card-shadow': 'rgba(178, 107, 255, 0.2)',
    '--color-nav-bg': 'rgba(10, 10, 24, 0.94)',
    '--color-footer-bg': '#17162d',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(14px)',
  },
  mint: {
    '--color-primary': '#12a594',
    '--color-primary-hover': '#0f8477',
    '--color-secondary': '#0f766e',
    '--color-background': '#effcf8',
    '--color-background-alt': '#d8f5ed',
    '--color-text': '#0f4f48',
    '--color-text-light': '#11635a',
    '--color-text-muted': '#14766d',
    '--color-border': '#67d9c9',
    '--color-border-light': '#c7efe6',
    '--color-card-bg': '#fbfffd',
    '--color-card-shadow': 'rgba(18, 165, 148, 0.13)',
    '--color-nav-bg': 'rgba(239, 252, 248, 0.93)',
    '--color-footer-bg': '#d8f5ed',
    '--font-family-base': "'Microsoft YaHei', 'PingFang SC', system-ui, -apple-system, 'Segoe UI', sans-serif",
    '--font-family-heading': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--font-family-decorative': "'SourceHanSansCN', 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif",
    '--backdrop-blur': 'blur(12px)',
  },
};

class SiteShellController {
  constructor() {
    this.root = document.documentElement;
    this.body = document.body;
    this.themeLink = document.getElementById('theme-variables-link');
    this.hljsThemeLink = document.getElementById('hljs-theme-link');
    this.theme = this.root.dataset.currentTheme || this.body?.dataset.currentTheme || 'light';
    this.themeIsDark = this.root.dataset.themeIsDark === 'true';
    this.effectBodyClass = this.body?.dataset.effectBodyClass || '';
    this.activeEffects = this.parseBodyEffects();
    this.themeCsrfToken = this.body?.dataset.themeCsrfToken || '';
    this.canPersistTheme = this.body?.dataset.themePersistAllowed === 'true';
    this.backgroundType = this.body?.dataset.backgroundType || 'none';
    this.backgroundUrl = this.body?.dataset.backgroundUrl || '';
    this.backgroundEffects = this.parseBackgroundEffects();
    this.pageBackgroundUrl = this.body?.dataset.pageBackgroundUrl || '';
    this.homepageMode = this.body?.dataset.homepageMode || 'default';
    this.isReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.themeToastTimer = null;
    this.themeSyncInFlight = null;
    this.themeSyncPending = null;
    this.themeSyncTimer = null;
    this.isPageUnloading = false;
  }

  parseBackgroundEffects() {
    try {
      const effects = JSON.parse(this.body?.dataset.backgroundEffects || '[]');
      return Array.isArray(effects) ? effects : [];
    } catch (_) {
      return [];
    }
  }

  init() {
    // 首屏以服务端渲染的 variables.css 为准：
    // 不用 JS 预设覆盖（避免打掉后台自定义主题色），也不重复重拉样式表
    this.applyTheme(this.theme, {
      persist: false,
      sync: false,
      announce: false,
      applyVariables: false,
      reloadCss: false,
    });
    // variables.css 加载失败时，用本地预设兜底，避免页面裸奔
    this.themeLink?.addEventListener('error', () => this.applyThemeVariables(this.theme));
    this.applyEffectBodyClass(this.effectBodyClass);
    this.applyEffects(this.activeEffects);
    this.applyBackground();
    this.applyHomepageMode();
    this.bindThemeToggle();
    this.bindMobileMenu();
    this.bindBackToTop();
    this.bindVisibilitySync();
    this.bindProfileMotion();
    this.bindHtmxFeedback();
    this.setupHighlighting();
    window.themeManager = {
      getCurrentTheme: () => this.theme,
      setTheme: (theme) => this.applyTheme(theme, { persist: true, sync: true, announce: false }),
      setEffectBodyClass: (effectBodyClass) => this.applyEffectBodyClass(effectBodyClass || ''),
      toggleTheme: () => this.toggleTheme(),
      syncFromServer: () => this.syncThemeFromServer(true),
    };
  }

  normalizeTheme(theme) {
    const normalized = String(theme || '').trim();
    if (!normalized) {
      return 'light';
    }
    // 自定义主题不在内置列表里也必须保留原名，否则服务端下发的自定义主题
    // 会被强制回退成 light，导致换设备同步后主题看起来“丢失”。
    return normalized;
  }

  parseBodyEffects() {
    try {
      const raw = this.body?.dataset.activeEffects || '[]';
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  getThemeMeta(theme) {
    return THEME_UI_META[theme] || { name: theme || '浅色', icon: 'fa-palette' };
  }

  hexToRgb(hex) {
    const normalized = String(hex || '').trim().replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
      return '99, 102, 241';
    }
    const value = parseInt(normalized, 16);
    const red = (value >> 16) & 255;
    const green = (value >> 8) & 255;
    const blue = value & 255;
    return `${red}, ${green}, ${blue}`;
  }

  buildDerivedThemeVariables(theme) {
    const preset = THEME_VARIABLE_PRESETS[theme];
    if (!preset) {
      return {};
    }
    const primary = preset['--color-primary'] || '#6366f1';
    const primaryHover = preset['--color-primary-hover'] || primary;
    const background = preset['--color-background'] || '#ffffff';
    const backgroundAlt = preset['--color-background-alt'] || background;
    const cardBg = preset['--color-card-bg'] || '#ffffff';
    const text = preset['--color-text'] || '#0f172a';
    const textLight = preset['--color-text-light'] || text;
    const border = preset['--color-border'] || '#cbd5e1';
    const borderLight = preset['--color-border-light'] || border;
    const primaryRgb = this.hexToRgb(primary);

    return {
      '--color-primary-light': `color-mix(in srgb, ${primary} 72%, white)`,
      '--color-primary-dark': `color-mix(in srgb, ${primaryHover} 82%, black)`,
      '--color-accent': `color-mix(in srgb, ${primary} 52%, #f59e0b)`,
      '--color-accent-light': `color-mix(in srgb, ${primary} 32%, white 68%)`,
      '--color-accent-dark': `color-mix(in srgb, ${primaryHover} 56%, black 44%)`,
      '--color-surface': `color-mix(in srgb, ${cardBg} 82%, transparent)`,
      '--color-surface-elevated': `color-mix(in srgb, ${cardBg} 94%, transparent)`,
      '--color-surface-secondary': `color-mix(in srgb, ${backgroundAlt} 74%, ${cardBg} 26%)`,
      '--color-surface-tertiary': `color-mix(in srgb, ${primary} 10%, ${cardBg} 90%)`,
      '--color-text-primary': text,
      '--color-text-secondary': textLight,
      '--color-text-tertiary': preset['--color-text-muted'] || textLight,
      '--color-text-inverse': '#ffffff',
      '--color-border-secondary': `color-mix(in srgb, ${border} 86%, ${borderLight} 14%)`,
      '--gradient-primary': `linear-gradient(135deg, ${primary}, color-mix(in srgb, ${primary} 56%, ${preset['--color-secondary'] || primaryHover}))`,
      '--gradient-text': `linear-gradient(135deg, ${text}, color-mix(in srgb, ${primary} 34%, ${text} 66%))`,
      '--color-primary-rgb': primaryRgb,
      '--color-primary-alpha-20': `rgba(${primaryRgb}, 0.2)`,
      '--color-primary-alpha-40': `rgba(${primaryRgb}, 0.4)`,
      '--font-family-primary': preset['--font-family-base'],
      '--font-family-mono': 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace',
      '--spacing-1': '0.25rem',
      '--spacing-2': '0.5rem',
      '--spacing-3': '0.75rem',
      '--spacing-4': '1rem',
      '--spacing-6': '1.5rem',
      '--spacing-8': '2rem',
      '--spacing-20': '5rem',
      '--radius-sm': '0.5rem',
      '--radius-md': '0.75rem',
      '--radius-lg': '1rem',
      '--radius-full': '9999px',
      '--shadow-sm': '0 6px 18px -12px rgba(15, 23, 42, 0.22)',
      '--shadow-md': '0 12px 28px -16px rgba(15, 23, 42, 0.26)',
      '--shadow-lg': '0 18px 40px -20px rgba(15, 23, 42, 0.34)',
      '--z-index-fixed': '60',
      '--font-size-sm': '0.875rem',
      '--font-size-base': '1rem',
      '--font-size-lg': '1.125rem',
      '--font-size-xl': '1.25rem',
      '--font-size-2xl': '1.5rem',
      '--font-size-3xl': '1.875rem',
      '--line-height-relaxed': '1.9',
      '--easing-smooth': 'cubic-bezier(0.4, 0, 0.2, 1)',
      '--duration-fast': '150ms',
      '--duration-normal': '300ms',
    };
  }

  getThemeVariables(theme) {
    const preset = THEME_VARIABLE_PRESETS[theme] || THEME_VARIABLE_PRESETS.light;
    return {
      ...preset,
      ...this.buildDerivedThemeVariables(theme),
    };
  }

  applyThemeVariables(theme) {
    // 自定义主题没有本地预设；它的变量由服务端 variables.css 提供，
    // 不能用 light 预设兜底，否则会把自定义配色覆盖掉。
    if (!THEME_VARIABLE_PRESETS[theme]) {
      return;
    }
    const variables = Object.assign({}, this.getThemeVariables(theme), deriveContrastTokens(this.getThemeVariables(theme)));
    Object.entries(variables).forEach(([name, value]) => {
      this.root.style.setProperty(name, value);
    });
  }

  refreshThemeStylesheet() {
    // 首屏主题变量已由服务端内联；只有切换主题时才按需创建/更新这个样式表链接，
    // 避免首屏多一个 no-cache 的阻塞请求
    if (!this.themeLink) {
      this.themeLink = document.createElement('link');
      this.themeLink.id = 'theme-variables-link';
      this.themeLink.rel = 'stylesheet';
      document.head.appendChild(this.themeLink);
    }
    this.themeLink.href = `/api/v1/theme/variables.css?theme=${encodeURIComponent(this.theme)}&v=${Date.now()}`;
  }

  isDarkTheme(theme) {
    const preset = THEME_VARIABLE_PRESETS[theme];
    if (preset) {
      const bg = String(preset['--color-background'] || '').replace('#', '');
      if (/^[0-9a-fA-F]{6}$/.test(bg)) {
        const red = parseInt(bg.slice(0, 2), 16);
        const green = parseInt(bg.slice(2, 4), 16);
        const blue = parseInt(bg.slice(4, 6), 16);
        return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255 < 0.45;
      }
    }
    return Boolean(this.themeIsDark);
  }

  refreshHighlightTheme(theme = this.theme) {
    if (!this.hljsThemeLink) {
      return;
    }
    const nextHref = this.isDarkTheme(theme)
      ? this.hljsThemeLink.dataset.themeDark
      : this.hljsThemeLink.dataset.themeLight;
    if (nextHref) {
      this.hljsThemeLink.href = nextHref;
    }
  }

  getNextTheme(theme) {
    const currentIndex = AVAILABLE_THEMES.indexOf(this.normalizeTheme(theme));
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % AVAILABLE_THEMES.length : 0;
    return AVAILABLE_THEMES[nextIndex];
  }

  updateThemeToggleUI(theme) {
    const currentMeta = this.getThemeMeta(theme);
    const nextTheme = this.getNextTheme(theme);
    const nextMeta = this.getThemeMeta(nextTheme);

    const desktopToggle = document.getElementById('desktop-theme-toggle');
    const desktopIcon = document.getElementById('desktop-theme-icon');
    if (desktopToggle && desktopIcon) {
      desktopIcon.className = `fas ${currentMeta.icon}`;
      desktopToggle.title = `当前：${currentMeta.name}主题，点击切换到${nextMeta.name}主题`;
      desktopToggle.setAttribute('aria-label', `当前${currentMeta.name}主题，点击切换到${nextMeta.name}主题`);
    }

    const mobileToggle = document.getElementById('mobile-theme-toggle');
    const mobileIcon = document.getElementById('mobile-theme-icon');
    const mobileLabel = document.getElementById('mobile-theme-label');
    if (mobileToggle && mobileIcon && mobileLabel) {
      mobileIcon.className = `fas ${currentMeta.icon}`;
      mobileLabel.textContent = `当前：${currentMeta.name}主题，切换到${nextMeta.name}主题`;
      mobileToggle.setAttribute('aria-label', `当前${currentMeta.name}主题，点击切换到${nextMeta.name}主题`);
    }
  }

  applyTheme(theme, options = {}) {
    const previousTheme = this.theme;
    const normalizedTheme = this.normalizeTheme(theme);
    this.theme = normalizedTheme;
    this.root.dataset.currentTheme = normalizedTheme;
    this.root.dataset.glassIntensity = this.body?.dataset.glassIntensity || this.root.dataset.glassIntensity || 'medium';
    if (this.body) {
      this.body.dataset.currentTheme = normalizedTheme;
      this.body.dataset.activeTheme = normalizedTheme;
    }

    // 自定义主题名同样作为 class 使用，切换时必须把上一个主题 class 一并移除，
    // 否则内置主题与自定义主题的样式会叠加。
    if (previousTheme && previousTheme !== normalizedTheme) {
      this.root.classList.remove(previousTheme);
      this.body?.classList.remove(previousTheme);
    }
    const isDark = this.isDarkTheme(normalizedTheme);
    this.themeIsDark = isDark;
    this.root.dataset.themeIsDark = isDark ? 'true' : 'false';
    this.root.classList.remove(...AVAILABLE_THEMES);
    this.root.classList.add(normalizedTheme);
    this.root.classList.toggle('dark', isDark);
    if (this.body) {
      this.body.classList.remove(...AVAILABLE_THEMES);
      this.body.classList.add(normalizedTheme);
      this.body.classList.toggle('dark', isDark);
    }

    if (options.applyVariables !== false) {
      this.applyThemeVariables(normalizedTheme);
    }
    if (options.reloadCss !== false) {
      this.refreshThemeStylesheet();
    }
    this.refreshHighlightTheme(normalizedTheme);
    this.updateThemeToggleUI(normalizedTheme);

    if (options.persist) {
      this.persistThemeToBrowser(normalizedTheme);
    }
    if (options.sync) {
      this.persistThemeToBackend(normalizedTheme);
    }

    if (options.announce) {
      this.showThemeToast(`已切换到${this.getThemeMeta(normalizedTheme).name}主题`);
    }

    window.dispatchEvent(new CustomEvent('themeChanged', {
      detail: { theme: normalizedTheme, source: options.source || 'site-shell' },
    }));
  }

  toggleTheme() {
    const nextTheme = this.getNextTheme(this.theme);
    this.applyTheme(nextTheme, { persist: true, sync: true, announce: true });
  }

  persistThemeToBrowser(theme) {
    // 游客没有服务端账号偏好，必须依赖本地 Cookie；已登录用户同样保留一份，
    // 退出登录后仍能延续上次选择。
    document.cookie = `${THEME_PREFERENCE_COOKIE}=${encodeURIComponent(theme)}; path=/; max-age=31536000; SameSite=Lax`;
  }

  async persistThemeToBackend(theme) {
    if (!this.canPersistTheme || !this.themeCsrfToken) {
      return;
    }
    // 连续点击切换时，后一次选择必须覆盖前一次：这里只记录“最新目标主题”，
    // 由同一个在途队列串行写回，避免快速切换只有第一次真正落库。
    this.themeSyncPending = theme;
    if (this.themeSyncInFlight) {
      return this.themeSyncInFlight;
    }

    this.themeSyncInFlight = (async () => {
      let lastSavedTheme = null;
      try {
        while (this.themeSyncPending) {
          const targetTheme = this.themeSyncPending;
          this.themeSyncPending = null;
          const saved = await this.sendThemeUpdate(targetTheme);
          if (!saved) {
            break;
          }
          lastSavedTheme = targetTheme;
        }
      } finally {
        this.themeSyncPending = null;
        this.themeSyncInFlight = null;
      }
      return lastSavedTheme;
    })();

    return this.themeSyncInFlight;
  }

  async sendThemeUpdate(theme) {
    const formData = new FormData();
    formData.append('theme', theme);
    formData.append('csrf_token', this.themeCsrfToken);

    try {
      const response = await fetch('/api/v1/theme/update', {
        method: 'POST',
        body: formData,
        credentials: 'include',
        // 切完主题立刻跳页时，浏览器会中止普通请求；keepalive 让写回请求继续完成。
        keepalive: true,
      });
      if (response.status === 401 || response.status === 403) {
        this.canPersistTheme = false;
        return false;
      }
      return Boolean(response.ok);
    } catch (_) {
      return false;
    }
  }

  applyEffectBodyClass(className) {
    if (!this.body) return;
    Array.from(this.body.classList)
      .filter((value) => value.startsWith('atmosphere-'))
      .forEach((value) => this.body.classList.remove(value));
    if (className) {
      this.body.classList.add(className);
      this.body.dataset.effectBodyClass = className;
    } else {
      this.body.dataset.effectBodyClass = '';
    }
  }

  async applyEffects(effects) {
    this.activeEffects = Array.isArray(effects) ? effects : [];
    if (this.body) {
      this.body.dataset.activeEffects = JSON.stringify(this.activeEffects);
    }
    if (!window.effectManager) {
      return;
    }
    window.effectManager.stopAll();
    for (const effectName of this.activeEffects) {
      await window.effectManager.startEffect(effectName);
    }
  }

  applyBackground() {
    if (!this.body || !window.themeBackground) return;
    const background = window.themeBackground;

    // 文章/页面封面优先于站点背景，且由 CSS 的 --page-bg-image 铺底
    if (this.pageBackgroundUrl) {
      background.clear(this.body);
      this.body.classList.add('bg-page-cover');
      this.body.style.setProperty('--page-bg-image', background.backgroundImageFor('custom', this.pageBackgroundUrl));
      this.body.style.backgroundSize = 'cover';
      this.body.style.backgroundPosition = 'center';
      this.body.style.backgroundRepeat = 'no-repeat';
      this.body.style.backgroundAttachment = 'fixed';
    } else {
      background.apply(this.body, {
        type: this.backgroundType,
        custom_url: this.backgroundUrl,
      });
      background.applyEffects(document.getElementById('site-bg-fx'), this.backgroundEffects);
    }
  }

  applyHomepageMode() {
    if (!this.body) return;
    const modeClassMap = {
      default: 'homepage-default',
      fullscreen_gallery: 'homepage-fullscreen-gallery',
      fullscreen_video: 'homepage-fullscreen-video',
    };
    Object.values(modeClassMap).forEach((className) => this.body.classList.remove(className));
    this.body.classList.remove('homepage-gallery', 'homepage-video');
    this.body.classList.add(modeClassMap[this.homepageMode] || `homepage-${String(this.homepageMode).replace(/_/g, '-')}`);
  }

  showThemeToast(message) {
    if (!this.body) return;
    let toast = document.querySelector('.theme-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'theme-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      this.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(this.themeToastTimer);
    this.themeToastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 1800);
  }

  bindThemeToggle() {
    document.getElementById('desktop-theme-toggle')?.addEventListener('click', () => this.toggleTheme());
    document.getElementById('mobile-theme-toggle')?.addEventListener('click', () => this.toggleTheme());
  }

  bindMobileMenu() {
    const mobileMenuToggle = document.getElementById('mobile-menu-toggle');
    const mobileNavMenu = document.getElementById('mobile-nav-menu');
    const menuIcon = document.getElementById('menu-icon');
    const mobilePagesToggle = document.getElementById('mobile-pages-toggle');
    const mobilePagesMenu = document.getElementById('mobile-pages-menu');
    const mobilePagesIcon = document.getElementById('mobile-pages-icon');

    const closeMobileMenu = () => {
      if (!mobileNavMenu || !menuIcon || mobileNavMenu.classList.contains('hidden')) return;
      mobileNavMenu.classList.add('hidden');
      menuIcon.classList.add('fa-bars');
      menuIcon.classList.remove('fa-times');
      mobileMenuToggle?.setAttribute('aria-expanded', 'false');
    };

    mobileMenuToggle?.addEventListener('click', () => {
      if (!mobileNavMenu || !menuIcon) return;
      const isOpen = !mobileNavMenu.classList.contains('hidden');
      mobileNavMenu.classList.toggle('hidden', isOpen);
      menuIcon.classList.toggle('fa-bars', isOpen);
      menuIcon.classList.toggle('fa-times', !isOpen);
      mobileMenuToggle.setAttribute('aria-expanded', String(!isOpen));
    });

    mobileNavMenu?.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMobileMenu);
    });

    // 支持 ESC 与点击菜单外部收起移动端导航
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMobileMenu();
    });
    document.addEventListener('click', (event) => {
      if (!mobileNavMenu || mobileNavMenu.classList.contains('hidden')) return;
      if (mobileNavMenu.contains(event.target) || mobileMenuToggle?.contains(event.target)) return;
      closeMobileMenu();
    });

    mobilePagesToggle?.addEventListener('click', (event) => {
      event.preventDefault();
      if (!mobilePagesMenu || !mobilePagesIcon) return;
      const isOpen = !mobilePagesMenu.classList.contains('hidden');
      mobilePagesMenu.classList.toggle('hidden', isOpen);
      mobilePagesIcon.classList.toggle('fa-chevron-down', isOpen);
      mobilePagesIcon.classList.toggle('fa-chevron-up', !isOpen);
      mobilePagesToggle.setAttribute('aria-expanded', String(!isOpen));
    });
  }

  bindHtmxFeedback() {
    if (!this.body || this.body.dataset.htmxFeedbackBound === '1') return;
    this.body.dataset.htmxFeedbackBound = '1';

    const resolveRequestElement = (detail) => {
      const elt = detail && detail.elt ? detail.elt : null;
      if (!elt || !elt.closest) return elt;
      return elt.closest('[hx-get], [hx-post], [hx-put], [hx-delete], [hx-patch]') || elt;
    };

    const setPending = (detail, pending) => {
      const elt = resolveRequestElement(detail);
      if (!elt || !elt.classList) return;
      elt.classList.toggle('is-htmx-pending', pending);
      if (pending) {
        elt.setAttribute('aria-busy', 'true');
      } else {
        elt.removeAttribute('aria-busy');
      }
      // 仅禁用按钮类元素，避免禁用表单输入控件导致序列化丢字段
      if (elt.tagName === 'BUTTON') {
        elt.disabled = pending;
      }
    };

    const markInfiniteLoaderFailed = (detail) => {
      const elt = resolveRequestElement(detail);
      const candidates = [elt, detail && detail.target];
      const loader = candidates.find((node) => node && node.matches && node.matches('[data-infinite-loader]'));
      if (!loader) return;
      const retryUrl = loader.getAttribute('hx-get');
      if (!retryUrl) return;
      // 用一个全新的节点替换旧 loader，确保 htmx 会重新解析 click 触发条件
      const retryNode = loader.cloneNode(false);
      retryNode.removeAttribute('hx-trigger');
      retryNode.setAttribute('hx-trigger', 'click');
      retryNode.setAttribute('role', 'button');
      retryNode.setAttribute('tabindex', '0');
      retryNode.setAttribute('aria-label', '加载失败，点击重试');
      retryNode.classList.add('is-htmx-error');
      retryNode.innerHTML = '<div class="flex justify-center"><div class="inline-flex items-center rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-600 shadow-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"><i class="fas fa-rotate-right mr-2"></i>加载失败，点击重试</div></div>';
      loader.replaceWith(retryNode);
      if (window.htmx && typeof window.htmx.process === 'function') {
        window.htmx.process(retryNode);
      }
    };

    document.body.addEventListener('htmx:beforeRequest', (event) => setPending(event.detail, true));
    document.body.addEventListener('htmx:afterRequest', (event) => setPending(event.detail, false));
    document.body.addEventListener('htmx:responseError', (event) => {
      setPending(event.detail, false);
      markInfiniteLoaderFailed(event.detail);
    });
    document.body.addEventListener('htmx:sendError', (event) => {
      setPending(event.detail, false);
      markInfiniteLoaderFailed(event.detail);
    });
  }

  bindBackToTop() {
    const button = document.getElementById('back-to-top');
    if (!button) return;
    const onScroll = () => {
      button.classList.toggle('visible', window.scrollY > 360);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    button.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: this.isReducedMotion ? 'auto' : 'smooth' });
    });
  }

  bindVisibilitySync() {
    // 页面卸载或进入后台后，浏览器会中止在途请求并在控制台留下 ERR_ABORTED。
    // 这里统一延迟触发：只有在页面保持可见时才真正发起同步，卸载时直接丢弃。
    window.addEventListener('pagehide', () => {
      this.isPageUnloading = true;
      this.cancelThemeSyncTimer();
    });
    window.addEventListener('pageshow', () => {
      this.isPageUnloading = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.cancelThemeSyncTimer();
        return;
      }
      this.scheduleThemeSync();
    });
    window.addEventListener('focus', () => this.scheduleThemeSync());
  }

  cancelThemeSyncTimer() {
    if (!this.themeSyncTimer) {
      return;
    }
    clearTimeout(this.themeSyncTimer);
    this.themeSyncTimer = null;
  }

  scheduleThemeSync() {
    // 页面不可见、正在卸载或处于预渲染阶段时不发起请求，避免被浏览器中止
    if (this.isPageUnloading || document.hidden || document.visibilityState !== 'visible' || document.prerendering) {
      return;
    }
    this.cancelThemeSyncTimer();
    this.themeSyncTimer = setTimeout(() => {
      this.themeSyncTimer = null;
      if (this.isPageUnloading || document.visibilityState !== 'visible') {
        return;
      }
      this.syncThemeFromServer(false);
    }, 300);
  }

  async syncThemeFromServer(forceCssReload) {
    // 本地刚切换的主题还在写回服务端时，服务端返回的仍是旧偏好；
    // 此时拉取会把手动选择覆盖回去，必须等写回完成后再同步。
    if (this.themeSyncInFlight || this.themeSyncPending) {
      return;
    }
    try {
      const response = await fetch('/api/v1/theme/sync', {
        credentials: 'include',
        cache: 'no-store',
        // 页面跳转或刷新会中止在途请求，浏览器会在控制台留下 ERR_ABORTED；
        // keepalive 让请求在页面卸载后仍可完成，消除这类无意义报错。
        keepalive: true,
      });
      if (!response.ok) return;
      const payload = await response.json();

      if (typeof payload.is_dark === 'boolean') {
        this.themeIsDark = payload.is_dark;
      }
      if (payload.theme && payload.theme !== this.theme) {
        // 主题变量由服务端 variables.css 提供，这里不覆盖本地预设，
        // 否则自定义主题会被内置预设的配色打掉。
        this.applyTheme(payload.theme, {
          persist: true,
          sync: false,
          announce: false,
          source: 'theme-sync',
          applyVariables: false,
        });
      }
      const nextEffectBodyClass = Array.isArray(payload.resolved_effects?.body_classes) && payload.resolved_effects.body_classes.length > 0
        ? payload.resolved_effects.body_classes[0]
        : '';
      this.applyEffectBodyClass(nextEffectBodyClass);
      // 特效配置未变化时不重启画布，避免每次回到标签页都重建特效与监听器
      // 排序后比较：服务端返回顺序不同不应触发无谓重建
      const nextEffects = Array.isArray(payload.resolved_effects?.effects)
        ? [...payload.resolved_effects.effects].sort()
        : [];
      const currentEffects = [...this.activeEffects].sort();
      if (JSON.stringify(nextEffects) !== JSON.stringify(currentEffects)) {
        await this.applyEffects(payload.resolved_effects?.effects || []);
      }
      this.backgroundType = payload.background?.type || 'none';
      this.backgroundUrl = payload.background?.custom_url || '';
      this.backgroundEffects = Array.isArray(payload.background?.effects) ? payload.background.effects : [];
      this.pageBackgroundUrl = this.body?.dataset.pageBackgroundUrl || this.pageBackgroundUrl || '';
      this.homepageMode = payload.homepage_mode || this.homepageMode;
      this.applyBackground();
      this.applyHomepageMode();
      if (this.body) {
        this.body.dataset.glassIntensity = payload.glass_intensity || this.body.dataset.glassIntensity || 'medium';
      }
      if (forceCssReload && this.themeLink) {
        this.refreshThemeStylesheet();
      }
    } catch (_) {
      // ignore sync failures
    }
  }

  bindProfileMotion(root = document) {
    if (this.isReducedMotion) {
      return;
    }

    const scope = root && root.querySelectorAll ? root : document;
    const cards = scope.querySelectorAll('[data-profile-motion]');
    cards.forEach((card) => {
      if (card.dataset.motionBound === 'true') {
        return;
      }

      let rafId = null;

      const resetMotion = () => {
        card.style.setProperty('--motion-shift-x', '0px');
        card.style.setProperty('--motion-shift-y', '0px');
      };

      const updateMotion = (event) => {
        if (rafId) {
          cancelAnimationFrame(rafId);
        }
        rafId = requestAnimationFrame(() => {
          const rect = card.getBoundingClientRect();
          const offsetX = event.clientX - rect.left;
          const offsetY = event.clientY - rect.top;
          const xRatio = rect.width ? (offsetX / rect.width - 0.5) : 0;
          const yRatio = rect.height ? (offsetY / rect.height - 0.5) : 0;
          const shiftX = Math.max(-10, Math.min(10, xRatio * 12));
          const shiftY = Math.max(-8, Math.min(8, yRatio * 10));
          card.style.setProperty('--motion-shift-x', `${shiftX}px`);
          card.style.setProperty('--motion-shift-y', `${shiftY}px`);
        });
      };

      card.addEventListener('pointermove', updateMotion, { passive: true });
      card.addEventListener('pointerleave', () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        resetMotion();
      });

      resetMotion();
      card.dataset.motionBound = 'true';
    });
  }

  setupHighlighting() {
    const highlight = (root = document) => {
      if (!window.hljs) return;
      const scope = root && root.querySelectorAll ? root : document;
      scope.querySelectorAll('pre code').forEach((block) => {
        if (!block || block.dataset.hljsApplied === 'true') return;
        try {
          window.hljs.highlightElement(block);
          block.dataset.hljsApplied = 'true';
          block.closest('pre')?.classList.add('hljs-ready');
        } catch (_) {
          block.classList.add('hljs');
          block.dataset.hljsApplied = 'true';
          block.closest('pre')?.classList.add('hljs-ready');
        }
      });
    };

    window.safeHighlightCodeBlocks = highlight;
    highlight(document);
    document.body?.addEventListener('htmx:afterSwap', (event) => {
      const swapTarget = event?.detail?.target || document;
      highlight(swapTarget);
      this.bindProfileMotion(swapTarget);
    });
  }
}

function bootstrapSiteShell() {
  if (window.siteShellController) {
    return window.siteShellController;
  }
  const controller = new SiteShellController();
  controller.init();
  window.siteShellController = controller;
  return controller;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapSiteShell, { once: true });
} else {
  bootstrapSiteShell();
}
