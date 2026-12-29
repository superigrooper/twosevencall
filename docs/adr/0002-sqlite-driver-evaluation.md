# ADR 0002: оценка SQLite-драйвера для локального сервера

- **Статус:** accepted for the current local-server SQLite adapter.
- **Дата:** 2026-12-29.
- **Выбранный драйвер:** `better-sqlite3@13.2.0`.
- **Реализация:** `src/server/infrastructure/sqlite/sqliteTournamentSessionRepository.ts`.
- **Связанные документы:** docs/LOCAL_SERVER_ARCHITECTURE.md и docs/adr/0001-local-server-application-boundaries.md.

## Цель

Для обоснованного выбора до реализации persistence adapter сравнить два кандидата на одинаковых операциях:

1. встроенный модуль Node.js `node:sqlite`;
2. `better-sqlite3@13.2.0`.

Spike должен проверить не только «умеет ли драйвер выполнить SELECT», а критический для TWOSEVENCALL набор: file-backed база, миграция, JSON-агрегат, foreign keys, WAL, busy timeout, атомарный command commit, идемпотентность, revision conflict, rollback, backup/reopen и целостность.

Сравнительный harness живёт в `spikes/sqlite-driver/`. По результатам сравнения отдельным этапом принят `better-sqlite3@13.2.0` как runtime-зависимость серверного persistence-слоя. Сам harness по-прежнему устанавливает сравниваемый пакет изолированно в `.sqlite-spike-deps/`.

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

Для spike зафиксирована версия 13.2.0. Ветка 13 использует Node-API/N-API, что снижает зависимость бинарного addon от конкретного Node ABI. Это всё ещё native package: фактическая установка и сценарии adapter проверяются на целевых ОС/архитектурах; наличие prebuilt binary не отменяет отдельной проверки fallback-компиляции для desktop release.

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

- macOS ARM64 — `macos-26`, запускается отдельно при push в ветку `feature/sqlite-*` или через `workflow_dispatch`.

Такое разделение временное: предыдущие попытки на `macos-15` завершились без назначения runner. Для следующей попытки используется актуальный ARM64 label `macos-26`. PR не должен блокироваться внешней очередью runner, но поддержка Apple Silicon остаётся обязательной проверкой до выпуска desktop-установщика.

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

Схема сравнительного spike намеренно минимальна и не является финальной production-схемой. Файловый adapter использует отдельную schema version и migration boundary; её дальнейшая нормализация и расширение остаются отдельной задачей.

## Обязательная семантика TWOSEVENCALL

- Сохранённое состояние сессии и её журнал должны быть согласованы после каждой команды.
- `schemaVersion` модели не заменяет optimistic concurrency revision.
- Receipt и изменение агрегата записываются одной транзакцией.
- Повторная команда не выполняется второй раз.
- Один и тот же idempotency key с другим payload не должен молча считаться корректным duplicate.
- Rejected command может получить устойчивый receipt без увеличения revision.
- Realtime notification будет публиковаться только после успешного commit (это проверяется на application-layer этапе, не этим driver spike).
- При импорте старой сессии необходимо сохранить `processedRemoteCommands`: текущая web-модель использует этот ledger для дедупликации команд мобильного пульта. Перенос в новую таблицу receipts не должен забывать старые command IDs.

## Принятое решение и текущая реализация

Для локального серверного SQLite adapter выбран и подключён `better-sqlite3@13.2.0`.

Основания:

- `node:sqlite` в проверенной версии Node.js 26.15.1 всё ещё имел статус Stability 1.2 — Release Candidate;
- `better-sqlite3@13.2.0` успешно устанавливался и проходил одинаковые сценарии на Linux x64, Windows x64, macOS Intel и macOS ARM64;
- в диагностических прогонах по 200 коротких транзакций `better-sqlite3` показал больше writes/s на всех четырёх runner targets; это вспомогательный результат, не production benchmark;
- API транзакций и online backup подходят для изоляции persistence-механики внутри infrastructure adapter.

Текущая реализация:

- `SqliteTournamentSessionRepository` использует `better-sqlite3`, WAL, foreign keys и busy timeout;
- изменение агрегата, добавление новых событий и command receipt выполняются в одной `BEGIN IMMEDIATE`-совместимой транзакции через `.transaction().immediate()`;
- сохранены optimistic revision checks, payload-bound idempotency и импорт legacy `processedRemoteCommands`;
- `backupTo()` использует SQLite online backup API; integration test закрывает исходную базу, открывает backup, проверяет повторную команду и успешную новую запись после восстановления.

