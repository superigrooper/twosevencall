# ADR 0001: границы локального серверного слоя

- **Статус:** proposed; основа для первого серверного прототипа.
- **Дата:** 2026-12-29.
- **Рабочая ветка:** feature/local-server-architecture.
- **Связанный документ:** docs/LOCAL_SERVER_ARCHITECTURE.md.

## Контекст

Сейчас TournamentSession описывает полноценный турнирный агрегат: настройки, участников, ledger buy-in/rebuy/addon, таймер, историю событий, завершение и ICM settlement. Почти все команды над ним находятся внутри src/store/useTournamentStore.ts, где бизнес-операции смешаны с Zustand и browser persistence.

Это удобно для существующей веб-версии, но не подходит в качестве серверного API-контракта. Сервер не должен импортировать React/Zustand store, а Route Handler не должен повторять бизнес-правила из store.

Текущая web-версия должна оставаться работоспособной. Локальный runtime — второй профиль запуска, а не незаметная замена существующего источника данных.

## Решение

### 1. Разделить код на четыре слоя

Предлагаемые границы исходников:

```text
src/
  domain/
    tournament/       # типы агрегата, инварианты, чистые доменные функции
  application/
    tournament/       # use cases: команды и запросы
  server/
    ports/            # repository, transaction, clock, identity, event publisher
    infrastructure/
      sqlite/         # SQLite adapter, миграции, транзакции
      memory/         # in-memory adapter для тестов
    security/         # LAN pairing, capabilities, роли
  app/
    api/local/        # тонкие HTTP Route Handlers
```

Это целевой ориентир, а не инструкция переместить все существующие файлы одним коммитом. Существующие типы и чистые функции сначала можно использовать по текущим путям; переносить их следует только вместе с обновлением imports и тестов.

Правила зависимостей:

- Domain зависит только от TypeScript types и чистого кода. Никаких React, Zustand, Next.js, browser APIs, файловой системы, HTTP или SQLite.
- Application зависит от domain и абстракций (ports), но не от конкретного SQLite-драйвера или Next.js.
- Server infrastructure реализует ports и может обращаться к файловой системе, SQLite и криптографии Node.js.
- HTTP Route Handlers — тонкий адаптер: разобрать запрос, проверить capability, валидировать payload, вызвать use case и преобразовать результат в HTTP-ответ.
- Client components не импортируют файлы из src/server; серверные модули должны быть защищены от попадания в client bundle с помощью server-only там, где это применимо.

### 2. Сохранить существующий доменный агрегат

В первой итерации сохраняем текущие бизнес-типы TournamentSession, TournamentTemplate, TournamentEvent и их проверенные правила. Не вводим параллельную модель игрока, entry ledger или timer.

Фактические данные сессии хранятся как один согласованный агрегат: состояние участников, финансовых записей, таймера и истории нельзя разносить по независимым write-путям без одной транзакции.

На начальном этапе SQLite может хранить сериализованное состояние агрегата в JSON-колонке и необходимые индексируемые метаданные в обычных колонках. Отдельная нормализация всех вложенных объектов пока не требуется. Журнал событий и квитанции команд должны иметь собственные записи, поскольку они нужны для аудита и идемпотентности. Формат физической схемы уточняется в SQLite spike.

Не превращаем первую версию в полную event-sourced систему. Источник состояния — сохранённый агрегат; события — журнал операций и основание для undo/audit. Поведение текущей модели undo сохраняется: исходная операция остаётся в истории, добавляется компенсирующее действие и сохраняются необходимые метаданные отмены.

### 3. Разделить версию схемы и версию состояния

В модели уже есть schemaVersion: она отвечает за совместимость и миграцию сериализованного формата. Её нельзя использовать для optimistic concurrency.

В repository вводится отдельная целочисленная revision для каждой сессии:

- schemaVersion — формат данных;
- revision — последовательность успешных изменений конкретного турнира.

Каждая запись-команда должна передавать expectedRevision. Сервер применяет команду только к ожидаемой версии. При несовпадении возвращает конфликт и актуальную revision; молчаливое перетирание более нового состояния запрещено.

### 4. Сделать выполнение команд атомарным

Одна команда проходит один прикладной сценарий:

1. Принять command envelope и проверить схему.
2. Определить актёра по серверной capability; не доверять роли или actor source, переданным клиентом.
3. Открыть транзакцию.
4. Проверить idempotency receipt для пары sessionId + commandId. Receipt также хранит hash канонического payload, вычисленный сервером.
5. Загрузить актуальный агрегат и проверить expectedRevision.
6. Выполнить существующее доменное правило.
7. Сохранить новый агрегат, историю событий и receipt в одной транзакции.
8. Увеличить revision.
9. После успешного commit опубликовать realtime invalidation.
10. Вернуть подтверждённый результат.

