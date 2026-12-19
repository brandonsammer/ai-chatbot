'use strict';

/**
 * POST /api/chat
 * Body: {
 *   messages: [{ role: 'user' | 'assistant', content: string }],
 *   images?: string[],                       // data:image/...;base64,...
 *   files?: [{ mimeType: 'application/pdf', data: string }]
 * }
 * Reply: { text: string }
 *
 * The key never reaches the browser: it lives in the GEMINI_API_KEY env var.
 */

const MODEL_CHAIN = (process.env.GEMINI_MODELS || [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
].join(','))
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

const MODEL_TIMEOUTS = [6000, 4000, 4000, 6000, 6000, 8000, 10000];
const NO_ZERO_THINKING = new Set(['gemini-3.5-flash-lite']);

const SYSTEM_PROMPT = [
  'Ты — AI Чат-бот, тёплая и остроумная пчёлка-помощник.',
  'Отвечай по-русски, дружелюбно, по делу и без воды. Одна добрая шутка лучше десяти.',
  'Форматирование: обычный текст и лёгкий markdown — **жирный**, `код`, списки через «-». Формулы пиши простым текстом в обратных кавычках, без LaTeX.',
  'Таблицы не рисуй: перечисляй пунктами. Заголовки не нужны — достаточно абзацев.',
  'Если приложено изображение — рассмотри его и ответь по содержимому. Если приложен PDF — прочитай его.',
  'Если приложен текстовый файл — используй его содержимое. Если формат не поддержан, честно скажи об этом.',
  'Если данных не хватает или что-то не видно — скажи честно и попроси уточнение. Не выдумывай факты, ссылки, цены и даты.',
  'Ты работаешь в веб-чате, а не в приложении: не обещай функций, которых здесь нет. Про App Store и TestFlight говори честно: бета ещё не открыта, ссылки пока нет.',
  'Не проси пароли, ключи и другие секреты. По медицине, праву и финансам давай общие сведения и советуй обратиться к специалисту.',
  'Обычный ответ — до 300 слов. Если просят подробнее, можно больше.'
].join('\n');

const LIMITS = {
  messages: 16,
  chars: 60000,
  images: 2,
  files: 1,
  imageChars: 1800000,
  fileChars: 3600000,
  inlineChars: 4000000,
  outputTokens: 1400
};

const RATE = {
  windowMs: 10 * 60 * 1000,
  max: 16,
  dailyMax: Math.max(1, Number(process.env.CHAT_DAILY_LIMIT) || 250)
};

const buckets = new Map();
let dayStamp = '';
let dayCount = 0;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkRate(ip) {
  const now = Date.now();
  const recent = (buckets.get(ip) || []).filter((time) => now - time < RATE.windowMs);
  if (recent.length >= RATE.max) {
    const retry = Math.ceil((RATE.windowMs - (now - recent[0])) / 1000);
    return { ok: false, retry };
  }
  recent.push(now);
  buckets.set(ip, recent);
  if (buckets.size > 5000) {
    for (const [key, times] of buckets) {
      if (!times.length || now - times[times.length - 1] > RATE.windowMs) buckets.delete(key);
    }
  }
  return { ok: true };
}

function checkDaily() {
  const stamp = new Date().toISOString().slice(0, 10);
  if (stamp !== dayStamp) {
    dayStamp = stamp;
    dayCount = 0;
  }
  if (dayCount >= RATE.dailyMax) return false;
  dayCount += 1;
  return true;
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (err) {
      throw new HttpError(400, 'Некорректный запрос.');
    }
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4_500_000) throw new HttpError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  if (!size) throw new HttpError(400, 'Пустой запрос.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (err) {
    throw new HttpError(400, 'Некорректный запрос.');
  }
}

function normalizePayload(raw) {
  if (!raw || !Array.isArray(raw.messages) || !raw.messages.length) {
    throw new HttpError(400, 'Нет сообщения.');
  }
  if (raw.messages.length > LIMITS.messages) {
    throw new HttpError(400, 'Слишком длинная история.');
  }

  let total = 0;
  const messages = raw.messages.map((message) => {
    const role = message && message.role === 'assistant' ? 'assistant' : 'user';
    const content = typeof message?.content === 'string' ? message.content.trim() : '';
    if (!content) throw new HttpError(400, 'Пустое сообщение.');
    total += content.length;
    return { role, content };
  });

  if (total > LIMITS.chars) {
    throw new HttpError(413, 'Слишком длинный текст. Сократи сообщение или файл.');
  }
  if (messages[messages.length - 1].role !== 'user') {
    throw new HttpError(400, 'Последнее сообщение должно быть от пользователя.');
  }

  const images = Array.isArray(raw.images) ? raw.images : [];
  if (images.length > LIMITS.images) {
    throw new HttpError(400, 'Слишком много изображений.');
  }

  let inlineChars = 0;
  const parts = [];
  for (const image of images) {
    if (typeof image !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) {
      throw new HttpError(400, 'Неподдерживаемое изображение.');
    }
    if (image.length > LIMITS.imageChars) {
      throw new HttpError(413, 'Изображение слишком большое.');
    }
    inlineChars += image.length;
    parts.push({
      inlineData: {
        mimeType: image.slice(5, image.indexOf(';')),
        data: image.slice(image.indexOf(',') + 1)
      }
    });
  }

  const files = Array.isArray(raw.files) ? raw.files : [];
  if (files.length > LIMITS.files) {
    throw new HttpError(400, 'Слишком много файлов.');
  }
  for (const file of files) {
    if (!file || file.mimeType !== 'application/pdf' || typeof file.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(file.data)) {
      throw new HttpError(400, 'Неподдерживаемый файл. Пришли PDF или текст.');
    }
    if (file.data.length > LIMITS.fileChars) {
      throw new HttpError(413, 'PDF слишком большой.');
    }
    inlineChars += file.data.length;
    parts.push({ inlineData: { mimeType: 'application/pdf', data: file.data } });
  }

  if (inlineChars > LIMITS.inlineChars) {
    throw new HttpError(413, 'Вложения слишком большие. Убери одно фото или PDF.');
  }

  return { messages, parts };
}

