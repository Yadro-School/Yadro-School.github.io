# Ядро для iPhone (TestFlight)

iOS-приложение «Ядро» — нативная оболочка сайта https://yadro-dnevnik.ru на [Capacitor 8](https://capacitorjs.com).
Приложение открывает живой сайт, поэтому всё, что выкатывается на сайт, сразу появляется и в приложении,
без новой сборки. Новая сборка нужна только при изменении нативной части (иконка, разрешения, push и т. п.).

Сайт и сервер эта папка не меняет: она нужна только для сборки на Mac.

## Что внутри

| Что | Где |
|---|---|
| Настройки приложения (адрес сайта, разрешённые домены, заставка) | `capacitor.config.json` |
| Экран «Нет связи» (показывается, если интернет пропал) | `www/offline.html` |
| Проект Xcode | `ios/App/App.xcodeproj` |
| Нативный код: скачивание файлов в «Поделиться», цвет строки состояния под тему сайта | `ios/App/App/MainViewController.swift` |
| Разрешения (камера, микрофон, фото), русский язык, без шифрования | `ios/App/App/Info.plist` |
| Вход по Face ID (ключ доступа) на домене yadro-dnevnik.ru | `ios/App/App/PasskeyBridge.swift`, `ios/App/App/App.entitlements` |
| Иконка и заставка (светлая и тёмная) | `ios/App/App/Assets.xcassets` |

Capacitor 8.6.3. Параметры: название **«Ядро»**, Bundle ID **`ru.yadroed.app`**, версия **1.0 (1)**, только iPhone, только вертикально, iOS 15+.

## Без Мака: сборка в облаке GitHub

Workflow `.github/workflows/ios-testflight.yml` собирает приложение на macOS-машине GitHub
и сам загружает его в TestFlight. Сертификат не нужен: при экспорте Apple подписывает
сборку облачным сертификатом по ключу App Store Connect API (роль Admin).

1. developer.apple.com → Identifiers → «+» → App ID `ru.yadroed.app`, галочка Associated Domains.
2. App Store Connect → новое приложение с этим Bundle ID.
3. App Store Connect → Пользователи и доступ → Интеграции → ключ API, доступ Admin.
4. Секреты репозитория (Settings → Secrets and variables → Actions):
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (весь текст файла .p8), `APPLE_TEAM_ID`.
5. Actions → iOS TestFlight → Re-run all jobs (или любой пуш в ветку `ios-app`).

Номер сборки ставится сам (`номер запуска.попытка`). Без секретов workflow только проверяет,
что приложение собирается.

## С Маком

### Что нужно на Mac

- Xcode 26 или новее (App Store). С апреля 2026 Apple принимает сборки только из Xcode 26+.
- Node.js 22 или новее (https://nodejs.org, кнопка LTS).
- Платный Apple Developer Program.

### Сборка за 5 шагов

1. Скачать эту ветку: на GitHub → ветка `ios-app` → **Code → Download ZIP**, распаковать.
2. Открыть «Терминал», перейти в папку `ios-app` (написать `cd `, перетащить папку в окно, Enter) и выполнить:
   ```
   npm install
   npx cap sync ios
   npx cap open ios
   ```
3. В Xcode: слева синяя иконка **App** → вкладка **Signing & Capabilities** → **Team** — выбрать свою команду.
   Галочка **Automatically manage signing** должна стоять.
4. Вверху выбрать устройство **Any iOS Device (arm64)** → меню **Product → Archive**.
5. В открывшемся окне **Organizer** → **Distribute App** → **App Store Connect** → **Upload**.

Подробная инструкция с App Store Connect и тестировщиками — в документе, который прислал Claude.

### Следующая сборка

Перед каждой новой загрузкой увеличить **Build** (Xcode → App → General → Identity: 1 → 2 → 3 …).
Если менялся `capacitor.config.json` или `www/`, снова выполнить `npx cap sync ios`.

## Что известно и что дальше

- **Face ID (ключи доступа)** — `PasskeyBridge.swift`: сайт зовёт обычный `navigator.credentials`, приложение
  перехватывает вызов и открывает окно Face ID через AuthenticationServices (iOS 16+). Ключи общие с Safari.
  Нужны: право `webcredentials:yadro-dnevnik.ru` (`App.entitlements`) и файл `/.well-known/apple-app-site-association`
  на сайте с Team ID (ветка сайта `faceid-app`, шаблон — `apple-app-site-association.template.json`).
  Проверка, что Apple видит файл: https://app-site-association.cdn-apple.com/a/v1/yadro-dnevnik.ru (обновляется до суток).
- **Push-уведомления** — следующей сборкой (нужны ключ APNs и правки на сервере).
- Печать журнала действий (админка) открывает новое окно, в приложении она недоступна; выгрузка CSV/Excel работает.
- Ссылки на MAX и Telegram открываются в их приложениях, вход через MAX возвращает в Ядро после подтверждения.
