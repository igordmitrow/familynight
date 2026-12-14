# Сімейний вечір

Початковий каркас приватного сайту-події: промосторінка, гостьовий кабінет та API для подальшого підключення реального входу, медіа й робочих черг персоналу.

## Стек

- `apps/web`: React, TypeScript, Vite.
- `apps/api`: NestJS, TypeScript.
- PostgreSQL із TypeORM entities у `apps/api/src/entities.ts`.
- Нові фото зберігаються як документи у приватному Telegram-каналі через Bot API; PostgreSQL зберігає Telegram `file_id` та статус модерації. API проксіює перегляд, тож посилання з токеном бота не потрапляє у браузер. Після першого перегляду API кешує копію на диску (`.uploads/cache` за замовчуванням) і наступні перегляди віддає з кешу. Для збереження кешу між перезапусками/розгортаннями підключіть постійний диск до `MEDIA_CACHE_DIR`. Фото, завантажені до переходу, як і раніше читаються з `.uploads/`. Telegram тут виконує роль безплатного сховища для невеликого приватного заходу, але це не S3 і не має його гарантій чи інструментів керування об’єктами.

## Узгоджені правила

- Галерея та персональне завдання доступні лише авторизованим гостям.
- Організатор заздалегідь призначає загадку конкретному гостю; адресат загадки зберігається окремо від тексту.
- Код прив’язаний до профілю гостя. Перевипуск коду оновлює активний код/version і не змінює профіль або завдання; відкликання вимикає доступ.
- Меню переглядається публічно. Замовлення можливі лише на місці: гість через QR-код у великій залі або офіціант у музейній зоні. Оплати на сайті немає.
- Фотографії спершу мають статус `PENDING`, а в приватну галерею потрапляють після модерації.

## Запуск основи

1. Переконатися, що активний Node.js 22.12+ або 24 (`nvm use`, версія з `.nvmrc`).
2. Встановити залежності: `npm install`.
3. Скопіювати `.env.example` у `.env` і задати власний `ORGANIZER_API_KEY`.
4. Створити бота через `@BotFather`, додати його адміністратором до приватного каналу для фото, а в `.env` задати `TELEGRAM_BOT_TOKEN` і `TELEGRAM_STORAGE_CHAT_ID` (ID каналу зазвичай має вигляд `-100…`). Не публікуйте токен у клієнтському коді.
5. Запустити PostgreSQL: `docker compose up -d postgres`.
6. Створити міграцію зі схеми та застосувати її: `npm run db:generate`, потім `npm run db:migrate`. `db:generate` створює файл у `apps/api/src/migrations`; перегляньте й зафіксуйте його разом зі змінами entities.
7. Завантажити локальні демо-гості та взаємні загадки: `npm run db:seed` (коди `DEMO-ALINA` і `DEMO-MAX`).
8. Запустити API й сайт у двох терміналах: `npm run dev:api` та `npm run dev`.

## Розгортання: Heroku API + GitHub Pages

Поточні адреси: frontend `https://familynight2027.com/`, API `https://api.familynight2027.com/api`. У production API встановлює cookie з `SameSite=None; Secure`; обидва домени належать до одного сайту, що дає браузеру змогу обробляти сесійну cookie разом із запитами до API.

### Heroku

1. Створіть Heroku app і під’єднайте цей GitHub-репозиторій. Кореневий `Procfile` запускає Nest API; для збірки Heroku потрібні Node.js 22.12+ та npm workspaces із кореневого `package.json`.
2. Додайте PostgreSQL add-on. У Config Vars встановіть:
   - `NODE_ENV=production`
   - `DATABASE_URL` — зазвичай Heroku задає її автоматично через add-on
   - `TYPEORM_SYNCHRONIZE=false`
   - `WEB_ORIGIN=https://familynight2027.com` — origin frontend без кінцевого `/`
   - `PUBLIC_SITE_URL=https://familynight2027.com`
   - `ORGANIZER_API_KEY` — довгий випадковий секрет
   - `TELEGRAM_BOT_TOKEN` та `TELEGRAM_STORAGE_CHAT_ID` для завантаження фото
