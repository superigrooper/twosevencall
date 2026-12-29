# ADR 0002: оценка SQLite-драйвера для локального сервера

- **Статус:** proposed; сравнительный spike, выбор драйвера не принят.
- **Дата:** 2026-12-29.
- **Рабочая ветка:** feature/sqlite-storage-spike.
- **Связанные документы:** docs/LOCAL_SERVER_ARCHITECTURE.md и docs/adr/0001-local-server-application-boundaries.md.

## Цель

До добавления SQLite в production runtime сравнить два кандидата на одинаковых операциях:

1. встроенный модуль Node.js `node:sqlite`;
2. `better-sqlite3@13.2.0`.

Spike должен проверить не только «умеет ли драйвер выполнить SELECT», а критический для TWOSEVENCALL набор: file-backed база, миграция, JSON-агрегат, foreign keys, WAL, busy timeout, атомарный command commit, идемпотентность, revision conflict, rollback, backup/reopen и целостность.

Эксперимент живёт в `spikes/sqlite-driver/`; пакет не становится зависимостью приложения до отдельного решения.

## Кандидаты

### A. Встроенный node:sqlite

Документация Node.js v26.15.1 помечает модуль как Stability 1.2 — Release Candidate. API класса Database выполняются синхронно; DatabaseSync оставлен deprecated alias. Модуль встроен в runtime и не требует отдельного npm native addon.

Официальная документация:
https://nodejs.org/api/sqlite.html

Плюсы:

- не нужно отдельно устанавливать и упаковывать native npm addon;
- тесная интеграция с версией Node.js, которую мы уже поставляем вместе с локальным сервером;
- есть встроенная SQLite backup API;
- меньше внешних зависимостей.

Риски:

- в актуальном Node 26 модуль ещё не имеет статуса Stable;
- синхронные запросы блокируют event loop на время выполнения;
- доступность и поведение API привязаны к версии Node.js в desktop runtime.

### B. better-sqlite3

Для spike зафиксирована версия 13.2.0. Ветка 13 использует Node-API/N-API, что снижает зависимость бинарного addon от конкретного Node ABI. Однако это всё ещё native package: нужно проверить фактическую установку, наличие prebuilt binary и fallback-компиляцию для целевых ОС и архитектур.

Официальные release notes:
https://github.com/WiseLibs/better-sqlite3/releases

Плюсы:

- зрелый SQLite API и транзакционные helpers;
- широкое использование в Node.js-приложениях;
- N-API уменьшает проблемы совместимости с разными Node/Electron версиями.

Риски:

- дополнительный native addon в desktop-пакете;
- размер, установка и обновление бинарников;
- необходимо проверить поддержку целевых Windows/macOS архитектур и сборку при отсутствии prebuilt binary;
- синхронные операции также блокируют event loop.

## Целевые среды эксперимента

Проверка запускается на Node.js 26 и использует следующие GitHub-hosted runner labels:

**Обязательная PR-матрица:**

- Ubuntu x64 — `ubuntu-latest`;
- Windows x64 — `windows-latest`;
- macOS Intel — `macos-15-intel`.

**Дополнительная Apple Silicon проверка:**

- macOS ARM64 — `macos-15`, запускается через `workflow_dispatch`.

Такое разделение временное: в конце декабря 2026 года GitHub сообщает о нехватке hosted macOS ARM64 capacity и длинных очередях. PR не должен блокироваться внешней очередью runner, но поддержка Apple Silicon остаётся обязательной проверкой до выпуска desktop-установщика.

Список и архитектура runner images:
https://github.com/actions/runner-images

Это CI-проверка native-пакета, а не утверждение, что desktop установщик уже собирается на этих системах. Упаковка Next.js sidecar в Tauri/Electron проверяется отдельным этапом.

## Единые сценарии

Оба драйвера проходят один и тот же JS harness:

1. Открыть file-backed SQLite database и проверить версию SQLite, режим WAL, foreign keys и busy timeout.
2. Создать strict schema для sessions, command receipts и events; зафиксировать schema version через `PRAGMA user_version`.
3. Сохранить сериализованный TournamentSession aggregate с JSON validation.
4. Выполнить транзакционную команду с optimistic revision и command receipt.
5. Повторить ту же команду с тем же payload hash — вернуть duplicate без повторной записи.
6. Повторно использовать тот же command ID с другим payload hash — вернуть отдельный idempotency-key reuse результат.
7. Отправить stale expected revision — получить conflict без записи receipt.
8. Искусственно сорвать вставку event после обновления агрегата и receipt — проверить rollback всех изменений.
9. Проверить foreign key constraint и SQLite integrity check.
10. Создать backup через SQLite, закрыть и повторно открыть оригинал и backup; сверить revision, агрегат, события и receipts.
11. Выполнить серию коротких транзакций и зафиксировать длительность. Benchmark диагностический, без жёсткого порога и без утверждения о production throughput.

