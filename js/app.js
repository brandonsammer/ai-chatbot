(() => {
  'use strict';

  const html = document.documentElement;
  const body = document.body;
  const params = new URLSearchParams(location.search);
  const isShot = params.has('shot');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const mobileQuery = window.matchMedia('(max-width: 900px), (max-aspect-ratio: 4/5)');
  const tabletQuery = window.matchMedia('(max-width: 1120px)');

  const phone = document.getElementById('phone');
  const stage = document.getElementById('phoneStage');
  const dragHint = document.getElementById('dragHint');
  const sections = Array.from(document.querySelectorAll('[data-scene]'));
  const ribbonText = document.getElementById('ribbonText');
  const nav = document.getElementById('nav');
  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('menuBtn');
  const menuClose = document.getElementById('menuClose');
  const toast = document.getElementById('toast');

  const PHONE_H = 760;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const smoothstep = (t) => t * t * (3 - 2 * t);

  const DESKTOP = {
    hero:   { x: 0.70, y: 0.50, h: 0.665, rx: 5,  ry: -17, rz: 3,  o: 1, screen: 'answer' },
    scan:   { x: 0.30, y: 0.52, h: 0.585, rx: 2,  ry: 15,  rz: -4, o: 1, screen: 'scan' },
    safari: { x: 0.70, y: 0.51, h: 0.610, rx: -2, ry: -13, rz: 4,  o: 1, screen: 'safari' },
    share:  { x: 0.29, y: 0.51, h: 0.600, rx: 3,  ry: 17,  rz: -3, o: 1, screen: 'share' },
    how:    { x: 0.775, y: 0.50, h: 0.590, rx: 0, ry: -9,  rz: 2,  o: 1, screen: 'answer' },
    demo:   { x: 0.735, y: 0.50, h: 0.805, rx: 2, ry: -5,  rz: 1,  o: 1, screen: 'demo' },
    faq:    { x: 0.76, y: 0.50, h: 0.50, rx: 0, ry: 0, rz: 0, o: 0, screen: 'answer' },
    final:  { x: 0.50, y: 0.50, h: 0.42, rx: 0, ry: 0, rz: 0, o: 0, screen: 'answer' }
  };

  const TABLET = {
    hero:   { x: 0.71, y: 0.50, h: 0.560, rx: 5,  ry: -15, rz: 3,  o: 1, screen: 'answer' },
    scan:   { x: 0.29, y: 0.52, h: 0.500, rx: 2,  ry: 14,  rz: -4, o: 1, screen: 'scan' },
    safari: { x: 0.71, y: 0.51, h: 0.520, rx: -2, ry: -12, rz: 4,  o: 1, screen: 'safari' },
    share:  { x: 0.28, y: 0.51, h: 0.510, rx: 3,  ry: 16,  rz: -3, o: 1, screen: 'share' },
    how:    { x: 0.78, y: 0.50, h: 0.500, rx: 0, ry: -8,  rz: 2,  o: 1, screen: 'answer' },
    demo:   { x: 0.76, y: 0.50, h: 0.690, rx: 2, ry: -5,  rz: 1,  o: 1, screen: 'demo' },
    faq:    { x: 0.76, y: 0.50, h: 0.44, rx: 0, ry: 0, rz: 0, o: 0, screen: 'answer' },
    final:  { x: 0.50, y: 0.50, h: 0.36, rx: 0, ry: 0, rz: 0, o: 0, screen: 'answer' }
  };

  const MOBILE = {
    hero:   { x: 0.50, y: 0.775, h: 0.340, rx: 2,  ry: -10, rz: 2,  o: 1, screen: 'answer' },
    scan:   { x: 0.50, y: 0.730, h: 0.320, rx: 2,  ry: 9,   rz: -2, o: 1, screen: 'scan' },
    safari: { x: 0.50, y: 0.730, h: 0.320, rx: -1, ry: -9,  rz: 2,  o: 1, screen: 'safari' },
    share:  { x: 0.50, y: 0.730, h: 0.320, rx: 1,  ry: 10,  rz: -2, o: 1, screen: 'share' },
    how:    { x: 0.50, y: 0.70,  h: 0.30,  rx: 0,  ry: 0,   rz: 0,  o: 0, screen: 'answer' },
    demo:   { x: 0.50, y: 0.70,  h: 0.30,  rx: 0,  ry: 0,   rz: 0,  o: 0, screen: 'demo' },
    faq:    { x: 0.50, y: 0.70,  h: 0.30,  rx: 0,  ry: 0,   rz: 0,  o: 0, screen: 'answer' },
    final:  { x: 0.50, y: 0.70,  h: 0.30,  rx: 0,  ry: 0,   rz: 0,  o: 0, screen: 'answer' }
  };

  const mobilePoses = { ...MOBILE };

  const getPoses = () => (mobileQuery.matches ? mobilePoses : tabletQuery.matches ? TABLET : DESKTOP);

  let anchors = [];
  let sectionTops = [];
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let maxScroll = 0;
  let introT = 0;
  let last = performance.now();
  let dragRot = 0;
  let dragging = false;
  let current = { ...DESKTOP.hero };
  let forcedScreen = isShot ? (params.get('screen') || null) : null;
  let marqueeOffset = 0;
  let marqueePhrase = 0;
  let isVisible = true;

  function measure() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    anchors = sections.map((section) => {
      const rect = section.getBoundingClientRect();
      const top = rect.top + scrollY;
      const height = rect.height;
      return {
        key: section.dataset.scene,
        top,
        scroll: clamp(top + height / 2 - vh / 2, 0, maxScroll)
      };
    }).sort((a, b) => a.scroll - b.scroll);
    sectionTops = sections.map((section) => {
      const rect = section.getBoundingClientRect();
      return { key: section.dataset.scene, top: rect.top + scrollY };
    }).sort((a, b) => a.top - b.top);

    if (mobileQuery.matches) {
      const copy = document.querySelector('.hero__copy');
      if (copy) {
        const copyBottom = copy.getBoundingClientRect().bottom + scrollY;
        mobilePoses.hero = {
          ...MOBILE.hero,
          y: (copyBottom + 16 + (MOBILE.hero.h * vh) / 2) / vh
        };
      }

      ['scan', 'safari', 'share'].forEach((key) => {
        const section = document.querySelector(`[data-scene="${key}"]`);
        const sceneCopy = section && section.querySelector('.copy');
        const anchor = anchors.find((item) => item.key === key);
        if (!sceneCopy || !anchor) return;
        const copyBottom = sceneCopy.getBoundingClientRect().bottom + scrollY - anchor.scroll;
        const available = vh - copyBottom - 20;
        const h = clamp(available / vh, 0.28, 0.34);
        mobilePoses[key] = {
          ...MOBILE[key],
          h,
          y: (copyBottom + 16 + (h * vh) / 2) / vh
        };
      });
    }

    if (isShot) {
      const scene = params.get('scene');
      if (scene) {
        const el = document.querySelector(`[data-scene="${scene}"]`);
        if (el) {
          const rect = el.getBoundingClientRect();
          window.scrollTo(0, Math.max(0, rect.top + scrollY - (vh - rect.height) / 2));
        }
      }
    }
    updateTarget();
    if (isShot || reduceMotion) {
      current = { ...target };
      applyPhone(performance.now());
    }
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function lerpPose(a, b, t) {
    return {
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      h: lerp(a.h, b.h, t),
      rx: lerp(a.rx, b.rx, t),
      ry: lerp(a.ry, b.ry, t),
      rz: lerp(a.rz, b.rz, t),
      o: lerp(a.o, b.o, t)
    };
  }

  let target = { ...DESKTOP.hero };

  function updateTarget() {
    const poses = getPoses();
    const y = window.scrollY || window.pageYOffset || 0;
    if (!anchors.length) { target = { ...poses.hero }; return; }

    if (y <= anchors[0].scroll) { target = { ...poses[anchors[0].key] }; return; }
    if (y >= anchors[anchors.length - 1].scroll) {
      target = { ...poses[anchors[anchors.length - 1].key] };
      return;
    }

    let i = 0;
    while (i < anchors.length - 1 && y >= anchors[i + 1].scroll) i += 1;
    const a = anchors[i];
    const b = anchors[i + 1];
    const span = Math.max(1, b.scroll - a.scroll);
    const u = clamp((y - a.scroll) / span, 0, 1);
    const k = smoothstep(clamp((u - 0.12) / 0.78, 0, 1));
    target = lerpPose(poses[a.key], poses[b.key], k);
  }

  function updateScreen() {
    if (forcedScreen) {
      if (phone.dataset.screen !== forcedScreen) phone.dataset.screen = forcedScreen;
      return;
    }
    const y = (window.scrollY || 0) + 2;
    let key = sectionTops[0] ? sectionTops[0].key : 'hero';
    for (let i = 0; i < sectionTops.length; i += 1) {
      if (y >= sectionTops[i].top) key = sectionTops[i].key;
    }
    const poses = getPoses();
    const screen = poses[key] && poses[key].screen ? poses[key].screen : 'answer';
    if (phone.dataset.screen !== screen) phone.dataset.screen = screen;
  }

  function applyPhone(now) {
    const introEase = isShot || reduceMotion ? 1 : easeOutCubic(clamp(introT, 0, 1));
    const idleY = isShot || reduceMotion ? 0 : Math.sin(now / 2400) * 7;
    const idleRY = isShot || reduceMotion ? 0 : Math.sin(now / 5200) * 2.6;
    const idleRZ = isShot || reduceMotion ? 0 : Math.sin(now / 7100) * 0.7;
    const cy = target.y * vh;
    const cx = target.x * vw;
    const scale = (target.h * vh) / PHONE_H;
    const opacity = clamp(current.o * introEase, 0, 1);
    const introOffset = (1 - introEase) * vh * 0.6;

    stage.style.transform =
      `translate3d(${cx.toFixed(2)}px, ${(cy + introOffset + idleY).toFixed(2)}px, 0) ` +
      `perspective(1500px) rotateX(${(current.rx).toFixed(3)}deg) ` +
      `rotateY(${(current.ry + idleRY + dragRot).toFixed(3)}deg) ` +
      `rotateZ(${(current.rz + idleRZ).toFixed(3)}deg) scale(${scale.toFixed(4)}) ` +
      'translate(-50%, -50%)';
    stage.style.opacity = opacity.toFixed(3);
    stage.style.visibility = opacity < 0.015 ? 'hidden' : 'visible';
    if (introEase > 0.55) stage.classList.add('is-on');
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;

    if (!document.hidden) {
      if (!isShot && !reduceMotion) introT = Math.min(1, introT + dt / 1.15);
      else introT = 1;

      updateTarget();
      updateScreen();

      const damp = isShot || reduceMotion ? 1 : 1 - Math.exp(-dt * 6.4);
      current.x = lerp(current.x, target.x, damp);
      current.y = lerp(current.y, target.y, damp);
      current.h = lerp(current.h, target.h, damp);
      current.rx = lerp(current.rx, target.rx, damp);
      current.ry = lerp(current.ry, target.ry, damp);
      current.rz = lerp(current.rz, target.rz, damp);
      current.o = lerp(current.o, target.o, Math.min(1, damp * 1.6));

      if (!dragging && Math.abs(dragRot) > 0.01) {
        dragRot += (0 - dragRot) * (1 - Math.exp(-dt * 2.4));
      }

      applyPhone(now);
      updateMarquee(dt);
    }

    requestAnimationFrame(frame);
  }

  function setupMarquee() {
    if (!ribbonText) return;
    try {
      const total = ribbonText.getComputedTextLength();
      marqueePhrase = total / 5;
    } catch (err) {
      marqueePhrase = 0;
    }
  }

  function updateMarquee(dt) {
    if (!ribbonText || !marqueePhrase || reduceMotion || isShot) return;
    marqueeOffset -= 58 * dt;
    if (marqueeOffset <= -marqueePhrase) marqueeOffset += marqueePhrase;
    ribbonText.setAttribute('startOffset', marqueeOffset.toFixed(2));
  }

  function setupReveal() {
    const nodes = Array.from(document.querySelectorAll('.reveal'));
    if (!('IntersectionObserver' in window) || isShot) {
      nodes.forEach((n) => n.classList.add('is-in'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    nodes.forEach((n) => observer.observe(n));
  }

  function onScroll() {
    if (nav) nav.classList.toggle('is-scrolled', (window.scrollY || 0) > 24);
  }

  function openMenu() {
    if (!menu) return;
    menu.classList.add('is-open');
    menu.inert = false;
    menu.setAttribute('aria-hidden', 'false');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
    body.classList.add('is-locked');
    window.setTimeout(() => menuClose && menuClose.focus(), 120);
  }

  function closeMenu(returnFocus = true) {
    if (!menu) return;
    menu.classList.remove('is-open');
    menu.inert = true;
    menu.setAttribute('aria-hidden', 'true');
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'false');
      if (returnFocus) menuBtn.focus();
    }
    body.classList.remove('is-locked');
  }

  function setupMenu() {
    if (!menu || !menuBtn) return;
    menuBtn.addEventListener('click', () => {
      if (menu.classList.contains('is-open')) closeMenu();
      else openMenu();
    });
    if (menuClose) menuClose.addEventListener('click', () => closeMenu());
    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => closeMenu(false));
    });
    document.addEventListener('keydown', (e) => {
      if (!menu.classList.contains('is-open')) return;
      if (e.key === 'Escape') { closeMenu(); return; }
      if (e.key !== 'Tab') return;
      const focusables = Array.from(menu.querySelectorAll('a, button')).filter((el) => !el.disabled);
      if (!focusables.length) return;
      const first = focusables[0];
      const lastEl = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024 && menu.classList.contains('is-open')) closeMenu(false);
    }, { passive: true });
  }


  const DEMOS = {
    equation: {
      q: 'Реши: x² − 5x + 6 = 0',
      direct: 'x₁ = 2, x₂ = 3',
      body: [
        { lead: 'Ответ:', text: ' x₁ = 2, x₂ = 3.' },
        { text: 'По теореме Виета сумма корней равна 5, произведение — 6. Подходят 2 и 3. Проверка: 4 − 10 + 6 = 0.' },
        { text: 'Два корня, ноль сомнений 🐝', bee: true }
      ],
      phoneNote: 'По теореме Виета корни 2 и 3. Проверка сходится.'
    },
    biology: {
      q: 'Какой органоид отвечает за синтез белка в клетке?',
      direct: 'рибосома',
      body: [
        { lead: 'Ответ:', text: ' рибосома.' },
        { text: 'Она собирает белок из аминокислот по инструкции мРНК. Митохондрия даёт энергию, аппарат Гольджи упаковывает, лизосома переваривает.' },
        { text: 'Маленькая фабрика белка 🐝', bee: true }
      ],
      phoneNote: 'Собирает белок по инструкции мРНК.'
    },
    translate: {
      q: 'Переведи: «The early bird catches the worm»',
      direct: '«Кто рано встаёт, тому Бог подаёт»',
      body: [
        { lead: 'Ответ:', text: ' «Кто рано встаёт, тому Бог подаёт».' },
        { text: 'Дословно: ранняя птица ловит червя. Ближайшая русская пословица передаёт смысл, а не слова.' },
        { text: 'Пословицу — пословицей 🐝', bee: true }
      ],
      phoneNote: 'Смысл важнее дословного перевода.'
    },
    photo: {
      q: 'Скриншот: 3x + 7 = 22. Реши.',
      direct: 'x = 5',
      body: [
        { lead: 'Ответ:', text: ' x = 5.' },
        { text: '3x = 22 − 7 = 15, значит x = 15 / 3 = 5. Проверка: 3 · 5 + 7 = 22.' },
        { text: 'Пять. Чисто и без переносов 🐝', bee: true }
      ],
      phoneNote: '3x = 15, значит x = 5.'
    }
  };

  let demoTimer = 0;
  let demoTone = 0;
  let copyTimer = 0;
  let currentDemo = DEMOS.equation;

  const chips = Array.from(document.querySelectorAll('[data-demo]'));
  const answerSheet = document.getElementById('answerSheet');
  const answerBody = document.getElementById('demoAnswer');
  const answerQuestion = document.getElementById('demoQuestion');
  const thinking = document.getElementById('demoThinking');
  const copyBtn = document.getElementById('copyAnswer');
  const copyLabel = copyBtn ? copyBtn.querySelector('span') : null;
  const phoneQ = document.getElementById('phoneQ');
  const phoneA = document.getElementById('phoneA');
  const phoneNote = document.getElementById('phoneNote');
  const askForm = document.getElementById('demoAsk');
  const askInput = document.getElementById('demoInput');

  function demoAnswer(q, direct, lines, phoneNoteText) {
    return { q, direct, body: lines, phoneNote: phoneNoteText };
  }

  function formatNumber(value) {
    const rounded = Math.round(value * 1e6) / 1e6;
    return String(rounded).replace('.', ',').replace(/^-/, '−');
  }

  function formatRoot(value) {
    if (Math.abs(value - Math.round(value)) < 1e-9) return String(Math.round(value)).replace(/^-/, '−');
    return String(Math.round(value * 1000) / 1000).replace('.', ',').replace(/^-/, '−');
  }

  function squared(value) {
    const text = formatNumber(value);
    return value < 0 ? `(${text})²` : `${text}²`;
  }

  function factor(value) {
    const text = formatNumber(value);
    return value < 0 ? `(${text})` : text;
  }

  function evaluateExpression(source) {
    const tokens = source.match(/\d+(?:\.\d+)?|[()+\-*/^]/g);
    if (!tokens || !tokens.length) return null;
    let index = 0;
    const peek = () => tokens[index];

    const parsePrimary = () => {
      if (peek() === '(') {
        index += 1;
        const value = parseSum();
        if (peek() !== ')') return null;
        index += 1;
        return value;
      }
      if (peek() === '-') {
        index += 1;
        const value = parsePower();
        return value === null ? null : -value;
      }
      const token = peek();
      if (!token || !/^\d/.test(token)) return null;
      index += 1;
      return parseFloat(token);
    };

    const parsePower = () => {
      const base = parsePrimary();
      if (base === null) return null;
      if (peek() === '^') {
        index += 1;
        const exponent = parsePower();
        if (exponent === null) return null;
        return Math.pow(base, exponent);
      }
      return base;
    };

    const parseProduct = () => {
      let value = parsePower();
      if (value === null) return null;
      while (peek() === '*' || peek() === '/') {
        const op = tokens[index];
        index += 1;
        const right = parsePower();
        if (right === null) return null;
        if (op === '/' && right === 0) return null;
        value = op === '*' ? value * right : value / right;
      }
      return value;
    };

    const parseSum = () => {
      let value = parseProduct();
      if (value === null) return null;
      while (peek() === '+' || peek() === '-') {
        const op = tokens[index];
        index += 1;
        const right = parseProduct();
        if (right === null) return null;
        value = op === '+' ? value + right : value - right;
      }
      return value;
    };

    const result = parseSum();
    if (result === null || index !== tokens.length || !Number.isFinite(result)) return null;
    return result;
  }

  function solveArithmetic(text) {
    const normalized = text
      .replace(/[−–—]/g, '-')
      .replace(/[×·]/g, '*')
      .replace(/÷/g, '/')
      .replace(/,/g, '.');
    const candidates = [];
    const whole = normalized.replace(/[?=]/g, ' ').trim();
    if (/^[\d.()+\-*/^ ]+$/.test(whole)) candidates.push(whole);
    const after = normalized.match(/(?:сколько будет|посчитай|вычисли)\s+([\d.()+\-*/^ ]+)/i);
    if (after) candidates.push(after[1]);
    const chunk = normalized.match(/[\d.()+\-*/^ ]{3,}/);
    if (chunk) candidates.push(chunk[0]);

    for (const raw of candidates) {
      const expr = raw.trim().replace(/[?=]+$/g, '');
      if (!/\d/.test(expr) || !/[+\-*/^]/.test(expr)) continue;
      const value = evaluateExpression(expr);
      if (value === null) continue;
      const pretty = expr
        .replace(/\*/g, ' · ')
        .replace(/\//g, ' / ')
        .replace(/\+/g, ' + ')
        .replace(/-/g, ' − ')
        .replace(/\s+/g, ' ')
        .replace(/\+ − /g, '− ')
        .replace(/− − /g, '+ ')
        .replace(/(\d)\.(\d)/g, '$1,$2')
        .trim()
        .replace(/^− /, '−');
      return demoAnswer(text.trim(), formatNumber(value), [
        { lead: 'Ответ:', text: ' ' + formatNumber(value) + '.' },
        { text: pretty + ' = ' + formatNumber(value) + '. Считаю по порядку: скобки и степени, потом умножение с делением, затем сложение и вычитание.' },
        { text: 'Сошлось до последней цифры 🐝', bee: true }
      ], pretty + ' = ' + formatNumber(value) + '.');
    }
    return null;
  }

  function solveQuadratic(text) {
    const normalized = text.toLowerCase()
      .replace(/[−–—]/g, '-')
      .replace(/²/g, '^2')
      .replace(/\s+/g, '')
      .replace(/,/g, '.')
      .replace(/[?.]+$/g, '')
      .replace(/^(?:реши(?:те)?|уравнение)+/, '');
    const match = normalized.match(/^(-?[\d.]*)x\^2(?:([+-][\d.]*)x)?([+-][\d.]*)?=0$/);
    if (!match) return null;

    const coef = (raw, fallback) => {
      if (raw === undefined || raw === '') return fallback;
      if (raw === '+') return 1;
      if (raw === '-') return -1;
      return parseFloat(raw);
    };

    const a = coef(match[1], 1);
    const b = match[2] === undefined ? 0 : coef(match[2], 1);
    const c = match[3] === undefined ? 0 : coef(match[3], 0);
    if (!a || !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;

    const q = text.trim();
    const bSquared = b * b;
    const fourAC = 4 * a * c;
    const d = bSquared - fourAC;
    const expansion = fourAC < 0
      ? `${formatNumber(bSquared)} + ${formatNumber(-fourAC)}`
      : `${formatNumber(bSquared)} − ${formatNumber(fourAC)}`;
    const dLine = `D = b² − 4ac = ${squared(b)} − 4 · ${factor(a)} · ${factor(c)} = ${expansion} = ${formatNumber(d)}`;

    if (Math.abs(d) < 1e-9) {
      const x = -b / (2 * a);
      return demoAnswer(q, 'x = ' + formatRoot(x), [
        { lead: 'Ответ:', text: ' x = ' + formatRoot(x) + '.' },
        { text: `${dLine}, поэтому корень один: x = −b / 2a = ${formatNumber(-b)} / ${formatNumber(2 * a)}.` },
        { text: 'Один корень, ноль сомнений 🐝', bee: true }
      ], `D = 0, единственный корень x = ${formatRoot(x)}.`);
    }

    if (d < 0) {
      return demoAnswer(q, 'корней нет', [
        { lead: 'Ответ:', text: ' действительных корней нет.' },
        { text: `${dLine} < 0.` },
        { text: 'Отрицательный дискриминант — тоже ответ 🐝', bee: true }
      ], 'D < 0: действительных корней нет.');
    }

    const root = Math.sqrt(d);
    const x1 = (-b - root) / (2 * a);
    const x2 = (-b + root) / (2 * a);
    return demoAnswer(q, `x₁ = ${formatRoot(x1)}, x₂ = ${formatRoot(x2)}`, [
      { lead: 'Ответ:', text: ` x₁ = ${formatRoot(x1)}, x₂ = ${formatRoot(x2)}.` },
      { text: `${dLine}, √D = ${formatRoot(root)}. Подставляю в x = (−b ± √D) / 2a.` },
      { text: 'Два корня — двойная уверенность 🐝', bee: true }
    ], `Корни: ${formatRoot(x1)} и ${formatRoot(x2)}.`);
  }

  function solveLinear(text) {
    const normalized = text.toLowerCase()
      .replace(/[−–—]/g, '-')
      .replace(/\s+/g, '')
      .replace(/,/g, '.')
      .replace(/[?.]+$/g, '')
      .replace(/^(?:реши(?:те)?|уравнение)+/, '');
    const match = normalized.match(/^(-?[\d.]*)x([+-][\d.]*)?=(-?[\d.]+)$/);
    if (!match) return null;

    const coef = (raw, fallback) => {
      if (raw === undefined || raw === '') return fallback;
      if (raw === '+') return 1;
      if (raw === '-') return -1;
      return parseFloat(raw);
    };

    const a = coef(match[1], 1);
    const b = match[2] === undefined ? 0 : parseFloat(match[2]);
    const c = parseFloat(match[3]);
    if (!a || !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;

    const x = (c - b) / a;
    const ax = a === 1 ? 'x' : a === -1 ? '−x' : `${formatNumber(a)}x`;
    const step = b === 0
      ? `${ax} = ${formatNumber(c)}, x = ${formatNumber(c)} / ${formatNumber(a)} = ${formatNumber(x)}.`
      : `${ax} = ${formatNumber(c)} ${b > 0 ? '−' : '+'} ${formatNumber(Math.abs(b))} = ${formatNumber(c - b)}, x = ${formatNumber(c - b)} / ${formatNumber(a)} = ${formatNumber(x)}.`;

    return demoAnswer(text.trim(), 'x = ' + formatNumber(x), [
      { lead: 'Ответ:', text: ` x = ${formatNumber(x)}.` },
      { text: step },
      { text: 'Икс найден, можно выдыхать 🐝', bee: true }
    ], step);
  }

  function fallbackAnswer(q) {
    return demoAnswer(q, 'Демо без AI', [
      { lead: 'Ответ:', text: ' в демо я не подключаюсь к AI-модели, поэтому отвечаю на примеры и простые вопросы, а не на любой запрос.' },
      { text: 'Настоящий AI-бот разберёт текст, скриншот или фото и ответит по делу. Здесь запросы никуда не уходят — и я не притворяюсь, что знаю ответ.' },
      { text: 'Попробуй уравнение, клетку, перевод или цену 🐝', bee: true }
    ], 'Демо: примеры и простые вопросы.');
  }

  function buildAnswer(raw) {
    const q = raw.trim().replace(/\s+/g, ' ');
    if (!q) return null;

    const quadratic = solveQuadratic(q);
    if (quadratic) return quadratic;
    const linear = solveLinear(q);
    if (linear) return linear;
    const arithmetic = solveArithmetic(q);
    if (arithmetic) return arithmetic;

    const lower = q.toLowerCase();
    if (/^(привет|приветик|здравствуй(те)?|хай|hello|hi)(?:$|[^a-zа-яё])/.test(lower) || /^добрый (день|вечер|утро)(?:$|[^a-zа-яё])/.test(lower)) {
      return demoAnswer(q, 'Привет 🐝', [
        { lead: 'Ответ:', text: ' привет! Я AI-бот — пчёлка, которая смотрит на экран и помогает с тестами, задачами и текстом.' },
        { text: 'В демо я отвечаю на примеры и простые вопросы. Напиши «что ты умеешь» — расскажу подробнее.' },
        { text: 'Пчёлка на связи 🐝', bee: true }
      ], 'Привет! Спроси что-нибудь по делу.');
    }
    if (/(как дела|как ты|как жизнь)/.test(lower)) {
      return demoAnswer(q, 'Летаю 🐝', [
        { lead: 'Ответ:', text: ' летаю, жужжу, решаю уравнения. Настроение — медовое.' },
        { text: 'А если серьёзно: напиши вопрос по учёбе или покажи скриншот — разберусь.' },
        { text: 'Жужжу продуктивно 🐝', bee: true }
      ], 'Летаю, жужжу, решаю уравнения.');
    }
    if (/(что ты умеешь|кто ты|чем поможешь|что можешь|твои возможности)/.test(lower)) {
      return demoAnswer(q, 'Три способа', [
        { lead: 'Ответ:', text: ' помогаю тремя способами: «Снимок» — скриншот, фото или камера; Safari — ответ поверх страницы; «Поделиться» — из любого приложения.' },
        { text: 'Внутри — AI-модель, которую ты выбираешь и подключаешь сам. Снаружи — пчёлка-бот с характером.' },
        { text: 'Снять, спросить, получить ответ 🐝', bee: true }
      ], 'Снимок, Safari и «Поделиться».');
    }
    if (/(сколько стоит|цена|стоимость|подписк|платн|бесплатн|тариф)/.test(lower)) {
      return demoAnswer(q, 'Без подписки', [
        { lead: 'Ответ:', text: ' подписки нет. Запросы идут через AI-провайдера, которого ты подключил, и оплачиваются по его тарифу.' },
        { text: 'Настройки провайдера — в приложении: адрес API, модель и ключ доступа остаются у тебя.' },
        { text: 'Платишь провайдеру, не нам 🐝', bee: true }
      ], 'Платишь только провайдеру.');
    }
    if (/(когда выйдет|когда будет|app store|тестфлайт|testflight|релиз|скачать)/.test(lower)) {
      return demoAnswer(q, 'Скоро в TestFlight', [
        { lead: 'Ответ:', text: ' приложение готовится к бете в TestFlight. Ссылка появится здесь, когда бета откроется.' },
        { text: 'Пока можно потрогать демо на этой странице: оно показывает интерфейс и логику ответов.' },
        { text: 'Скоро прилечу на твой iPhone 🐝', bee: true }
      ], 'Ссылка появится здесь.');
    }
    if (/(данные|приватн|куда.*(уход|уходят)|трекер|аналитик|скриншот.*хранится)/.test(lower)) {
      return demoAnswer(q, 'Только провайдеру', [
        { lead: 'Ответ:', text: ' скриншоты уходят только AI-провайдеру, которого ты выбрал, и только когда ты сам нажимаешь «Спросить».' },
        { text: 'История хранится на iPhone. Приложение не собирает аналитику и не использует трекеры.' },
        { text: 'Твои данные — твои 🐝', bee: true }
      ], 'История — на устройстве.');
    }
    if (/(как работает|как это работает|safari|поделиться|share sheet)/.test(lower)) {
      return demoAnswer(q, 'Снять → спросить', [
        { lead: 'Ответ:', text: ' три движения: снять экран, спросить словами или без, получить ответ.' },
        { text: 'Ответ приходит в приложение, в Safari или в историю. Формат — квиз, подробно или коротко.' },
        { text: 'Три движения — и готово 🐝', bee: true }
      ], 'Снимок, вопрос, ответ.');
    }
    if (/(клетк|органоид|рибосом|белок|митохондр|биолог)/.test(lower)) {
      return demoAnswer(q, 'рибосома', DEMOS.biology.body, 'Собирает белок по инструкции мРНК.');
    }
    if (/(перевед|перевод|translate|английск)/.test(lower)) {
      if (/early bird/i.test(lower)) {
        return { ...DEMOS.translate, q };
      }
      return demoAnswer(q, 'Демо: один перевод', [
        { lead: 'Ответ:', text: ' в демо есть один перевод — «The early bird catches the worm».' },
        { text: 'Настоящий AI-бот переведёт текст со скриншота, фото или из буфера: покажи его на экране — и спроси.' },
        { text: 'Покажу перевод — без словаря 🐝', bee: true }
      ], 'Демо: один пример перевода.');
    }
    if (/(спасибо|благодар)/.test(lower)) {
      return demoAnswer(q, 'Пожалуйста 🐝', [
        { lead: 'Ответ:', text: ' пожалуйста! Обращайся — я всегда где-то рядом.' },
        { text: 'Если хочешь проверить меня на чём-то ещё, попробуй уравнение или вопрос про клетку.' },
        { text: 'Мёд, а не работа 🐝', bee: true }
      ], 'Пожалуйста! Обращайся.');
    }

    return fallbackAnswer(q);
  }

  function renderDemo(demo) {
    if (!demo || !answerBody) return;
    currentDemo = demo;
    if (answerQuestion) answerQuestion.textContent = demo.q;
    answerBody.textContent = '';
    demo.body.forEach((line) => {
      const p = document.createElement('p');
      p.className = line.bee ? 'ans-line bee-line' : 'ans-line';
      if (line.lead) {
        const strong = document.createElement('strong');
        strong.textContent = line.lead;
        p.append(strong);
      }
      p.append(document.createTextNode(line.text));
      answerBody.append(p);
    });
    if (phoneQ) phoneQ.textContent = demo.q;
    if (phoneA) phoneA.textContent = 'Ответ: ' + demo.direct;
    if (phoneNote) phoneNote.textContent = demo.phoneNote;
    if (answerSheet) answerSheet.classList.remove('is-thinking');
    if (thinking) thinking.hidden = true;
    if (copyBtn) {
      copyBtn.classList.remove('is-copied');
      if (copyLabel) copyLabel.textContent = 'Копировать';
    }
  }

  function queueDemo(demo, instant) {
    if (!demo) return;
    demoTone += 1;
    const tone = demoTone;
    window.clearTimeout(demoTimer);
    if (instant || isShot || reduceMotion || !thinking || !answerSheet) {
      renderDemo(demo);
      return;
    }
    if (answerQuestion) answerQuestion.textContent = demo.q;
    if (phoneQ) phoneQ.textContent = demo.q;
    if (phoneA) phoneA.textContent = '…';
    if (phoneNote) phoneNote.textContent = 'AI-бот думает…';
    answerSheet.classList.add('is-thinking');
    thinking.hidden = false;
    demoTimer = window.setTimeout(() => {
      if (tone !== demoTone) return;
      renderDemo(demo);
    }, 480);
  }

  function selectDemo(key, instant) {
    const demo = DEMOS[key];
    if (!demo) return;
    chips.forEach((chip) => {
      const on = chip.dataset.demo === key;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    queueDemo(demo, instant);
  }

  function askDemo(raw) {
    const question = raw.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!question) {
      if (askInput) askInput.focus();
      return;
    }
    chips.forEach((chip) => {
      chip.classList.remove('is-active');
      chip.setAttribute('aria-pressed', 'false');
    });
    queueDemo(buildAnswer(question), false);
    if (askInput) askInput.value = '';
    if (answerSheet && answerSheet.getBoundingClientRect().bottom > window.innerHeight - 24) {
      answerSheet.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-on');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('is-on'), 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      area.remove();
      if (ok) resolve();
      else reject(new Error('copy failed'));
    });
  }

  function setupDemo() {
    chips.forEach((chip) => {
      chip.addEventListener('click', () => selectDemo(chip.dataset.demo, false));
    });
    if (askForm) {
      askForm.addEventListener('submit', (event) => {
        event.preventDefault();
        askDemo(askInput ? askInput.value : '');
      });
    }
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const demo = currentDemo;
        if (!demo) return;
        const text = demo.body.map((line) => (line.lead ? line.lead : '') + line.text).join('\n');
        copyText(text).then(() => {
          copyBtn.classList.add('is-copied');
          if (copyLabel) copyLabel.textContent = 'Скопировано';
          showToast('Ответ скопирован');
          window.clearTimeout(copyTimer);
          copyTimer = window.setTimeout(() => {
            copyBtn.classList.remove('is-copied');
            if (copyLabel) copyLabel.textContent = 'Копировать';
          }, 1800);
        }).catch(() => showToast('Не удалось скопировать'));
      });
    }
    const initial = isShot && DEMOS[params.get('demo')] ? params.get('demo') : 'equation';
    selectDemo(initial, true);
  }

  function setupDrag() {
    if (!phone || !finePointer) return;
    let pointerId = null;
    let lastX = 0;
    let moved = 0;

    phone.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || pointerId !== null) return;
      pointerId = e.pointerId;
      lastX = e.clientX;
      moved = 0;
      dragging = true;
      phone.setPointerCapture(pointerId);
      if (dragHint) dragHint.classList.add('is-hidden');
    });

    phone.addEventListener('pointermove', (e) => {
      if (pointerId !== e.pointerId) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      moved += Math.abs(dx);
      dragRot = clamp(dragRot + dx * 0.32, -52, 52);
    });

    function endDrag(e) {
      if (pointerId !== e.pointerId) return;
      if (phone.hasPointerCapture(pointerId)) phone.releasePointerCapture(pointerId);
      pointerId = null;
      dragging = false;
      if (moved < 6) dragRot *= 0.6;
    }
    phone.addEventListener('pointerup', endDrag);
    phone.addEventListener('pointercancel', endDrag);
    phone.addEventListener('lostpointercapture', () => {
      pointerId = null;
      dragging = false;
    });
  }

  function onResize() {
    measure();
    setupMarquee();
    if (isShot || reduceMotion) {
      current = { ...target };
      applyPhone(performance.now());
    }
  }

  function init() {
    if (!phone || !stage) return;
    measure();
    setupMarquee();
    setupReveal();
    setupMenu();
    setupDemo();
    setupDrag();
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        measure();
        setupMarquee();
        if (isShot || reduceMotion) {
          current = { ...target };
          applyPhone(performance.now());
        }
      }).catch(() => {});
    }
    window.addEventListener('load', () => {
      measure();
      setupMarquee();
      if (isShot || reduceMotion) {
        current = { ...target };
        applyPhone(performance.now());
      }
    }, { once: true });
    requestAnimationFrame((now) => {
      last = now;
      frame(now);
    });
  }

  init();
})();