3. Для нової порожньої БД одноразово створіть схему за актуальними TypeORM entities командою `heroku run npm run db:sync --workspace @family-night/api -a family-night`. Вона не додає демо-даних; `db:seed` запускайте окремо, лише якщо потрібні тестові записи. Після цього запустіть `heroku run npm run db:migrate --workspace @family-night/api -a family-night`, щоб застосувати відсутні обмеження та міграції даних. Не запускайте `db:sync` повторно для production; надалі схему змінюйте контрольованими міграціями.
4. Додайте `api.familynight2027.com` як custom domain Heroku, налаштуйте DNS CNAME за ціллю, яку покаже Heroku, і перевірте HTTPS на `https://api.familynight2027.com/`.

Heroku filesystem ефемерний: локальні фото й кеш можуть зникнути під час перезапуску. Для фото налаштуйте Telegram-зберігання й постійне сховище для кешу або S3-сумісне сховище перед реальним використанням.

### GitHub Pages

Workflow `.github/workflows/deploy-pages.yml` збирає лише Vite frontend і публікує його на GitHub Pages після push у `main`. Він збирає сайт для кореня домену та додає файл `CNAME`.

1. У DNS налаштуйте домен `familynight2027.com` для GitHub Pages згідно з поточними інструкціями GitHub Pages.
2. У GitHub для репозиторію відкрийте **Settings → Pages**, встановіть **Build and deployment → Source: GitHub Actions** і вкажіть custom domain `familynight2027.com`.
3. Переконайтеся, що frontend та API доступні через HTTPS і `WEB_ORIGIN` точно дорівнює `https://familynight2027.com`. GitHub Actions розгорне сайт після push у `main`.
4. За потреби задайте змінну Actions `VITE_TRAILER_URL` із URL відео.

Workflow використовує API `https://api.familynight2027.com/api` і кореневий шлях `/`. Якщо адреси зміняться, оновіть `WEB_ORIGIN`, `PUBLIC_SITE_URL` у Heroku та `VITE_API_URL` у workflow, а потім зробіть новий deploy.

Вхід за кодом уже перевіряється API. Код у базі зберігається як SHA-256 хеш; сесія — як випадковий токен у HttpOnly cookie (14 днів). Перевипуск коду повертає новий код один раз і відкликає активні сесії гостя. На один IP дозволено до 300 спроб входу на хвилину, щоб група гостей за спільною мережею не блокувала одне одного; загальний API ліміт — 1000 запитів на хвилину. Лічильники Nest throttler зараз зберігаються в пам’яті процесу. Фото можна завантажити після входу, але в галереї вони з’являються лише зі статусом `APPROVED`; нові фото потребують налаштованого Telegram-бота й приватного каналу.

## Гостьові API та підготовка вечора

- `POST /api/auth/guest/code` з `{ "code": "DEMO-ALINA" }` — вхід і видача cookie.
- `GET /api/auth/guest/me` — поточний гість і його персональна активна загадка; без cookie відповідає 401.
- `POST /api/auth/guest/logout` — відкликає поточну сесію.
- `POST /api/photos/upload` — multipart-поле `photo`, лише JPG/PNG/WebP до 15 МБ; створює запис `PENDING`.
- `GET /api/photos` та `GET /api/photos/:id/file` — список і файл схвалених фото; обидва потребують гостьову сесію.
- `GET /api/organizer/photos` і `GET /api/organizer/photos/:id/file` — черга модерації й приватний перегляд фото з `x-organizer-key`; `POST /api/organizer/photos/:id/review` із `APPROVED` чи `REJECTED` змінює статус і підпис.
- `/?staff=1` відкриває службову панель: черга замовлень оновлюється кожні 8 секунд, можна передати замовлення від офіціанта та схвалювати/відхиляти фото. Панель просить той самий тимчасовий `ORGANIZER_API_KEY`.
- `GET /api/menu` — публічне меню разом із даними про алергени з БД. Початкові значення із сіду є лише тимчасовими прикладами й не підтверджені рецептурою; точний склад гостям слід уточнювати у персоналу. `GET /api/orders/table/:token` — перевіряє QR столу; `POST /api/orders/qr` передає замовлення персоналу без оплати.
- Організатор може додавати позиції меню через `POST /api/organizer/menu`; редагування меню та алергенів у службовій панелі недоступне. Створити QR-стіл можна через `POST /api/organizer/cafe-tables` (повертає готовий `qrUrl`), отримати чергу — через `GET /api/organizer/orders`, а персонал може ввести офлайн-замовлення через `POST /api/organizer/orders/waiter`. Статус замовлення оновлюється через `PATCH /api/organizer/orders/:id/status`.
- `GET /api/reservations/availability` повертає вільні столи; гість створює бронювання через `POST /api/reservations`, переглядає свої через `GET /api/reservations/mine`, змінює майбутнє активне бронювання через `PATCH /api/reservations/:id` або скасовує через `PATCH /api/reservations/:id/cancel`. Для редагування гість має повторно вибрати доступний стіл і час. У кабінеті гостя можна змінити дату, тривалість, кількість гостей, побажання та стіл або скасувати бронювання до початку. Організатор додає стіл через `POST /api/organizer/reservations/tables`, переглядає бронювання через `GET /api/organizer/reservations`, а в службовій панелі підтверджує чи скасовує їх; API-операція — `PATCH /api/organizer/reservations/:id/status` зі статусом `CONFIRMED` або `CANCELLED`.
- `GET /api/schedule` — публічна програма, години кав’ярні й необов’язкове зображення схеми. Організатор додає/редагує програму через `/api/organizer/schedule/items`, години через `PATCH /api/organizer/schedule/cafe-hours`, а схему — `PATCH /api/organizer/schedule/venue-map`.
- Організатор передає `x-organizer-key: $ORGANIZER_API_KEY` до `GET /api/organizer/guests`, `POST /api/organizer/guests` (`displayName`, optional `familyName`), `POST /api/organizer/guests/:id/rotate-code`, `POST /api/organizer/guests/:id/revoke-code`, `POST /api/organizer/guests/:id/couple` (`partnerGuestId`), `DELETE /api/organizer/guests/:id/couple` або `POST /api/organizer/guests/:id/assignment`. Пара є окремим зв’язком гостей: спершу створіть її через `:id/couple`; для загадки типу `PERSON` передайте одного `targetGuestIds`, а для `COUPLE` — `targetCoupleId`. Призначення загадки одному з учасників пари автоматично робить її спільною для обох. Якщо під час створення пари в обох уже є загадки, спільною стає найновіша активна (або найновіша неактивна, якщо активних немає); старі фото зберігають зв’язок зі спільною загадкою. Пару не можна роз’єднати, поки інша загадка використовує її як ціль. Новий код повертається лише під час створення/перевипуску.

