# ADR 0003: выбор направления для desktop shell TWOSEVENCALL

- **Статус:** proposed — Tauri выбран как первый кандидат для wrapper-прототипа; окончательное решение отложено до проверки на реальных Windows/macOS системах.
- **Дата:** 2026-12-30.
- **Базовый серверный процесс:** Node.js 26 + Next.js standalone output.
- **Постоянное хранилище:** существующий SQLite adapter на `better-sqlite3@13.2.0`.
- **Предыдущая проверка:** PR #248 — standalone sidecar smoke test на Linux x64, Windows x64, macOS Intel и macOS ARM64.

## Контекст и требования

TWOSEVENCALL уже имеет отдельный локальный профиль: Next.js Route Handlers обслуживают Host UI и локальный LAN API, SQLite остаётся источником истины, а телефон и ТВ подключаются к компьютеру через браузер. Desktop shell должна стать установщиком для компьютера организатора, но не должна переносить или дублировать доменную логику.

Ключевое архитектурное решение — **не переносить SQLite repository внутрь runtime оболочки**. Сервер запускается отдельным обычным Node.js процессом вместе со standalone output. Это сохраняет одинаковую версию Node, тот же native addon `better-sqlite3` и одинаковую серверную семантику в браузерном локальном режиме, в smoke-тестах и в desktop приложении.

Обязательные требования:

1. Один устанавливаемый пакет для компьютера организатора на Windows и macOS.
2. Пользователь не устанавливает вручную Node.js, pnpm, Rust, Docker или Redis.
3. SQLite-файл и backup лежат в пользовательском каталоге данных, отдельно от каталога приложения.
4. Node sidecar слушает только loopback для UI и LAN-интерфейсы только в соответствии с текущим локальным серверным контрактом.
5. Оболочка ждёт успешного `/api/local/health` перед открытием UI и показывает понятное состояние при недоступности процесса.
6. Закрытие приложения корректно останавливает sidecar; аварийное завершение оболочки не должно удалять или повреждать SQLite.
7. Bootstrap secret и прочие серверные секреты остаются в процессе Host и не попадают в JavaScript UI, URL, логи или параметры командной строки.
8. Существующий web profile, browser storage, облачный TV transport и Vercel deployment не меняются.

## Вариант A: Tauri 2

Tauri использует системный WebView и позволяет включать внешние исполняемые файлы через `bundle.externalBin`. Для разных target triples файл sidecar должен иметь соответствующий суффикс. Запуск и управление процессом поддерживает shell plugin; доступ к выполнению программ и аргументам задаётся через capabilities.

Для TWOSEVENCALL это даёт компактную оболочку вокруг уже существующего Next.js UI и отдельного Node sidecar. При этом production packaging **не должен полагаться на то, что пользователь установил Node.js**. Нужно упаковать проверенный Node runtime как приложение/sidecar resource вместе с standalone server files. Руководство Tauri по Node sidecar показывает также вариант сборки Node приложения в самостоятельный бинарник, но native `.node` dependencies требуют отдельной проверки. Для текущего SQLite adapter безопаснее сначала проверить обычный официальный Node runtime с распакованными standalone resources и native dependency, а не пытаться запечь всё приложение в единый бинарник.

Преимущества:

- оболочка не поставляет второй Chromium: используется системный WebView;
- Tauri имеет штатную модель external sidecar и явные allowlist/capability permissions;
- Rust main process отделён от Node application server;
- UI остаётся обычным Next.js приложением, не нужно переносить маршруты или доменные операции в Rust.

Риски и проверки:

- нужен отдельный пакет Node runtime для каждого target triple и корректная упаковка `better-sqlite3` вместе с standalone dependencies;
- lifecycle sidecar (startup, health timeout, crash, restart, graceful shutdown) нужно реализовать в Rust и покрыть тестами;
- Windows использует WebView2, macOS — WKWebView: нужно прогнать визуальные и функциональные проверки на обеих системах;
- Windows installer по умолчанию использует WebView2 bootstrapper, который может требовать интернет во время установки. Для полностью offline установки Tauri предлагает offline installer WebView2, но он заметно увеличивает пакет; это отдельный продуктовый выбор;
- запуск sidecar должен быть ограничен конкретным бинарником и минимальным набором аргументов. Запрещён произвольный shell execution из renderer.

## Вариант B: Electron

Electron main process работает в Node.js окружении и управляет окнами и lifecycle приложения. Он может запускать отдельный Node runtime через `child_process.spawn`; альтернативно можно использовать Electron `utilityProcess`, но он работает на Node runtime/ABI конкретной версии Electron.

Преимущества:

- один контролируемый Chromium/WebView для Windows и macOS, что уменьшает различия между платформами;
- удобный Node main process для управления child process, портом, health check, логами и остановкой сервера;
- зрелый packaging workflow через Electron Forge с makers для Windows/macOS.

Риски и проверки:

- приложение поставляет Chromium вместе с Electron, что увеличивает размер и базовое потребление ресурсов по сравнению с Tauri;
- нельзя без отдельной проверки перемещать `better-sqlite3` в Electron main/utility process: native addons должны быть собраны под ABI Electron; для сохранения обычного Node ABI сервер всё равно следует оставить внешним Node sidecar;
- при использовании Electron Forge нужно проверить текущий pnpm layout. Документация Forge указывает на ограничения обнаружения symlinked dependencies и рекомендует hoisted node linker;
- sidecar, native addon, ресурсы и пути должны корректно работать внутри установленного приложения и после обновления.

## Предварительная оценка