Схема spike намеренно минимальна и не является финальной production схемой. Физическая модель будет уточнена при реализации SQLite adapter.

## Обязательная семантика TWOSEVENCALL

- Сохранённое состояние сессии и её журнал должны быть согласованы после каждой команды.
- `schemaVersion` модели не заменяет optimistic concurrency revision.
- Receipt и изменение агрегата записываются одной транзакцией.
- Повторная команда не выполняется второй раз.
- Один и тот же idempotency key с другим payload не должен молча считаться корректным duplicate.
- Rejected command может получить устойчивый receipt без увеличения revision.
- Realtime notification будет публиковаться только после успешного commit (это проверяется на application-layer этапе, не этим driver spike).
- При импорте старой сессии необходимо сохранить `processedRemoteCommands`: текущая web-модель использует этот ledger для дедупликации команд мобильного пульта. Перенос в новую таблицу receipts не должен забывать старые command IDs.

## Временное решение для первого adapter prototype

Для первой файловой реализации repository используется встроенный `node:sqlite`. Причины:

- Node runtime уже предоставляет SQLite API без отдельного native npm addon;
- не требуется добавлять production dependency и менять pnpm lockfile на этапе первого прототипа;
- репозиторий зависит от собственного persistence contract, поэтому конкретный драйвер изолирован в infrastructure adapter;
- тот же repository contract уже проверен на idempotency, revision conflict и legacy remote receipts.

Это **не окончательное решение для desktop release**. Встроенный модуль остаётся Stability 1.2 — Release Candidate в используемой документации Node. Перед выпуском desktop shell необходимо повторно оценить стабильность API и провести smoke test на выбранной версии Node sidecar.

`better-sqlite3@13.2.0` остаётся альтернативой: его spike прошёл на Linux x64, Windows x64 и macOS Intel. Apple Silicon проверка остаётся отдельной ручной задачей из-за недоступности hosted runner. Если стабильность `node:sqlite` или производительность окажутся неудовлетворительными, драйвер можно заменить за тем же repository boundary.

## Не входит в этот spike

- выбор Tauri или Electron;
- изменение web-профиля и Zustand persist;
- production SQLite repository;
- API endpoints и LAN pairing;
- полная нормализация турнирного агрегата;
- измерение высокой конкурентной нагрузки;
- выпуск Windows/macOS установщиков.

## Критерии решения

Выбор драйвера будет сделан после того, как:

- одинаковый набор тестов проходит на Ubuntu x64, Windows x64, macOS Intel и macOS ARM64 (ARM64 запускается отдельно, если hosted runner доступен);
- backup и reopen дают целостный результат;
- transaction/rollback и idempotency semantics подтверждены;
- native package либо отсутствует (node:sqlite), либо имеет воспроизводимую установку для всех целевых архитектур;
- проверены затраты синхронной работы на representative write/read workload;
- оценено соответствие стабильности runtime, поддержки Node 26 и планируемой desktop упаковки.

Если встроенный модуль остаётся Release Candidate в используемой LTS-линейке, это будет явным риском, а не скрытой деталью реализации. Если better-sqlite3 не имеет prebuilt binary для нужной архитектуры, fallback build и его toolchain должны быть проверены и документированы до принятия.

### Предварительные результаты CI (29 декабря 2026)

На текущем PR-коммите оба драйвера прошли все 14 сценариев на трёх завершённых targets:

- Ubuntu x64 — success;
- Windows x64 — success;
- macOS Intel — success;
- macOS ARM64 — ещё не запускался: GitHub hosted runner остаётся в очереди из-за capacity constraints.

Общий CI и CodeQL прошли на предыдущем коммите до последнего изменения repository contract; новая полная проверка запущена. Результаты ARM64 не считаются подтверждёнными, пока отдельный workflow не завершится.

До прохождения оставшихся критериев ни один вариант не считается окончательно выбранным.