Для прикладу, створити гостя з API можна так:

```sh
set -a; . ./.env; set +a
curl -X POST http://localhost:3000/api/organizer/guests \
  -H "Content-Type: application/json" \
  -H "x-organizer-key: $ORGANIZER_API_KEY" \
  -d '{"displayName":"Ім’я гостя"}'
```

Організаторські endpoints із секретним заголовком — тимчасовий спосіб підготувати дані; перед реальним запуском їх треба перевести на окремі облікові записи персоналу з ролями й журналом дій. Службова панель дає кухні/офіціанту чергу та ручне введення, організатору — модерацію фото, керування бронюваннями й редагування алергенів меню. Керування гостями та розкладом поки виконується через API. Seed створює демонстраційне меню, один тестовий QR token `DEMO-QR-HALL-01`, стіл їдальні на шість місць та програму для 7 листопада 2026 року. `VITE_TRAILER_URL` приймає URL до відеофайлу трейлера.

## Що лишається для наступної фази

- Staff login із ролями та окремий екран кухні/офіціанта/організатора замість тимчасового секретного заголовка; live-оновлення черги через SSE.
- Імпорт гостей і загадок із таблиці, перевірка повноти взаємних призначень перед публікацією.
- Перенесення фото із локального `.uploads` у приватне S3-сумісне сховище.
- Службовий UI для редагування розкладу, годин, схеми й відео-трейлера замість тимчасових API-операцій.
- Для локальної розробки можна застосувати TypeORM entities безпосередньо командою `npm run db:sync`; `TYPEORM_SYNCHRONIZE=true` призначений лише для локального середовища. Для production вимкніть `TYPEORM_SYNCHRONIZE` і застосовуйте контрольовані TypeORM migrations командою `npm run db:migrate`. Міграція `PreventOverlappingReservations` вмикає PostgreSQL `btree_gist` і забороняє активні бронювання одного столу з перетином часу (межі інтервалів напіввідкриті, тож бронювання, що йдуть одне за одним, дозволені). Перед її застосуванням перевірте наявні дані на перетини активних бронювань; PostgreSQL відхилить міграцію, якщо такі записи є. Користувач бази даних має мати дозвіл на `CREATE EXTENSION btree_gist`.

Замовлення фіксує назву та ціну позиції на момент створення (`OrderItem` snapshot), щоб майбутнє редагування меню не переписувало історію замовлень. QR-код містить непередбачуваний token, а не послідовний ID столу.