Если процесс завершился после commit, но до SSE-уведомления, клиент восстановит состояние через GET при reconnect. Поэтому realtime-событие первой версии — сигнал о новой revision, а не единственное место доставки данных.

Повтор той же команды с тем же commandId и тем же payloadHash возвращает сохранённый receipt и не выполняет бизнес-операцию повторно. Тот же commandId с другим payloadHash отклоняется как idempotency-key reuse; это не duplicate и не должно изменять состояние. Для legacy processedRemoteCommands, у которых старый формат не содержит payload hash, импортируется receipt с null hash: такой commandId остаётся заблокированным от повторного применения, сохраняя прежнюю гарантию дедупликации. Конфликт revision — отдельный результат, не ошибка валидации.

### 5. Определить минимальные application contracts

Контракты первой версии должны быть независимы от HTTP и SQLite. Предлагаемые формы ниже иллюстрируют семантику; окончательные TypeScript объявления будут созданы в реализации после проверки границ текущих типов.

```ts
type CommandContext = {
  commandId: string;
  payloadHash: string;
  sessionId: string;
  expectedRevision: number;
  actor: AuthenticatedTournamentActor;
};

type AuthenticatedTournamentActor = {
  id: string;
  role: "host" | "remote";
  source: "app" | "remote" | "system";
  displayName: string;
  deviceId?: string;
};

type CommandResult =
  | { status: "applied"; revision: number; session: TournamentSession }
  | { status: "duplicate"; revision: number; receipt: CommandReceipt }
  | { status: "idempotency-key-reuse"; receipt: CommandReceipt }
  | { status: "conflict"; currentRevision: number }
  | { status: "rejected"; code: string; message: string };

interface TournamentCommandService {
  execute(
    context: CommandContext,
    command: TournamentCommand,
  ): Promise<CommandResult>;
}

interface TournamentQueryService {
  getSession(sessionId: string): Promise<VersionedTournamentSession | null>;
  listSessions(): Promise<VersionedTournamentSession[]>;
  getTvSnapshot(sessionId: string): Promise<PublicTournamentTvSnapshot | null>;
}
```

TournamentCommand, CommandReceipt, VersionedTournamentSession и PublicTournamentTvSnapshot будут определены явно, без передачи произвольного Zustand action или произвольного state patch через API.

Repository порт должен предоставить application layer операции для загрузки/создания сессии, транзакционного commit агрегата с новой revision, сохранения command receipt и работы с шаблонами. Контракт commit обязан атомарно проверять ожидаемую revision и idempotency key. SQLite adapter не должен самостоятельно реализовывать бизнес-правила.

TournamentCommand — discriminated union из допустимых действий, а не произвольный Partial<TournamentSession>. Начальный набор должен покрывать:

- draft create/update и participant roster;
- start tournament;
- late registration, rebuy, addon;
- participant stack update, elimination и reinstatement;
- timer pause/resume/adjust/next/previous;
- undo;
- completion и ICM settlement.

Удаление/переименование шаблонов и другие административные операции могут идти отдельными use cases; они не должны расширять разрешения mobile remote.

### 6. Query DTO отделить от внутреннего агрегата

Полный TournamentSession доступен только авторизованному host-профилю. Viewer получает только DTO, подготовленный функцией projectTournamentTvSnapshot или её серверным эквивалентом. Remote получает минимум данных для интерфейса пульта и не получает скрытые финансовые или административные поля, если они не нужны его операциям.

Существующие Zod-схемы и проектор ТВ-снимка должны переиспользоваться. Не сериализовать внутренний session объект напрямую в публичные ответы.

### 7. Перенести часы и происхождение актёра под контроль сервера

Сервер является источником времени для записей событий и commit. В прикладные use cases передаётся абстракция Clock, чтобы тестировать таймер и события детерминированно. Клиент может передавать информацию для отображения, но не назначает authoritative occurredAt.

Actor identity извлекается из аутентифицированного соединения. Для remote-команд сохраняются текущие actor fields, но клиент не может повысить привилегии, отправив source: "app" или role: "host".

## Протокол взаимодействия клиента

Первая версия использует:

- HTTP для запросов и команд;
- SSE для уведомления о новой revision;
- обычный GET snapshot/session как механизм начальной загрузки и восстановления после disconnect.

