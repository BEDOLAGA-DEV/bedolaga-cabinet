/*
 * Стартовая заставка berlinconnection.
 *
 * Встраивается в index.html инлайном (vite-plugins/introInline.ts) и работает до
 * бандла: первый кадр рисуется сразу, пока грузится React. В Telegram штатный
 * экран загрузки настроен в @BotFather как «точка на #06070c»; цвет иконки Telegram
 * выбирает сам (еле заметный серый, #121318). Заставка начинается с такой
 * точки и за полсекунды «зажигают» её оранжевой; сразу после первого кадра уходит
 * web_app_ready, так что экран Telegram незаметно перетекает в заставку.
 *
 * Анимация занимает около 2,8 с.
 * Перед раскрытием сайта заставка ждёт, пока приложение отрисуется (нет
 * [data-page-loader]); до монтирования React заставка держит на экране
 * слово berlinconnection. В конце точка садится в активный пункт навигации
 * ([data-intro-nav][aria-current="page"]: нижняя панель на телефоне, верхняя на
 * десктопе), а где навигации нет (вход) — в [data-intro-home], например логотип.
 * Ни того ни другого — точка просто садится и гаснет. В любом исходе заставка
 * удаляет себя со страницы целиком.
 *
 * Каждый кадр — чистая функция времени seek(t); пружины в замкнутой форме.
 * Состояние есть только у управляющего цикла: накопленное время с паузой на
 * ожидание приложения, пропуск, вибрация на пересечении отметок.
 *
 * Отладка: ?intro=short — показать принудительно;
 * ?intro=short:t:1.2 — замереть на кадре (window.__introSeek(t) двигает кадр).
 */