Версия пакета зафиксирована в root `package.json` и `pnpm-lock.yaml`. Типы `@types/better-sqlite3` добавлены в devDependencies.

Это решение относится к persistence adapter, а не ко всему локальному режиму. Путь базы передаётся адаптеру вызывающим кодом; выбор пользовательского каталога, lifecycle локального хоста, API Route Handlers, LAN pairing и подключение TV/phone clients остаются отдельными этапами. Web-профиль и его Zustand/localStorage persistence не меняются.

До выпуска desktop-пакета отдельно проверить фактическую упаковку native binary, запуск sidecar на чистых Windows/macOS системах и полный цикл backup/restore реальной турнирной базы.

## Не входит в этот spike

- выбор Tauri или Electron;
- изменение web-профиля и Zustand persist;
- подключение repository к lifecycle локального сервера;
- API endpoints и LAN pairing;
- полная нормализация турнирного агрегата;
- измерение высокой конкурентной нагрузки;
- выпуск Windows/macOS установщиков.

## Проверенные критерии выбора

Решение принято по следующим подтверждённым критериям:

- сравнительный harness прошёл одинаковый набор сценариев на Ubuntu x64, Windows x64, macOS Intel и macOS ARM64;
- backup/reopen, транзакции, rollback и idempotency semantics проверены для обоих драйверов;
- `better-sqlite3@13.2.0` успешно установился и прошёл сценарии на всех четырёх целевых runner targets;
- синхронная работа оценена коротким диагностическим workload; этот benchmark не заменяет нагрузочные испытания;
- риск статуса Release Candidate у `node:sqlite` сопоставлен с дополнительным native-package риском `better-sqlite3`.

Остаются отдельные release-проверки: fallback native build при отсутствии prebuilt binary, упаковка native addon вместе с desktop sidecar и запуск на чистых системах. Эти проверки не блокировали выбор драйвера для серверного adapter, но обязательны перед выпуском desktop-установщика.

### Результаты сравнительного CI (29 декабря 2026)

Оба драйвера прошли все 14 сценариев на всех четырёх целевых архитектурах. На каждом target успешно проверены file-backed база, WAL/foreign keys/busy timeout, миграция, JSON aggregate, атомарная команда, duplicate и payload-hash mismatch, revision conflict, legacy remote-command receipts, foreign key constraint, rollback, integrity check, backup/reopen и возможность записи после восстановления.

| Target      | `node:sqlite` (writes/s) | `better-sqlite3` (writes/s) | Результат  |
| ----------- | -----------------------: | --------------------------: | ---------- |
| Linux x64   |                  1,558.5 |                     4,277.2 | оба прошли |
| Windows x64 |                    199.1 |                     1,570.5 | оба прошли |
| macOS Intel |                  1,007.9 |                     1,784.8 | оба прошли |
| macOS ARM64 |                  2,304.7 |                     5,947.1 | оба прошли |

Benchmark — один диагностический прогон по 200 коротким транзакциям на каждом runner. Значения не являются прогнозом production throughput и не должны использоваться как самостоятельный критерий производительности.

PR #209 прошёл Biome, unit tests с coverage, production build, Playwright, Service Worker regression test, CodeQL и обязательную PR-матрицу. Отдельный push-run на `macos-26` подтвердил фактическую архитектуру `darwin/arm64`; установка `better-sqlite3@13.2.0` и все SQLite-сценарии завершились успешно.

## Границы принятого решения

Выбор `better-sqlite3@13.2.0` разрешает использовать этот пакет в server-side persistence adapter и продолжать реализацию локального режима. Он не означает, что приложение уже использует SQLite как источник истины: adapter пока не подключён к lifecycle хоста, API Route Handlers или LAN pairing. Web-профиль остаётся на прежнем browser persistence.

Следующие отдельные этапы — lifecycle локального сервера и безопасный выбор каталога данных, HTTP API с проверкой команд на сервере, LAN pairing для TV/mobile clients, а затем desktop packaging и clean-machine smoke tests. Выбор Tauri/Electron и финальная нормализация схемы в этом ADR не принимаются.