| Критерий                                | Tauri 2                                            | Electron                                          |
| --------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| Запуск отдельного Node sidecar          | Поддерживается через externalBin и shell plugin    | Поддерживается через Node child process API       |
| Сохранение обычного Node ABI для SQLite | Да, если запускать отдельный bundled Node runtime  | Да, если запускать отдельный bundled Node runtime |
| Native addon внутри процесса оболочки   | Не требуется                                       | Требует совместимости с Electron ABI и пересборки |
| Движок UI                               | Системный WebView (WebView2/WKWebView)             | Chromium поставляется вместе с приложением        |
| Согласованность рендеринга между ОС     | Требует проверки на Windows и macOS                | Более высокая за счёт общего Chromium             |
| Размер оболочки                         | Обычно меньше, системный WebView не входит в пакет | Больше из-за поставляемого Chromium               |
| Lifecycle sidecar                       | Нужно реализовать и проверить в Rust               | Удобно реализуется в Node main process            |
| Ограничение запуска программ            | Capabilities и shell plugin scopes                 | Контроль через main process и IPC boundary        |
| Основной риск для проекта               | Платформенные различия WebView и упаковка ресурсов | Размер, память и дополнительный Chromium runtime  |

Таблица — качественная оценка архитектурных свойств, не benchmark TWOSEVENCALL. Реальный размер установщиков и потребление памяти должны измеряться на прототипах.

## Предлагаемое направление

**Начать с Tauri 2 как основного кандидата**, сохранив Electron как fallback.

Причины:

1. Приложение уже является web UI с сервером Node.js; Tauri не требует переносить бизнес-логику в отдельный Electron main process.
2. Существующий sidecar contract уже проверен на Windows/macOS/Linux и ARM64.
3. В оболочке нет необходимости использовать встроенный Node API Electron: вся работа с турниром выполняется через локальный HTTP API.
4. В поставке не требуется второй Chromium, поэтому Tauri является более подходящей отправной точкой для компактного приложения.

Это **не окончательное принятие Tauri**. Рекомендация становится accepted только после прохождения следующего прототипа и критериев ниже. Если WKWebView/WebView2 создают неприемлемые различия, Tauri не может надёжно управлять Node sidecar на нужных ОС или упаковка native addon нестабильна, следует вернуться к Electron, не менять серверный контракт.

## Следующий прототип: Tauri wrapper spike

Создать отдельный экспериментальный каталог/ветку, не меняя существующий web profile:

1. Установить минимальный Tauri 2 shell с пустым окном и Rust setup/lifecycle.
2. Упаковать Node runtime как target-specific external binary; standalone Next.js output и его dependencies поместить в resources.
3. В Rust выбрать свободный loopback port, создать случайный bootstrap secret, запустить Node sidecar с `TWOSEVENCALL_MODE=local` и отдельным временным `TWOSEVENCALL_DATA_DIR`.
4. Ожидать `GET /api/local/health` с конечным timeout; только после корректного ответа открыть UI на том же loopback origin.
5. Проверить занятый порт, преждевременный exit, timeout readiness, повторный запуск и graceful shutdown.
6. Убедиться, что bootstrap secret не доступен renderer и не попадает в URL/command line/логи.
7. Проверить, что SQLite и backup находятся в каталоге данных пользователя и переживают restart оболочки.
8. Собрать приложения для Windows x64, macOS Intel и macOS Apple Silicon; выполнить smoke test на чистых системах.

Для wrapper build допустимо использовать временный тестовый каталог, но запрещено подключать рабочую базу пользователя или модифицировать web profile.

## Критерии принятия Tauri

- [ ] Windows installer запускается на чистой Windows без установленного Node.js и developer tools.
- [ ] macOS Intel и Apple Silicon packages запускаются без установленного Node.js.
- [ ] После установки сервер стартует из bundled Node runtime, а `better-sqlite3` загружается без ABI/архитектурных ошибок.
- [ ] UI открывается только после успешного health check и закрывается при окончательной остановке sidecar.
- [ ] Остановка оболочки корректно завершает Node process; принудительное завершение оболочки не повреждает подтверждённые SQLite данные.
- [ ] Занятый порт, недоступная база, crash sidecar и истечение timeout дают объяснимую ошибку, а не бесконечный splash screen.
- [ ] Визуальные проверки Host проходят на Windows WebView2 и macOS WKWebView.
- [ ] LAN Host/Remote/Viewer работают после установки без WAN-доступа.
- [ ] Обновление приложения не перезаписывает пользовательский каталог базы и backup.
- [ ] Подготовлены подпись и проверка установщиков для целевых ОС.

До выполнения критериев статус остаётся proposed. Включение desktop build mode из PR #248 само по себе не означает, что desktop shell или установщик готовы.

## Источники и документация

Tauri:

- Sidecar binaries: https://v2.tauri.app/develop/sidecar/
- Node.js sidecar guide: https://v2.tauri.app/learn/sidecar-nodejs/
- Shell plugin and permission scopes: https://v2.tauri.app/plugin/shell/
- WebView platform versions: https://v2.tauri.app/reference/webview-versions/
- Windows WebView2 installer modes: https://v2.tauri.app/distribute/windows-installer/

Electron:

- Process model and main process: https://www.electronjs.org/docs/latest/tutorial/process-model
- Utility process API: https://www.electronjs.org/docs/latest/api/utility-process
- Native Node modules and ABI rebuild: https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules
- ASAR archives and unpacking: https://www.electronjs.org/docs/latest/tutorial/asar-archives
- Electron Forge packaging: https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging

## Что не меняется

- `main` и текущий web deployment;
- browser localStorage persistence веб-профиля;
- Next.js local server application layer и route contracts;
- SQLite schema, repository и `better-sqlite3@13.2.0`;
- LAN Viewer/Remote протокол;
- пользовательские данные и существующие резервные копии.
