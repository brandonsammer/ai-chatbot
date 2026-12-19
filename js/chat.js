(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  const log = $('chatLog');
  const panel = $('chatPanel');
  const form = $('composer');
  const input = $('chatInput');
  const sendBtn = $('sendBtn');
  const photoInput = $('photoInput');
  const fileInput = $('fileInput');
  const photoBtn = $('photoBtn');
  const fileBtn = $('fileBtn');
  const attachBar = $('attachments');
  const clearBtn = $('clearChat');
  const dropZone = $('dropZone');
  const toast = $('toast');

  const MAX_FILES = 3;
  const MAX_IMAGES = 2;
  const MAX_PDFS = 1;
  const MAX_FILE_SIZE = 8 * 1024 * 1024;
  const MAX_PDF_BYTES = 2.5 * 1024 * 1024;
  const MAX_TEXT_CHARS = 24000;
  const MAX_TEXT_TOTAL = 40000;
  const MAX_INLINE_CHARS = 3800000;
  const MAX_IMAGE_CHARS = 1200000;
  const MAX_IMAGE_EDGE = 1568;
  const MAX_MESSAGE = 2000;
  const MAX_HISTORY = 16;

  const pending = [];
  const history = [];
  const objectUrls = new Set();
  let replyChain = Promise.resolve();
  let epoch = 0;
  let typingEl = null;
  let typingTimers = [];
  let toastTimer = 0;
  let dragDepth = 0;
  let uid = 0;
  let lastFailed = null;

  const TEXT_EXTENSIONS = new Set([
    'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'js', 'mjs', 'cjs',
    'ts', 'tsx', 'jsx', 'css', 'scss', 'less', 'html', 'htm', 'xml', 'yml', 'yaml',
    'svg', 'log', 'ini', 'cfg', 'conf', 'py', 'rb', 'go', 'rs', 'java', 'c', 'h',
    'cpp', 'hpp', 'cs', 'php', 'sh', 'bash', 'ps1', 'sql', 'swift', 'kt', 'kts',
    'gradle', 'toml', 'env', 'gitignore', 'dockerfile'
  ]);

  const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg']);

  class ChatError extends Error {
    constructor(message, status, code) {
      super(message);
      this.status = status || 0;
      this.code = code || '';
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name, className) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', className ? 'icon ' + className : 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-' + name);
    svg.append(use);
    return svg;
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 * 1024) {
      const kb = bytes / 1024;
      return (kb < 10 ? kb.toFixed(1).replace('.', ',') : String(Math.round(kb))) + ' КБ';
    }
    return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' МБ';
  }

  function formatTime() {
    return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function shorten(value, max) {
    return value.length > max ? value.slice(0, max - 1) + '…' : value;
  }

  function extensionOf(name) {
    const dot = name.lastIndexOf('.');
    if (dot < 0 || dot === name.length - 1) return 'FILE';
    const ext = name.slice(dot + 1).toLowerCase();
    const map = {
      jpeg: 'JPG', jpg: 'JPG', png: 'PNG', webp: 'WEBP', gif: 'GIF', svg: 'SVG',
      pdf: 'PDF', doc: 'DOC', docx: 'DOC', xls: 'XLS', xlsx: 'XLS',
      ppt: 'PPT', pptx: 'PPT', txt: 'TXT', md: 'MD', csv: 'CSV', json: 'JSON',
      js: 'JS', ts: 'TS', css: 'CSS', html: 'HTML', zip: 'ZIP', rar: 'RAR'
    };
    return map[ext] || ext.slice(0, 4).toUpperCase();
  }

  function scrollBottom(behavior) {
    if (!log) return;
    log.scrollTo({
      top: log.scrollHeight,
      behavior: behavior || (reduceMotion ? 'auto' : 'smooth')
    });
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-on'), 2600);
  }

  function isImageFile(file) {
    if (file.type && file.type.indexOf('image/') === 0) return true;
    const ext = extensionOf(file.name).toLowerCase();
    return IMAGE_EXTENSIONS.has(ext);
  }

  function isPdfFile(file) {
    return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  }

  function isTextFile(file) {
    if (file.type && (
      file.type.indexOf('text/') === 0 ||
      file.type === 'application/json' ||
      file.type === 'application/xml' ||
      file.type === 'application/javascript' ||
      file.type === 'application/x-javascript' ||
      file.type === 'application/typescript' ||
      file.type === 'application/x-sh' ||
      file.type === 'application/sql'
    )) return true;
    const ext = extensionOf(file.name).toLowerCase();
    return TEXT_EXTENSIONS.has(ext);
  }

  function kindOf(file) {
    if (isPdfFile(file)) return 'pdf';
    if (isImageFile(file)) return 'image';
    if (isTextFile(file)) return 'text';
    return 'other';
  }

  function countKind(kind) {
    return pending.filter((att) => att.kind === kind).length;
  }

  function makeUrl(file) {
    const url = URL.createObjectURL(file);
    objectUrls.add(url);
    return url;
  }

  function revokeUrl(url) {
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrls.delete(url);
  }

  function makeAttachment(file) {
    const kind = kindOf(file);
    return {
      id: ++uid,
      file,
      kind,
      url: kind === 'image' ? makeUrl(file) : null
    };
  }

  /* ---------- Files to model input ---------- */

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  }

  async function imageToDataUrl(file) {
    const url = makeUrl(file);
    try {
      const img = await loadImage(url);
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) throw new Error('image');

      const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));

      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let quality = 0.86;
      let data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > MAX_IMAGE_CHARS && quality > 0.5) {
        quality -= 0.12;
        data = canvas.toDataURL('image/jpeg', quality);
      }

      if (data.length > MAX_IMAGE_CHARS) {
        const small = document.createElement('canvas');
        const shrink = Math.sqrt(MAX_IMAGE_CHARS / data.length) * 0.95;
        small.width = Math.max(1, Math.round(canvas.width * shrink));
        small.height = Math.max(1, Math.round(canvas.height * shrink));
        const sctx = small.getContext('2d');
        if (!sctx) throw new Error('canvas');
        sctx.fillStyle = '#FFFFFF';
        sctx.fillRect(0, 0, small.width, small.height);
        sctx.drawImage(canvas, 0, 0, small.width, small.height);
        data = small.toDataURL('image/jpeg', 0.7);
      }

      if (data.length > MAX_IMAGE_CHARS) throw new Error('image');
      return data;
    } finally {
      revokeUrl(url);
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        if (comma < 0) {
          reject(new Error('read'));
          return;
        }
        resolve(result.slice(comma + 1));
      };
      reader.onerror = () => reject(reader.error || new Error('read'));
      reader.readAsDataURL(file);
    });
  }

  async function readTextFile(file, maxChars) {
    const text = await file.text();
    if (text.length <= maxChars) return text;
    return text.slice(0, maxChars) + '\n[…файл сокращён до ' + maxChars + ' символов]';
  }

  async function buildRequest(text, attachments) {
    const images = [];
    const files = [];
    const notes = [];
    const textParts = [];
    let inlineChars = 0;
    let textBudget = MAX_TEXT_TOTAL;

    for (const att of attachments) {
      if (att.kind === 'image') {
        try {
          const data = await imageToDataUrl(att.file);
          inlineChars += data.length;
          if (inlineChars > MAX_INLINE_CHARS) {
            throw new ChatError('Вложения слишком большие. Убери одно фото или PDF.', 413);
          }
          images.push(data);
        } catch (err) {
          if (err instanceof ChatError) throw err;
          notes.push('Изображение «' + att.file.name + '» не удалось прочитать.');
        }
        continue;
      }

      if (att.kind === 'pdf') {
        const data = await fileToBase64(att.file);
        inlineChars += data.length;
        if (inlineChars > MAX_INLINE_CHARS) {
          throw new ChatError('Вложения слишком большие. Убери одно фото или PDF.', 413);
        }
        files.push({ mimeType: 'application/pdf', data });
        continue;
      }

      if (att.kind === 'text') {
        try {
          const raw = await readTextFile(att.file, Math.min(MAX_TEXT_CHARS, textBudget));
          textBudget -= raw.length;
          textParts.push('Файл «' + att.file.name + '»:\n' + raw);
        } catch (err) {
          notes.push('Файл «' + att.file.name + '» не удалось прочитать.');
        }
      }
    }

    let content = String(text || '').trim();
    if (textParts.length) {
      content = (content ? content + '\n\n' : '') + textParts.join('\n\n');
    }
    if (notes.length) {
      content = (content ? content + '\n\n' : '') + '[' + notes.join(' ') + ']';
    }
    if (!content && attachments.length) {
      content = 'Посмотри на вложение и помоги с тем, что на нём.';
    }
    if (!content) throw new ChatError('Напиши сообщение или прикрепи файл.', 400);

    return { content, images, files };
  }

  /* ---------- Rich answer rendering ---------- */

  function appendInline(parent, source) {
    const text = String(source);
    const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`)/g;
    let last = 0;
    let match;

    while ((match = pattern.exec(text))) {
      if (match.index > last) {
        parent.append(document.createTextNode(text.slice(last, match.index)));
      }
      const token = match[0];
      if (token.startsWith('`')) {
        parent.append(el('code', 'chat-inline-code', token.slice(1, -1)));
      } else {
        const strong = el('strong');
        appendInline(strong, token.slice(2, -2));
        parent.append(strong);
      }
      last = match.index + token.length;
    }

    if (last < text.length) {
      parent.append(document.createTextNode(text.slice(last)));
    }
  }

  function renderRich(bubble, text) {
    const source = String(text || '').replace(/\r\n?/g, '\n');
    const lines = source.split('\n');
    let index = 0;
    let list = null;
    let listTag = '';
    let paragraph = [];

    const pushBlock = (node) => {
      node.classList.add('chat-reveal');
      bubble.append(node);
    };

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = el('p');
      appendInline(p, paragraph.join('\n'));
      pushBlock(p);
      paragraph = [];
    };

    const flushList = () => {
      if (!list) return;
      pushBlock(list);
      list = null;
      listTag = '';
    };

    while (index < lines.length) {
      const line = lines[index].trim();

      if (line.startsWith('```')) {
        flushParagraph();
        flushList();
        const code = [];
        index += 1;
        while (index < lines.length && !lines[index].trim().startsWith('```')) {
          code.push(lines[index]);
          index += 1;
        }
        index += 1;
        const pre = el('pre', 'chat-code');
        pre.append(el('code', null, code.join('\n')));
        pushBlock(pre);
        continue;
      }

      if (!line) {
        flushParagraph();
        flushList();
        index += 1;
        continue;
      }

      const bullet = line.match(/^[-*•]\s+(.+)$/);
      if (bullet) {
        flushParagraph();
        if (!list || listTag !== 'ul') {
          flushList();
          list = el('ul', 'chat-list');
          listTag = 'ul';
        }
        const item = el('li');
        appendInline(item, bullet[1]);
        list.append(item);
        index += 1;
        continue;
      }

      const ordered = line.match(/^\d{1,2}[.)]\s+(.+)$/);
      if (ordered) {
        flushParagraph();
        if (!list || listTag !== 'ol') {
          flushList();
          list = el('ol', 'chat-list');
          listTag = 'ol';
        }
        const item = el('li');
        appendInline(item, ordered[1]);
        list.append(item);
        index += 1;
        continue;
      }

      const heading = line.match(/^#{1,4}\s+(.+)$/);
      if (heading) {
        flushParagraph();
        flushList();
        const p = el('p', 'chat-heading');
        appendInline(p, heading[1]);
        pushBlock(p);
        index += 1;
        continue;
      }

      flushList();
      paragraph.push(line);
      index += 1;
    }

    flushParagraph();
    flushList();

    if (!bubble.childNodes.length) {
      const p = el('p');
      appendInline(p, source || '…');
      pushBlock(p);
    }
  }

  function revealBlocks(bubble) {
    if (reduceMotion) return;
    const blocks = Array.from(bubble.children).filter((node) => node.classList.contains('chat-reveal'));
    blocks.forEach((block, index) => {
      block.style.setProperty('--reveal-delay', Math.min(index * 55, 440) + 'ms');
    });
  }

  /* ---------- Messages ---------- */

  function addDay() {
    const day = el('div', 'chat-day', 'Сегодня');
    log.append(day);
  }

  function addAssistantMessage(reply) {
    const row = el('div', 'msg msg--bot');
    const avatar = el('img', 'msg__avatar');
    avatar.src = '/assets/avatar.webp';
    avatar.alt = '';
    avatar.width = 30;
    avatar.height = 30;

    const body = el('div', 'msg__body');
    const bubble = el('div', 'chat-bubble chat-bubble--bot' + (reply.error ? ' chat-bubble--error' : ''));
    renderRich(bubble, reply.text || '');

    const chips = [];
    (reply.chips || []).forEach((text) => chips.push({ label: text, prompt: text }));
    if (reply.retry) chips.push({ label: 'Повторить', action: 'retry' });

    if (chips.length) {
      const wrap = el('div', 'chat-bubble__chips');
      chips.forEach((chip) => {
        const button = el('button', 'chat-bubble__chip', chip.label);
        button.type = 'button';
        if (chip.action) button.dataset.action = chip.action;
        if (chip.prompt) button.dataset.prompt = chip.prompt;
        wrap.append(button);
      });
      bubble.append(wrap);
    }

    body.append(bubble, el('div', 'msg__meta', formatTime()));
    row.append(avatar, body);
    log.append(row);
    revealBlocks(bubble);
    scrollBottom();
    return row;
  }

  function addUserMessage(text, attachments) {
    const row = el('div', 'msg msg--user');
    const body = el('div', 'msg__body');

    if (attachments.length) {
      const wrap = el('div', 'msg__attachments');
      attachments.forEach((att) => wrap.append(renderAttachment(att, false)));
      body.append(wrap);
    }

    if (text) {
      const bubble = el('div', 'chat-bubble chat-bubble--user');
      bubble.textContent = text;
      body.append(bubble);
    }

    body.append(el('div', 'msg__meta', formatTime()));
    row.append(body);
    log.append(row);
    scrollBottom();
    return row;
  }

  function renderAttachment(att, removable) {
    const image = att.kind === 'image';
    const item = el('div', 'attachment ' + (image ? 'attachment--image' : 'attachment--file'));

    if (image) {
      const link = el('a');
      link.href = att.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.setAttribute('aria-label', 'Открыть изображение ' + att.file.name);

      const img = el('img');
      img.src = att.url;
      img.alt = att.file.name;
      img.loading = 'lazy';
      img.addEventListener('load', () => {
        if (!removable) scrollBottom('auto');
      }, { once: true });

      link.append(img);
      item.append(link, el('span', 'attachment__name', att.file.name));
    } else {
      const info = el('div', 'attachment__info');
      info.append(
        el('strong', null, att.file.name),
        el('small', null, formatSize(att.file.size))
      );
      item.append(el('span', 'attachment__ext', extensionOf(att.file.name)), info);
    }

    if (removable) {
      const remove = el('button', 'attachment__remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Убрать ' + att.file.name);
      remove.append(icon('close'));
      remove.addEventListener('click', () => removeAttachment(att.id));
      item.append(remove);
    }

    return item;
  }

  function renderAttachmentsBar() {
    if (!attachBar) return;
    attachBar.textContent = '';
    if (!pending.length) {
      attachBar.hidden = true;
      return;
    }
    attachBar.hidden = false;
    pending.forEach((att) => attachBar.append(renderAttachment(att, true)));
  }

  function removeAttachment(id) {
    const index = pending.findIndex((att) => att.id === id);
    if (index < 0) return;
    const removed = pending.splice(index, 1)[0];
    revokeUrl(removed.url);
    renderAttachmentsBar();
    updateSendState();
  }

  function showTyping() {
    hideTyping();
    const row = el('div', 'msg msg--bot msg--typing');
    const avatar = el('img', 'msg__avatar');
    avatar.src = '/assets/avatar.webp';
    avatar.alt = '';
    avatar.width = 30;
    avatar.height = 30;

    const body = el('div', 'msg__body');
    const bubble = el('div', 'chat-bubble chat-bubble--bot');
    bubble.setAttribute('role', 'status');
    const label = el('span', null, 'AI-бот печатает');
    const dots = el('span', 'typing-dots');
    dots.append(el('span'), el('span'), el('span'));
    bubble.append(label, dots);

    body.append(bubble);
    row.append(avatar, body);
    log.append(row);
    log.setAttribute('aria-busy', 'true');
    typingEl = row;

    typingTimers = [
      window.setTimeout(() => {
        if (typingEl === row) label.textContent = 'AI-бот думает…';
      }, 9000),
      window.setTimeout(() => {
        if (typingEl === row) label.textContent = 'Модель отвечает…';
      }, 22000)
    ];

    scrollBottom();
    return row;
  }

  function hideTyping(node) {
    typingTimers.forEach((id) => window.clearTimeout(id));
    typingTimers = [];
    const target = node || typingEl;
    if (target && target.parentNode) target.remove();
    if (!node || node === typingEl) typingEl = null;
    if (log) log.setAttribute('aria-busy', 'false');
  }

  /* ---------- API ---------- */

  async function requestChat(messages, images, files) {
    const trimmed = messages.slice(-MAX_HISTORY);
    while (trimmed.length && trimmed[0].role === 'assistant') trimmed.shift();

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 65000);
    let resp;

    try {
      resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: trimmed, images: images || [], files: files || [] }),
        signal: controller.signal
      });
    } catch (err) {
      const aborted = err && err.name === 'AbortError';
      throw new ChatError(
        aborted
          ? 'Ответ идёт слишком долго. Попробуй ещё раз через минуту.'
          : 'Не получилось связаться с сервером. Проверь интернет и попробуй ещё раз.',
        0,
        aborted ? 'timeout' : 'network'
      );
    } finally {
      window.clearTimeout(timer);
    }

    let data = null;
    try {
      data = await resp.json();
    } catch (err) {
      data = null;
    }

    if (!resp.ok) {
      if (resp.status === 504) {
        throw new ChatError('Модель не успела ответить. Попробуй ещё раз через минуту.', 504, 'timeout');
      }
      const message = data && typeof data.error === 'string' ? data.error : '';
      throw new ChatError(message || 'Не получилось ответить. Попробуй ещё раз.', resp.status);
    }

    const text = data && typeof data.text === 'string' ? data.text.trim() : '';
    if (!text) {
      throw new ChatError('Модель вернула пустой ответ. Попробуй переформулировать.', 502);
    }
    return text;
  }

  function errorReply(err) {
    const status = err && err.status;
    const code = err && err.code;

    if (code === 'timeout' || code === 'network') {
      return { text: err.message, error: true, retry: true };
    }
    if (status === 429) {
      return { text: err.message || 'Слишком много сообщений. Подожди пару минут.', error: true, retry: true };
    }
    if (status === 451) {
      return { text: err.message || 'Не могу ответить на этот запрос. Спроси иначе.', error: true, retry: false };
    }
    if (status === 413) {
      return { text: err.message || 'Слишком большой запрос. Убери вложение или сократи текст.', error: true, retry: false };
    }
    if (status === 400) {
      return { text: err.message || 'Некорректный запрос. Попробуй иначе.', error: true, retry: false };
    }
    if (status === 500) {
      return { text: 'AI-сервис недоступен. Попробуй позже.', error: true, retry: false };
    }
    if (status === 502) {
      return { text: err.message || 'Модель ответила пусто. Попробуй ещё раз.', error: true, retry: true };
    }
    return {
      text: (err && err.message) || 'Модель сейчас перегружена. Попробуй ещё раз через минуту.',
      error: true,
      retry: true
    };
  }

  async function respond(text, attachments, currentEpoch) {
    if (currentEpoch !== epoch) return;
    const typing = showTyping();
    let payload;

    try {
      payload = await buildRequest(text, attachments);
    } catch (err) {
      if (currentEpoch !== epoch) return;
      hideTyping(typing);
      addAssistantMessage(errorReply(err));
      return;
    }

    if (currentEpoch !== epoch) {
      hideTyping(typing);
      return;
    }

    const historyLength = history.length;
    history.push({ role: 'user', content: payload.content });

    try {
      const reply = await requestChat(history, payload.images, payload.files);
      if (currentEpoch !== epoch) return;
      hideTyping(typing);
      history.push({ role: 'assistant', content: reply });
      if (history.length > 24) history.splice(0, history.length - 24);
      addAssistantMessage({ text: reply });
    } catch (err) {
      if (currentEpoch !== epoch) return;
      hideTyping(typing);
      history.length = historyLength;
      const friendly = errorReply(err);
      const row = addAssistantMessage(friendly);
      if (friendly.retry) {
        lastFailed = {
          content: payload.content,
          images: payload.images,
          files: payload.files,
          historyLength,
          row
        };
      }
    }
  }

  function clearRetry() {
    lastFailed = null;
    if (!log) return;
    log.querySelectorAll('.chat-bubble__chip[data-action="retry"]').forEach((chip) => chip.remove());
  }

  function retryLast() {
    if (!lastFailed) return;
    const attempt = lastFailed;
    lastFailed = null;
    if (attempt.row && attempt.row.parentNode) attempt.row.remove();

    history.length = attempt.historyLength;
    history.push({ role: 'user', content: attempt.content });

    const currentEpoch = epoch;
    replyChain = replyChain.then(async () => {
      if (currentEpoch !== epoch) return;
      const typing = showTyping();
      try {
        const reply = await requestChat(history, attempt.images, attempt.files);
        if (currentEpoch !== epoch) {
          hideTyping(typing);
          return;
        }
        hideTyping(typing);
        history.push({ role: 'assistant', content: reply });
        if (history.length > 24) history.splice(0, history.length - 24);
        addAssistantMessage({ text: reply });
      } catch (err) {
        if (currentEpoch !== epoch) {
          hideTyping(typing);
          return;
        }
        hideTyping(typing);
        history.length = attempt.historyLength;
        const friendly = errorReply(err);
        const row = addAssistantMessage(friendly);
        if (friendly.retry) {
          lastFailed = {
            content: attempt.content,
            images: attempt.images,
            files: attempt.files,
            historyLength: attempt.historyLength,
            row
          };
        }
      }
    }).catch(() => {});
  }

  /* ---------- Composer ---------- */

  function updateSendState() {
    if (!sendBtn || !input) return;
    sendBtn.disabled = !input.value.trim() && !pending.length;
  }

  function resizeInput() {
    if (!input) return;
    input.style.height = 'auto';
    const height = Math.min(input.scrollHeight, 132);
    input.style.height = height + 'px';
    input.style.overflowY = input.scrollHeight > 132 ? 'auto' : 'hidden';
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let added = 0;

    for (const file of files) {
      if (pending.length >= MAX_FILES) {
        showToast('Можно прикрепить не больше 3 файлов');
        break;
      }

      const kind = kindOf(file);
      if (kind === 'other') {
        showToast('Поддерживаются фото, PDF и текстовые файлы');
        continue;
      }
      if (kind === 'image' && countKind('image') >= MAX_IMAGES) {
        showToast('Можно прикрепить не больше 2 фото');
        continue;
      }
      if (kind === 'pdf' && countKind('pdf') >= MAX_PDFS) {
        showToast('Можно прикрепить один PDF');
        continue;
      }
      if (kind === 'pdf' && file.size > MAX_PDF_BYTES) {
        showToast('PDF больше 2,5 МБ — пришли файл меньше');
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        showToast('«' + shorten(file.name, 30) + '» больше 8 МБ');
        continue;
      }

      const duplicate = pending.some((att) =>
        att.file.name === file.name &&
        att.file.size === file.size &&
        att.file.lastModified === file.lastModified
      );
      if (duplicate) {
        showToast('Этот файл уже прикреплён');
        continue;
      }

      pending.push(makeAttachment(file));
      added += 1;
    }

    if (added) {
      renderAttachmentsBar();
      updateSendState();
      showToast(added === 1 ? 'Файл прикреплён' : 'Файлы прикреплены');
      if (finePointer && input) input.focus();
    }
  }

  function sendMessage(text, attachments, options) {
    const clearInput = !options || options.clearInput !== false;
    const clean = String(text || '').replace(/\r\n?/g, '\n').trim();
    const files = attachments || [];

    if (!clean && !files.length) {
      if (input) input.focus();
      return;
    }
    if (clean.length > MAX_MESSAGE) {
      showToast('Сообщение слишком длинное');
      return;
    }

    clearRetry();
    addUserMessage(clean, files);
    if (clearInput && input) {
      input.value = '';
      resizeInput();
    }
    updateSendState();

    const currentEpoch = epoch;
    replyChain = replyChain
      .then(() => respond(clean, files, currentEpoch))
      .catch(() => {});
  }

  function resetLog() {
    hideTyping();
    log.textContent = '';
    history.length = 0;
    lastFailed = null;
    addDay();
    addAssistantMessage({
      text: 'Привет! Я AI-бот 🐝\n\nПиши вопрос текстом, прикрепляй фото, PDF или текстовый файл — отвечу и честно скажу, если чего-то не видно.\n\nИстория живёт до закрытия вкладки.',
      chips: [
        'Реши 3x + 7 = 22',
        'Почему небо голубое?',
        'Что ты умеешь?',
        'Переведи: The early bird catches the worm'
      ]
    });
    log.scrollTop = 0;
  }

  function clearChat() {
    epoch += 1;
    replyChain = Promise.resolve();
    pending.splice(0).forEach((att) => revokeUrl(att.url));
    renderAttachmentsBar();
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.clear();
    resetLog();
    if (input) input.value = '';
    resizeInput();
    updateSendState();
    showToast('Чат очищен');
    if (finePointer && input) input.focus();
  }

  /* ---------- Events ---------- */

  if (photoBtn && photoInput) {
    photoBtn.addEventListener('click', () => photoInput.click());
    photoInput.addEventListener('change', () => {
      addFiles(photoInput.files);
      photoInput.value = '';
    });
  }

  if (fileBtn && fileInput) {
    fileBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      addFiles(fileInput.files);
      fileInput.value = '';
    });
  }

  if (input) {
    input.addEventListener('input', () => {
      resizeInput();
      updateSendState();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
  }

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value;
      const attachments = pending.slice();
      if (!text.trim() && !attachments.length) {
        input.focus();
        return;
      }
      pending.length = 0;
      renderAttachmentsBar();
      sendMessage(text, attachments);
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', clearChat);
  }

  if (log) {
    log.addEventListener('click', (event) => {
      const chip = event.target.closest('.chat-bubble__chip');
      if (!chip || !log.contains(chip)) return;
      if (chip.dataset.action === 'retry') {
        chip.disabled = true;
        retryLast();
        return;
      }
      if (chip.dataset.prompt) {
        chip.disabled = true;
        sendMessage(chip.dataset.prompt, [], { clearInput: false });
      }
    });
  }

  function hasFiles(event) {
    const transfer = event.dataTransfer;
    if (!transfer) return false;
    return Array.from(transfer.types || []).indexOf('Files') !== -1;
  }

  if (panel) {
    panel.addEventListener('dragenter', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      if (dropZone) dropZone.hidden = false;
    });

    panel.addEventListener('dragover', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });

    panel.addEventListener('dragleave', (event) => {
      if (!hasFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && dropZone) dropZone.hidden = true;
    });

    panel.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      if (dropZone) dropZone.hidden = true;
      addFiles(event.dataTransfer.files);
    });
  }

  window.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault();
  });
  window.addEventListener('drop', (event) => {
    if (hasFiles(event)) event.preventDefault();
  });

  document.addEventListener('paste', (event) => {
    const files = event.clipboardData && event.clipboardData.files;
    if (!files || !files.length) return;
    event.preventDefault();
    addFiles(files);
  });

  const narrowQuery = window.matchMedia('(max-width: 360px)');

  function syncPlaceholder() {
    if (!input) return;
    input.placeholder = narrowQuery.matches ? 'Сообщение…' : 'Спроси AI-бота…';
    resizeInput();
  }

  let lastViewportHeight = window.innerHeight;

  function syncViewport() {
    const viewport = window.visualViewport;
    const height = viewport ? viewport.height : window.innerHeight;
    if (height <= 0) return;

    // iOS Safari may also scroll the document when the keyboard opens.
    // The chat page never scrolls, so put it back before measuring the pan.
    if (viewport && height < lastViewportHeight - 120 && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
    if (viewport) lastViewportHeight = height;

    // iOS Safari pans the visual viewport down to reveal the focused input.
    // Compensate for that pan: the page grows by offsetTop and the content
    // starts below it, so the chat fills exactly the visible area above the
    // keyboard instead of ending one accessory-bar height too early.
    const offset = viewport ? Math.max(0, viewport.offsetTop) : 0;
    const maxOffset = Math.max(0, window.innerHeight - height);
    const safeOffset = Math.min(offset, maxOffset);
    const occlusion = Math.max(0, Math.round(window.innerHeight - height - offset));
    const root = document.documentElement;
    root.style.setProperty('--chat-vh', Math.round(height + safeOffset) + 'px');
    root.style.setProperty('--chat-offset', Math.round(safeOffset) + 'px');
    root.classList.toggle('chat-keyboard-open', occlusion > 120);
    root.classList.toggle('chat-keyboard-tight', occlusion > 120 && height <= 340);
    root.classList.toggle('chat-keyboard-tiny', occlusion > 120 && height <= 240);
  }

  syncPlaceholder();
  if (typeof narrowQuery.addEventListener === 'function') {
    narrowQuery.addEventListener('change', syncPlaceholder);
  }

  syncViewport();
  window.addEventListener('resize', syncViewport);
  window.addEventListener('pageshow', syncViewport);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
    window.visualViewport.addEventListener('scroll', syncViewport);
  }
  if (input) {
    input.addEventListener('focus', () => {
      syncViewport();
      window.setTimeout(syncViewport, 120);
      window.setTimeout(syncViewport, 360);
    });
    input.addEventListener('blur', () => {
      window.setTimeout(syncViewport, 80);
    });
  }

  resetLog();
  resizeInput();
  updateSendState();
})();