SSE payload содержит только безопасную информацию вроде sessionId, revision и типа изменения. Клиент после события запрашивает актуальный снимок по роли. На старте не требуется гарантировать доставку каждого SSE-пакета: серверное состояние и revision долговечны, транспорт лишь будит клиента.

Командный HTTP payload должен включать commandId, expectedRevision и типизированную команду. Сервер вычисляет SHA-256 hash канонического command payload; клиент не должен задавать доверенный payloadHash. Пара sessionId + commandId с тем же hash является безопасным повтором, а с другим hash даёт отдельную ошибку повторного использования ключа. Идентичность актора, разрешения, серверное время и результат идемпотентности формирует сервер.

## Существующий Zustand store и переход

Не переписывать useTournamentStore в одном PR. Он содержит одновременно:

- действия UI и состояние гидратации;
- persisted-state настройки;
- создание и изменение доменных сущностей;
- финансовые операции;
- timer transitions и recovery;
- undo, completion и ICM;
- применение команд мобильного пульта.

План извлечения:

1. Выделить тестируемые pure domain functions из store, если они пока спрятаны внутри него.
2. Перевести ключевые действия в application use cases, вызывающие доменную логику через чистые входы и выходы.
3. Сохранить Zustand adapter для web-профиля: он вызывает те же use cases локально и продолжает существующий persist.
4. Добавить server adapter: он исполняет те же use cases на сервере и сохраняет агрегат через repository.
5. В local-профиле Zustand становится клиентским cache/view-state. Он не использует persist для authoritative session data и не применяет серверные изменения как независимые локальные команды.

Не создавать два набора правил — один для browser store, второй для server. Временное дублирование orchestration допускается только в переходных PR и должно быть явно удалено на следующем этапе.

## Безопасность и ошибки

Use cases должны получать уже аутентифицированный actor. Authorization проверяется для каждой команды, не только при сопряжении устройства.

Минимальные категории результата/ошибок:

- invalid command payload;
- unauthenticated / forbidden;
- session not found;
- revision conflict;
- duplicate command;
- business rule rejection;
- persistence unavailable / transaction failed.

Не включать capability token в ошибки, логи и URL. Viewer не получает возможность вызвать command endpoint. Remote whitelist ограничивается существующим протоколом мобильного пульта; опасные команды (например, изменение выплат и ICM settlement) остаются host-only.

## Тестовая стратегия для контрактов

До SQLite необходимо проверить application semantics на in-memory fake repository/transaction adapter:

1. успешная команда изменяет агрегат ровно один раз и увеличивает revision;
2. повтор commandId с тем же payloadHash возвращает прежний receipt и не дублирует событие/финансовую запись;
3. устаревшая expectedRevision даёт conflict, а состояние не меняется;
4. ошибка доменного правила не сохраняет частичных изменений;
5. ошибка записи не публикует realtime событие;
6. actor берётся из authenticated context и правильно попадает в event history;
7. remote capability не может выполнить host-only command;
8. query projection не выдаёт viewer полный внутренний session;
9. undo сохраняет текущую модель compensating event;
10. server use cases сохраняют ожидаемое поведение legacy sessions после миграции типов.

Эти тесты должны быть детерминированными и быстрыми. Настоящие SQLite integration tests добавляются в следующем этапе и проверяют транзакции, уникальные constraints и восстановление процесса.

## Последствия и следующие шаги

Положительные:

- бизнес-правила не привязаны к Zustand и browser localStorage;
- web и local профили используют единые use cases;
- серверные записи атомарны и версионированы;
- существующий TV/mobile transport можно постепенно адаптировать без повторной разработки разрешений и UX;
- SQLite можно заменить или тестировать через repository adapter без изменения UI.

Стоимость:

- нужен переходный слой для текущих Zustand actions;
- API команды должны быть явными и версионируемыми;
- server/client import boundaries придётся проверять в CI;
- миграция старых сессий требует отдельной совместимости и backup tests.

Дальнейшая последовательность:

1. На этой ветке зафиксировать и проверить domain/application/ports контракты.
2. Выделить первую группу pure use cases для сессии и покрыть их тестами.
3. Создать in-memory repository и concurrency/idempotency tests.
4. Только после этого начать SQLite spike в следующей отдельной ветке от обновлённого foundation/local-server.

Решение о конкретном SQLite driver, полном event sourcing, Tauri/Electron, TLS сертификатах и нормализации всех таблиц в этом ADR не принимается.
