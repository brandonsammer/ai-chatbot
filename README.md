<div align="center">

<img src="docs/preview-hero.webp" alt="AI Чат-бот — AI-помощник для учёбы" width="100%">

# 🤖 AI Чат-бот

**AI-чат-бот и помощник для учёбы: отвечает на вопросы, решает задачи по фото, PDF и тексту.**

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
[![Vercel](https://img.shields.io/badge/deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)
[![CI](https://github.com/brandonsammer/ai-chatbot/actions/workflows/ci.yml/badge.svg)](https://github.com/brandonsammer/ai-chatbot/actions/workflows/ci.yml)

Русский · [English](README.en.md)

</div>

**AI Чат-бот** — это веб-чат с настоящей AI-моделью и стильный лендинг вокруг него. Напиши вопрос текстом, прикрепи скриншот, фото, PDF или текстовый файл — бот разберётся и ответит по-человечески тепло.

> В репозитории — сайт и веб-чат. Нативное iOS-приложение (App Store / TestFlight) в разработке и сюда не входит. Запустить сайт и чат локально можно за минуту — см. [Быстрый старт](#-быстрый-старт).

## ✨ Возможности

- **AI-чат с вложениями** — текст, фото и скриншоты, PDF, текстовые файлы (`txt`, `md`, `csv`, `json`, код и др.), drag & drop и вставка файлов из буфера обмена.
- **Умная обработка вложений в браузере** — фото сжимаются и уменьшаются до 1568 px перед отправкой, лимиты проверяются на клиенте и на сервере.
- **Цепочка моделей Gemini** — сервер перебирает модели по цепочке с таймаутами и повтором на последней; цепочку можно задать через `GEMINI_MODELS`.
- **Ключ только на сервере** — `GEMINI_API_KEY` живёт в переменных окружения и никогда не попадает в браузер.
- **Встроенные лимиты** — не больше 16 сообщений за 10 минут с одного IP и дневной лимит запросов (по умолчанию 250), чтобы бесплатный ключ не сгорел.
- **Лендинг с интерактивным демо** — анимированная презентация, 3D-телефон, реагирующий на скролл, демо-ответы без API, FAQ, страница конфиденциальности и кастомная 404.
- **Без трекеров и внешних шрифтов** — ноль аналитики, ноль рекламы, шрифты Unbounded и Golos Text лежат локально.
- **Ноль npm-зависимостей** — чистый `Node.js` для локального запуска и серверлесс-функция для Vercel.

## 📸 Скриншоты

| Главная страница | Чат с AI |
| --- | --- |
| ![Главная страница](docs/preview-hero.webp) | ![Чат с AI-ботом](docs/preview-chat.webp) |
| **Демо на главной** | **Мобильная версия** |
| ![Демо на главной](docs/preview-demo.webp) | <img src="docs/preview-mobile.webp" alt="Мобильная версия" width="300"> |

## 🧠 Как это работает

```text
Браузер (chat.html + js/chat.js)
        │  POST /api/chat  { messages, images, files }
        ▼
api/chat.js  (Vercel Function / Node.js)
   ├─ валидация запроса и лимиты (размер, типы, rate limit)
   ├─ системный промпт «AI Чат-бот»
   └─ цепочка моделей Gemini с таймаутами и фолбэком
        │  x-goog-api-key: process.env.GEMINI_API_KEY
        ▼
Google Gemini API  →  { "text": "..." }
```

Демо на главной (`js/app.js`) работает полностью в браузере и не обращается к API — это витрина интерфейса. Настоящий AI отвечает только в чате на `/chat`.

## 🛠 Технологии

- **Фронтенд:** HTML5, современный CSS (custom properties, `clamp()`, медиазапросы), vanilla JavaScript без фреймворков и сборки.
- **Бэкенд:** Node.js 18+, одна серверлесс-функция `api/chat.js` (CommonJS), без зависимостей.
- **AI:** Google Gemini REST API (`generateContent`), модель выбирается из цепочки.
- **Хостинг:** Vercel (`vercel.json`: регион `iad1`, `maxDuration: 60`, rewrite `/chat` → `/chat.html`).
- **Качество:** встроенные smoke-тесты (`node --test`) и GitHub Actions CI на Node 20 и 22.

## 🚀 Быстрый старт

Нужен только [Node.js 18+](https://nodejs.org/) и ключ [Google Gemini API](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/brandonsammer/ai-chatbot.git
cd ai-chatbot
cp .env.example .env      # Windows: copy .env.example .env
```

Открой `.env` и впиши ключ:

```env
GEMINI_API_KEY=твой_ключ
```

Запусти локальный сервер:

```bash
npm run dev
```

Открой [http://localhost:3000](http://localhost:3000) — сайт и чат работают как на продакшене. `npm install` не нужен: у проекта нет npm-зависимостей.

Проверить, что всё цело:

```bash
npm test
```

## 🔐 Переменные окружения

| Переменная | Обязательна | По умолчанию | Назначение |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | да | — | Ключ Google Gemini API. Используется только в `api/chat.js`. |
| `GEMINI_MODELS` | нет | встроенная цепочка из 7 моделей | Список моделей через запятую — первая рабочая выигрывает. |
| `CHAT_DAILY_LIMIT` | нет | `250` | Дневной лимит запросов на инстанс функции. |
| `PORT` | нет | `3000` | Порт локального сервера (`npm run dev`). |

Файлы `.env` и `.env.local` исключены из Git через `.gitignore`. В репозитории лежит только пустой шаблон `.env.example`.

## ☁️ Деплой на Vercel

**Через сайт Vercel:**

1. Импортируй репозиторий в [vercel.com/new](https://vercel.com/new).
2. В **Settings → Environment Variables** добавь `GEMINI_API_KEY`.
3. Нажми **Deploy** — `vercel.json` уже всё настроил.

**Через CLI:**

```bash
npx vercel
npx vercel env add GEMINI_API_KEY
npx vercel --prod
```

Локальный запуск без своего сервера тоже возможен: `npx vercel dev`.

> Лимиты запросов хранятся в памяти инстанса функции, поэтому на serverless они приблизительные. Для строгого учёта подключи внешнее хранилище (Upstash Redis, Vercel KV и т. п.).

## 🔌 API

### `POST /api/chat`

```jsonc
// Запрос
{
  "messages": [{ "role": "user", "content": "Реши: x² − 5x + 6 = 0" }],
  "images": ["data:image/png;base64,..."],        // до 2 штук, PNG/JPEG/WebP
  "files": [{ "mimeType": "application/pdf", "data": "..." }]  // до 1 PDF
}

// Ответ
{ "text": "Ответ: x₁ = 2, x₂ = 3..." }
```

| Код | Когда возвращается |
| --- | --- |
| `200` | Успешный ответ модели. |
| `400` | Нет сообщения, пустой текст, слишком длинная история, неподдерживаемое вложение. |
| `405` | Метод не `POST`. |
| `413` | Слишком большой запрос, изображение или PDF. |
| `429` | Превышен лимит сообщений или дневной лимит. |
| `451` | Модель отказалась отвечать из-за фильтра безопасности. |
| `500` | Не задан `GEMINI_API_KEY`. |
| `503` / `502` | Модель перегружена, не успела ответить или вернула пустой ответ. |

Ограничения запроса: до 16 сообщений в истории, до 60 000 символов текста, до 2 изображений, до 1 PDF, до 1400 токенов ответа. В интерфейсе: до 3 файлов, 8 МБ на файл, PDF до 2,5 МБ, сообщение до 2000 символов.

## 📁 Структура проекта

```text
ai-chatbot/
├── api/
│   └── chat.js            # Серверлесс-функция: валидация, лимиты, Gemini + фолбэк
├── assets/                # Маскот (mascot.svg/png/webp), аватар, иконки, OG-обложка, шрифты
├── css/
│   ├── styles.css         # Лендинг, 3D-телефон, анимации, адаптив
│   └── chat.css           # Стили чата
├── docs/                  # Скриншоты для README
├── js/
│   ├── app.js             # Сценарий лендинга и демо без API
│   └── chat.js            # Логика чата: вложения, история, запросы
├── test/
│   └── smoke.test.js      # Smoke-тесты локального сервера
├── .env.example           # Шаблон переменных окружения
├── .gitignore
├── .vercelignore          # Не тащить dev-файлы в деплой Vercel
├── chat.html              # Страница AI-чата (/chat)
├── index.html             # Лендинг (/)
├── privacy.html           # Политика конфиденциальности
├── 404.html               # Кастомная страница 404
├── vercel.json            # Настройки Vercel
├── server.js              # Локальный сервер без зависимостей
├── package.json
└── LICENSE                # MIT
```

## 🔒 Безопасность и приватность

- В репозитории **нет ключей и секретов** — только `process.env.GEMINI_API_KEY` на сервере.
- Ключ уходит только в Google Gemini API в заголовке `x-goog-api-key` из `api/chat.js`; в HTML/JS браузера его нет.
- История чата живёт в памяти страницы до закрытия вкладки; сообщения не сохраняются на сервере.
- На сайте нет аналитики, трекеров и рекламы.
- Сообщения и вложения отправляются в Google Gemini для генерации ответа. На бесплатном тарифе Google может использовать запросы для улучшения продуктов — не отправляй пароли, паспортные данные и чужие секреты.
- Нашёл уязвимость? Открой [issue](https://github.com/brandonsammer/ai-chatbot/issues) без публикации эксплойта или напиши автору через GitHub.

## 🤝 Участие

Идеи, баг-репорты и pull request'ы приветствуются:

1. Форкни репозиторий и создай ветку: `git checkout -b feature/my-idea`.
2. Внеси изменения и убедись, что `npm test` проходит.
3. Открой pull request с описанием, что и зачем изменил.

Если проект тебе полезен — поставь ⭐: это лучший способ поддержать развитие.

## 📄 Лицензия

[MIT](LICENSE) © 2026 brandonsammer

---

<div align="center">
Сделано с мёдом и уважением к твоему экрану 🐝
</div>