(() => {
  const root = document.documentElement;
  const q = location.search;
  const hash = location.hash;
  const debug = /[?&]intro=short(?::t:([\d.]+))?(?:&|$)/.exec(q);
  const inTg = !!window.TelegramWebviewProxy || /tgWebApp/.test(hash) || /tgWebApp/.test(q);

  // Страницы возврата (оплата, вход, подтверждения) и юр. тексты — без заставки:
  // человек пришёл не «открыть приложение», а закончить действие.
  const SKIP_PATH =
    /^\/(auth|tg|connect|add|verify-email|reset-password|merge|buy|coupon|auto-login|offer|privacy|recurrent-payments)(\/|$)|\/result(\/|$)/;

  function store(kind) {
    try {
      return window[kind] || null;
    } catch (_e) {
      return null;
    }
  }
  const ls = store('localStorage');
  const ss = store('sessionStorage');

  if (!debug) {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (_e) {}
    // Ссылка со startapp («Продлить», тикеты) ведёт на конкретный экран — не задерживаем.
    if (/tgWebAppStartParam=/.test(hash + q) || /[?&]startapp=/.test(q)) return;
    if (SKIP_PATH.test(location.pathname)) return;
    // В браузере — раз за сессию вкладки: обновление страницы не показывает её снова.
    if (!inTg) {
      if (ss?.getItem('bc-intro-session')) return;
      try {
        ss.setItem('bc-intro-session', '1');
      } catch (_e) {}
    }
  }

  const frozenAt = debug?.[1] ? parseFloat(debug[1]) : null;

  /* ── язык: выбор в кабинете → язык Telegram → браузер ── */
  let lang = '';
  try {
    lang = ls?.getItem('cabinet_language') || '';
  } catch (_e) {}
  if (!lang) {
    const lc = /"language_code"\s*:\s*"([a-zA-Z-]+)"/.exec(safeDecode(hash));
    lang = lc ? lc[1] : navigator.language || 'ru';
  }
  const RU = /^(ru|uk|be|kk)/i.test(lang);
  const skipLabel = RU ? 'Пропустить' : 'Skip';

  function safeDecode(s) {
    try {
      return decodeURIComponent(s);
    } catch (_e) {
      return s;
    }
  }

  /* ── Telegram: события напрямую, SDK ещё не загружен ── */
  function tgPost(type, data) {
    const payload = data || {};
    try {
      if (window.TelegramWebviewProxy) {
        window.TelegramWebviewProxy.postEvent(type, JSON.stringify(payload));
      } else if (window.external && 'notify' in window.external) {
        window.external.notify(JSON.stringify({ eventType: type, eventData: payload }));
      } else if (window.parent !== window) {
        window.parent.postMessage(JSON.stringify({ eventType: type, eventData: payload }), '*');
      }
    } catch (_e) {}
  }
  function haptic(kind) {
    if (inTg) {
      if (kind === 'success')
        tgPost('web_app_trigger_haptic_feedback', {
          type: 'notification',
          notification_type: 'success',
        });
      else
        tgPost('web_app_trigger_haptic_feedback', {
          type: 'impact',
          impact_style: 'light',
        });
      return;
    }
    // В браузере вибрация есть только на Android и только после касания страницы;
    // без касания Chrome блокирует вызов и пишет ошибку в консоль — не зовём зря.
    try {
      if (navigator.vibrate && navigator.userActivation?.hasBeenActive)
        navigator.vibrate(kind === 'success' ? [12, 60, 18] : 10);
    } catch (_e) {}
  }

  /* ── разметка поверх страницы ── */
  const BG = '#06070c';
  const SPLASH_DOT = '#121318'; // так Telegram рисует иконку экрана загрузки на фоне #06070c
  const OR = '#FF8A00';
  const TX = '#F4F5FA';
  const FONT = '"Space Grotesk","Manrope",sans-serif';

  const cv = document.createElement('canvas');
  const ctx = cv.getContext?.('2d');
  if (!ctx) return; // нет canvas — приложение откроется как обычно

  const style = document.createElement('style');
  style.textContent =
    'html.bc-intro{overflow:hidden}' +
    '#bc-intro{position:fixed;inset:0;z-index:2147483000;background:' +
    BG +
    ';touch-action:none;cursor:pointer}' +
    '#bc-intro canvas{display:block}' +
    '#bc-intro-skip{position:fixed;z-index:2147483001;right:max(16px,env(safe-area-inset-right,0px));' +
    'bottom:calc(max(16px,env(safe-area-inset-bottom,0px)) + var(--tg-content-safe-area-inset-bottom,0px));' +
    'font:600 13px/1 Manrope,system-ui,sans-serif;color:#A4AAC0;background:rgba(255,255,255,.06);' +
    'border:1px solid rgba(255,255,255,.1);border-radius:999px;padding:10px 16px;cursor:pointer;' +
    '-webkit-tap-highlight-color:transparent}';
  document.head.appendChild(style);

  // Space Grotesk только для глифов заставки (text=…): несколько килобайт вместо всего начертания.
  const gf = document.createElement('link');
  gf.rel = 'stylesheet';
  gf.href =
    'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&display=swap&text=' +
    encodeURIComponent('berlinconnectionıiPhoneAndroidWindowsMacTVRouterConnectMbps0123456789·/ ');
  document.head.appendChild(gf);

  root.classList.add('bc-intro');
  const wrap = document.createElement('div');
  wrap.id = 'bc-intro';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.appendChild(cv);
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.id = 'bc-intro-skip';
  skip.textContent = skipLabel;
  document.body.appendChild(wrap);
  document.body.appendChild(skip);

  // Цвета клиента Telegram на время заставки — её тёмные. SDK при запуске сам
  // ставит шапке и нижней панели цвета темы Telegram, и над чёрной заставкой
  // встала бы светлая полоса. Поэтому на время заставки команды смены цветов
  // придерживаем (запоминаем последнюю каждого вида), а в конце отдаём: следом
  // ThemeColorsProvider по intro:done ставит цвета темы кабинета.
  const COLOR_EVENTS = {
    web_app_set_header_color: 1,
    web_app_set_background_color: 1,
    web_app_set_bottom_bar_color: 1,
  };
  const heldColors = {};
  let done = false; // заставка закончилась — дальше всё идёт в Telegram напрямую
  let realProxy = null;
  if (inTg) {
    tgPost('web_app_expand');
    for (const type in COLOR_EVENTS) tgPost(type, { color: BG });
    const proxy = window.TelegramWebviewProxy;
    if (proxy && typeof proxy.postEvent === 'function') {
      try {
        window.TelegramWebviewProxy = {
          postEvent(type, data) {
            if (!done && COLOR_EVENTS[type]) heldColors[type] = data;
            else proxy.postEvent(type, data);
          },
        };
        if (window.TelegramWebviewProxy !== proxy) realProxy = proxy;
      } catch (_e) {}
    }
  }
  function releaseColors() {
    if (!realProxy) return;
    try {
      window.TelegramWebviewProxy = realProxy;
    } catch (_e) {}
    for (const type in heldColors) {
      try {
        realProxy.postEvent(type, heldColors[type]);
      } catch (_e) {}
    }
  }

  /* ── раскадровка ── */
  const WORD = 'berlinconnection';
  const BRAND_AT = 6; // с этой буквы — «connection», в цвет точки
  const TITTLE_AT = 4; // «i» в berl|i|nconnection
  const T = {
    wordIn: 0.12,
    rise: 0.15,
    wordOut: 1.25,
    jump: [1.25, 1.5],
    wave: [1.54, 1.94],
    flip: [1.88, 2.38],
    home: [2.13, 2.63],
    end: 2.77,
    outStagger: 0.006,
    outDur: 0.2,
  };
  // Пока React монтируется, на экране название. Данные страницы ждём на поле точек.
  const brandHold = T.wordOut - 0.01;
  const fieldHold = T.flip[0] - 0.01;

  const HAPTICS = [
    [0.55, 'impact'],
    [T.home[1], 'success'],
  ];

  /* ── математика ── */
  const PI = Math.PI;
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lerp(a, b, k) {
    return a + (b - a) * k;
  }
  function seg(t, a, b) {
    return clamp((t - a) / (b - a), 0, 1);
  }
  function eOut(k) {
    return 1 - (1 - k) ** 3;
  }
  function eIn(k) {
    return k * k * k;
  }
  function eIO(k) {
    return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
  }
  // недодемпфированная пружина 0 → 1, x(0)=0, x'(0)=0
  function spring(tau, z, w) {
    if (tau <= 0) return 0;
    const wd = w * Math.sqrt(1 - z * z);
    const a = z * w;
    return 1 - Math.exp(-a * tau) * (Math.cos(wd * tau) + (a / wd) * Math.sin(wd * tau));
  }
  function mix(c1, c2, k) {
    const a = parseInt(c1.slice(1), 16);
    const b = parseInt(c2.slice(1), 16);
    return (
      'rgb(' +
      Math.round(lerp(a >> 16, b >> 16, k)) +
      ',' +
      Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k)) +
      ',' +
      Math.round(lerp(a & 255, b & 255, k)) +
      ')'
    );
  }
  /* ── раскладка: пересчитывается при смене размера ── */
  let L = {};
  let home = null; // куда садится точка; считается один раз, когда приложение готово
  function font(px) {
    return `700 ${px}px ${FONT}`;
  }
  function layout() {
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    // Холст пересоздаём, только если размер правда изменился: Telegram при старте шлёт
    // подряд несколько событий resize (expand, safe area), а пересоздание сбрасывает кадр.
    if (cv.width !== Math.round(W * DPR) || cv.height !== Math.round(H * DPR)) {
      cv.width = Math.round(W * DPR);
      cv.height = Math.round(H * DPR);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const u = Math.min(W / 1100, H / 1000);
    L = { W: W, H: H, cx: W / 2, cy: H / 2, dpr: DPR, disc: null };
    L.r0 = Math.max(9, Math.min(W, H) * 0.031); // точка с экрана загрузки Telegram (замерено по превью BotFather: 6,2% ширины в диаметре)

    ctx.font = font(100);
    const wordW100 = ctx.measureText(WORD).width;
    // Сохраняем прежний масштаб названия на узких экранах.
    const referenceWidth =
      ctx.measureText(RU ? 'Подключиться' : 'Connect').width + 100 * (0.56 * 1.8 + 0.3);
    const fs = Math.min(132 * u, (W * 0.84) / (Math.max(wordW100, referenceWidth) / 100));
    L.fs = fs;
    ctx.font = font(fs);
    L.base = L.cy + fs * 0.3;

    function positions(str, x0) {
      const out = [];
      for (let i = 0; i < str.length; i++) {
        out.push(x0 + ctx.measureText(str.slice(0, i)).width + ctx.measureText(str[i]).width / 2);
      }
      return out;
    }
    L.wordX = positions(WORD, L.cx - ctx.measureText(WORD).width / 2);

    const ascI = ctx.measureText('i').actualBoundingBoxAscent || fs * 0.72;
    const ascJ = ctx.measureText('ı').actualBoundingBoxAscent || fs * 0.5;
    const dotH = Math.max(ascI - ascJ, fs * 0.1);
    L.rt = dotH * 0.36;
    L.tx = L.wordX[TITTLE_AT];
    L.ty = L.base - ascI + dotH * 0.36;

    L.rg = Math.max(5, 11 * u);

    const g = Math.max(W < 700 ? 17 : 14, 26 * u); // на телефоне сетка реже: меньше окон на кадр раскрытия
    L.g = g;
    L.Dmax = Math.hypot(W / 2, H / 2) + g;
    L.grid = [];
    const nx = Math.ceil(W / 2 / g) + 1;
    const ny = Math.ceil(H / 2 / g) + 1;
    for (let iy = -ny; iy <= ny; iy++) {
      for (let ix = -nx; ix <= nx; ix++)
        L.grid.push(L.cx + ix * g, L.cy + iy * g, Math.hypot(ix * g, iy * g));
    }
  }

  /* ── куда садится точка: активный пункт видимой навигации ── */
  function visible(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5)
        return false;
    }
    return true;
  }
  function firstVisible(selector) {
    const els = document.querySelectorAll(selector);
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > L.H || !visible(els[i])) continue;
      return els[i];
    }
    return null;
  }
  function center(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function findHome() {
    const item = firstVisible('[data-intro-nav][aria-current="page"]');
    if (item) return center(item.querySelector('svg') || item);
    const spot = firstVisible('[data-intro-home]');
    return spot ? center(spot) : null;
  }
  function appMounted() {
    return !!document.getElementById('root')?.firstElementChild;
  }
  function appReady() {
    const app = document.getElementById('root');
    return !!app?.firstElementChild && !document.querySelector('[data-page-loader]');
  }

  /* ── отрисовка ── */
  const DISC = 16; // радиус точки-заготовки, px
  function disc() {
    if (L.disc) return L.disc;
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    c.width = c.height = Math.ceil(2 * DISC * L.dpr);
    x.scale(L.dpr, L.dpr);
    x.fillStyle = TX;
    x.beginPath();
    x.arc(DISC, DISC, DISC, 0, 2 * PI);
    x.fill();
    L.disc = c;
    return c;
  }
  function dot(x, y, r, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(r, 0), 0, 2 * PI);
    ctx.fill();
  }
  function glyph(ch, x, y, rot, sx, sy, alpha, col) {
    if (alpha <= 0.002) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col || TX;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  // оранжевая точка — одна на всю заставку
  function orange(t) {
    let x;
    let y;
    let r;
    if (t < T.jump[0]) {
      // точка с экрана загрузки взлетает над «i»
      const u2 = spring(t - T.rise, 0.6, 12);
      x = lerp(L.cx, L.tx, u2);
      y = lerp(L.cy, L.ty, u2) - L.fs * 0.9 * Math.sin(PI * clamp(u2, 0, 1));
      r = lerp(L.r0, L.rt, clamp(u2, 0, 1));
    } else {
      const j = eIO(seg(t, T.jump[0], T.jump[1]));
      x = lerp(L.tx, L.cx, j);
      y = lerp(L.ty, L.cy, j) - L.fs * 0.8 * 4 * j * (1 - j);
      r = lerp(L.rt, L.rg, j);
    }
    if (t >= T.home[0]) {
      const h = eIO(seg(t, T.home[0], T.home[1]));
      if (home) {
        x = lerp(L.cx, home.x, h);
        y = lerp(L.cy, home.y, h) - Math.min(L.H * 0.14, 110) * Math.sin(PI * h);
        r = lerp(L.rg, 4, h);
      } else {
        // пункта нет — точка просто садится: короткий пружинный «присед» и гаснет
        x = L.cx;
        y = L.cy + 26 * spring(t - T.home[0], 0.45, 14);
        r = L.rg * (1 - eIn(seg(t, T.home[0], T.end)));
      }
    }
    return { x: x, y: y, r: r };
  }

  function seek(t, breath) {
    const W = L.W;
    const H = L.H;
    const cx = L.cx;
    const cy = L.cy;
    const fs = L.fs;
    let i;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H); // непрозрачная заливка и так затирает прошлый кадр
    const o = orange(t);
    // первый кадр — точка цвета экрана загрузки Telegram, дальше она «загорается» оранжевой
    const dotCol = mix(SPLASH_DOT, OR, eOut(seg(t, 0.05, 0.5)));

    if (t < T.wordOut + 0.5) {
      ctx.font = font(fs);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      for (let w = 0; w < WORD.length; w++) {
        const st = T.wordIn + w * 0.018;
        const p = spring(t - st, 0.55, 20);
        const out2 = eIn(
          seg(t, T.wordOut + w * T.outStagger, T.wordOut + T.outDur + w * T.outStagger),
        );
        glyph(
          w === TITTLE_AT ? 'ı' : WORD[w],
          L.wordX[w],
          L.base - fs * 0.6 * (1 - p) + fs * 0.35 * out2,
          -0.25 * (1 - clamp(p, 0, 1)),
          1,
          1,
          seg(t, st, st + 0.08) * (1 - out2),
          w >= BRAND_AT ? OR : TX,
        );
      }
    }

    /* растр: волна точек от оранжевой, потом точки становятся окнами в приложение */
    if (t > T.wave[0]) {
      const g = L.g;
      const grid = L.grid;
      const F1 = eOut(seg(t, T.wave[0], T.wave[1])) * (L.Dmax + 6 * g);
      const F2 = eIO(seg(t, T.flip[0], T.flip[1])) * (L.Dmax + 8 * g);
      if (F2 > 0) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000';
        ctx.beginPath();
        // внутри волны окна уже полного размера и сливаются (радиус 0.74g > g/√2) — там одно большое
        // окно вместо сотен кругов; по отдельности рисуется только кромка
        const Rin = F2 - 6 * g;
        if (Rin > 0) {
          ctx.moveTo(cx + Rin, cy);
          ctx.arc(cx, cy, Rin, 0, 2 * PI);
        }
        for (i = 0; i < grid.length; i += 3) {
          if (grid[i + 2] + 0.74 * g < Rin) continue;
          const hr = 0.74 * g * clamp((F2 - grid[i + 2]) / (5 * g), 0, 1);
          if (hr > 0.3) {
            ctx.moveTo(grid[i] + hr, grid[i + 1]);
            ctx.arc(grid[i], grid[i + 1], hr, 0, 2 * PI);
          }
        }
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 0.5;
      const ds = disc();
      for (i = 0; i < grid.length; i += 3) {
        const d = grid[i + 2];
        if (F2 - d > 0) continue;
        const gr = clamp((F1 - d) / (3 * g), 0, 1);
        if (gr <= 0) continue;
        const crest = 1 + 0.9 * Math.exp(-(((F1 - d) / (2 * g)) ** 2));
        const near = 1 + 1.4 * Math.exp(-d / (5 * g));
        const rd = g * 0.12 * gr * crest * near;
        if (rd > 0.15) ctx.drawImage(ds, grid[i] - rd, grid[i + 1] - rd, rd * 2, rd * 2);
      }
      ctx.globalAlpha = 1;
    }

    /* оранжевая точка — поверх всего */
    const br = breath ? 1 + 0.14 * breath : 1; // «дыхание», пока ждём приложение
    const fadeOut = home ? 1 - seg(t, T.home[1] + 0.04, T.end) : 1;
    ctx.globalAlpha = fadeOut;
    dot(o.x, o.y, o.r * br, dotCol);
    if (home && t > T.home[1]) {
      // точка села в пункт — короткое кольцо-отклик
      const ping = seg(t, T.home[1], T.end);
      ctx.globalAlpha = 1 - ping;
      ctx.strokeStyle = OR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(o.x, o.y, lerp(5, 20, eOut(ping)), 0, 2 * PI);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ── управляющий цикл ── */
  let film = 0;
  let last = 0;
  let held = 0;
  let readySince = 0;
  let raf = 0;
  let readySent = false;
  let hIdx = 0;
  let breath = 0;
  let holdN = 0;
  let passThrough = false;

  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    root.classList.remove('bc-intro');
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    if (skip.parentNode) skip.parentNode.removeChild(skip);
    window.removeEventListener('resize', layout);
    releaseColors();
    document.dispatchEvent(new Event('intro:done'));
  }
  function sendReady() {
    if (readySent) return;
    readySent = true;
    if (inTg) tgPost('web_app_ready');
  }

  function frame(now) {
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    const ready = appReady();
    readySince = ready ? readySince || now : 0;
    const settled = ready && now - readySince > 200;
    let drawNow = true;
    const waiting =
      (film >= fieldHold && !settled) || (film >= brandHold && film < T.wordOut && !appMounted());
    if (waiting && held < 8) {
      // приложение ещё грузится: держим кадр, точка «дышит». Рисуем раз в три кадра (~20 к/с):
      // дыхание медленное, а процессор нужен самой загрузке приложения.
      held += dt;
      breath = 0.5 - 0.5 * Math.cos(held * 4.2);
      drawNow = holdN++ % 3 === 0;
    } else {
      breath *= Math.exp(-dt * 10); // дыхание затухает, а не обрывается
      const prev = film;
      film += dt;
      // точку посадки пересчитываем на лету, пока она летит: вёрстка (безопасные зоны Telegram,
      // панель) могла сдвинуться, и садиться надо туда, где пункт сейчас, а не где он был
      if (film >= T.home[0] && film < T.home[1]) home = findHome() || home;
      while (hIdx < HAPTICS.length && HAPTICS[hIdx][0] <= film) {
        if (HAPTICS[hIdx][0] > prev - 0.25) haptic(HAPTICS[hIdx][1]);
        hIdx++;
      }
    }
    if (film >= T.end) return finish();
    // с начала раскрытия пропускать уже нечего, а кнопка закрывала бы нижнюю панель, куда садится точка
    if (film >= T.flip[0] - 0.05) {
      if (skip.parentNode) skip.parentNode.removeChild(skip);
      // приложение уже видно сквозь окна растра и готово — касания должны доходить до него, а не
      // тонуть в заставке (иначе первое нажатие на панель пропадало, и жать приходилось дважды)
      if (!passThrough) {
        passThrough = true;
        wrap.style.pointerEvents = 'none';
      }
    }
    if (drawNow) seek(film, breath);
    sendReady();
    raf = requestAnimationFrame(frame);
  }

  function onSkip() {
    // Пропуск — сразу к раскрытию: приложение открывается, точка всё равно садится в пункт.
    if (film < T.flip[0] - 0.05) {
      film = T.flip[0] - 0.05;
      hIdx = 0;
      while (hIdx < HAPTICS.length && HAPTICS[hIdx][0] <= film) hIdx++;
    }
    if (skip.parentNode) skip.parentNode.removeChild(skip);
  }

  function start() {
    layout();
    if (frozenAt !== null) {
      seek(frozenAt, 0);
      sendReady();
      window.__introSeek = (t) => {
        if (t >= T.home[0] && !home) home = findHome();
        seek(t, 0);
      };
      window.__introFinish = finish;
      return;
    }
    window.addEventListener('resize', layout);
    wrap.addEventListener('click', onSkip);
    skip.addEventListener('click', onSkip);
    raf = requestAnimationFrame(frame);
  }

  // Первый кадр — сразу, без ожидания шрифта: в нём только точка (как на экране
  // загрузки Telegram). Шрифт нужен с первой буквы, ждём его не дольше 600 мс.
  layout();
  seek(0, 0);
  // Дальше фон рисует холст: в конце он прорезает окна в приложение, и сплошной
  // фон подложки закрыл бы их.
  wrap.style.background = 'transparent';
  sendReady();
  const fontsReady = document.fonts?.load
    ? document.fonts.load(font(100), `${WORD}ı`)
    : Promise.resolve();
  Promise.race([
    fontsReady,
    new Promise((r) => {
      setTimeout(r, 600);
    }),
  ]).then(start, start);
})();
