# Ядро для iPhone (TestFlight)

iOS-приложение «Ядро» на [Capacitor 8](https://capacitorjs.com). Экраны лежат внутри приложения, сайт для запуска
не нужен: данные идут напрямую с сервера Ядра. Правки сайта попадают в приложение только с новой сборкой.

Как это устроено:
- `site.lock` — коммит сайта (ветка main), экраны которого вшиты. Обновить: `python3 ios-app/scripts/bundle_site.py --latest`.
- `scripts/bundle_site.py` собирает из него `www/app/`: страницу, библиотеки, шрифты. Облачная сборка запускает его сама.
- `SiteBundle.swift` открывает страницу из файла под её обычным адресом https://yadro-ed.ru/app/. Сам адрес не запрашивается,
  зато сохраняются вход, Face ID и вход через Яндекс, а серверу ничего менять не нужно.
- Виджеты (`YadroWidget/`): в общей защищённой связке ключей хранится версионированный снимок только собственных учебных данных ученика.
  Без токенов, ФИО и учителя; оценки только по согласию. При выходе/смене роли снимок очищается. После 36 часов показывается просьба открыть Ядро.
- `scripts/simulator_check.sh` — проверка в симуляторе при недоступном сайте. Идёт на каждом пуше и pull request в `ios-app`.

Сайт и сервер эта папка не меняет: она нужна только для сборки на Mac.

## Что внутри

| Что | Где |
|---|---|
| Настройки приложения (разрешённые домены, заставка) | `capacitor.config.json` |
| Экран «Нет связи» (показывается, если интернет пропал) | `www/offline.html` |
| Проект Xcode | `ios/App/App.xcodeproj` |
| Нативный код: скачивание файлов в «Поделиться», цвет строки состояния под тему сайта | `ios/App/App/MainViewController.swift` |
| Разрешения (камера, микрофон, фото), русский язык, без шифрования | `ios/App/App/Info.plist` |
| Вход по Face ID (ключ доступа) на домене yadro-ed.ru | `ios/App/App/PasskeyBridge.swift`, `ios/App/App/App.entitlements` |
| Иконка и заставка (светлая и тёмная) | `ios/App/App/Assets.xcassets` |

Capacitor 8.6.3. Параметры: название **«Ядро»**, Bundle ID **`ru.yadroed.app`**, версия **1.0 (1)**, виджет **`ru.yadroed.app.widget`** (iOS 16+), только iPhone, только вертикально, iOS 15+.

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
   python3 scripts/bundle_site.py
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
  Нужны: право `webcredentials:yadro-ed.ru` (`App.entitlements`) и файл `/.well-known/apple-app-site-association`
  на сайте с Team ID (ветка сайта `faceid-app`, шаблон — `apple-app-site-association.template.json`).
  Проверка, что Apple видит файл: https://app-site-association.cdn-apple.com/a/v1/yadro-ed.ru (обновляется до суток).
- **Push-уведомления и Live Activity** — подготовлены в этой ветке, но не выпущены. Нативная оболочка запрашивает разрешение только
  по явному вызову сайта и передаёт APNs-токен только доверенной странице. Серверу нужны действующие APNs credentials; отметка
  Push Notifications на существующем App ID `ru.yadroed.app` и обновлённый provisioning.
  В Debug используется development/sandbox, в Release/TestFlight production. Bundle ID, Face ID и общий keychain не меняются.
  Live Activity — локальный отсчёт урока/перемены после обновления снимка в открытом приложении, а не фоновый постоянный серверный таймер;
  после конца интервала становится устаревшей, пока приложение не получит новый снимок.
- Печать журнала действий (админка) открывает новое окно, в приложении она недоступна; выгрузка CSV/Excel работает.
- Ссылки на MAX и Telegram открываются в их приложениях, вход через MAX возвращает в Ядро после подтверждения.


## Уведомления и виджеты: перед проверкой и выпуском

1. Сайт (main) должен содержать новый интерфейс настроек, обработчик `window.yadroNativeIntegration` и контракт
   `window.webkit.messageHandlers.yadroNative.postMessage({type:'widgetSnapshot',snapshot:...})` (schemaVersion 1).
   После отдельного согласованного слияния сайта обновить `site.lock`, иначе старая страница даёт только безопасное расписание.
2. Существующий виджет `ru.yadroed.schedule` остаётся доступен в старых размещениях. Новые конфигурации:
   расписание, текущий урок, домашка, контрольные, новые оценки, замены, «Мой день»; для экрана блокировки —
   только урок/таймер/число задач. Golos Text и Unbounded поставляются в расширении, лицензии OFL в BrandFonts.
3. APNs **отложен в текущей бете**: `YadroPushCapabilityEnabled=false`, системного разрешения не запрашиваем, App.entitlements
   оставлены как в предыдущей сборке. Когда сервер готов, разрешить Push Notifications на существующем App ID в Apple Developer;
   вернуть `aps-environment=$(YADRO_APNS_ENVIRONMENT)` в App.entitlements, поставить `YadroPushCapabilityEnabled=true`,
   обновить подпись, не менять идентификатор
   и webcredentials:yadro-ed.ru. Настроить серверный APNs key (не App Store Connect API key) без передачи секрета в репозиторий.
4. На физическом iPhone после согласованной тестовой сборки: синтетические ученик A/B, новый токен, отключение типов уведомлений,
   выход и повторный вход; таймер, 3 размера, dark mode, экран блокировки без оценок и ФИО, протухание снимка и deep link.
   Проверить прежний и новый Face ID отдельно. Отправка APNs, экспорт архива и реальный iPhone не заменяются тестами SwiftUI/macOS.
5. API уведомлений получает токены только после выбора пользователя. Веб должен удалить серверную привязку перед `disablePush`/выходом.
   При смене области на роль не ученика используйте clearWidgets; он очищает снимок без отключения push. Нативные системные push при закрытом приложении не означают, что WidgetKit обновляется каждую секунду; узел WidgetKit
   обновляет снимок при открытии Ядра, системные таймеры и переходы по расписанию — локально.