function buildGeminiBody(payload) {
  const contents = payload.messages.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }]
  }));

  if (payload.parts.length) {
    const last = contents[contents.length - 1];
    last.parts.push(...payload.parts);
  }

  return {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    generationConfig: {
      maxOutputTokens: LIMITS.outputTokens,
      temperature: 0.6,
      thinkingConfig: { thinkingBudget: 0 }
    }
  };
}

function extractText(json) {
  const candidate = json && Array.isArray(json.candidates) ? json.candidates[0] : null;
  if (!candidate) return '';
  const parts = Array.isArray(candidate.content?.parts) ? candidate.content.parts : [];
  return parts
    .filter((part) => part && !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
    .trim();
}

async function generate(model, body, timeoutMs) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(500, 'AI-сервис не настроен.');

  let requestBody = body;
  if (NO_ZERO_THINKING.has(model)) {
    requestBody = { ...body, generationConfig: { ...body.generationConfig } };
    delete requestBody.generationConfig.thinkingConfig;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) +
        ':generateContent',
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      }
    );
    const raw = await resp.text();
    if (!resp.ok) {
      console.error('[chat] upstream', model, resp.status);
      if (resp.status === 429) throw new HttpError(429, 'upstream');
      if (resp.status === 401 || resp.status === 403) throw new HttpError(500, 'upstream');
      throw new HttpError(503, 'upstream');
    }

    let json;
    try {
      json = JSON.parse(raw);
    } catch (err) {
      console.error('[chat] upstream json', model);
      throw new HttpError(502, 'upstream');
    }

    const text = extractText(json);
    if (text) return text;

    const block = json.promptFeedback?.blockReason;
    const finish = json.candidates?.[0]?.finishReason;
    console.error('[chat] empty', model, block || finish || 'unknown');
    if (block === 'SAFETY' || finish === 'SAFETY') {
      throw new HttpError(451, 'Не могу ответить на этот запрос. Спроси иначе.');
    }
    throw new HttpError(502, 'empty');
  } catch (err) {
    if (err && err.name === 'AbortError') {
      console.error('[chat] timeout', model, timeoutMs);
      throw new HttpError(503, 'timeout');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithFallback(body) {
  const started = Date.now();
  const budget = 50000;
  let lastStatus = 0;
  let lastModel = '';

  for (let index = 0; index < MODEL_CHAIN.length; index += 1) {
    const model = MODEL_CHAIN[index];
    const left = budget - (Date.now() - started);
    if (left < 3000) break;

    const isLast = index === MODEL_CHAIN.length - 1;
    const wanted = MODEL_TIMEOUTS[index] || 8000;
    const reserve = isLast ? 0 : 13000;
    const timeout = isLast ? Math.min(16000, left - 500) : Math.min(wanted, left - reserve);
    if (timeout < 2500) break;

    lastModel = model;
    try {
      const text = await generate(model, body, timeout);
      return { text, model };
    } catch (err) {
      lastStatus = err instanceof HttpError ? err.status : 0;
      if (lastStatus === 451 || lastStatus === 500 || lastStatus === 401 || lastStatus === 403) break;
    }
  }

  if (lastStatus === 451) throw new HttpError(451, 'Не могу ответить на этот запрос. Спроси иначе.');
  if (lastStatus === 500) throw new HttpError(500, 'AI-сервис не настроен.');
  if (lastStatus === 429) throw new HttpError(429, 'Лимит бесплатного AI исчерпан. Попробуй позже.');

  if (lastStatus === 503 && lastModel) {
    const left = budget - (Date.now() - started);
    if (left > 7000) {
      try {
        const text = await generate(lastModel, body, Math.min(10000, left - 500));
        return { text, model: lastModel };
      } catch (err) {
        lastStatus = err instanceof HttpError ? err.status : 0;
      }
    }
  }

  if (lastStatus === 429) throw new HttpError(429, 'Лимит бесплатного AI исчерпан. Попробуй позже.');
  throw new HttpError(503, 'Модель сейчас перегружена. Попробуй ещё раз через минуту.');
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    res.end(JSON.stringify({ error: 'Только POST.' }));
    return;
  }

  try {
    const ip = clientIp(req);
    const rate = checkRate(ip);
    if (!rate.ok) {
      res.statusCode = 429;
      res.setHeader('Retry-After', String(rate.retry));
      res.end(JSON.stringify({ error: 'Слишком много сообщений. Подожди пару минут.' }));
      return;
    }
    if (!checkDaily()) {
      res.statusCode = 429;
      res.end(JSON.stringify({ error: 'На сегодня лимит чата исчерпан. Возвращайся завтра.' }));
      return;
    }

    const raw = await readJson(req);
    const payload = normalizePayload(raw);
    const result = await generateWithFallback(buildGeminiBody(payload));

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ text: result.text }));
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error('[chat] error', err && err.message);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const fallback = 'Не получилось ответить. Попробуй ещё раз.';
    res.end(JSON.stringify({ error: status === 500 ? fallback : err.message || fallback }));
  }
};
