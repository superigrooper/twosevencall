export type AppLanguage = "ru" | "en";

const english: Record<string, string> = {
  "Перейти к содержимому": "Skip to content",
  "Язык интерфейса": "Interface language",
  "Выбор темы": "Theme",
  "Темно: темная тема": "Dark theme",
  "Светло: светлая тема": "Light theme",
  "Есть подключение к интернету": "Internet connection available",
  "Нет подключения к интернету": "No internet connection",
  "Как установить": "How to install",
  "Установить приложение": "Install app",
  "Как установить приложение": "How to install the app",
  "Установить TWOSEVENCALL": "Install TWOSEVENCALL",
  "Как установить TWOSEVENCALL": "How to install TWOSEVENCALL",
  "Установка TWOSEVENCALL": "Install TWOSEVENCALL",
  "TWOSEVENCALL — на главную": "TWOSEVENCALL — Home",
  "Коммит сборки": "Build commit",
  "Основной сценарий": "Main workflow",
  "Перейти к созданию": "Create a tournament",
  "Открыть раздел": "Open section",
  "Турнирный менеджер": "Tournament manager",
  "Управление турнирами": "Tournament management",
  "Режимы и инструменты": "Game modes and tools",
  "Приложение и данные": "App and data",
  "Открыть менеджер": "Open manager",
  "Мои турниры": "My tournaments",
  "Быстрая игра": "Quick game",
  "H.O.R.S.E.": "H.O.R.S.E.",
  "О приложении": "About the app",
  "Данные и резервные копии": "Data and backups",
  "Практические расчёты": "Practical calculations",
  "Связь и обратная связь": "Contact and feedback",
  "Репозиторий TWOSEVENCALL": "TWOSEVENCALL repository",
  "Открыть репозиторий ↗": "Open repository ↗",
  "Вопросы и предложения": "Questions and suggestions",
  "Перейти к вопросам и предложениям ↗": "Go to questions and suggestions ↗",
  "Калькулятор ICM": "ICM calculator",
  "Разделение фишек": "Chip colour-up",
  "TWOSEVENCALL · Руководство по приложению": "TWOSEVENCALL · App guide",
  "Установка приложения": "Install the app",
  "Разделы руководства": "Guide sections",
  "Начало работы": "Getting started",
  "Пресеты и структуры": "Presets and structures",
  "Инструменты и данные": "Tools and data",
  "Версия и сборка": "Version and build",
  "Менеджер турниров": "Tournament manager",
  "Дополнительные режимы": "Additional modes",
  "Открыть «Мои турниры» →": "Open My tournaments →",
  "Создать турнир": "Create tournament",
  "На паузе": "Paused",
  "Бай-ин": "Buy-in",
  "Изменён:": "Updated:",
  "Пока нет сохранённых турниров": "No saved tournaments yet",
  "Создать первый турнир": "Create your first tournament",
  "Руководство по турнирному менеджеру →": "Tournament manager guide →",
  "Шаблоны настроек": "Settings templates",
  "Удалить турнир?": "Delete tournament?",
  "Удалить шаблон?": "Delete template?",
  "Переименовать шаблон": "Rename template",
  "Удалить турнир": "Delete tournament",
  "Название шаблона": "Template name",
  "Экран не засыпает": "Keep screen awake",
  "Блокировка засыпания экрана активна": "Screen wake lock is active",
  "Открыть экран H.O.R.S.E. для телевизора": "Open the H.O.R.S.E. TV display",
  "Выйти из ТВ-режима": "Exit TV mode",
  "ТВ-режим": "TV mode",
  "Текущая дисциплина": "Current game",
  "Турнир завершён": "Tournament completed",
  "Фиксированный лимит": "Fixed limit",
  "Уровень ставок": "Limit level",
  "Следующий уровень": "Next level",
  "Следующая дисциплина": "Next game",
  "Начать перерыв": "Start break",
  "Продолжить турнир": "Resume tournament",
  "Структура завершена": "Structure complete",
  "До конца перерыва": "Break time remaining",
  "Перерыв завершён": "Break finished",
  "Таймер запущен автоматически": "Timer started automatically",
  "Последовательность дисциплин H.O.R.S.E.": "H.O.R.S.E. game order",
  "На главную": "Home",
  "Выйти из полноэкранного режима": "Exit full screen",
  "Восстановление данных": "Data recovery",
  "Резервная копия": "Backup",
  "Загружаем турниры…": "Loading tournaments…",
  "Игроков:": "Players:",
  "Завершён по ICM · Выплачено:": "Settled by ICM · Paid out:",
  "Победитель:": "Winner:",
  "не определён": "not determined",
  "Призовой фонд:": "Prize pool:",
  "К списку турниров": "Back to tournaments",
  "Этапы создания турнира": "Tournament setup steps",
  "Название турнира": "Tournament name",
  "Например, Friday Poker": "For example, Friday Poker",
  "Стартовый стек": "Starting stack",
  "Имя игрока": "Player name",
  "Имя нового игрока": "New player name",
  "Сохранённые списки игроков": "Saved player lists",
  "Название списка игроков": "Player list name",
  "Например, Пятничная игра": "For example, Friday game",
  "Название списка": "List name",
  "Название списка игроков для редактирования": "Player list name to edit",
  "Готовая структура": "Preset structure",
  "Выбрать пресет…": "Choose a preset…",
  "Мои структуры": "My structures",
  "Начальный большой блайнд": "Starting big blind",
  "Длительность уровня, мин.": "Level duration, min",
  "Длительность уровня": "Level duration",
  "Перерыв каждые N уровней": "Break every N levels",
  "Перерыв каждые уровни": "Break interval",
  "Длительность перерыва, мин": "Break duration, min",
  "Длительность перерыва": "Break duration",
  "Начало анте с BB": "Ante starts at BB",
  "Тип анте": "Ante type",
  "Большой блайнд": "Big blind",
  "Стоимость ребая": "Rebuy cost",
  "Фишки за ребай": "Chips per rebuy",
  "Ребаи доступны до уровня": "Rebuys available through level",
  "Максимум на игрока": "Maximum per player",
  "Без ограничений": "Unlimited",
  "Стоимость аддона": "Add-on cost",
  "Фишки за аддон": "Chips per add-on",
  "Схема выплат": "Payout structure",
  "Добавить призовое место": "Add payout place",
  "Вернуть автоматическое распределение": "Restore automatic distribution",
  "Основные параметры": "Main settings",
  "Бай-ин / стартовый стек": "Buy-in / starting stack",
  "Призовой фонд сейчас": "Current prize pool",
  "Структура блайндов": "Blind structure",
  "уровней,": "levels,",
  "перерывов. Первый уровень:": "breaks. First level:",
  "Дополнительные покупки": "Re-entries and add-ons",
  "Не разрешены": "Not allowed",
  "Не разрешён": "Not allowed",
  "Поздняя регистрация": "Late registration",
  "В перерыве после": "During the break after",
  "Распределение призовых": "Prize distribution",
  "Состав участников": "Player roster",
  "Имя не указано": "Name not provided",
  "Игроки ещё не добавлены.": "No players added yet.",
  "Перед запуском нужно исправить": "Please fix the following before starting",
  "Вернуться к настройкам": "Back to settings",
  "Сохранить как шаблон": "Save as template",
  "Далее:": "Next:",
  "Начать турнир": "Start tournament",
  "Удалить список": "Delete list",
  "Удалить игрока": "Remove player",
  "Обновить список": "Update list",
  "Перезаписать список": "Overwrite list",
  "Заменить состав": "Replace roster",
  "Оставить как есть": "Keep as is",
  "Среднее M": "Average M",
  "Предыдущий уровень": "Previous level",
  "Режим для телевизора": "TV mode",
  "Открыть полноэкранный режим для телевизора": "Open full-screen TV display",
  "Вернуться к управлению турниром": "Return to tournament controls",
  "Завершить турнир?": "Finish tournament?",
  "Следующий уровень:": "Next level:",
  "Лимит не меняется": "Limits stay the same",
  "Условия кеш-игры": "Cash game settings",
  "Прогресс раздач текущей дисциплины": "Current game hand progress",
  "Настройки H.O.R.S.E.": "H.O.R.S.E. settings",
  "Режим H.O.R.S.E.": "H.O.R.S.E. mode",
  "Игроков за столом": "Players at the table",
  "Small Bet кеш-игры": "Cash game Small Bet",
  "Кругов на уровень": "Cycles per level",
  "Способ построения": "Generation method",
  "Стартовый Small Bet": "Starting Small Bet",
  "Количество уровней": "Number of levels",
  "Шаг Small Bet": "Small Bet increment",
  "Сетка Small Bet / Big Bet": "Small Bet / Big Bet structure",
  "Ур.": "Lvl.",
  "Удалить уровень": "Remove level",
  "Управление участниками": "Player management",
  "Турнир H.O.R.S.E.": "H.O.R.S.E. tournament",
  "Призовой фонд": "Prize pool",
  "Правила регистрации": "Registration rules",
  "Без ограничения": "No limit",
  "Не настроен": "Not set",
  "Поздняя регистрация закрыта.": "Late registration is closed.",
  "Всего зарегистрировано:": "Registered:",
  "В игре:": "In play:",
  "Отметить выбытие игрока?": "Eliminate player?",
  "Подтвердить выбытие": "Confirm elimination",
  "История и статистика H.O.R.S.E.": "H.O.R.S.E. history and stats",
  "Текущий уровень": "Current level",
  "Следующий уровень ставок": "Next betting level",
  "Обычное (10% ББ)": "Standard (10% of BB)",
  "BB Ante (1 ББ)": "BB ante (1 BB)",
  "Ваша библиотека турнирных структур": "Your tournament structure library",
  "Стартовый ББ:": "Starting BB:",
  "Время игрового отрезка (мин):": "Level duration (min):",
  "Анте начиная с ББ ≥:": "Ante starts at BB ≥:",
  "Перерыв каждые (ур.):": "Break every (levels):",
  "Длина перерыва (мин):": "Break duration (min):",
  "TWOSEVENCALL / Турнирный менеджер": "TWOSEVENCALL / Tournament manager",
  "Бай-ин:": "Buy-in:",
  "Структура:": "Structure:",
  "Длительность перерыва, мин.": "Break duration, min",
  "Открыть отдельный режим для телевизора": "Open the separate TV display",
  "Перейти в полноэкранный режим": "Enter full-screen mode",
  "Открыть обычный полноэкранный режим": "Open standard full-screen mode",
  "Переходит к следующему уровню ставок": "Move to the next betting level",
  "Структура ставок": "Betting structure",
  "Параметры размера ставок": "Bet sizing parameters",
  "Стандартная лестница": "Standard ladder",
  "Фиксированный шаг": "Fixed increment",
  "Сформировать черновик": "Generate draft",
  "Отменить правки": "Discard changes",
  "+ Добавить уровень": "+ Add level",
  "Применить структуру и начать заново": "Apply structure and start over",
  "Закрыть регистрацию после уровня": "Close registration after level",
  "Разрешить ребаи": "Allow rebuys",
  "Максимум ребаев на игрока": "Maximum rebuys per player",
  "0 — без ограничения.": "0 — unlimited.",
  "Ребаи до уровня": "Rebuys through level",
  "Разрешить аддон": "Allow add-on",
  "Аддон в перерыве после": "Add-on during the break after",
  "Добавить игрока": "Add player",
  "Имя для поздней регистрации": "Name for late registration",
  "Вернуть в игру": "Reinstate",
  "Новый турнир H.O.R.S.E.": "New H.O.R.S.E. tournament",
  "Не удалось добавить игрока. Проверьте имя и лимит списка.":
    "Could not add the player. Check the name and player limit.",
  "Поздняя регистрация сейчас недоступна.":
    "Late registration is currently unavailable.",
  "Стек должен быть целым неотрицательным числом.":
    "The stack must be a non-negative integer.",
  "Не удалось обновить стек. Проверьте доступность фишек у остальных игроков.":
    "Could not update the stack. Check chip availability for the other players.",
  "Турнир H.O.R.S.E. запущен.": "H.O.R.S.E. tournament started.",
  "Создан новый черновик турнира H.O.R.S.E.":
    "New H.O.R.S.E. tournament draft created.",
  "Турниров в истории": "Tournaments in history",
  "Всего раздач": "Total hands",
  "Завершено отрезков": "Completed rounds",
  "Статистика по дисциплинам": "Game statistics",
  "Текущий незавершённый турнир": "Current unfinished tournament",
  "Последние завершённые турниры": "Recently completed tournaments",
  "Уже отмечено раздач:": "Hands recorded so far:",
  "уровней ставок": "Small Bet levels",
  "Начало:": "Started:",
  "Полных кругов на уровень:": "Full cycles per level:",
  "Удалить структуру": "Delete structure",
  "Уменьшить значение": "Decrease value",
  "Увеличить значение": "Increase value",
  "Подготавливаем турнир…": "Preparing tournament…",
  "Создание турнира": "Create tournament",
  "Черновик сохраняется автоматически": "Draft is saved automatically",
  "Участники турнира": "Tournament players",
  "+ Добавить игрока": "+ Add player",
  "Восстановить игрока": "Restore player",
  "Сохранить список игроков": "Save player list",
  "Сохранить список": "Save list",
  "Текущий список": "Current list",
  "Пока нет сохранённых списков игроков.": "No saved player lists yet.",
  "Редактирование списка": "Edit list",
  "+ Добавить игрока в список": "+ Add player to list",
  "Сохранить изменения": "Save changes",
  "Использовать анте": "Use ante",
  "Предварительный просмотр структуры": "Structure preview",
  "Мин.": "Min.",
  "Собственная сетка турнира": "Custom tournament structure",
  "Аддон в перерыве после уровня": "Add-on during the break after level",
  "Разрешить позднюю регистрацию": "Allow late registration",
  "Регистрация открыта до уровня": "Registration open through level",
  "Текущий призовой фонд": "Current prize pool",
  "Призовые места": "Payout places",
  "+ Добавить призовое место": "+ Add payout place",
  "← Назад": "← Back",
  "Отчёт турнира": "Tournament report",
  "Завершить турнир": "Finish tournament",
  "Малый блайнд": "Small blind",
  "Пред. Ур.": "Prev. level",
  "След. Ур.": "Next level",
  "Осталось игроков": "Players remaining",
  "Средний стек": "Average stack",
  "Фишек в турнире": "Chips in play",
  "Стадия турнира": "Tournament stage",
  "Финальный стол · 9 игроков или меньше": "Final table · 9 players or fewer",
  "Сохранить стек": "Save stack",
  "+ Ребай": "+ Rebuy",
  "+ Аддон": "+ Add-on",
  "Итоги турнира": "Tournament results",
  "Скачать CSV": "Download CSV",
  "Место не определено": "Place not determined",
  "Генерация сетки...": "Generating structure...",
  "МАЛЫЙ БЛАЙНД": "SMALL BLIND",
  "БОЛЬШОЙ БЛАЙНД": "BIG BLIND",
  "Пред. уровень": "Prev. level",
  "След. уровень": "Next level",
  "⛶ Полный экран": "⛶ Full screen",
  "Режим блайндов": "Blind structure mode",
  "Кастомные значения блайндов": "Custom blind values",
  "Использовать анте:": "Use ante:",
  "Режим анте:": "Ante mode:",
  "Перерыв после уровня": "Break after level",
  "Лимит остаётся прежним": "The limit stays the same",
  "Завершено раздач": "Hands completed",
  "Раздача завершена": "Hand completed",
  "Кеш-игра": "Cash game",
  "0 — без автоматических перерывов": "0 — no automatic breaks",
  "Длительность перерыва (мин)": "Break duration (min)",
  "↩ Выйти из полноэкранного режима": "↩ Exit full screen",
  "Проверяем настройки браузера…": "Checking browser settings…",
  "Произошла неизвестная ошибка.": "An unknown error occurred.",
  "Данные приложения": "App data",
  "Экспорт локальных данных": "Export local data",
  "Создать резервную копию": "Create a backup",
  "Прогресс и история H.O.R.S.E.": "H.O.R.S.E. progress and history",
  "Турниры, результаты и шаблоны": "Tournaments, results, and templates",
  "Скачать резервную копию": "Download backup",
  "Импорт из файла": "Import from file",
  "Восстановить данные": "Restore data",
  "Файл резервной копии": "Backup file",
  "JSON, не более 25 МБ": "JSON, up to 25 MB",
  "Файл проверен": "File verified",
  "Готов к импорту": "Ready to import",
  "Восстановить из файла": "Restore from file",
  "Хранение данных": "Data storage",
  "Постоянное хранилище браузера": "Persistent browser storage",
  "Отправляем запрос…": "Sending request…",
  "Постоянное хранилище предоставлено": "Persistent storage granted",
  "Запросить постоянное хранилище": "Request persistent storage",
  "Стек каждого игрока можно изменить вручную. Результаты ICM пересчитываются автоматически; общая сумма фишек должна сохраняться.":
    "Each player's stack can be adjusted manually. ICM results are recalculated automatically; the total number of chips must remain unchanged.",
  "Эта сумма не распределяется сейчас и дополнительно достанется победителю. Выплаты по сделке в таблице рассчитаны из оставшейся части фонда.":
    "This amount is not distributed now and will be awarded to the winner in addition. The deal payouts in the table are calculated from the remaining prize pool.",
  "ICM — математическая оценка доли призового фонда при равной стоимости фишек. Chip chop делит фонд строго пропорционально стекам и не учитывает структуру выплат.":
    "ICM mathematically estimates each player's share of the prize pool based on the equal value of chips. Chip chop divides the prize pool strictly in proportion to chip stacks and does not account for the payout structure.",
  "После подтверждения турнир будет завершён, а рассчитанные выплаты и использованные стеки появятся в его итогах. Перед завершением можно вручную скорректировать стек каждого игрока: расчёт ICM обновляется автоматически. Общая сумма фишек должна сохраняться. Кнопка восстановления вернёт исходные стеки турнира.":
    "After confirmation, the tournament will be completed, and the calculated payouts and stacks used will appear in its results. Before completion, you can manually adjust each player's stack; the ICM calculation updates automatically. The total number of chips must remain unchanged. The Restore button returns the tournament's original stacks.",
  "При загрузке список игроков будет заменён; количество фишек по номиналам нужно заполнить вручную.":
    "Loading will replace the player list; you must enter the number of chips for each denomination manually.",
  "Укажите целое неотрицательное количество фишек.":
    "Enter a non-negative whole number of chips.",
  "Не удалось обновить стек. Проверьте, что стеки остальных активных игроков известны и при увеличении у них достаточно фишек.":
    "Could not update the stack. Make sure the stacks of all other active players are known and that they have enough chips available if you are increasing this stack.",
  "При уменьшении разница перейдёт остальным активным игрокам, при увеличении она будет списана с них поровну.":
    "When decreasing a stack, the difference will be distributed among the other active players; when increasing it, the chips will be deducted from them equally.",
  "Турнир завершён досрочно. Места оставшихся игроков не определены, поэтому выплаты им не рассчитаны.":
    "The tournament ended early. The remaining players' places have not been determined, so their payouts have not been calculated.",
  "Это действие уже нельзя отменить в текущем состоянии турнира.":
    "This action can no longer be undone in the current tournament state.",
  "Можно вернуться к игре, приостановить турнир и выйти в меню или перейти к расчёту ICM. При переходе к калькулятору данные сохраняются, а таймер останавливается.":
    "You can return to the game, pause the tournament and return to the menu, or open the ICM calculator. When you open the calculator, the data is saved and the timer is stopped.",
  "Можно вернуть исходную регистрацию и стартовый бай-ин, пока турнир не запущен.":
    "The original registration and starting buy-in can be restored while the tournament has not started.",
  "Сохранённые списки доступны только для чтения. Их исходные данные не будут перезаписаны в этой вкладке.":
    "Saved lists are read-only. Their original data will not be overwritten in this tab.",
  "Аддон можно будет приобрести только в перерыве сразу после выбранного уровня. Один аддон на игрока.":
    "The add-on can be purchased only during the break immediately after the selected level. One add-on per player.",
  "Поздняя регистрация позволяет добавить нового участника. Это не то же самое, что ребай.":
    "Late registration lets you add a new player. It is not the same as a rebuy.",
  "Бай-ины участников. Ребаи и аддоны будут добавляться по ходу турнира.":
    "Player buy-ins. Rebuys and add-ons will be added during the tournament.",
  "Список будет удалён из локального хранилища браузера. Это не повлияет на уже созданные турниры.":
    "The list will be removed from this browser's local storage. Existing tournaments will not be affected.",
  "Участник будет удалён из текущего черновика. До запуска турнира можно восстановить его исходную регистрацию и стартовый бай-ин.":
    "The player will be removed from the current draft. Their original registration and starting buy-in can be restored before the tournament starts.",
  "Турнир и все связанные с ним результаты будут удалены без возможности восстановления.":
    "The tournament and all associated results will be permanently deleted.",
  "Сохранённый шаблон будет удалён. Уже созданные турниры не изменятся.":
    "The saved template will be deleted. Existing tournaments will not be affected.",
  "Внимание: сумма записанных стеков отличается от количества фишек по журналу взносов. Это может быть следствием неполных данных старой сессии; отчёт показывает сохранённые значения без исправления истории.":
    "Warning: the total of the recorded stacks differs from the chip count implied by the buy-in ledger. This may be due to incomplete data in an older session; the report displays the saved values without changing the history.",
  "Каждая запись бай-ина, ребая и аддона приведена отдельно. Суммы берутся из неизменяемого журнала взносов.":
    "Each buy-in, rebuy, and add-on entry is listed separately. Amounts are taken from the immutable buy-in ledger.",
  "Структура и сохранённая сетка уровней будут удалены без возможности восстановления.":
    "The structure and saved level schedule will be permanently deleted.",
  "Они попадут в историю только после полного завершения турнира.":
    "They will be added to the history only after the tournament has been completed.",
  "Черновик ещё не сохранён. Применение новой структуры начнёт турнир заново.":
    "The draft has not been saved yet. Applying a new structure will restart the tournament.",
  "В Chrome открой меню ⋮ и выбери «Установить приложение» или «Добавить на главный экран».":
    "In Chrome, open the ⋮ menu and select “Install app” or “Add to Home screen”.",
  "В Safari нажми «Поделиться» в панели инструментов и выбери «Добавить в Dock».":
    "In Safari, tap “Share” in the toolbar and select “Add to Dock”.",
  "В Chrome открой меню ⋮ → «Трансляция, сохранение и отправка» → «Установить страницу как приложение». Также значок установки может появиться справа в адресной строке.":
    "In Chrome, open the ⋮ menu → “Cast, save, and share” → “Install page as app”. An install icon may also appear on the right side of the address bar.",
  "Открой меню браузера и найди команду «Установить приложение» или «Добавить на главный экран».":
    "Open the browser menu and look for “Install app” or “Add to Home screen”.",
  "Организатор остановил трансляцию или срок её действия истёк. Попросите организатора включить её заново.":
    "The organiser stopped the broadcast or it has expired. Ask the organiser to start it again.",
  "При восстановлении отсутствующие в копии хранилища будут очищены.":
    "Any stores missing from the backup will be cleared during restoration.",
  "Резервная копия подготовлена и загружается на устройство.":
    "The backup has been prepared and is downloading to this device.",
  "Выбрать файл": "Choose a file",
  "Браузер предоставил постоянное хранилище для данных сайта.":
    "The browser has granted persistent storage for this site.",
  "Браузер не предоставил постоянное хранилище.":
    "The browser did not grant persistent storage.",
  "Этот браузер не поддерживает запрос постоянного хранилища. Регулярно сохраняйте резервные копии.":
    "This browser does not support persistent storage requests. Save backups regularly.",
  "Не удалось проверить разрешение браузера.":
    "Could not check the browser's storage permission.",
  "Файл не является резервной копией TWOSEVENCALL поддерживаемого формата.":
    "This file is not a supported TWOSEVENCALL backup.",
  "Структура резервной копии повреждена или содержит неподдерживаемые данные.":
    "The backup file is damaged or contains unsupported data.",
  "Указана некорректная дата резервной копии.":
    "The backup contains an invalid date.",
  "Файл не содержит корректный JSON.": "The file does not contain valid JSON.",
  "Не удалось восстановить резервную копию и полностью вернуть прежние данные. Проверьте свободное место в хранилище.":
    "The backup could not be restored, and the previous data could not be fully recovered. Check the available storage space.",
  "Не удалось записать резервную копию. Исходные данные возвращены.":
    "The backup could not be written. Your original data has been restored.",
  "Восстановить данные из файла": "Restore data from file",
  "Не удалось выполнить расчёт ICM.": "Could not calculate ICM.",
  "Выберите сохранённый турнир.": "Select a saved tournament.",
  "Не заполнен текущий стек игрока «": "Current stack is missing for player “",
  "Сейчас:": "Current:",
  "Проверьте стеки и призовые выплаты.": "Check the stacks and payouts.",
  "Данные турнира": "Tournament data",
  "Вернуться к турниру": "Return to tournament",
  "Загрузить данные из турнира": "Import tournament data",
  "Загружаем сохранённые турниры…": "Loading saved tournaments…",
  "Загружено:": "Imported:",
  "игроков готовы к импорту.": "players are ready to import.",
  "Игроки и стеки": "Players and stacks",
  "игроков · всего фишек:": "players · total chips:",
  "Восстановить стеки из турнира": "Restore stacks from tournament",
  "Призовые выплаты": "Payouts",
  "+ Добавить место": "+ Add place",
  "Удалить призовое место": "Remove payout place",
  "Общий призовой фонд": "Total prize pool",
  "Условия сделки": "Deal settings",
  "Резерв победителю": "Winner reserve",
  "Результаты расчёта": "Calculation results",
  "Точный расчёт · до": "Exact calculation · up to",
  "Шанс 1-го места": "1st place chance",
  "После сделки": "After deal",
  "Без имени": "Unnamed",
  "Завершение турнира по ICM": "Settle tournament by ICM",
  "Убрать мелкие фишки": "Colour up small chips",
  "Номиналы фишек": "Chip denominations",
  "+ Добавить следующий номинал": "+ Add next denomination",
  "Самый маленький остающийся номинал": "Smallest denomination remaining",
  "Стеки игроков": "Player stacks",
  "Загрузить из текущего турнира": "Import from current tournament",
  "Источник:": "Source:",
  "Стек в турнире": "Tournament stack",
  "Количество фишек": "Chip count",
  "Результат обмена": "Colour-up result",
  "Стек до": "Stack before",
  "Стоимость снятых": "Value removed",
  "Выдать фишек": "Issue chips",
  "Остаток для race": "Race remainder",
  "Стек после обмена": "Stack after",
  "Инструменты турнира": "Tournament tools",
  "ICM-калькулятор": "ICM calculator",
  "Игроки и бай-ин.": "Players and buy-in.",
  "Блайнды.": "Blinds.",
  "Ребаи и аддоны.": "Rebuys and add-ons.",
  "Выплаты.": "Payouts.",
  "Проверка.": "Review.",
  "Загрузка данных из турнира": "Import tournament data",
  "Открыть турнир": "Open tournament",
  "Нет данных": "No data",
  "Восстановить резервную копию?": "Restore backup?",
  "Восстановить резервную копию из файла": "Restore backup from file",
  "Загружаем турнир…": "Loading tournament…",
  "← К таймеру": "← Back to timer",
  "Уже применён": "Already applied",
  "Стартовые блайнды": "Starting blinds",
  "Время уровня": "Level duration",
  "Игровые уровни": "Play levels",
  "Общее время": "Total time",
  "Полная структура блайндов": "Full blind structure",
  "Пока нет сохранённых структур": "No saved structures yet",
  "Черновик турнира": "Tournament draft",
  "Шаблон турнира": "Tournament template",
  "Пять этапов создания турнира": "Five steps to create a tournament",
  "Настройка сетки блайндов": "Configure the blind structure",
  "Управление текущим турниром": "Manage the current tournament",
  "Регистрация.": "Registration.",
  "Выбытие и стек.": "Elimination and stacks.",
  "История операций и отчёт": "Operation history and report",
  "«Отчёт турнира»": "Tournament report",
  "ТВ-экран и мобильный пульт": "TV display and mobile remote",
  "Старт / Пауза": "Start / Pause",
  "Полноэкранный режим": "Full-screen mode",
  "Основные настройки": "Main settings",
  "Стартовый ББ": "Starting BB",
  "время уровня": "level duration",
  "Пресеты и пользовательские структуры": "Presets and custom structures",
  "Библиотека «Мои структуры»": "My structures library",
  "Ручное редактирование": "Manual editing",
  "Настройки, сброс и история": "Settings, reset, and history",
  "Контакты и обратная связь": "Contact and feedback",
  "Создана:": "Created:",
  "Активный турнир": "Active tournament",
  "Нет активных турниров": "No active tournaments",
  "Текущий стек": "Current stack",
  "Восстановить резервную копию": "Restore backup",
  "Отменить позднюю регистрацию?": "Undo late registration?",
  "Отменить покупку ребая?": "Undo rebuy purchase?",
  "Отменить покупку аддона?": "Undo add-on purchase?",
  "Отменить запуск турнира?": "Undo tournament start?",
  "Отменить завершение турнира?": "Undo tournament completion?",
  "Отменить переименование турнира?": "Undo tournament rename?",
  "Отменить переименование игрока?": "Undo player rename?",
  "Отменить изменение стека?": "Undo stack change?",
  "Отменить возвращение игрока?": "Undo player reinstatement?",
  "Отменить выбытие игрока?": "Undo player elimination?",
  "Отменить паузу таймера?": "Undo timer pause?",
  "Отменить возобновление таймера?": "Undo timer resume?",
  "Отменить переход уровня?": "Undo level change?",
  "Отменить корректировку времени?": "Undo time adjustment?",
  "Отменить регистрацию": "Undo registration",
  "Отменить ребай": "Undo rebuy",
  "Отменить аддон": "Undo add-on",
  "Вернуть в черновик": "Return to draft",
  "Отменить завершение": "Undo completion",
  "Отменить переименование": "Undo rename",
  "Отменить изменение": "Undo change",
  "Отменить возвращение": "Undo reinstatement",
  "Отменить выбытие": "Undo elimination",
  "Отменить паузу": "Undo pause",
  "Отменить возобновление": "Undo resume",
  "Отменить переход": "Undo transition",
  "Отменить корректировку": "Undo adjustment",
  "Удалить позднюю регистрацию игрока": "Remove late registration for player",
  "Удалить покупку ребая игрока": "Remove rebuy purchase for player",
  "Удалить покупку аддона игрока": "Remove add-on purchase for player",
  "Призовые места не заданы": "Payout places are not set",
  Баббл: "Bubble",
  "Ссылка недействительна или доступ отозван. Попросите организатора показать новый QR-код.":
    "This link is invalid or access has been revoked. Ask the organiser to show a new QR code.",
  "Ссылка на пульт имеет неверный формат.":
    "The remote-control link is invalid.",
  "Компьютер организатора остаётся источником данных. Если телефон отключится без освобождения пульта, аренда завершится автоматически.":
    "The organiser's computer remains the source of truth. If the phone disconnects without releasing the remote, the control lease will expire automatically.",
  "В призах": "In the money",
  да: "yes",
  нет: "no",
  "ДО КОНЦА ТУРНИРА": "UNTIL THE END OF THE TOURNAMENT",
  "РЕБАИ НЕ ПРЕДУСМОТРЕНЫ": "REBUYS NOT AVAILABLE",
  "РЕБАЕВ НЕТ": "NO REBUYS",
  "АДДОН НЕ ПРЕДУСМОТРЕН": "ADD-ON NOT AVAILABLE",
  "АДДОН ДОСТУПЕН": "ADD-ON AVAILABLE",
  "АДДОН УЖЕ НЕДОСТУПЕН": "ADD-ON NO LONGER AVAILABLE",
  "АДДОН НЕДОСТУПЕН": "ADD-ON UNAVAILABLE",
  "Дополнительные фишки не предусмотрены": "No additional chips",
  "без лимита на игрока": "no per-player limit",
  "один раз на игрока": "once per player",
  "Поздняя регистрация уже закрыта.": "Late registration is already closed.",
  "Игрок уже не находится в игре.": "The player is no longer in the game.",
  "Игрок уже находится в игре.": "The player is already in the game.",
  "Ребай недоступен.": "Rebuy is unavailable.",
  "Аддон недоступен.": "Add-on is unavailable.",
  "Турнир идёт": "Tournament running",
  "ТУРНИР ЗАВЕРШЁН": "TOURNAMENT COMPLETED",
  "СЕЙЧАС ПЕРЕРЫВ": "ON BREAK",
  "СТРУКТУРА ЗАВЕРШЕНА": "STRUCTURE COMPLETED",
  "Без анте": "No ante",
  "Финальный раунд": "Final round",
  "Таймер уровня": "Level timer",
  "Уровень не задан": "Level not set",
  "Выплата по ICM": "ICM payout",
  "Победитель · 1 место": "Winner · 1st place",
  "В игре": "In play",
  "Стек:": "Stack:",
  "не указан": "not specified",
  "Изменить стек": "Edit stack",
  "Указать стек": "Set stack",
  "Сделка по ICM · распределено:": "ICM deal · distributed:",
  "Внесено:": "Invested:",
  "Ребаи:": "Rebuys:",
  "Аддон:": "Add-on:",
  "Вернуться в игру": "Return to game",
  "Пауза и выйти в меню турниров": "Pause and return to tournaments",
  "Рассчитать выигрыш по ICM": "Calculate ICM payout",
  "Подтвердить выбытие игрока?": "Confirm player elimination?",
  "Вернуть игрока в игру?": "Reinstate player?",
  "Подтвердить ребай?": "Confirm rebuy?",
  "Подтвердить аддон?": "Confirm add-on?",
  "Записать ребай": "Record rebuy",
  "Записать аддон": "Record add-on",
  "Анте:": "Ante:",
  "Длительность:": "Duration:",
  "ДО УРОВНЯ": "UNTIL LEVEL",
  "РЕБАИ ДОСТУПНЫ": "REBUYS AVAILABLE",
  "АДДОН В ПЕРЕРЫВЕ ПОСЛЕ УРОВНЯ": "ADD-ON DURING BREAK AFTER LEVEL",
  "Игрок добавлен.": "Player added.",
  "Стек игрока": "Player stack",
  "всего фишек:": "total chips:",
  "Всего фишек:": "Total chips:",
  "Игрок 1": "Player 1",
  "Игрок 2": "Player 2",
  "— отчёт турнира": " — tournament report",
  "Загружаем отчёт турнира…": "Loading tournament report…",
  "Отчёт турнира недоступен": "Tournament report unavailable",
  "К турниру": "Back to tournament",
  "Сохранить в PDF / печать": "Save as PDF / Print",
  "TWOSEVENCALL · турнирный менеджер": "TWOSEVENCALL · Tournament manager",
  "ID турнира": "Tournament ID",
  "Сводка турнира": "Tournament summary",
  "Осталось в игре": "Remaining in play",
  "Записей в истории": "History entries",
  "Завершён на уровне": "Completed at level",
  "Всего внесено": "Total invested",
  "Фишек выдано": "Chips issued",
  "Сумма текущих стеков": "Total current stacks",
  "Есть неизвестные стеки": "Some stacks are unknown",
  "Участники и результаты": "Players and results",
  "Бай-ины": "Buy-ins",
  "Бай-ины:": "Buy-ins:",
  "Аддоны:": "Add-ons:",
  "Взносы:": "Paid in:",
  "Текущий стек:": "Current stack:",
  "Сделка ICM": "ICM deal",
  "Не указан": "Not specified",
  "Финансовый журнал": "Financial ledger",
  "Финансовых записей нет.": "No financial entries.",
  "Дата и время": "Date and time",
  "Структура турнира": "Tournament structure",
  "Сетка выплат": "Payout structure",
  "Сделка по ICM": "ICM deal",
  "Стек для расчёта": "Stack used for calculation",
  "В старой записи не сохранён": "Not saved in the legacy record",
  "История операций": "Operation history",
  "Сначала ранние события": "Earliest events first",
  "Записей в истории нет.": "No history entries.",
  "Кто:": "Actor:",
  "Устройство:": "Device:",
  "Не записано": "Not recorded",
  "Мобильный пульт": "Mobile remote",
  "Мобильный пульт · старая запись": "Mobile remote · legacy entry",
  "Приложение · старая запись": "App · legacy entry",
  "Источник не записан": "Source not recorded",
  "Оператор пульта · имя не записано": "Remote operator · name not recorded",
  "Не записано · старая запись": "Not recorded · legacy entry",
  "Не записан": "Not recorded",
  "Блайнды не записаны": "Blinds not recorded",
  "Не начат": "Not started",
  "Не достигнут": "Not reached",
  "Завершение турнира": "Tournament completion",
  "Текущий перерыв": "Current break",
  "мин.": "min",
  " д": "d",
  " ч": "h",
  "неизвестной даты": "an unknown date",
  "Отменено компенсирующей записью от": "Undone by a compensating event on",
  "Сессия управления потеряна.": "The control session was lost.",
  "Нет доступа к пульту.": "Remote control access denied.",
  "Трансляция больше недоступна.": "The stream is no longer available.",
  "Оператор пульта": "Remote operator",
  "Текущий турнир": "Current tournament",
  "Игроки в игре": "Players in play",
  "Уровень блайндов": "Blind level",
  "Выберите игрока": "Select a player",
  "В турнире пока нет участников.": "There are no tournament participants yet.",
  "Отменить локальную паузу": "Cancel local pause",
  "Освободить пульт": "Release remote control",
  "Отметить выбытие?": "Mark as eliminated?",
  "TWOSEVENCALL · ТВ-ЭКРАН": "TWOSEVENCALL · TV DISPLAY",
  "Подключаем трансляцию": "Connecting to stream",
  "Трансляция работает": "Broadcast is running",
  "Нет соединения с сервером": "No connection to the broadcast server",
  "Управление в другой вкладке": "Control is active in another tab",
  "Трансляция истекла": "Broadcast has expired",
  "Передать управление другому устройству без ожидания окончания аренды.":
    "Transfer control to another device without waiting for the lease to end.",
  "В эфире": "On air",
  "Не удалось подключиться": "Unable to connect",
  "Трансляция остановлена": "Stream stopped",
  "Последний сигнал:": "Last heartbeat:",
  "Последнее обновление": "Last update",
  "Сохранённая копия": "Saved snapshot",
  "Таймер запущен": "Timer running",
  "Обновление данных автоматически": "Data updates automatically",
  "Ручная настройка структуры": "Manual structure setup",
  "Правило роста ББ": "Big blind progression rule",
  "Рост в процентах": "Percentage growth",
  "Игровых уровней": "Play levels",
  "Округлять до": "Round to",
  "Мин:": "Min:",
  "ББ:": "BB:",
  "МБ:": "SB:",
  "Перенос структуры": "Transfer structure",
  "Сохранить структуру в «Мои структуры»": "Save structure to My structures",
  "Сохранить пресет": "Save preset",
  "Операций пока нет.": "No operations yet.",
  "ТВ-трансляция остановлена.": "The TV stream has stopped.",
  "Команду не удалось отправить.": "Could not send the command.",
  "Подключаем пульт": "Connecting remote",
  "Пульт подключён": "Remote connected",
  "Пульт уже используется": "Remote is already in use",
  "Нет доступа": "Access denied",
  "Нет соединения": "No connection",
  "Пульт отключён": "Remote disconnected",
  "В очереди на телефоне": "Queued on phone",
  "Ожидает подтверждения": "Awaiting confirmation",
  "Команда выполнена": "Command applied",
  "Команда отклонена": "Command rejected",
  "Не удалось отправить": "Failed to send",
  "Изменение стека": "Stack update",
  "Remote operator": "Remote operator",
  "До конца уровня": "Level time remaining",
  "Не определён": "Not determined",
  "Продолжить таймер": "Resume timer",
  "Поставить на паузу": "Pause timer",
  "Отметить выбытие": "Mark elimination",
  "Продолжение таймера": "Timer resumed",
  "Повторить подключение": "Retry connection",
  "Открыть QR-код заново": "Open the QR code again",
  "Трансляция остановлена.": "The stream has stopped.",
  "Не удалось подтвердить выбытие.": "Could not confirm elimination.",
  "Не удалось вернуть игрока в игру.": "Could not reinstate the player.",
  "Имя оператора": "Operator name",
  "Удалить позднюю регистрацию?": "Remove late registration?",
  "Подтвердить ребай": "Confirm rebuy",
  "Подтвердить аддон": "Confirm add-on",
  "Освобождаем пульт…": "Releasing remote…",
  "ТВ-трансляция": "TV stream",
  "Подключить пульт": "Connect remote",
  "Выйти из полного экрана": "Exit full screen",
  "На весь экран": "Full screen",
  "Удалить эту строку": "Remove this row",
  "Файл JSON структуры турнира": "Tournament structure JSON file",
  "Название структуры": "Structure name",
  "Заменить несохранённую структуру?": "Replace the unsaved structure?",
  "Заменить структуру": "Replace structure",
  "Оставить текущую": "Keep current",
  "Пересоздать сетку блайндов?": "Regenerate blind structure?",
  "Пересоздать сетку": "Regenerate structure",
  "Блайнды пересчитаны": "Blinds recalculated",
  "Закрыть уведомление о сохранении": "Dismiss storage notification",
  Скрыть: "Hide",
  Показать: "Show",
  "Показать ещё": "Show more",
  записей: "entries",
  "новые сверху": "newest first",
  "Поздняя регистрация игрока": "Late registration",
  "Регистрация игрока": "Player registered",
  "Отмена поздней регистрации игрока": "Late registration undone",
  "Удаление участника из черновика": "Player removed from draft",
  "Восстановление участника из черновика": "Player restored to draft",
  "Переименование участника": "Player renamed",
  "Отмена переименования участника": "Player rename undone",
  "Покупка ребая": "Rebuy purchase",
  "Покупка аддона": "Add-on purchase",
  "Отмена покупки ребая": "Rebuy purchase undone",
  "Отмена покупки аддона": "Add-on purchase undone",
  "Выбытие игрока": "Player eliminated",
  "Отмена выбытия игрока": "Player elimination undone",
  "Возвращение игрока в игру": "Player reinstated",
  "Отмена возвращения игрока": "Player reinstatement undone",
  "Изменён стек игрока": "Player stack updated",
  "Отмена изменения стека": "Player stack change undone",
  "Таймер приостановлен": "Timer paused",
  "Отмена возобновления таймера": "Timer resume undone",
  "Таймер возобновлён": "Timer resumed",
  "Отмена паузы таймера": "Timer pause undone",
  "Отмена перехода уровня таймера": "Timer level change undone",
  "Смена уровня таймера": "Timer level changed",
  "Отмена корректировки времени": "Timer adjustment undone",
  "Корректировка времени": "Timer adjusted",
  "Структура блайндов завершена": "Blind structure completed",
  "Переименование турнира": "Tournament renamed",
  "Отмена переименования турнира": "Tournament rename undone",
  "Турнир запущен": "Tournament started",
  "Отмена запуска турнира": "Tournament start undone",
  "Отмена завершения турнира": "Tournament completion undone",
  Игрок: "Player",
  "место не определено": "place not determined",
  "прежнее место не определено": "previous place not determined",
  "восстановлено без определённого места":
    "restored without a determined place",
  "Без названия": "Untitled",
  анте: "ante",
  перерыв: "break",
  уровень: "level",
  строка: "row",
  осталось: "remaining",
  автоматически: "automatically",
  вручную: "manually",
  оператором: "by organiser",
  "следующий уровень": "next level",
  "предыдущий уровень": "previous level",
  "с пульта": "via remote control",
  "способ завершения не указан": "completion method not recorded",
  "Завершение по последнему выбытию": "Completion after the last elimination",
  "после выбытия предпоследнего игрока":
    "after the penultimate player was eliminated",
  "по соглашению ICM": "by ICM agreement",
  "Стеки перед ICM": "Stacks before ICM",
  "Отменить запуск турнира": "Undo tournament start",
  "Отменить завершение турнира": "Undo tournament completion",
  "Отменить паузу таймера": "Undo timer pause",
  "Отменить возобновление таймера": "Undo timer resume",
  "Отменить переход уровня таймера": "Undo timer level change",
  "Отменить корректировку времени": "Undo time adjustment",
  "Отменить действие": "Undo action",
  "Подключаем мобильный пульт…": "Connecting mobile remote…",
  "Подключаем ТВ-экран…": "Connecting the TV display…",
  "Скопировать ссылку": "Copy link",
  "Ссылка скопирована": "Link copied",
  "Выделите ссылку и скопируйте вручную":
    "Select the link and copy it manually",
  Инструменты: "Tools",
  Контакты: "Contacts",
  Темно: "Dark",
  Светло: "Light",
  Онлайн: "Online",
  Офлайн: "Offline",
  Русский: "Russian",
  Английский: "English",
  Турниры: "Tournaments",
  Результаты: "Results",
  Открыть: "Open",
  Удалить: "Delete",
  Уровней: "Levels",
  Переименовать: "Rename",
  Сохранить: "Save",
  Отмена: "Cancel",
  Использовать: "Use",
  Продолжить: "Continue",
  Черновик: "Draft",
  Идёт: "In progress",
  Завершён: "Completed",
  "Создавайте турниры, ведите участников и взносы, управляйте блайндами, выплатами и итогами.":
    "Create tournaments, manage players and buy-ins, and control blinds, payouts, and results.",
  "Запустите классический таймер блайндов, анте и перерывов.":
    "Run the classic timer for blinds, antes, and breaks.",
  "Отдельный режим на пять дисциплин, раздачи и структуру лимитов.":
    "A dedicated mode for five games, hand tracking, and limit structures.",
  "Калькулятор ICM и расчёт разделения мелких фишек.":
    "ICM calculator and chip colour-up calculation.",
  "Руководство по турнирному менеджеру, режимам игры, настройкам и данным.":
    "Guide to the tournament manager, game modes, settings, and data.",
  "Сохраните настройки и турниры в файл или восстановите их.":
    "Save settings and tournaments to a file or restore them.",
  "Репозиторий проекта, вопросы, сообщения об ошибках и предложения.":
    "Project repository, questions, bug reports, and suggestions.",
  "Инструменты для расчётов во время подготовки и проведения покерного турнира.":
    "Tools for calculations while preparing and running a poker tournament.",
  "Рассчитайте стоимость стеков, распределение призовых и варианты сделки между игроками.":
    "Calculate chip stack values, prize distributions, and possible deals between players.",
  "Рассчитайте обмен мелких номиналов на крупные и определите остатки для chip race.":
    "Exchange smaller chip denominations for larger ones and calculate chip-race remainders.",
  "Для вопросов, сообщений об ошибках и предложений по развитию TWOSEVENCALL используйте страницы проекта на GitHub.":
    "For questions, bug reports, and suggestions for TWOSEVENCALL, use the project's GitHub pages.",
  "Исходный код приложения, история изменений и информация о проекте.":
    "Application source code, change history, and project information.",
  "Создайте Issue, чтобы сообщить об ошибке, задать вопрос или предложить улучшение.":
    "Open an issue to report a bug, ask a question, or suggest an improvement.",
  "Открыть контакты →": "Open contacts →",
  "Открыть инструменты →": "Open tools →",
  "Открыть раздел →": "Open section →",
  "Закрыть окно подтверждения": "Close confirmation dialog",
  Закрыть: "Close",
  "Скачать копию": "Download a copy",
  "Обнаружена проблема с сохранёнными данными":
    "A problem was found with saved data",
  "Данные изменились в другой вкладке": "Data changed in another tab",
  "Не удалось безопасно сохранить данные": "Could not safely save data",
  "Резервная копия также сохранена в браузере.":
    "A backup has also been saved in the browser.",
  "Для связи": "Contact",
  Понятно: "Got it",
  Установить: "Install",
  "Черновики и шаблоны — в чём разница":
    "Drafts and templates — what's the difference",
  Управление: "Controls",
  Пробел: "Space",
  и: "and",
  Анте: "Ante",
  Перерывы: "Breaks",
  "Откройте «Настройки» и перейдите к редактору структуры.":
    "Open Settings and go to the structure editor.",
  "Сохранение и восстановление данных приложения.":
    "Saving and restoring app data.",
  "Файл слишком большой. Максимальный размер — 25 МБ.":
    "The file is too large. Maximum size: 25 MB.",
  "Файл проверен. Данные готовы к восстановлению.":
    "File validated. Data is ready to be restored.",
  "Один JSON-файл содержит все основные данные приложения:":
    "One JSON file contains all essential app data:",
  "Настройки и структуры классического таймера":
    "Classic timer settings and structures",
  "Файл формируется прямо в браузере и никуда не отправляется.":
    "The file is generated in your browser and is not uploaded anywhere.",
  "Текущие турниры, настройки, прогресс H.O.R.S.E. и списки игроков будут заменены содержимым резервной копии.":
    "Current tournaments, settings, H.O.R.S.E. progress, and player lists will be replaced with the backup contents.",
  Восстановить: "Restore",
  "Все дисциплины текущего уровня завершены.":
    "All games at the current level are complete.",
  "Можно продолжить турнир раньше окончания перерыва.":
    "You can resume the tournament before the break ends.",
  "Меняется только дисциплина H → O → R → S → E.":
    "Only the game changes: H → O → R → S → E.",
  "После завершения всех дисциплин и кругов":
    "After all games and cycles are complete",
  Сбросить: "Reset",
  "Для Razz, Stud и Stud Hi-Lo; по умолчанию 50%.":
    "For Razz, Stud, and Stud Hi-Lo; defaults to 50%.",
  "Таймер запускается при начале перерыва":
    "The timer starts when the break begins",
  Загрузить: "Load",
  "Активных турниров пока нет. Можно заполнить данные вручную.":
    "No active tournaments yet. You can enter the data manually.",
  игроков: "players",
  "Введите сумму за каждое оплачиваемое место.":
    "Enter an amount for each paid place.",
  Всего: "Total",
  "Расчёт справочный; условия сделки согласуют сами участники.":
    "This calculation is for reference only; the participants must agree on the deal terms.",
  "Завершить турнир и сохранить ICM-выплаты":
    "Finish the tournament and save the ICM payouts.",
  "Нет активного турнира. Игроков можно добавить вручную.":
    "No active tournament. Players can be added manually.",
  Стандартные: "Standard",
  Стандартное: "Standard",
  Уровень: "Level",
  Стоимость: "Cost",
  Пользовательская: "Custom",
  "Пользовательская структура": "Custom structure",
  Название: "Name",
  Игроки: "Players",
  Ребаи: "Rebuys",
  Аддон: "Add-on",
  "Шаблон сохраняет настройки турнира, но не список игроков.":
    "The template saves tournament settings, but not the player list.",
  "Турнир не найден или был удалён.": "Tournament not found or was deleted.",
  Организатор: "Organiser",
  ОТДЫХ: "BREAK",
  фишек: "chips",
  Участники: "Players",
  зарегистрировано: "registered",
  Выбыл: "Eliminated",
  Вернуть: "Reinstate",
  Победитель: "Winner",
  Выигрыш: "Winnings",
  Турнир: "Tournament",
  Пресеты: "Presets",
  Настройки: "Settings",
  "Задайте название турнира, размер бай-ина и стартовый стек. Добавьте участников по именам. Каждый зарегистрированный игрок получает один стартовый бай-ин. При необходимости загрузите сохранённый список имён, обновите его или сохраните новый. Удаление участника из черновика, замена текущего состава сохранённым списком, перезапись активного списка и сохранение под уже существующим названием требуют подтверждения.":
    "Set the tournament name, buy-in amount, and starting stack. Add players by name. Each registered player receives one starting buy-in. You can load a saved name list, update it, or save a new one. Removing a player from a draft, replacing the current roster with a saved list, overwriting an active list, or saving under an existing name requires confirmation.",
  "Выберите стандартный или пользовательский пресет либо соберите сетку вручную. Настройте начальный большой блайнд, длительность уровней, правило роста блайндов, анте и перерывы. Каждую строку можно изменить отдельно; уровни и перерывы можно вставлять в нужное место и удалять. При необходимости импортируйте или экспортируйте структуру в JSON. Если генерация сетки или импорт JSON заменит ручные несохранённые изменения, приложение предварительно попросит подтверждение.":
    "Choose a standard or custom preset, or build the structure manually. Set the starting big blind, level duration, blind progression rule, ante, and breaks. Each row can be edited individually; levels and breaks can be inserted or removed. You can also import or export the structure as JSON. If generating a structure or importing JSON would replace unsaved manual changes, the app asks for confirmation first.",
  "Включите или отключите дополнительные покупки, задайте их стоимость и количество фишек, ограничение по уровню и правила доступности. Аддон можно привязать к перерыву после выбранного уровня. Здесь же настраивается поздняя регистрация.":
    "Enable or disable additional purchases, set their cost and chip amounts, specify level limits, and define availability rules. An add-on can be tied to the break after a selected level. Late registration is configured here as well.",
  "Выберите профиль распределения призового фонда или настройте призовые места вручную. Доли всех мест в сумме должны составлять 100%; рядом отображаются рассчитанные денежные выплаты.":
    "Choose a prize-pool distribution profile or configure the payout places manually. The percentages for all places must add up to 100%; the calculated cash payouts are shown alongside them.",
  "Проверьте название, параметры, список участников, структуру блайндов и выплаты. Если всё готово, нажмите «Начать турнир». Если обязательные данные отсутствуют или некорректны, приложение покажет ошибки и не запустит сессию.":
    "Review the name, settings, player list, blind structure, and payouts. When everything is ready, select “Start tournament”. If required information is missing or invalid, the app displays errors and will not start the session.",
  "Нового участника можно добавить, пока открыта поздняя регистрация. После её закрытия кнопка регистрации становится недоступной.":
    "A new player can be added while late registration is open. Once it closes, the registration button becomes unavailable.",
  "Операции доступны только в соответствии с выбранными правилами: ребай — до указанного предельного уровня, аддон — в перерыве после заданного уровня. Перед записью покупки нужно подтвердить действие; взносы включаются в призовой фонд.":
    "These actions are available only under the selected rules: rebuys are allowed through the specified level, and add-ons are available during the break after the configured level. Each purchase must be confirmed before it is recorded; buy-ins are included in the prize pool.",
  "Выбытие и возвращение игрока требуют подтверждения: возврат может изменить места остальных участников, а последнее выбытие из двух оставшихся игроков автоматически завершит турнир. Текущий стек можно вручную корректировать. Средний стек, общее количество фишек и стадия турнира рассчитываются автоматически.":
    "Player eliminations and reinstatements require confirmation. Reinstating a player can change the places of other participants, while the final elimination with two players remaining ends the tournament automatically. A player's current stack can be adjusted manually. Average stack, total chips in play, and tournament stage are calculated automatically.",
  "Сетка показывает денежные суммы по текущему призовому фонду. В завершённом турнире доступны места, взносы, выплаты и экспорт итогов в CSV.":
    "The payout table shows cash amounts based on the current prize pool. Once the tournament is complete, places, buy-ins, payouts, and CSV export are available.",
  "собраны настройки и структура турнира, результаты и стеки участников, финансовый журнал, выплаты и полная хронология событий. Для каждого события указаны оператор, источник (приложение, мобильный пульт или система) и подпись устройства. Действия с телефона отражаются как выполненные мобильным пультом и его устройством. Имя оператора вводится пользователем и не является проверенной учётной записью. Отчёт можно распечатать или сохранить в PDF.":
    "includes the tournament settings and structure, results and player stacks, financial ledger, payouts, and full event timeline. Each event identifies the operator, its source (app, mobile remote, or system), and the device label. Actions made from a phone are attributed to the mobile remote and its device. The operator name is user-entered and is not a verified account. The report can be printed or saved as a PDF.",
  "— запустить, приостановить или продолжить текущий блок.":
    "— start, pause, or resume the current level or break.",
  "— вручную перейти к следующему уровню или перерыву.":
    "— manually move to the next level or break.",
  "— показать крупную карточку таймера без панелей настроек.":
    "— show the large timer display without the settings panels.",
  "— переключить старт и паузу, когда фокус не находится в поле ввода.":
    "— toggle start and pause when focus is not in an input field.",
  "задают начальные параметры структуры.":
    "set the initial structure parameters.",
  "можно отключить, включить обычный режим или BB Ante и указать порог начала.":
    "can be disabled, set to standard mode or BB Ante, and given a starting threshold.",
  "добавляются через заданное количество игровых уровней; их длительность задаётся отдельно.":
    "are added after the configured number of game levels; their duration is set separately.",
  "позволяют задать нестандартный стартовый ББ. Последующие значения продолжают стандартную последовательность.":
    "allow you to set a custom starting big blind. Subsequent values continue the standard sequence.",
  "Кеш-игра · фиксированный лимит и смена дисциплин":
    "Cash game · fixed limit, changing games",
  "Турнирный режим с уровнями лимитов и сменой дисциплин":
    "Tournament mode with limit levels and changing games",
  "Обратный отсчёт перерыва": "Break countdown",
  Круг: "Cycle",
  из: "of",
  "Статус турнира": "Tournament status",
  "Последний уровень": "Final level",
  "Дисциплина после перерыва": "Game after the break",
  "Игра продолжится на последнем лимите": "Play continues at the final limit",
  "После текущего уровня": "After the current level",
  "Следующий этап": "Next stage",
  "Остаёмся на последнем лимите": "Stay at the final limit",
  "После перерыва:": "After the break:",
  "Начать заново": "Restart",
  "Начать кеш-игру": "Start cash game",
  "Турнир завершён. Создайте новый турнир в панели участников.":
    "Tournament completed. Create a new tournament in the player panel.",
  "Добавьте игроков и запустите турнир в панели участников ниже.":
    "Add players and start the tournament in the player panel below.",
  "Big Bet автоматически равен": "Big Bet is automatically",
  "Лимит не меняется при переходе между дисциплинами.":
    "The limit does not change when moving between games.",
  "В кеш-игре сохраняется один Small Bet / Big Bet лимит. По завершении круга H.O.R.S.E. начинается новая дисциплина Hold’em с тем же лимитом.":
    "In cash games, the Small Bet / Big Bet limit remains fixed. When the H.O.R.S.E. cycle ends, a new Hold’em game begins at the same limit.",
  "Количество раздач в текущей дисциплине фиксируется при её начале. Изменение числа игроков применяется со следующей дисциплины.":
    "The number of hands in the current game is fixed when it begins. Any change in the player count takes effect from the next game.",
  "Следующий круг на последнем уровне": "Next cycle at the final level",
  "Сменить режим H.O.R.S.E.?": "Switch H.O.R.S.E. mode?",
  "Текущий прогресс дисциплин будет сброшен. Настройки лимитов и турнирная структура сохранятся.":
    "Progress in the current games will be reset. Limit settings and the tournament structure will be preserved.",
  "Сменить режим": "Switch mode",
  "Сбросить турнир?": "Reset tournament?",
  "Текущий прогресс и позиция в структуре будут сброшены до первой раздачи. Настройки и структура Small Bet останутся без изменений.":
    "Progress and the current position in the structure will be reset to the first hand. Settings and the Small Bet structure will remain unchanged.",
  "Сбросить турнир": "Reset tournament",
  "Применить новую структуру?": "Apply the new structure?",
  "Текущий прогресс будет сброшен, а структура Small Bet заменена новыми значениями. Продолжить?":
    "Current progress will be reset and the Small Bet structure will be replaced with the new values. Continue?",
  "Применить и сбросить": "Apply and reset",
  Этап: "Stage",
  "Новый турнир": "New tournament",
  "Основная информация и регистрация": "Basic information and registration",
  "Выбор и настройка структуры": "Select and configure the structure",
  "Правила дополнительных покупок": "Additional purchase rules",
  "Призовой фонд и призовые места": "Prize pool and payout places",
  "Сводка и запуск турнира": "Summary and tournament launch",
  "Последний удалённый игрок:": "Last removed player:",
  Изменить: "Edit",
  "Скрыть редактор сетки": "Hide structure editor",
  "Настроить сетку вручную": "Configure structure manually",
  "Моя структура": "My structure",
  "Добавить уровень или перерыв": "Add a level or break",
  "Добавить уровень": "Add level",
  "Добавить перерыв": "Add break",
  "Добавить блок": "Add block",
  "Здесь доступны ранее сохранённые пользовательские структуры; новые можно сохранить в редакторе ниже.":
    "Previously saved user structures are available here; you can save new ones in the editor below.",
  "Показаны первые 14 строк. Полная сетка сохранена в турнире.":
    "The first 14 rows are shown. The full structure is saved with the tournament.",
  "Добавляй уровни и перерывы вручную или загружай готовую структуру JSON.":
    "Add levels and breaks manually, or load a ready-made structure from JSON.",
  "Пересчитать ниже: последующие ББ, начиная с":
    "Recalculate below: subsequent BBs starting from",
  "Ребаи разрешены до завершения уровня":
    "Rebuys are available until the end of level",
  "Они будут закрыты при начале следующего уровня.":
    "They will close when the next level begins.",
  "Проценты рассчитываются по числу игроков.":
    "Percentages are calculated based on the number of players.",
  "Распределение можно изменить вручную.":
    "The distribution can be adjusted manually.",
  "Распределено:": "Distributed:",
  "Первый уровень:": "First level:",
  Длительность: "Duration",
  включено: "enabled",
  выключено: "disabled",
  уровней: "levels",
  перерывов: "breaks",
  Закрыта: "Closed",
  "Шаблон сохранён.": "Template saved.",
  "Не удалось сохранить шаблон.": "Could not save the template.",
  Настройка: "Settings",
  "Укажите название турнира.": "Enter a tournament name.",
  "В структуре должен быть хотя бы один игровой уровень.":
    "The structure must contain at least one game level.",
  "Список игроков обновлён.": "Player list updated.",
  "игровых уровней": "game levels",
  строк: "rows",
  место: "place",
  До: "Through",
  "в перерыве после": "during the break after",
  "В разделе": "In the section",
  Перерыв: "Break",
  "+ Уровень": "+ Level",
  "+ Перерыв": "+ Break",
  "Разрешить нестандартные значения блайндов": "Allow custom blind values",
  "Всего блоков:": "Total blocks:",
  "Пересчитать ниже": "Recalculate below",
  "Добавить уровень в конец списка": "Add level at end of list",
  "Добавить перерыв в конец списка": "Add break at end of list",
  "↓ Скачать JSON": "↓ Download JSON",
  "↑ Загрузить JSON": "↑ Upload JSON",
  "Сохранить сетку для турнира": "Save structure for tournament",
  "JSON-файл слишком большой.": "The JSON file is too large.",
  "Не удалось прочитать файл: это некорректный JSON.":
    "Could not read the file: it is not valid JSON.",
  "JSON-файл должен содержать объект структуры RAISE-UP.":
    "The JSON file must contain a RAISE-UP structure object.",
  "Это не JSON-файл структуры турнира RAISE-UP.":
    "This is not a RAISE-UP tournament structure JSON file.",
  "Название структуры в JSON должно содержать от 1 до 50 символов.":
    "The structure name in the JSON file must contain between 1 and 50 characters.",
  "В JSON отсутствует корректная дата экспорта.":
    "The JSON file does not contain a valid export date.",
  "В JSON не указан режим кастомных значений блайндов.":
    "The JSON file does not specify whether custom blind values are enabled.",
  "В настройках используются нестандартные ББ, но кастомные значения блайндов выключены.":
    "The settings use non-standard BB values, but custom blind values are disabled.",
  "В JSON указано некорректное правило генерации блайндов.":
    "The JSON file contains an invalid blind generation rule.",
  "В JSON указана некорректная спецификация структуры блайндов.":
    "The JSON file contains an invalid blind structure specification.",
  "Сетка уровней в JSON не соответствует спецификации структуры.":
    "The level structure in the JSON file does not match its structure specification.",
  "В JSON отсутствуют параметры турнира.":
    "Tournament settings are missing from the JSON file.",
  "Параметр «Использовать анте» должен быть логическим значением.":
    "The “Use ante” setting must be a boolean value.",
  "Неизвестный режим анте в JSON-файле.":
    "The JSON file contains an unknown ante mode.",
  "В JSON должна быть непустая сетка уровней.":
    "The JSON file must contain a non-empty level structure.",
  "В сетке должен быть хотя бы один игровой уровень.":
    "The structure must contain at least one game level.",
  "JSON включает сетку уровней, перерывы, параметры турнира и режим блайндов.":
    "JSON includes the level structure, breaks, tournament settings, and blind mode.",
  "JSON-файл подготовлен. В нём сохранены текущая сетка и параметры редактора.":
    "JSON file prepared. It contains the current structure and editor settings.",
  "Не удалось подготовить JSON-файл.": "Could not prepare the JSON file.",
  "Выбери файл с расширением .json.": "Choose a file with a .json extension.",
  "Файл слишком большой. Максимальный размер — 1 МБ.":
    "File is too large. The maximum size is 1 MB.",
  "Файл проверен. Подтвердите замену текущих несохранённых изменений.":
    "File verified. Confirm replacing the current unsaved changes.",
  "Не удалось прочитать JSON-файл.": "Could not read the JSON file.",
  "Сетка пересоздаётся только по нажатию кнопки. Ручные изменения не пересчитываются автоматически.":
    "The structure is regenerated only when you select the button. Manual changes are not recalculated automatically.",
  "Настраивай правило роста, количество уровней, длительность, анте и перерывы. Любой пересчёт выполняется только по твоей команде.":
    "Set the progression rule, number of levels, duration, ante, and breaks. The structure is recalculated only when you request it.",
  "Добавлять к ББ": "Add to BB",
  "Рост, %": "Increase, %",
  "Умножать на": "Multiply by",
  "Параметр роста": "Growth parameter",
  "Нестандартные значения": "Custom values",
  "Стандартная сетка": "Standard structure",
  "BB Ante:": "BB Ante:",
  "перед первым блоком": "before the first block",
  "после последнего блока": "after the last block",
  "следующим блоком": "the next block",
  "Импорт отменён. Текущие изменения остались в редакторе.":
    "Import was cancelled. The current changes remain in the editor.",
  "Длительность, Перерыв": "Duration, Break",
  "Длительность,": "Duration,",
  "Удалить перерыв": "Remove break",
  "Удалить строку": "Remove row",
  "Пересчитать последующие ББ с шагом 1":
    "Recalculate following BBs in steps of 1",
  "Пересчитать последующие ББ по стандартной сетке":
    "Recalculate following BBs using the standard structure",
  "Импорт заменит черновик сетки и параметры редактора. Для применения нажми «Сохранить сетку для турнира».":
    "Import replaces the draft structure and editor settings. Select Save structure for tournament to apply it.",
  "Сохраняется копия всей структуры вместе с параметрами турнира. Текущий таймер не изменяется.":
    "A copy of the full structure and tournament settings is saved. The current timer is not changed.",
  "Импортированный JSON заменит текущие изменения в редакторе блайндов. Несохранённая сетка и параметры будут потеряны.":
    "The imported JSON will replace the current changes in the blind editor. Unsaved structure rows and settings will be lost.",
  "Текущая сетка будет полностью заменена значениями, рассчитанными из выбранных параметров и правила генерации. Ручные изменения в сетке не сохранятся.":
    "The current structure will be completely replaced with values calculated from the selected settings and generation rule. Manual changes will not be kept.",
  "Значения больших блайндов для последующих уровней пересчитаны по выбранному правилу. Автоматические значения малого блайнда и анте обновлены, а вручную заданные значения сохранены.":
    "Big blind values for subsequent levels were recalculated using the selected rule. Automatic small blind and ante values were updated; manually entered values were preserved.",
  "Пресет уже выбран": "Preset already selected",
  "Этот пресет сейчас используется в турнире.":
    "This preset is currently used in the tournament.",
  "Предварительный просмотр. Настройки турнира пока не изменены.":
    "Preview only. Tournament settings have not been changed.",
  "Выбери пресет, чтобы посмотреть его параметры и полную структуру уровней.":
    "Choose a preset to view its settings and full level structure.",
  "В редакторе настроек можно сохранить любую настроенную сетку под своим названием. Сохранение добавляет её в библиотеку, но не меняет текущий таймер. Выберите структуру здесь, чтобы просмотреть её и применить: восстановятся все уровни, блайнды, анте и перерывы, а таймер начнётся с первого блока на паузе.":
    "You can save any configured structure under its own name in the settings editor. Saving adds it to the library without changing the current timer. Select a structure here to preview and apply it: all levels, blinds, antes, and breaks will be restored, and the timer will start paused at the first block.",
  "Активное название отображается в таймере. Изменения редактора вступают в силу только после сохранения ручной структуры; чтобы сохранить отдельную версию, добавьте её в библиотеку под новым названием.":
    "The active name is displayed in the timer. Editor changes take effect only after the manual structure is saved. To keep a separate version, add it to the library under a new name.",
  "Создай структуру в редакторе настроек и сохрани её под своим названием. Она появится здесь.":
    "Create a structure in the settings editor and save it under a name. It will appear here.",
  "Сбросить прогресс таймера?": "Reset timer progress?",
  "Сменить структуру и сбросить таймер?":
    "Change structure and reset the timer?",
  "Применение параметров пересоздаст расписание и сбросит таймер к первому блоку.":
    "Applying the settings will rebuild the schedule and reset the timer to the first block.",
  "Применение настроек пересоздаст расписание и вернёт таймер к первому уровню. Текущий игровой прогресс будет потерян.":
    "Applying these settings will rebuild the schedule and reset the timer to the first level. Current game progress will be lost.",
  "Выбрать и сбросить": "Select and reset",
  "Выбрать пресет": "Select preset",
  "Не используется": "Not used",
  "BB Ante — 1 ББ": "BB Ante — 1 BB",
  "Обычное — 10% ББ": "Standard — 10% of BB",
  "начиная с": "starting at",
  ББ: "BB",
  Каждые: "Every",
  уровня: "levels",
  мин: "min",
  перерыва: "breaks",
  За: "At",
  "сек. до конца уровня": "sec. before the level ends",
  "Выбрать структуру": "Select structure",
  "Разрешены любые целые значения": "Any integer values are allowed",
  "Только значения стандартной сетки": "Standard structure values only",
  "Выбор пресета": "Select preset",
  "Настройки турнира": "Tournament settings",
  Структура: "Structure",
  "сохранена.": "saved.",
  "Передаём команду компьютеру организатора.":
    "Sending the command to the organiser's computer.",
  Таймер: "Timer",
  выбыл: "eliminated",
  Добавить: "Add",
  Создан: "Created",
  Запущен: "Started",
  Место: "Place",
  Статус: "Status",
  Стек: "Stack",
  Аддоны: "Add-ons",
  Внесено: "Paid in",
  Итог: "Total",
  Операция: "Operation",
  Сумма: "Amount",
  Фишки: "Chips",
  Итого: "Total",
  Доля: "Share",
  Сохранена: "Saved",
  распределено: "distributed",
  Выплата: "Payout",
  "Полная хронология без ограничения количества записей":
    "Full event history with no entry limit",
  событий: "events",
  "Компенсирующая запись   отменяет событие":
    "Compensation entry   reverses event",
  Предыдущий: "Previous",
  Следующий: "Next",
  Ребай: "Rebuy",
  "Удалённая ТВ-трансляция": "Remote TV broadcast",
  "Показывает текущие уровни, таймер, участников и известные стеки на другом устройстве. Локальный турнир продолжает работать независимо от сети.":
    "Displays current levels, timer, players, and known stacks on another device. The local tournament continues to run independently of the network.",
  "Остановить трансляцию": "Stop broadcast",
  "Включить ТВ-трансляцию": "Start TV broadcast",
  "QR-код подключения к ТВ-трансляции":
    "QR code for connecting to the TV broadcast",
  "QR-код мобильного пульта управления": "Mobile remote control QR code",
  "Откройте камерой телефона": "Scan with your phone camera",
  "Ссылка для ТВ-экрана": "TV screen link",
  "Запросить управление": "Request control",
  "Любой, у кого есть эта ссылка или QR-код, сможет видеть имя турнира, имена участников и показываемые стеки. Не публикуйте код доступа в открытом доступе.":
    "Anyone with this link or QR code can see the tournament name, player names, and displayed stacks. Do not share the access code publicly.",
  "Ссылка для мобильного пульта": "Mobile remote link",
  "Пульт позволяет управлять таймером и участниками. Статус обновляется автоматически по активной аренде управления. Ссылка содержит ключ доступа — передавайте её только доверенному устройству. QR-код ТВ-экрана выше остаётся доступом только для просмотра.":
    "The remote lets you control the timer and players. Its status updates automatically while the control lease is active. The link contains an access key — share it only with a trusted device. The TV screen QR code above remains view-only.",
  "Эта ТВ-трансляция создана старой версией приложения и не содержит ключ мобильного пульта. Остановите её и создайте заново.":
    "This TV broadcast was created by an older app version and does not include a mobile remote key. Stop it and create a new broadcast.",
  "Остановить ТВ-трансляцию?": "Stop the TV broadcast?",
  "Все подключённые ТВ-экраны потеряют доступ к снимку турнира. Сам турнир на этом устройстве продолжит работать.":
    "All connected TV screens will lose access to the tournament snapshot. The tournament itself will continue running on this device.",
  "Останавливаем…": "Stopping…",
  "Продолжить трансляцию": "Keep broadcast running",
  "Статус мобильного пульта недоступен": "Mobile remote status unavailable",
  "Мобильный пульт подключён": "Mobile remote connected",
  "Мобильный пульт не подключён": "Mobile remote disconnected",
  "Не удалось проверить подключение мобильного пульта":
    "Could not check the mobile remote connection",
  "Проверяем подключение мобильного пульта":
    "Checking mobile remote connection",
  "Отчёт сформирован из сохранённых данных TWOSEVENCALL. Экспорт не изменяет записи журнала, финансовые операции или результаты турнира.":
    "This report was generated from saved TWOSEVENCALL data. Exporting does not change the event log, financial operations, or tournament results.",
  "Не удалось найти сохранённую сессию в локальном хранилище этого браузера.":
    "Could not find the saved session in this browser's local storage.",
  "Для PDF откроется окно печати браузера. Выберите «Сохранить как PDF».":
    "The browser print dialog will open for PDF export. Select “Save as PDF”.",
  "Черновик · регистрация открыта": "Draft · registration open",
  "Настройки становятся недоступны после запуска. Для поздней регистрации и ребаев можно выбрать последний доступный уровень; аддон привязан к конкретному перерыву.":
    "Settings become unavailable after the tournament starts. Late registration and rebuys can be allowed through the selected level; the add-on is tied to a specific break.",
  "Не удалось записать ребай.": "Could not record the rebuy.",
  "Не удалось записать аддон.": "Could not record the add-on.",
  "Не удалось записать выбытие. Проверьте стеки активных участников.":
    "Could not record the elimination. Check the stacks of active players.",
  "В сводке и истории отображаются последние 20 полностью завершённых\n          турниров, сохранённых в этом браузере.":
    "The summary and history show the 20 most recently completed tournaments saved in this browser.",
  "Пока нет завершённых турниров. Первый результат появится здесь после\n            прохождения всей структуры.":
    "No completed tournaments yet. The first result will appear here after the full structure has been played.",
  "Задай параметры построения и проверь получившуюся лестницу Small Bet /\n          Big Bet. Big Bet автоматически равен двум Small Bet.":
    "Set the generation parameters and review the resulting Small Bet / Big Bet ladder. Big Bet is automatically twice Small Bet.",
  "Следующие значения берутся из стандартной лестницы\n                    приложения.":
    "Subsequent values are taken from the app's standard ladder.",
  "Каждый следующий уровень будет увеличиваться на заданный шаг.":
    "Each subsequent level will increase by the configured step.",
  "Проверь стартовое значение и количество уровней: стандартная лестница не содержит столько уровней для выбранного старта.":
    "Check the starting value and number of levels: the standard ladder does not contain that many levels for the selected starting value.",
  "Проверь стартовое значение, количество уровней и шаг. Нужны целые положительные числа.":
    "Check the starting value, number of levels, and increment. All values must be positive integers.",
  "В черновике нет уровней. Сформируй сетку или добавь уровень\n                  вручную.":
    "There are no levels in the draft. Generate a structure or add a level manually.",
  Оператор: "Operator",
  Время: "Time",
  МБ: "SB",
  ПЕРЕРЫВ: "BREAK",
  Отменено: "Undone",
  // Coverage for remaining route content.
  "Создавайте турниры, ведите регистрацию и финансы, управляйте блайндами, таймером, участниками и итоговыми отчётами.":
    "Create tournaments, manage registration and finances, and control blinds, the timer, participants, and final reports.",
  "Основное рабочее пространство для подготовки, проведения и завершения турниров.":
    "The main workspace for preparing, running, and completing tournaments.",
  "Дополнительные таймеры и расчёты для проведения игры.":
    "Additional timers and tools for running a game.",
  "Резервные копии, сведения о работе приложения и обратная связь.":
    "Backups, app information, and feedback.",
  "Черновики, текущие турниры, результаты и сохранённые настройки.":
    "Drafts, active tournaments, results, and saved settings.",
  "Создайте турнир — настройки будут сохраняться автоматически, и вы сможете вернуться к черновику позже.":
    "Create a tournament — settings are saved automatically, so you can return to the draft later.",
  "Здесь появятся настройки, которые вы сохраните при создании турнира.":
    "Settings you save while creating a tournament will appear here.",
  Блайнды: "Blinds",
  "Ребаи и аддоны": "Rebuys and add-ons",
  Выплаты: "Payouts",
  Проверка: "Review",
  "Каждый добавленный игрок получает один стартовый бай-ин.":
    "Each player you add receives one starting buy-in.",
  "Список пока пуст. Добавьте участников или продолжите настройку и вернитесь к регистрации позже.":
    "The list is empty for now. Add participants, or continue with setup and return to registration later.",
  "Сохраняются только имена. Список можно загрузить в новый турнир и изменить.":
    "Only names are saved. You can load the list into a new tournament and edit it.",
  Регулярный: "Regular",
  Турбо: "Turbo",
  Гипер: "Hyper",
  "Гипер-турбо": "Hyper-Turbo",
  "Уровень 1": "Level 1",
  Старт: "Start",
  "Возвращает к предыдущей строке структуры, включая перерыв":
    "Returns to the previous structure row, including a break",
  "Раздачу отмечает дилер или организатор после её завершения.":
    "The dealer or organiser marks a hand after it has been completed.",
  "Всего уровней:": "Total levels:",
  Действия: "Actions",
  "Структура совпадает с сохранённой.":
    "The structure matches the saved version.",
  "Все изменения настроек применяются только к этому черновику.":
    "All settings changes apply only to this draft.",
  "Выбыло:": "Eliminated:",
  раздач: "hands",
  отрезков: "segments",
  "Завершено отрезков:": "Completed segments:",
  "Рассчитайте денежную долю каждого участника по текущим стекам и распределению призовых мест. Данные можно ввести вручную или загрузить из активного турнира.":
    "Calculate each player's monetary share using current stacks and the payout structure. Enter the data manually or load it from an active tournament.",
  "Будут импортированы оставшиеся игроки, их текущие стеки и рассчитанные выплаты.":
    "The remaining players, their current stacks, and their calculated payouts will be imported.",
  "Можно оставить часть фонда за первое место. Остаток будет распределён между игроками пропорционально их ICM-эквити.":
    "You can reserve part of the prize pool for first place. The remainder will be distributed among players in proportion to their ICM equity.",
  "ICM учитывает вероятности занять каждое оплачиваемое место, а не только долю фишек.":
    "ICM takes into account the probability of finishing in each paid place, not just each player's share of the chips.",
  "Точный расчёт · до 15 игроков": "Exact calculation · up to 15 players",
  "Стек каждого игрока должен быть положительным целым числом.":
    "Each player's stack must be a positive whole number.",
  "Рассчитайте обмен всех номиналов ниже выбранного на фишки следующего номинала. Остатки для chip race будут показаны отдельно.":
    "Calculate the exchange of all denominations below the selected one into chips of the next denomination. Chip-race remainders are shown separately.",
  "Удаляются все номиналы меньше выбранного. Выбранный и более крупные номиналы остаются в игре.":
    "All denominations below the selected one are removed. The selected denomination and all higher denominations remain in play.",
  "Загрузите игроков и их общие стеки из активного турнира, затем вручную укажите количество фишек каждого номинала.":
    "Load players and their total stacks from the active tournament, then enter the number of chips of each denomination manually.",
  "Все мелкие номиналы суммируются отдельно у каждого игрока и обмениваются на максимально возможное число фишек номиналом":
    "Each player's smaller denominations are totalled separately and exchanged for the maximum possible number of chips of the next denomination.",
  "Остаток для chip race — стоимость мелких фишек, которую нельзя обменять на целую фишку нового номинала. Проведите chip race по правилам вашего турнира и отдельно зафиксируйте, кому достались дополнительные фишки. Калькулятор не назначает победителя race автоматически.":
    "The chip-race remainder is the value of smaller chips that cannot be exchanged for a full chip of the new denomination. Run the chip race according to your tournament rules and record separately who receives the extra chips. The calculator does not assign the race winner automatically.",
  "Расчёт справочный; перед выдачей фишек сверяйте фактические стеки.":
    "This calculation is for reference only; verify the actual stacks before issuing chips.",
  "TWOSEVENCALL — менеджер для подготовки, проведения и анализа покерных турниров. Здесь описаны работа с участниками, блайндами, взносами, таймером, выплатами, историей и отчётами.":
    "TWOSEVENCALL is a manager for preparing, running, and reviewing poker tournaments. This guide covers participants, blinds, buy-ins, the timer, payouts, history, and reports.",
  "Добавьте TWOSEVENCALL на главный экран для быстрого запуска.":
    "Add TWOSEVENCALL to your home screen for quick access.",
  "TWOSEVENCALL объединяет два самостоятельных игровых режима. Классический турнирный таймер работает по времени уровней и перерывов. H.O.R.S.E. переключает дисциплины после заданного числа раздач. У режимов отдельные настройки, структуры и сохранённый игровой прогресс.":
    "TWOSEVENCALL brings together two separate game modes. The classic tournament timer is based on level and break durations. H.O.R.S.E. switches games after a set number of hands. Each mode has its own settings, structures, and saved progress.",
  "Создание турнира, регистрация участников, учёт взносов и стеков, выплаты, история операций и итоговый отчёт.":
    "Create tournaments, register participants, track buy-ins and stacks, manage payouts, review the event history, and produce a final report.",
  "Классический таймер для быстрой игры и H.O.R.S.E. с учётом раздач, сменой дисциплин и структурой Small Bet / Big Bet.":
    "The classic timer for quick games, and H.O.R.S.E. with hand tracking, game changes, and a Small Bet / Big Bet structure.",
  "Турнирный менеджер предназначен для подготовки, проведения и завершения турниров. Он хранит настройки, участников, взносы, состояние таймера и результаты конкретной сессии. Откройте раздел «Мои турниры», чтобы создать новый турнир или вернуться к уже начатому.":
    "The tournament manager is designed for preparing, running, and completing tournaments. It stores settings, participants, buy-ins, timer state, and the results of each session. Open My tournaments to create a new tournament or return to one already in progress.",
  "Незавершённое создание конкретного турнира. Черновик создаётся автоматически при открытии мастера, а изменения сохраняются по мере ввода. Можно выйти к списку турниров и продолжить настройку позже — отдельная команда сохранения не нужна.":
    "An unfinished setup for a specific tournament. A draft is created automatically when you open the wizard, and changes are saved as you enter them. You can return to the tournament list and continue setup later; no separate save action is needed.",
  "Отдельно сохранённая копия настроек для повторного использования. В шаблон входят бай-ин, стартовый стек, структура блайндов, правила ребаев и аддонов, поздняя регистрация и схема выплат. Список участников, таймер и состояние конкретного турнира в шаблон не входят.":
    "A separately saved copy of settings for reuse. A template includes the buy-in, starting stack, blind structure, rebuy and add-on rules, late registration, and payout structure. The participant list, timer, and state of a specific tournament are not included.",
  "Чтобы создать шаблон, нажмите «Сохранить как шаблон» в мастере. Позже на странице «Мои турниры» можно создать новый черновик на основе шаблона. При этом исходный шаблон останется доступен для следующих турниров. Команда «К списку турниров» только закрывает мастер: текущий черновик уже сохранён автоматически.":
    "To create a template, select Save as template in the wizard. Later, on My tournaments, you can create a new draft based on that template. The original template remains available for future tournaments. Back to tournaments simply closes the wizard; the current draft has already been saved automatically.",
  "В верхней части мастера расположены номера этапов. Нажмите номер, чтобы перейти к нужному разделу напрямую. Возвращаться через кнопку «Назад» для каждого перехода не требуется; уже введённые данные остаются в черновике.":
    "The wizard displays numbered steps at the top. Select a number to jump directly to that section. You do not need to use Back for every transition; data you have entered remains in the draft.",
  "В редакторе структуры доступны стандартная лестница, фиксированный шаг, рост в процентах и множитель. Укажите число игровых уровней и правило округления. Нажмите «Сформировать сетку по выбранному правилу», чтобы применить параметры к таблице: изменение параметров само по себе не перезаписывает уже созданные строки. После генерации можно вручную исправить большой и малый блайнды, анте и длительность, а также добавить отдельные уровни и перерывы.":
    "The structure editor offers a standard ladder, fixed increments, percentage growth, and a multiplier. Set the number of play levels and the rounding rule. Select Generate structure using the selected rule to apply the settings to the table; changing the parameters alone does not overwrite existing rows. After generation, you can manually edit the big and small blinds, ante, and duration, and add or remove individual levels and breaks.",
  "Кнопка «Пересчитать ниже» обновляет большие блайнды следующих игровых уровней по текущему правилу, сохраняя перерывы на своих местах.":
    "Recalculate below updates the big blinds for subsequent play levels using the current rule while keeping breaks in their existing positions.",
  "Включите «Разрешить нестандартные значения блайндов», чтобы использовать собственные значения, шаги, проценты или множители.":
    "Enable Allow custom blind values to use your own values, increments, percentages, or multipliers.",
  "«Сохранить как шаблон» сохраняет параметры всего турнира. Если нужно сохранить только сетку для повторного применения в приложении, используйте поле «Сохранить структуру в “Мои структуры”» в редакторе блайндов.":
    "Save as template stores the settings for the entire tournament. To save only the blind structure for reuse in the app, use Save structure to My structures in the blind editor.",
  "JSON-файл содержит настройки, правило генерации и таблицу. Если в редакторе есть несохранённые изменения, импорт заменит их только после подтверждения. Для применения изменений к турниру сохраните сетку кнопкой внизу редактора.":
    "The JSON file contains the settings, generation rule, and table. If the editor has unsaved changes, importing will replace them only after confirmation. To apply changes to the tournament, save the structure using the button at the bottom of the editor.",
  "После запуска откроется экран с таймером, текущим и следующим уровнем, призовым фондом, статистикой и списком участников. Таймер можно запускать, ставить на паузу и вручную переключать уровни. При переходе между уровнями структура и длительность берутся из сохранённой сетки.":
    "After the tournament starts, a screen opens with the timer, current and next levels, prize pool, statistics, and participant list. You can start and pause the timer and switch levels manually. When moving between levels, the structure and duration are taken from the saved schedule.",
  "Когда остаётся один активный игрок, турнир завершается автоматически: последнему участнику присваивается первое место, а таймер останавливается. Ручное завершение возможно только после того, как определены места всех участников.":
    "When only one active player remains, the tournament ends automatically: the final player is assigned first place and the timer stops. Manual completion is available only after places have been assigned to all participants.",
  "В истории турнира сохраняются регистрация, покупки, изменения стеков, выбытия и действия таймера. Для некоторых последних операций доступна отмена, если состояние турнира не изменилось после них. Отмена добавляет отдельное компенсирующее событие: исходная запись остаётся в журнале и помечается как отменённая. Ручное завершение и сделку ICM, а также автоматическое завершение после последнего выбытия можно отменить только при наличии полного снимка и пока завершение остаётся последней операцией.":
    "The tournament history records registrations, purchases, stack changes, eliminations, and timer actions. Some recent operations can be undone if the tournament state has not changed since they occurred. Undo adds a separate compensating event; the original entry remains in the log and is marked as undone. Manual completion and ICM deals, as well as automatic completion after the final elimination, can be undone only when a full snapshot is available and the completion remains the latest operation.",
  "Для показа текущего турнира на другом устройстве включите удалённую ТВ-трансляцию на странице управления. ТВ-ссылка открывает экран только для просмотра. Отдельная ссылка мобильного пульта позволяет с доверенного телефона управлять таймером, регистрацией, ребаями, аддонами, стеками и выбытием игроков. Не публикуйте эти ссылки открыто: ссылка пульта предоставляет доступ к управлению. Локальный турнир на компьютере организатора продолжает работать без сети. На ТВ-устройстве последний полученный публичный снимок хранится в IndexedDB до 24 часов и может быть показан офлайн с предупреждением «ОФЛАЙН»; он не обновляется без сети и не является текущим состоянием турнира. На мобильном пульте только команда «Пауза» может кратковременно ожидать отправки после восстановления связи — не более 30 секунд и только после подключения пульта. Незавершённая команда и её идентификатор сохраняются в localStorage телефона, поэтому очередь и проверка результата восстанавливаются после перезагрузки страницы; данные доступа в эту запись не входят. Возобновление таймера, смена уровня и все действия с игроками требуют онлайн-подтверждения компьютера организатора. Выбытие, возвращение игрока, ребай и аддон на мобильном пульте также требуют отдельного подтверждения.":
    "To display the current tournament on another device, enable the remote TV broadcast on the management page. The TV link opens a view-only screen. A separate mobile remote link lets a trusted phone control the timer, registration, rebuys, add-ons, stacks, and player eliminations. Do not share these links publicly: the remote link grants control access. The organiser's local tournament continues to run without a network connection. On the TV device, the latest public snapshot received is stored in IndexedDB for up to 24 hours and can be shown offline with an OFFLINE warning; it is not refreshed without a connection and does not represent the live tournament state. On the mobile remote, only the Pause command can briefly wait for transmission after connectivity is restored — for no more than 30 seconds and only after the remote has connected. The pending command and its ID are saved in the phone's localStorage, so the queue and result check are restored after a page reload; access credentials are not included. Resuming the timer, changing levels, and all player actions require online confirmation from the organiser's computer. Eliminations, reinstatements, rebuys, and add-ons on the mobile remote also require separate confirmation.",
  "Настройки, черновики, участники, таймер, взносы и история турнира сохраняются локально в браузере организатора. Они не синхронизируются между разными браузерами и устройствами как основное хранилище турнира. Для защиты данных регулярно создавайте резервную копию в разделе «Данные и резервные копии».":
    "Settings, drafts, participants, the timer, buy-ins, and tournament history are stored locally in the organiser's browser. They are not synchronised between different browsers and devices as the tournament's primary storage. To protect your data, create regular backups in Data and backups.",
  "Откройте раздел «Быстрая игра». Над карточкой находятся кнопки «Пресеты» и «Настройки». Карточка показывает текущий уровень, блайнды, анте, оставшееся время и следующий блок расписания. Открытие панелей пресетов и настроек скрывает карточку, но не останавливает отсчёт.":
    "Open Quick game. The Presets and Settings buttons are above the timer card. The card shows the current level, blinds, ante, remaining time, and the next schedule item. Opening the preset or settings panels hides the card but does not stop the countdown.",
  "По окончании блока таймер автоматически переходит к следующей строке расписания и подаёт звуковой сигнал. На последнем блоке расписание завершается. В полноэкранном режиме для выхода можно использовать экранную кнопку или клавишу Escape.":
    "When a timer block ends, the timer automatically moves to the next schedule row and plays a sound. The schedule ends after the final block. In full-screen mode, use the on-screen button or press Escape to exit.",
  "После изменения параметров используйте кнопку применения настроек. Приложение пересчитает структуру и начнёт её с первого блока на паузе. Если таймер уже запущен или в нём есть прогресс, перед сбросом появится подтверждение. Отмена сохраняет текущее состояние.":
    "After changing the parameters, use the Apply settings button. The app recalculates the structure and resets it to the first block in a paused state. If the timer is running or has progressed, confirmation is required before resetting it. Cancelling keeps the current state.",
  "Стандартные пресеты позволяют быстро загрузить готовое расписание. При выборе другого пресета структура перестраивается с начала, а таймер ставится на паузу. Если таймер уже запущен или в нём есть прогресс, перед заменой появится подтверждение.":
    "Standard presets let you load a ready-made schedule quickly. Selecting a different preset rebuilds the structure from the beginning and pauses the timer. If the timer is running or has progressed, confirmation is required before replacing it.",
  "Настройте уровни, блайнды, анте и перерывы. При необходимости добавьте, удалите или измените строки.":
    "Configure levels, blinds, ante, and breaks. Add, remove, or edit rows as needed.",
  "В блоке сохранения в «Мои структуры» укажите название и нажмите «Сохранить пресет».":
    "In the Save to My structures section, enter a name and select Save preset.",
  "Откройте «Пресеты» → «Мои структуры», выберите запись, изучите предварительный просмотр и нажмите «Применить структуру».":
    "Open Presets → My structures, select an entry, review the preview, and select Apply structure.",
  "Сохранение пресета создаёт копию структуры и параметров, но не меняет текущий таймер. Применение восстанавливает сохранённые уровни и настройки, после чего таймер начинает с первого блока на паузе. Пользовательские записи можно переименовывать и удалять. Название активной структуры отображается в карточке таймера, в том числе в полноэкранном режиме.":
    "Saving a preset creates a copy of the structure and settings but does not change the current timer. Applying a preset restores its saved levels and settings, then starts the timer from the first block in a paused state. Custom entries can be renamed and deleted. The active structure name is shown on the timer card, including in full-screen mode.",
  "Изменяйте длительность уровня, большой блайнд и анте непосредственно в строке.":
    "Edit the level duration, big blind, and ante directly in the row.",
  "Между строками можно вставлять игровые уровни и перерывы; ненужные строки удаляются.":
    "You can insert play levels and breaks between rows and remove rows you no longer need.",
  "Действие «Пересчитать ниже» обновляет последующие значения блайндов, не затрагивая строки выше.":
    "Recalculate below updates subsequent blind values without changing the rows above.",
  "«Сформировать сетку по выбранному правилу» заменяет текущую сетку рассчитанной. Если в ней есть ручные изменения, перед заменой появится подтверждение.":
    "Generate structure using the selected rule replaces the current schedule with the calculated one. If it contains manual changes, confirmation is required before replacement.",
  "Кнопка «Сохранить ручную структуру» применяет черновик к таймеру, заменяет текущую сетку и сбрасывает отсчёт к первому блоку на паузе. Это отличается от «Сохранить пресет»: последняя команда только добавляет копию в библиотеку и не переключает активную структуру. Несохранённый черновик редактора при выходе из настроек не применяется.":
    "Save manual structure applies the draft to the timer, replaces the current schedule, and resets the countdown to the first block in a paused state. This differs from Save preset, which only adds a copy to the library and does not switch the active structure. An unsaved editor draft is not applied when you leave Settings.",
  "В H.O.R.S.E. нет секундного отсчёта игровых уровней: организатор отмечает завершение каждой раздачи кнопкой «Раздача завершена». Дисциплины проходят по кругу H → O → R → S → E: Fixed Limit Hold’em, Fixed Limit Omaha Hi-Lo, Razz, Seven Card Stud и Stud Hi-Lo 8-or-Better.":
    "H.O.R.S.E. does not use a seconds countdown for play levels: the organiser marks each completed hand using the Hand completed button. Games rotate in this order: H → O → R → S → E — Fixed Limit Hold'em, Fixed Limit Omaha Hi-Lo, Razz, Seven Card Stud, and Stud Hi-Lo 8-or-Better.",
  "Число раздач в дисциплине определяется количеством игроков на момент её начала.":
    "The number of hands in a game is determined by the number of players when that game starts.",
  "Если изменить число игроков во время дисциплины, новое значение применяется со следующей дисциплины.":
    "If the number of players changes during a game, the new value takes effect from the next game.",
  "После заданного числа полных кругов H.O.R.S.E. повышается Small Bet; Big Bet равен двум Small Bet.":
    "After the configured number of full H.O.R.S.E. rounds, the Small Bet increases; the Big Bet is twice the Small Bet.",
  "После заданного количества уровней может начинаться перерыв. Таймер перерыва запускается автоматически.":
    "A break can start after the configured number of levels. The break timer starts automatically.",
  "В полноэкранном режиме видны текущая и следующая дисциплины, ставки и прогресс раздач.":
    "Full-screen mode shows the current and next games, limits, and hand progress.",
  "В настройках можно выбрать пресет, задать количество игроков, число кругов на уровне, частоту и длительность перерывов, отредактировать последовательность Small Bet и установить процент Bring-in для дисциплин, где он используется. Big Bet рассчитывается автоматически. Применение новой структуры и сброс текущего турнира требуют подтверждения, потому что обнуляют игровой прогресс.":
    "In Settings, you can choose a preset, set the number of players and rounds per level, configure break frequency and duration, edit the Small Bet sequence, and set the Bring-in percentage for games that use it. Big Bet is calculated automatically. Applying a new structure and resetting the current tournament require confirmation because they clear game progress.",
  "Завершённые турниры попадают в историю со сводкой и статистикой дисциплин. Прогресс, история и настройки H.O.R.S.E. сохраняются отдельно от классического таймера в текущем браузере.":
    "Completed tournaments are added to the history with a summary and game statistics. H.O.R.S.E. progress, history, and settings are stored separately from the classic timer in the current browser.",
  "Здесь указаны данные именно той сборки приложения, которая сейчас открыта. Номер коммита ведёт к исходному коду этой версии.":
    "This section shows information about the exact app build currently open. The commit number links to the source code for this version.",
  "Версия приложения": "App version",
  Ветка: "Branch",
  "Дата сборки": "Build date",
  "28 декабря 2026 г. в 17:01 UTC": "28 December 2026 at 17:01 UTC",
  Среда: "Environment",
  "Настройки, пресеты и история хранятся локально в браузере и не синхронизируются между устройствами. Эта справка посвящена функциям турнирного менеджера; покерный справочник и правила дисциплин в TWOSEVENCALL не дублируются.":
    "Settings, presets, and history are stored locally in the browser and are not synchronised between devices. This guide focuses on the tournament manager; poker reference material and game rules are not duplicated in TWOSEVENCALL.",
  "Открыть коммит 039f652102b1ec9c0bfd2cf7cef613b356a5989e на GitHub":
    "Open commit 039f652102b1ec9c0bfd2cf7cef613b356a5989e on GitHub",
  "Настройки и результаты TWOSEVENCALL хранятся в браузере на этом устройстве. Резервная копия помогает перенести данные на другое устройство или восстановить их после очистки браузера.":
    "TWOSEVENCALL settings and results are stored in the browser on this device. A backup helps you transfer data to another device or restore it after clearing the browser.",
  "Выберите ранее скачанный файл TWOSEVENCALL. Перед восстановлением приложение проверит его формат и совместимость.":
    "Select a previously downloaded TWOSEVENCALL file. The app checks its format and compatibility before restoring it.",
  "Браузер может защищать данные сайта от автоматической очистки при нехватке места. TWOSEVENCALL автоматически проверяет поддержку постоянного хранилища. Здесь можно повторить запрос вручную — решение принимает сам браузер.":
    "The browser may protect site data from automatic deletion when storage space is low. TWOSEVENCALL automatically checks whether persistent storage is supported. You can repeat the request manually here; the browser makes the final decision.",
  "Браузер поддерживает запрос постоянного хранилища, но пока его не предоставил.":
    "The browser supports persistent storage requests but has not granted one yet.",
  "Постоянное хранилище не является гарантией сохранности данных и может быть недоступно в некоторых браузерах. Храните резервные копии отдельно от устройства, на котором проводится турнир.":
    "Persistent storage does not guarantee that data will be preserved and may be unavailable in some browsers. Keep backups separately from the device used to run the tournament.",
  // H.O.R.S.E. and build metadata coverage.
  "Количество раздач в текущей дисциплине фиксируется при её начале. Изменение числа игроков применяется со следующей дисциплиной.":
    "The hand count for the current game is fixed when that game starts. Changes to the number of players take effect from the next game.",
  "Добавьте не менее двух игроков, чтобы запустить турнир.":
    "Add at least two players to start the tournament.",
  "Для запуска требуется минимум два игрока.":
    "At least two players are required to start.",
  "Открыть коммит": "Open commit",
  "на GitHub": "on GitHub",

  // Entries added by the main localization pass.
  "Укажите новое название сохранённого шаблона.":
    "Enter a new name for the saved template.",
  "Компенсирующая запись · отменяет событие":
    "Compensating entry · reverses an event",
  "Открой сайт в Safari, нажми «Поделиться» и выбери «На экран Домой».":
    "Open the site in Safari, tap Share, then choose Add to Home Screen.",
  Предупреждение: "Warning",
  "Предварительный просмотр сохранённой структуры.":
    "Preview of the saved structure.",
  "Применить настройки и вернуться к таймеру":
    "Apply settings and return to the timer",
  "Проверяем доступ и получаем актуальное состояние турнира.":
    "Checking access and retrieving the latest tournament state.",
  "Нет соединения с сервером трансляции.":
    "No connection to the broadcast server.",
  Выбыли: "Eliminated",
  Состояние: "Status",
  Пауза: "Pause",
  "Подготавливаем турнирную сетку и список игроков…":
    "Preparing the tournament structure and player list…",
  Множитель: "Multiplier",
  "Сформировать сетку по выбранному правилу":
    "Generate the structure using the selected rule.",
  "Не удалось связаться с локальным сервером.":
    "Could not connect to the local server.",
  "Сессия организатора истекла. Войдите снова с помощью bootstrap-секрета. Открытый турнир будет восстановлен после входа.":
    "The host session has expired. Sign in again with the bootstrap secret. The open tournament will be restored after sign-in.",
  "Ранее открытый турнир больше недоступен. Выберите его из списка.":
    "The previously open tournament is no longer available. Select it from the list.",
  "Сначала восстановите связь с локальным сервером. Операции временно заблокированы.":
    "Reconnect to the local server first. Operations are temporarily blocked.",
  "Связь с локальным сервером отсутствует. На экране показано последнее подтверждённое состояние; операции заблокированы до восстановления соединения.":
    "The local server connection is unavailable. The screen shows the last confirmed state; operations are blocked until the connection is restored.",
  "Bootstrap-секрет не принят. Проверьте значение и повторите попытку.":
    "The bootstrap secret was rejected. Check the value and try again.",
  "Не удалось загрузить данные локального сервера.":
    "Could not load local server data.",
  "Локальный режим": "Local mode",
  "Управление турнирами на этом компьютере":
    "Tournament management on this computer",
  "Локальные турниры хранятся в SQLite на компьютере организатора. Данные браузерного хранилища не используются как источник истины.":
    "Local tournaments are stored in SQLite on the host computer. Browser storage is not used as the source of truth.",
  "Проверяем доступ к локальному серверу…":
    "Checking access to the local server…",
  "Подключение организатора": "Host connection",
  "Введите bootstrap-секрет, заданный при запуске локального сервера. Секрет используется только для входа и не сохраняется в браузере.":
    "Enter the bootstrap secret configured when the local server was started. The secret is only used to sign in and is not stored in the browser.",
  "Bootstrap-секрет": "Bootstrap secret",
  "Вставьте секрет локального сервера": "Paste the local server secret",
  "Подключаем…": "Connecting…",
  Подключиться: "Connect",
  "Локальный сервер недоступен": "Local server unavailable",
  "Проверяем…": "Checking…",
  Подключено: "Connected",
  "Локальное хранилище готово": "Local storage is ready",
  "Данные загружаются с этого компьютера.":
    "Data is loaded from this computer.",
  Обновить: "Refresh",
  Выйти: "Sign out",
  "Сохранённые турниры": "Saved tournaments",
  Шаблоны: "Templates",
  "Пока нет локальных турниров": "There are no local tournaments yet",
  "Создание турниров и шаблонов будет подключено в следующем шаге локального интерфейса.":
    "Tournament and template creation will be connected in the next local-interface step.",
  "Создайте первый черновик турнира с помощью кнопки выше.":
    "Create the first tournament draft using the button above.",
  "Новый локальный черновик": "New local draft",
  "Тип игры": "Game type",
  Стандартный: "Standard",
  "Источник настроек": "Settings source",
  "Стандартные настройки": "Default settings",
  "Игроки — по одному имени на строку (необязательно)":
    "Players — one name per line (optional)",
  "Имена игроков": "Player names",
  "Настройки выбранного шаблона будут скопированы в новый черновик.":
    "The selected template settings will be copied into the new draft.",
  "Для нового турнира будут использованы стандартные настройки TWOSEVENCALL. В локальном редакторе можно изменить название, бай-ин и стартовый стек; настройка структуры и выплат появится отдельно.":
    "New tournaments use the standard TWOSEVENCALL settings. The local editor can change the name, buy-in and starting stack; blind structure and payout settings will be added separately.",
  "Создаём…": "Creating…",
  "Создать черновик": "Create draft",
  Отменить: "Cancel",
  "Черновик турнира создан и сохранён в SQLite.":
    "Tournament draft created and saved to SQLite.",
  "Не удалось создать черновик турнира. Проверьте параметры и повторите попытку.":
    "Could not create the tournament draft. Check the settings and try again.",
  "Не более 500 игроков; имя каждого игрока должно содержать не более 80 символов.":
    "Use no more than 500 players; each name must be 80 characters or fewer.",
  "Локальный черновик": "Local draft",
  "Все сохранённые изменения записываются в SQLite на этом компьютере.":
    "All saved changes are written to SQLite on this computer.",
  "Закрыть редактор": "Close editor",
  "Параметры турнира": "Tournament settings",
  "Цена бай-ина": "Buy-in price",
  "Изменение бай-ина влияет на новых участников. Записи уже зарегистрированных игроков сохраняют исходные суммы и фишки.":
    "Changing the buy-in affects new participants. Existing player entries keep their original amounts and chips.",
  "Сохраняем…": "Saving…",
  "Сохранить параметры": "Save settings",
  "Участники черновика": "Draft participants",
  "В черновике пока нет участников.":
    "There are no participants in this draft yet.",
  "Новое имя участника": "New participant name",
  "Сохранить имя": "Save name",
  "Восстановить последнего удалённого игрока": "Restore last removed player",
  "Добавляем…": "Adding…",
  "Добавить участника": "Add participant",
  "Настроить структуру блайндов": "Configure blind structure",
  "Свернуть редактор структуры": "Collapse structure editor",
  "Уровни, перерывы, длительность и правила роста сохраняются на сервер после подтверждения.":
    "Levels, breaks, duration and progression rules are saved to the server after confirmation.",
  "Изменения черновика сохранены.": "Draft changes saved.",
  "Не удалось сохранить изменения черновика.": "Could not save draft changes.",
  "Цена бай-ина должна быть целым неотрицательным числом.":
    "Buy-in price must be a non-negative integer.",
  "Стартовый стек должен быть положительным целым числом.":
    "Starting stack must be a positive integer.",
  "Имя игрока должно содержать не более 80 символов.":
    "Player name must be 80 characters or fewer.",
  "Редактировать можно только черновик турнира.":
    "Only a tournament draft can be edited.",
  "Не указаны изменения черновика.": "No draft changes were provided.",
  "Настройки структуры, взносов или выплат не прошли проверку.":
    "The structure, entry, or payout settings failed validation.",
  "Укажите имя игрока.": "Enter a player name.",
  "Игрок не найден.": "Player not found.",
  "Имя игрока не изменилось.": "The player name has not changed.",
  "Игрока нельзя восстановить после последующих изменений турнира.":
    "The player cannot be restored after subsequent tournament changes.",
  "Событие удаления игрока не найдено.":
    "The player removal event was not found.",
  "Турнир уже изменился. Обновите состояние и повторите действие.":
    "The tournament has changed. Refresh the state and try again.",
  "Открыть черновик": "Open draft",
  "Обновить черновик": "Refresh draft",
  "Проверяем профиль приложения…": "Checking application profile…",
  "Не удалось открыть локальную базу SQLite.":
    "Could not open the local SQLite database.",
  "Не удалось определить профиль приложения.":
    "Could not determine the application profile.",
  "Повторить проверку": "Check again",
  "Выполняется локальный запуск...": "Starting local services...",
  "Правила дополнительных покупок и выплаты":
    "Additional purchase rules and payouts",
  "Дополнительные покупки и выплаты": "Additional purchases and payouts",
  "Настройте ребаи, аддоны, позднюю регистрацию и распределение призового фонда.":
    "Configure rebuys, add-ons, late registration and prize-pool distribution.",
  "Проверьте настройки ребаев.": "Check the rebuy settings.",
  "Проверьте настройки аддона и уровень его доступности.":
    "Check the add-on settings and its availability level.",
  "Уровень закрытия поздней регистрации должен быть не меньше 1.":
    "The late-registration closing level must be at least 1.",
  "Распределение призовых мест должно составлять ровно 100%.":
    "Payout percentages must add up to exactly 100%.",
  "Изменения правил и выплат вступят в силу после сохранения в локальную базу данных.":
    "Rule and payout changes take effect after they are saved to the local database.",
  "Сохранить правила и выплаты": "Save rules and payouts",
  "Свернуть редактор правил": "Collapse rules editor",
  "Настроить правила и выплаты": "Configure rules and payouts",
  Домашняя: "Home",
  Стандартная: "Standard",
  Ровная: "Flat",
  "В пользу победителя": "Top-heavy",

  "Локальный турнир": "Local tournament",
  "Состояние и таймер сохраняются на локальном сервере.":
    "State and timer are saved on the local server.",
  "Таймер турнира": "Tournament timer",
  "Изменения таймера сохранены.": "Timer changes saved.",
  "Не удалось выполнить операцию таймера.":
    "Could not perform the timer operation.",
  "Не удалось сохранить состояние таймера.": "Could not save the timer state.",
  "Не удалось обновить состояние турнира.":
    "Could not refresh tournament state.",
  "Таймер не работает.": "The timer is not running.",
  "Текущий уровень ещё не завершён.": "The current level has not finished yet.",
  "Время структуры завершено.": "The blind structure has ended.",
  "Финансы и участники": "Finances and players",
  "Участники не добавлены.": "No participants have been added.",
  "Стек не указан": "Stack not set",
  Выбывшие: "Eliminated",
  "Плановый перерыв": "Scheduled break",
  "Запустить турнир": "Start tournament",
  "Запускаем…": "Starting…",
  "Перед запуском сервер проверит настройки, состав участников и структуру блайндов.":
    "Before starting, the server will validate the settings, player list and blind structure. The timer screen will open after the tournament starts.",
  "Открыть результаты": "Open results",
  "Участник зарегистрирован.": "Player registered.",
  "Ребай записан.": "Rebuy recorded.",
  "Аддон записан.": "Add-on recorded.",
  "Стек игрока обновлён.": "Player stack updated.",
  "Игрок отмечен как выбывший.": "Player marked as eliminated.",
  "Игрок возвращён в игру.": "Player returned to the game.",
  "Изменения турнира сохранены.": "Tournament changes saved.",
  "Не удалось сохранить состояние турнира.": "Could not save tournament state.",
  "Ответ сервера на операцию не получен. Актуальное состояние загружено; проверьте историю перед повтором действия.":
    "The operation response was lost. The latest state has been reloaded; check the history before trying again.",
  "Связь с локальным сервером потеряна. Результат операции неизвестен. Обновите состояние перед повтором.":
    "The local server connection was lost. The operation result is unknown. Refresh the state before trying again.",
  "Добавьте игрока с обычным бай-ином и стартовым стеком.":
    "Add a player with the standard buy-in and starting stack.",
  "Поздняя регистрация сейчас закрыта.":
    "Late registration is currently closed.",
  Зарегистрировать: "Register",
  "Активные игроки отсортированы по размеру стека.":
    "Active players are sorted by stack size.",
  Да: "Yes",
  Нет: "No",
  Свернуть: "Collapse",
  Выбытие: "Eliminate",
  "Новый стек": "New stack",
  "Восстановление игрока": "Player reinstatement",
  "Ребай будет добавлен в финансовый журнал игрока и призовой фонд.":
    "The rebuy will be recorded in the player's financial ledger and prize pool.",
  "Аддон будет добавлен в финансовый журнал игрока и призовой фонд.":
    "The add-on will be recorded in the player's financial ledger and prize pool.",
  "Оставшиеся фишки игрока будут поровну распределены между остальными активными участниками.":
    "The player's remaining chips will be evenly redistributed among the other active players.",
  "Игрок вернётся в игру, а места ранее выбывших участников будут пересчитаны.":
    "The player will return to the game, and previously eliminated players' places will be recalculated.",
  "Вернуть игрока": "Reinstate player",
  "Это последнее выбытие. Турнир завершится автоматически.":
    "This is the final elimination. The tournament will complete automatically.",
  "Размер стека должен быть целым неотрицательным числом.":
    "The stack must be a non-negative whole number.",
  "Активный игрок не найден.": "Active player not found.",
  "Ребай для этого игрока сейчас недоступен.":
    "A rebuy is not currently available for this player.",
  "Аддон для этого игрока сейчас недоступен.":
    "An add-on is not currently available for this player.",
  "Сначала исправьте некорректное исходное значение стека.":
    "Correct the existing stack value first.",
  "Нет других активных игроков для перераспределения фишек.":
    "There are no other active players to redistribute chips to.",
  "Укажите текущие стеки всех активных игроков до перераспределения фишек.":
    "Enter the current stacks for all active players before redistributing chips.",
  "Не удалось рассчитать равное распределение фишек.":
    "Could not calculate an even chip distribution.",
  "Не удалось определить стек одного из активных игроков.":
    "Could not determine the stack of one of the active players.",
  "У остальных игроков недостаточно фишек для такого увеличения стека.":
    "The other players do not have enough chips for this stack increase.",
  "Распределение приводит к недопустимому размеру стека.":
    "The distribution would result in an invalid stack size.",
  "Игрока нельзя выбыть в текущем состоянии турнира.":
    "The player cannot be eliminated in the current tournament state.",
  "Укажите текущие стеки всех активных игроков: выбытие требует перераспределения фишек.":
    "Enter the current stacks for all active players: elimination requires chip redistribution.",
  "Выбывший игрок не найден.": "Eliminated player not found.",
  "Турнир уже не запущен.": "The tournament is no longer running.",

  "Перед выбытием укажите текущие стеки всех активных игроков.":
    "Enter the current stacks for all active players before eliminating anyone.",
  "Устройство подключено. Доступ разрешён.":
    "Device connected. Access granted.",
  "Запрос подключения отклонён.": "Device pairing request rejected.",
  "Ожидает подтверждения": "Waiting for approval",
  "Подтвердите подключение": "Confirm pairing",
  "Сверьте этот код с кодом на компьютере организатора. Трансляция начнётся только после подтверждения.":
    "Compare this code with the one on the organiser's computer. The TV stream starts only after approval.",
  "Не закрывайте эту страницу до подтверждения.": "Keep this page open until approval.",
  "Подтвердите мобильный пульт": "Confirm mobile remote",
  "Сверьте этот код с кодом на компьютере организатора. Пульт станет доступен только после подтверждения.":
    "Compare this code with the one on the organiser's computer. The remote becomes available only after approval.",
  "Ожидает подтверждения": "Waiting for approval",
  "Подтвердите подключение": "Confirm pairing",
  "Сверьте этот код с кодом на компьютере организатора. Трансляция начнётся только после подтверждения.":
    "Compare this code with the one on the organiser's computer. The TV stream starts only after approval.",
  "Не закрывайте эту страницу до подтверждения.": "Keep this page open until approval.",
  "Подтвердите мобильный пульт": "Confirm mobile remote",
  "Сверьте этот код с кодом на компьютере организатора. Пульт станет доступен только после подтверждения.":
    "Compare this code with the one on the organiser's computer. The remote becomes available only after approval.",
  "Ожидают подтверждения": "Awaiting approval",
  "Сверьте шестизначный код на Mac с кодом на нужном устройстве. Разрешайте доступ только при полном совпадении.":
    "Compare the six-digit code on the Mac with the code shown on the intended device. Approve only when they match exactly.",
  "Запрос действует ещё": "Request expires in",
  Отклонить: "Reject",
  "Разрешить доступ": "Allow access",
  "ТВ-экран": "TV display",
  "Подключение устройства": "Device pairing",
  Подключение: "Connecting",
  "Создаём защищённый запрос на подключение…":
    "Creating a secure pairing request…",
  "Сверьте этот код с кодом на компьютере организатора. Доступ появится только после подтверждения.":
    "Compare this code with the code shown on the organiser's computer. Access is granted only after approval.",
  "Код подтверждения": "Confirmation code",
  "Восстанавливаем связь с компьютером…": "Reconnecting to the computer…",
  "Ожидаем подтверждения организатора…": "Waiting for organiser approval…",
  "Организатор отклонил запрос. Можно повторно отсканировать тот же QR, пока приглашение не истекло.":
    "The organiser rejected the request. You can scan the same QR code again while the invitation remains valid.",
  "Время подтверждения истекло. Отсканируйте тот же QR ещё раз; если истёк срок приглашения, попросите новый.":
    "The approval request expired. Scan the same QR code again; ask the organiser for a new one if the invitation itself has expired.",
  "Устройства локального турнира": "Local tournament devices",
  "Устройства и QR-подключение": "Devices and QR pairing",
  "Подключайте телевизор для просмотра и телефон для управления.":
    "Connect a TV for viewing and a phone for control.",
  "Скрыть устройства": "Hide devices",
  "Загружаем устройства и адреса сети…":
    "Loading devices and network addresses…",
  "Не удалось обновить список подключённых устройств.":
    "Could not refresh the connected device list.",
  "Не удалось загрузить список устройств и LAN-адреса.":
    "Could not load devices and LAN addresses.",
  "Не удалось создать приглашение для устройства.":
    "Could not create a device invitation.",
  "Мобильный пульт уже подключён к этому турниру.":
    "A mobile remote is already connected to this tournament.",
  "Турнир больше не запущен. Обновите состояние и повторите попытку.":
    "The tournament is no longer running. Refresh its state and try again.",
  "Приглашение создано. Оно действительно пять минут.":
    "Invitation created. It is valid for five minutes.",
  "Ссылка скопирована.": "Link copied.",
  "Не удалось скопировать ссылку. Скопируйте её из поля.":
    "Could not copy the link. Copy it from the field instead.",
  "Не удалось отменить приглашения для устройств.":
    "Could not revoke device invitations.",
  "Все ожидающие приглашения отменены.":
    "All pending invitations have been revoked.",
  "Не удалось отозвать доступ устройства.": "Could not revoke device access.",
  "Доступ устройства отозван.": "Device access revoked.",
  "Доступ всех устройств и приглашения отозваны.":
    "Access for all devices and invitations revoked.",
  "Адрес локальной сети для подключения": "Local network address for pairing",
  "Не найдены частные IPv4-адреса. Проверьте подключение компьютера к локальной сети.":
    "No private IPv4 addresses found. Check that this computer is connected to the local network.",
  "Телефон и телевизор должны быть подключены к той же локальной сети. Порт сервера сохраняется автоматически.":
    "The phone and TV must be connected to the same local network. The server port is preserved automatically.",
  "Создать QR для телевизора": "Create TV QR code",
  "Создать QR для мобильного пульта": "Create mobile remote QR code",
  "Новые устройства можно подключить только пока турнир запущен.":
    "New devices can only be paired while the tournament is running.",
  "Подключение мобильного пульта появится после реализации его локального интерфейса. Сейчас доступен просмотр на телевизоре.":
    "Mobile remote pairing will be available when its local interface is implemented. TV viewing is available now.",
  "Активные QR-приглашения": "Active QR invitations",
  "Отменить все приглашения": "Revoke all invitations",
  "Экран просмотра (Viewer)": "Viewer display",
  "Мобильный пульт (Remote)": "Mobile remote",
  "Срок действия": "Expires in",
  "QR-приглашение для устройства": "Device pairing QR code",
  "Ссылка для подключения": "Pairing link",
  "Копировать ссылку": "Copy link",
  "Подключённые устройства": "Connected devices",
  "Отключить все": "Disconnect all",
  "Пока нет подключённых устройств.": "No devices are connected yet.",
  "Последняя активность": "Last activity",
  "Действует до": "Expires",
  Отключить: "Disconnect",
  "Отключить все устройства?": "Disconnect all devices?",
  "Отозвать доступ устройства?": "Revoke device access?",
  "Все подключённые устройства и ожидающие приглашения потеряют доступ к этому турниру.":
    "All connected devices and pending invitations will lose access to this tournament.",
  "Устройство будет отключено от турнира. Его открытая ТВ-страница или пульт потеряют доступ.":
    "This device will be disconnected from the tournament. Its open TV page or remote will lose access.",
  "Отозвать доступ": "Revoke access",
  "Не удалось прочитать состояние турнира. Ожидаем следующий снимок.":
    "Could not read the tournament state. Waiting for the next snapshot.",
  "Изменение принято компьютером организатора.":
    "The change was accepted by the host computer.",
  "Компьютер организатора отклонил изменение.":
    "The host computer rejected the change.",
  "Турнир уже изменился. Состояние обновлено. Проверьте его и повторите действие.":
    "The tournament has changed. Its state has been refreshed. Review it and try again.",
  "Срок действия подключения мобильного пульта истёк или доступ был отозван.":
    "The mobile remote session has expired or access has been revoked.",
  "Ответ сервера не получен. Повторите отправку: будет использован тот же идентификатор команды.":
    "No server response was received. Retry the request; the same command ID will be reused.",
  "Введите целое неотрицательное количество фишек.":
    "Enter a non-negative whole number of chips.",
  "Мобильный пульт отключён от турнира.":
    "The mobile remote has disconnected from the tournament.",
  "Не удалось отключить мобильный пульт.":
    "Could not disconnect the mobile remote.",
  "Команда ожидает подтверждения.": "The command is awaiting confirmation.",
  "При повторе будет использован тот же ID команды.":
    "The same command ID will be reused on retry.",
  "Отправляем…": "Sending…",
  "Повторить отправку": "Retry sending",
  "Ребай будет записан в журнал турнира организатором.":
    "The host computer will record the rebuy in the tournament ledger.",
  "Аддон будет записан в журнал турнира организатором.":
    "The host computer will record the add-on in the tournament ledger.",
  "Игрок будет отмечен как выбывший на компьютере организатора.":
    "The host computer will mark this player as eliminated.",
  "Игрок будет возвращён в турнир компьютером организатора.":
    "The host computer will reinstate this player in the tournament.",
  "Компьютер организатора остаётся источником данных. Управление выполняется локально в сети.":
    "The host computer remains the source of truth. Controls operate locally over the network.",

  "Перенос данных": "Data transfer",
  "Импорт резервной копии браузера": "Import a browser backup",
  "Выберите JSON-файл, созданный в разделе «Данные и резервные копии». Импорт добавляет турниры и шаблоны в SQLite, не заменяя существующие записи.":
    "Select a JSON file created in Data and backups. The import adds tournaments and templates to SQLite without replacing existing records.",
  "Проверяем резервную копию…": "Validating backup…",
  Операции: "Operations",
  "В SQLite будут импортированы только турниры, участники, финансовые записи, история операций и шаблоны турниров.":
    "Only tournaments, participants, financial entries, operation history and tournament templates will be imported into SQLite.",
  "Настройки классического таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не изменяются.":
    "Classic timer settings, H.O.R.S.E. data and saved player lists remain in the original JSON file and are not changed.",
  "Импорт добавляет данные и не удаляет существующие турниры или шаблоны.":
    "The import adds data and does not delete existing tournaments or templates.",
  "Импортировать в SQLite": "Import into SQLite",
  "В этой резервной копии нет турниров или шаблонов для импорта в SQLite.":
    "This backup contains no tournaments or templates to import into SQLite.",
  "Подтвердить импорт резервной копии": "Confirm backup import",
  "Текущая база SQLite не будет заменена. Новые турниры и шаблоны будут добавлены одной транзакцией. Перед импортом сервер создаст дополнительную резервную копию текущей базы.":
    "The current SQLite database will not be replaced. New tournaments and templates will be added in one transaction. The server will create an additional backup of the current database before importing.",
  "Подтвердить импорт": "Confirm import",
  "Будет добавлено: ": "Will be added: ",
  " турниров, ": " tournaments, ",
  " шаблонов, ": " templates, ",
  " участников и ": " participants and ",
  " записей истории.": " history entries.",
  "Эта резервная копия уже была импортирована ранее. Повторных записей не создано.":
    "This backup has already been imported. No duplicate records were created.",
  "Импорт завершён. Добавлено турниров: ":
    "Import complete. Tournaments added: ",
  "шаблонов: ": "templates: ",
  "Резервная копия до импорта: ": "Pre-import backup: ",
  сохранена: "saved",
  "Ожидается JSON-файл резервной копии.": "A JSON backup file is expected.",
  "Размер файла резервной копии превышает 25 МБ.":
    "The backup file exceeds 25 MB.",
  "Файл резервной копии пуст.": "The backup file is empty.",
  "Размер файла указан неверно.": "The file size is invalid.",
  "Не удалось прочитать файл резервной копии.":
    "Could not read the backup file.",
  "Запрос должен поступить с того же адреса локального сервера.":
    "The request must originate from the same local server address.",
  "Неизвестный режим импорта резервной копии.": "Unknown backup import mode.",
  "Сначала проверьте резервную копию. Подтверждение должно совпадать с её контрольной суммой.":
    "Preview the backup first. The confirmation must match its checksum.",
  "В базе уже есть записи с такими ID. Существующие данные не изменены.":
    "The database already contains records with these IDs. Existing data was not changed.",
  "Не удалось создать и проверить резервную копию текущей базы. Импорт не выполнялся.":
    "Could not create and verify a backup of the current database. The import was not performed.",
  "Импорт не завершён. Транзакция SQLite отменена; резервная копия до импорта сохранена.":
    "The import did not complete. The SQLite transaction was rolled back; the pre-import backup was preserved.",
  "Версия хранилища турниров не поддерживается для импорта.":
    "This tournament storage version is not supported for import.",
  "Одна из турнирных сессий имеет повреждённую структуру.":
    "One of the tournament sessions has a damaged structure.",
  "Хранилище турниров в резервной копии повреждено.":
    "The tournament store in the backup is corrupted.",
  "Активный турнир в резервной копии не найден в списке турниров.":
    "The active tournament in the backup is not present in the tournament list.",
  "Часть турниров или шаблонов не прошла проверку. Импорт остановлен, чтобы не потерять данные.":
    "Some tournaments or templates failed validation. Import was stopped to avoid data loss.",
  "Не удалось сопоставить турнир после проверки резервной копии.":
    "Could not match a tournament after validating the backup.",
  "В резервной копии повторяются ID турниров":
    "The backup contains duplicate tournament IDs",
  "В резервной копии повторяются ID шаблонов":
    "The backup contains duplicate template IDs",
  "В резервной копии повторяются ID событий":
    "The backup contains duplicate event IDs",
  "В резервной копии нет турниров или шаблонов для импорта в SQLite.":
    "The backup contains no tournaments or templates to import into SQLite.",

  "Один из шаблонов турнира имеет повреждённую структуру.":
    "One of the tournament templates has a damaged structure.",
  "Резервная копия не содержит сохранённых турниров и шаблонов.":
    "The backup contains no saved tournaments or templates.",
  "Настройки таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не импортируются в SQLite.":
    "Timer settings, H.O.R.S.E. data and saved player lists remain in the original JSON file and are not imported into SQLite.",
};

const backupStorageLabels: Record<string, string> = {
  "poker-timer": "the classic timer",
  "horse-mode": "H.O.R.S.E. mode",
  "raise-up-tournaments": "tournament manager data",
  "raise-up-saved-player-lists-v1": "saved player lists",
};

export function translateText(language: AppLanguage, source: string): string {
  if (language === "ru") return source;
  const exact = english[source];
  if (exact) return exact;

  const backupImportFieldError = source.match(
    /^Поле (.+) имеет неверный формат или превышает допустимый размер\.$/,
  );
  if (backupImportFieldError) {
    const field =
      backupImportFieldError[1] === "sessions"
        ? "sessions"
        : backupImportFieldError[1] === "templates"
          ? "templates"
          : backupImportFieldError[1];
    return `The ${field} field has an invalid format or exceeds the size limit.`;
  }
  const backupImportGameTypeError = source.match(
    /^У турнира (.+) указана неизвестная разновидность игры\.$/,
  );
  if (backupImportGameTypeError)
    return `Tournament “${backupImportGameTypeError[1]}” specifies an unknown game type.`;

  const backupImportCorruptRecord = source.match(
    /^(Журнал удалённых команд турнира|Список участников турнира|Финансовый журнал участника турнира|Запись взноса турнира) (.+) (повреждён|повреждена)\.$/,
  );
  if (backupImportCorruptRecord) {
    const labels: Record<string, string> = {
      "Журнал удалённых команд турнира":
        "The remote command journal for tournament",
      "Список участников турнира": "The participant list for tournament",
      "Финансовый журнал участника турнира":
        "The financial records for a participant in tournament",
      "Запись взноса турнира": "An entry record in tournament",
    };
    return `${labels[backupImportCorruptRecord[1]]} “${backupImportCorruptRecord[2]}” is corrupted.`;
  }

  const backupImportDuplicateScopedIds = source.match(
    /^(Повторяются ID участников турнира|Повторяются ID финансовых записей турнира|Повторяются ID удалённых команд турнира) (.+): (.+)\.$/,
  );
  if (backupImportDuplicateScopedIds) {
    const labels: Record<string, string> = {
      "Повторяются ID участников турнира":
        "Duplicate participant IDs in tournament",
      "Повторяются ID финансовых записей турнира":
        "Duplicate financial entry IDs in tournament",
      "Повторяются ID удалённых команд турнира":
        "Duplicate remote command IDs in tournament",
    };
    return `${labels[backupImportDuplicateScopedIds[1]]} “${backupImportDuplicateScopedIds[2]}”: ${backupImportDuplicateScopedIds[3]}.`;
  }

  const backupImportDuplicateGlobalIds = source.match(
    /^В резервной копии повторяются ID (турниров|шаблонов|событий): (.+)\.$/,
  );
  if (backupImportDuplicateGlobalIds) {
    const labels: Record<string, string> = {
      турниров: "tournament",
      шаблонов: "template",
      событий: "event",
    };
    return `The backup contains duplicate ${labels[backupImportDuplicateGlobalIds[1]]} IDs: ${backupImportDuplicateGlobalIds[2]}.`;
  }

  const backupImportUnsupportedSessionData = source.match(
    /^(Турнир|Журнал команд турнира|Выплаты ICM турнира|Позиция таймера турнира) (.+) (содержит записи неподдерживаемого формата|содержит неподдерживаемые записи|повреждены|выходит за границы структуры)\.$/,
  );
  if (backupImportUnsupportedSessionData) {
    const [, kind, name, issue] = backupImportUnsupportedSessionData;
    if (issue === "повреждены")
      return `ICM settlement for tournament “${name}” is corrupted.`;
    if (issue === "выходит за границы структуры")
      return `Timer position for tournament “${name}” is outside the blind structure.`;
    if (kind === "Журнал команд турнира")
      return `The command log for tournament “${name}” contains unsupported records.`;
    return `Tournament “${name}” contains records in an unsupported format.`;
  }

  const backupImportMissingTemplate = source.match(
    /^Для турнира (.+) не найден сохранённый шаблон\.$/,
  );
  if (backupImportMissingTemplate)
    return `No saved template was found for tournament “${backupImportMissingTemplate[1]}”.`;

  const backupStorageReadError = source.match(
    /^Не удалось прочитать локальные данные: (.+)\.$/,
  );
  if (backupStorageReadError) {
    const storageLabel =
      backupStorageLabels[backupStorageReadError[1]] ??
      backupStorageReadError[1];
    return `Could not read local data for ${storageLabel}.`;
  }
  const backupStorageFormatError = source.match(
    /^Локальные данные имеют неизвестный формат: (.+)\.$/,
  );
  if (backupStorageFormatError) {
    const storageLabel =
      backupStorageLabels[backupStorageFormatError[1]] ??
      backupStorageFormatError[1];
    return `Local data for ${storageLabel} has an unsupported format.`;
  }
  if (source.includes(" · ")) {
    return source
      .split(" · ")
      .map((part) => translateText("en", part))
      .join(" · ");
  }
  const levelMatch = /^Уровень (\d+)$/.exec(source);
  if (levelMatch) return `Level ${levelMatch[1]}`;
  const playerMatch = /^Игрок (\d+)$/.exec(source);
  if (playerMatch) return `Player ${playerMatch[1]}`;
  const placeMatch = /^(\d+) место$/.exec(source);
  if (placeMatch) return `Place ${placeMatch[1]}`;
  const breakMatch = /^Перерыв после уровня (\d+)$/.exec(source);
  if (breakMatch) return `Break after level ${breakMatch[1]}`;
  const nextLevelMatch = /^Следующий уровень (\d+): (.+) \/ (.+)$/.exec(source);
  if (nextLevelMatch) {
    return `Next level ${nextLevelMatch[1]}: ${nextLevelMatch[2]} / ${nextLevelMatch[3]}`;
  }

  const lateRegistrationUndo = source.match(
    /^Удалить позднюю регистрацию игрока «(.+)» и вернуть её взнос из призового фонда\? В истории появится компенсирующая запись, а исходная регистрация останется без изменений\.$/,
  );
  if (lateRegistrationUndo)
    return `Remove late registration for player “${lateRegistrationUndo[1]}” and refund their buy-in from the prize pool? A compensating event will be added to the history; the original registration will remain unchanged.`;
  const purchaseUndo = source.match(
    /^Удалить покупку (ребая|аддона) игрока «(.+)»\? Взнос будет вычтен из призового фонда, а выданные фишки — из текущего стека\. В истории появится компенсирующая запись\.$/,
  );
  if (purchaseUndo)
    return `Remove ${purchaseUndo[1] === "ребая" ? "rebuy" : "add-on"} purchase for player “${purchaseUndo[2]}”? The buy-in will be deducted from the prize pool and the issued chips from the current stack. A compensating event will be added to the history.`;
  const startUndo = source.match(
    /^Вернуть турнир «(.+)» в черновик\? Таймер будет остановлен и сброшен к первой ступени\. Состав, настройки и записи бай-инов сохранятся\. Это доступно, пока не истекло время первого уровня и после запуска не было других операций\. В истории появится компенсирующая запись\.$/,
  );
  if (startUndo)
    return `Return tournament “${startUndo[1]}” to draft? The timer will stop and reset to the first level. The roster, settings, and buy-in records will be preserved. This is available only while the first level is still running and no other operations have occurred since the start. A compensating event will be added to the history.`;
  const renameTournamentUndo = source.match(
    /^Вернуть турниру название «(.+)» вместо «(.+)»\? В истории появится новая компенсирующая запись, а исходная останется без изменений\.$/,
  );
  if (renameTournamentUndo)
    return `Restore the tournament name “${renameTournamentUndo[1]}” instead of “${renameTournamentUndo[2]}”? A new compensating event will be added to the history; the original event will remain unchanged.`;
  const renamePlayerUndo = source.match(
    /^Вернуть игроку «(.+)» прежнее имя «(.+)»\? В истории появится новая компенсирующая запись, а исходная останется без изменений\.$/,
  );
  if (renamePlayerUndo)
    return `Restore the player's previous name “${renamePlayerUndo[2]}” instead of “${renamePlayerUndo[1]}”? A new compensating event will be added to the history; the original event will remain unchanged.`;
  const stackUndo = source.match(
    /^Вернуть стек игрока «(.+)» к предыдущему значению\? В истории появится новая компенсирующая запись, а исходная останется без изменений\.$/,
  );
  if (stackUndo)
    return `Restore the stack for player “${stackUndo[1]}” to its previous value? A new compensating event will be added to the history; the original event will remain unchanged.`;
  const reinstated = source.match(
    /^Снова отметить игрока «(.+)» выбывшим и восстановить места участников, изменённые при его возвращении\? В истории появится компенсирующая запись, исходные события останутся без изменений\.$/,
  );
  if (reinstated)
    return `Mark player “${reinstated[1]}” as eliminated again and restore the places affected by their reinstatement? A compensating event will be added to the history; the original events will remain unchanged.`;
  const eliminated = source.match(
    /^Вернуть игрока «(.+)» в игру\? Это последнее выбытие, после которого места участников не менялись\. В историю добавится компенсирующая запись\.$/,
  );
  if (eliminated)
    return `Return player “${eliminated[1]}” to the game? This is the latest elimination, and no player places have changed since then. A compensating event will be added to the history.`;
  const playerName = source.match(/^Имя игрока (\d+)$/);
  if (playerName) return `Player name ${playerName[1]}`;
  const playerNameInList = source.match(/^Имя игрока в списке (\d+)$/);
  if (playerNameInList) return `Player name in list ${playerNameInList[1]}`;
  const removePlayerFromList = source.match(
    /^Удалить игрока (\d+) из редактируемого списка$/,
  );
  if (removePlayerFromList)
    return `Remove player ${removePlayerFromList[1]} from the editable list`;
  const removePlayer = source.match(/^Удалить игрока (\d+)$/);
  if (removePlayer) return `Remove player ${removePlayer[1]}`;
  const stackLabel = source.match(/^Стек игрока (.+)$/);
  if (stackLabel) return `Stack for player ${stackLabel[1]}`;
  const smallBetLevel = source.match(/^Small Bet, уровень (\d+)$/);
  if (smallBetLevel) return `Small Bet, level ${smallBetLevel[1]}`;
  const removeLevel = source.match(/^Удалить уровень (\d+)$/);
  if (removeLevel) return `Remove level ${removeLevel[1]}`;
  const removeDenomination = source.match(/^Удалить номинал (\d+)$/);
  if (removeDenomination) return `Remove denomination ${removeDenomination[1]}`;
  const removePayout = source.match(/^Удалить призовое место (\d+)$/);
  if (removePayout) return `Remove payout place ${removePayout[1]}`;
  const payoutPrize = source.match(/^Приз за (\d+)-е место$/);
  if (payoutPrize) return `Prize for place ${payoutPrize[1]}`;
  const removeNamedPlayer = source.match(/^Удалить игрока (.+)$/);
  if (removeNamedPlayer) return `Remove player ${removeNamedPlayer[1]}`;
  const restorePlayer = source.match(/^Восстановить игрока (.+)$/);
  if (restorePlayer) return `Restore player ${restorePlayer[1]}`;
  const playerStackAction = source.match(/^(Изменить|Указать) стек (.+)$/);
  if (playerStackAction)
    return `${playerStackAction[1] === "Изменить" ? "Edit" : "Set"} stack for ${playerStackAction[2]}`;
  const chipCountLabel = source.match(
    /^Количество фишек (\d+) у игрока (\d+)$/,
  );
  if (chipCountLabel)
    return `Number of ${chipCountLabel[1]} chips for player ${chipCountLabel[2]}`;
  const removeNamedDenomination = source.match(/^Удалить номинал (\d+)$/);
  if (removeNamedDenomination)
    return `Remove denomination ${removeNamedDenomination[1]}`;
  const payoutPercentageLabel = source.match(/^Процент (\d+) места$/);
  if (payoutPercentageLabel)
    return `Place ${payoutPercentageLabel[1]} percentage`;
  const throughLevel = source.match(/^До уровня (\d+)$/);
  if (throughLevel) return `Through level ${throughLevel[1]}`;
  const addOnBreakLevel = source.match(/^В перерыве после (\d+)$/);
  if (addOnBreakLevel)
    return `During the break after level ${addOnBreakLevel[1]}`;
  const savedPlayerList = source.match(/^Список «(.+)» сохранён\.$/);
  if (savedPlayerList) return `List “${savedPlayerList[1]}” saved.`;
  const updatedPlayerList = source.match(
    /^Список «(.+)» обновлён текущим составом\.$/,
  );
  if (updatedPlayerList)
    return `List “${updatedPlayerList[1]}” updated with the current roster.`;
  const loadedPlayerList = source.match(
    /^Загружен список «(.+)»\. Текущий состав заменён\.$/,
  );
  if (loadedPlayerList)
    return `Loaded list “${loadedPlayerList[1]}”. The current roster has been replaced.`;
  const editedPlayerList = source.match(
    /^Сохранённый список «(.+)» изменён\.$/,
  );
  if (editedPlayerList) return `Saved list “${editedPlayerList[1]}” updated.`;
  const deletedPlayerList = source.match(/^Список «(.+)» удалён\.$/);
  if (deletedPlayerList) return `List “${deletedPlayerList[1]}” deleted.`;
  const currentPlayerList = source.match(
    /^Список «(.+)» уже соответствует текущему составу\.$/,
  );
  if (currentPlayerList)
    return `List “${currentPlayerList[1]}” already matches the current roster.`;
  const stepNavigation = source.match(/^Перейти к этапу «(.+)»$/);
  if (stepNavigation)
    return `Go to step “${translateText("en", stepNavigation[1])}”`;
  const stepperAdjustment = source.match(
    /^(Уменьшить|Увеличить) значение поля (.+)$/,
  );
  if (stepperAdjustment) {
    const action =
      stepperAdjustment[1] === "Уменьшить" ? "Decrease" : "Increase";
    const fieldLabel = translateText("en", stepperAdjustment[2]);
    return `${action} value for field ${fieldLabel}`;
  }
  const loadNamedList = source.match(/^Загрузить «(.+)»$/);
  if (loadNamedList) return `Load “${loadNamedList[1]}”`;
  const editNamedList = source.match(/^Редактировать «(.+)»$/);
  if (editNamedList) return `Edit “${editNamedList[1]}”`;
  const deleteNamedList = source.match(/^Удалить «(.+)»$/);
  if (deleteNamedList) return `Delete “${deleteNamedList[1]}”`;
  const deleteSavedList = source.match(/^Удалить список «(.+)»\?$/);
  if (deleteSavedList) return `Delete saved list “${deleteSavedList[1]}”?`;
  const deleteDraftPlayer = source.match(
    /^Удалить игрока «(.+)» из турнира\?$/,
  );
  if (deleteDraftPlayer)
    return `Remove player “${deleteDraftPlayer[1]}” from the tournament?`;
  const replaceSavedList = source.match(
    /^Заменить сохранённый список «(.+)»\?$/,
  );
  if (replaceSavedList) return `Replace saved list “${replaceSavedList[1]}”?`;
  const overwriteSavedList = source.match(
    /^Перезаписать сохранённый список «(.+)»\?$/,
  );
  if (overwriteSavedList)
    return `Overwrite saved list “${overwriteSavedList[1]}”?`;
  const replaceRoster = source.match(
    /^Заменить текущий состав списком «(.+)»\?$/,
  );
  if (replaceRoster)
    return `Replace the current roster with list “${replaceRoster[1]}”?`;
  const exactIcmLimit = source.match(
    /^Точный расчёт ICM поддерживает не более (\d+) игроков\.$/,
  );
  if (exactIcmLimit)
    return `Exact ICM calculations support up to ${exactIcmLimit[1]} players.`;
  const missingStack = source.match(
    /^Не заполнен текущий стек игрока «(.+)»\. Укажите стеки на экране турнира и повторите импорт\.$/,
  );
  if (missingStack)
    return `The current stack is missing for player “${missingStack[1]}”. Enter the stacks on the tournament screen and import again.`;
  const stackBalance = source.match(
    /^Сумма стеков должна оставаться равной (.+)\. Сейчас: (.+)\.$/,
  );
  if (stackBalance)
    return `The total stack must remain ${stackBalance[1]}. Current: ${stackBalance[2]}.`;
  const importedTournamentSummary = source.match(
    /^Данные турнира «(.+)» загружены автоматически\. Таймер приостановлен\. После расчёта можно сохранить ICM-сделку или вернуться к турниру\.$/,
  );
  if (importedTournamentSummary)
    return `Tournament data for “${importedTournamentSummary[1]}” was imported automatically. The timer is paused. After the calculation, you can save the ICM deal or return to the tournament.`;
  const importedPlayersSummary = source.match(
    /^Загружено: (\d+) игроков\. Данные можно проверить и при необходимости изменить\.$/,
  );
  if (importedPlayersSummary)
    return `Imported: ${importedPlayersSummary[1]} players. You can review and edit the data if needed.`;
  const playersReadySummary = source.match(
    /^(\d+) игроков готовы к импорту\.$/,
  );
  if (playersReadySummary)
    return `${playersReadySummary[1]} players are ready to import.`;

  const addLevelPosition = source.match(/^Добавить уровень (.+)$/);
  if (addLevelPosition)
    return `Add level ${translateText("en", addLevelPosition[1])}`;
  const addBreakPosition = source.match(/^Добавить перерыв (.+)$/);
  if (addBreakPosition)
    return `Add break ${translateText("en", addBreakPosition[1])}`;
  const insertionBeforePosition = source.match(/^перед (.+)$/);
  if (insertionBeforePosition)
    return `before ${translateText("en", insertionBeforePosition[1])}`;
  const insertionAfterPosition = source.match(/^после (.+)$/);
  if (insertionAfterPosition)
    return `after ${translateText("en", insertionAfterPosition[1])}`;
  const breakDurationControl = source.match(/^Длительность, Перерыв (\d+)$/);
  if (breakDurationControl) return `Duration, break ${breakDurationControl[1]}`;
  const rowDurationControl = source.match(/^Длительность, (.+)$/);
  if (rowDurationControl)
    return `Duration, ${translateText("en", rowDurationControl[1])}`;
  const removeBreakControl = source.match(/^Удалить перерыв (\d+)$/);
  if (removeBreakControl) return `Remove break ${removeBreakControl[1]}`;
  const removeRowControl = source.match(/^Удалить строку (.+)$/);
  if (removeRowControl)
    return `Remove row ${translateText("en", removeRowControl[1])}`;
  const bigBlindControl = source.match(/^Большой блайнд, (.+)$/);
  if (bigBlindControl)
    return `Big blind, ${translateText("en", bigBlindControl[1])}`;
  const smallBlindControl = source.match(/^Малый блайнд, (.+)$/);
  if (smallBlindControl)
    return `Small blind, ${translateText("en", smallBlindControl[1])}`;
  const anteControl = source.match(/^Анте, (.+)$/);
  if (anteControl) return `Ante, ${translateText("en", anteControl[1])}`;

  const jsonPositiveField = source.match(
    /^В поле «(.+)» должно быть положительное число\.$/,
  );
  if (jsonPositiveField)
    return `The “${jsonPositiveField[1]}” field must be a positive number.`;
  const jsonIntegerField = source.match(
    /^В поле «(.+)» должно быть целое число от (\d+) до (\d+)\.$/,
  );
  if (jsonIntegerField)
    return `The “${jsonIntegerField[1]}” field must be an integer from ${jsonIntegerField[2]} to ${jsonIntegerField[3]}.`;
  const tooManyStructureBlocks = source.match(
    /^В сетке слишком много блоков\. Максимум — (\d+)\.$/,
  );
  if (tooManyStructureBlocks)
    return `There are too many blocks in the structure. Maximum: ${tooManyStructureBlocks[1]}.`;
  const invalidStructureBlock = source.match(
    /^Блок №(\d+) имеет неверный формат\.$/,
  );
  if (invalidStructureBlock)
    return `Block #${invalidStructureBlock[1]} has an invalid format.`;
  const unnamedBreakBlock = source.match(
    /^В блоке №(\d+) не указано название перерыва\.$/,
  );
  if (unnamedBreakBlock) return `Break #${unnamedBreakBlock[1]} has no name.`;
  const unnamedLevelBlock = source.match(
    /^В блоке №(\d+) не указано название уровня\.$/,
  );
  if (unnamedLevelBlock) return `Level #${unnamedLevelBlock[1]} has no name.`;
  const customBlindMismatch = source.match(
    /^В блоке №(\d+) используется нестандартный ББ, но в файле выключены кастомные значения блайндов\.$/,
  );
  if (customBlindMismatch)
    return `Block #${customBlindMismatch[1]} uses a non-standard BB, but custom blind values are disabled in the file.`;

  const bubble = source.match(/^(\d+) до баббла$/);
  if (bubble) return `${bubble[1]} to bubble`;
  const rebuyLevel = source.match(/^ДО УРОВНЯ (\d+)$/);
  if (rebuyLevel) return `UNTIL LEVEL ${rebuyLevel[1]}`;
  const rebuyAvailable = source.match(/^РЕБАИ ДОСТУПНЫ ДО УРОВНЯ (\d+)$/);
  if (rebuyAvailable)
    return `REBUYS AVAILABLE UNTIL LEVEL ${rebuyAvailable[1]}`;
  const addonBreak = source.match(/^АДДОН В ПЕРЕРЫВЕ ПОСЛЕ УРОВНЯ (\d+)$/);
  if (addonBreak) return `ADD-ON DURING BREAK AFTER LEVEL ${addonBreak[1]}`;
  const rebuyDetails = source.match(
    /^\+(\d+) фишек · (без лимита на игрока|до (\d+) на игрока)$/,
  );
  if (rebuyDetails) {
    const rebuyLimit =
      rebuyDetails[2] === "без лимита на игрока"
        ? "no per-player limit"
        : `up to ${rebuyDetails[3]} per player`;
    return `+${rebuyDetails[1]} chips · ${rebuyLimit}`;
  }
  const addonDetails = source.match(/^\+(\d+) фишек · один раз на игрока$/);
  if (addonDetails) return `+${addonDetails[1]} chips · once per player`;
  const playerRegistered = source.match(/^Игрок «(.+)» зарегистрирован\.$/);
  if (playerRegistered) return `Player “${playerRegistered[1]}” registered.`;
  const horseStackUpdated = source.match(/^Стек игрока «(.+)» обновлён\.$/);
  if (horseStackUpdated) return `Stack for “${horseStackUpdated[1]}” updated.`;
  const horseRebuyRecorded = source.match(/^Ребай игрока «(.+)» записан\.$/);
  if (horseRebuyRecorded)
    return `Rebuy for “${horseRebuyRecorded[1]}” recorded.`;
  const horseAddonRecorded = source.match(/^Аддон игрока «(.+)» записан\.$/);
  if (horseAddonRecorded)
    return `Add-on for “${horseAddonRecorded[1]}” recorded.`;
  const playerAdded = source.match(/^Игрок «(.+)» добавлен\.$/);
  if (playerAdded) return `Player “${playerAdded[1]}” added.`;
  const eliminatedPlayer = source.match(
    /^Выбытие: (.+)\. Остаток стека распределён между активными игроками\.$/,
  );
  if (eliminatedPlayer)
    return `Eliminated: ${eliminatedPlayer[1]}. Remaining chips were distributed among active players.`;
  const reinstatedPlayer = source.match(/^Игрок (.+) возвращён в игру\.$/);
  if (reinstatedPlayer)
    return `Player ${reinstatedPlayer[1]} returned to the game.`;
  const rebuyRecorded = source.match(/^Ребай записан: (.+)\.$/);
  if (rebuyRecorded) return `Rebuy recorded: ${rebuyRecorded[1]}.`;
  const addonRecorded = source.match(/^Аддон записан: (.+)\.$/);
  if (addonRecorded) return `Add-on recorded: ${addonRecorded[1]}.`;
  const stackUpdated = source.match(
    /^Стек игрока «(.+)» обновлён; разница распределена между активными игроками\.$/,
  );
  if (stackUpdated)
    return `Stack for “${stackUpdated[1]}” updated; the difference was distributed among active players.`;
  const stackUnchanged = source.match(/^Стек игрока «(.+)» не изменился\.$/);
  if (stackUnchanged)
    return `Stack for “${stackUnchanged[1]}” has not changed.`;
  const stackSaved = source.match(
    /^Первый известный стек игрока «(.+)» сохранён\.$/,
  );
  if (stackSaved) return `First known stack for “${stackSaved[1]}” saved.`;
  const finishPlace = source.match(/^Выбыл · (\d+) место$/);
  if (finishPlace) return `Eliminated · place ${finishPlace[1]}`;
  const placeLabel = source.match(/^(\d+) место · (\d+)%$/);
  if (placeLabel) return `Place ${placeLabel[1]} · ${placeLabel[2]}%`;
  const uppercaseAnteLabel = source.match(/^АНТЕ: (.+)$/);
  if (uppercaseAnteLabel) return `ANTE: ${uppercaseAnteLabel[1]}`;
  const structureNameLabel = source.match(/^Название структуры «(.+)»$/);
  if (structureNameLabel) return `Structure name “${structureNameLabel[1]}”`;
  const selectStructureConfirmation = source.match(
    /^Выбор структуры «(.+)» заменит текущую сетку и сбросит таймер к первому уровню\. Текущий игровой прогресс будет потерян\.$/,
  );
  if (selectStructureConfirmation)
    return `Selecting structure “${selectStructureConfirmation[1]}” will replace the current schedule and reset the timer to the first level. Current game progress will be lost.`;
  const anteLabel = source.match(/^Анте: (.+)$/);
  if (anteLabel) return `Ante: ${anteLabel[1]}`;
  const durationLabel = source.match(/^Длительность: (.+) мин$/);
  if (durationLabel) return `Duration: ${durationLabel[1]} min`;
  const levelLabel = source.match(/^Уровень (\d+)$/);
  if (levelLabel) return `Level ${levelLabel[1]}`;
  const totalRegistered = source.match(/^(\d+) зарегистрировано$/);
  if (totalRegistered) return `${totalRegistered[1]} registered`;
  const registeredPlaces = source.match(/^(\d+) место$/);
  if (registeredPlaces) return `Place ${registeredPlaces[1]}`;
  const participantStackAction = source.match(/^Стек игрока (.+)$/);
  if (participantStackAction)
    return `Stack for player ${participantStackAction[1]}`;
  const playerEntries = source.match(/^Ребаи: (\d+) · Аддон: (да|нет)$/);
  if (playerEntries)
    return `Rebuys: ${playerEntries[1]} · Add-on: ${playerEntries[2] === "да" ? "yes" : "no"}`;
  const chipsStack = source.match(/^Стек: (.+)$/);
  if (chipsStack) return `Stack: ${chipsStack[1]}`;
  const investedSummary = source.match(
    /^Внесено: (.+) · Ребаи: (.+) · Аддон: (да|нет)$/,
  );
  if (investedSummary)
    return `Invested: ${investedSummary[1]} · Rebuys: ${investedSummary[2]} · Add-on: ${investedSummary[3] === "да" ? "yes" : "no"}`;

  const rebuyToEnd = source.match(/^РЕБАИ ДОСТУПНЫ ДО КОНЦА ТУРНИРА$/);
  if (rebuyToEnd) return "REBUYS AVAILABLE UNTIL THE END OF THE TOURNAMENT";
  const eliminationConfirmation = source.match(
    /^Игрок «(.+)» будет отмечен как выбывший, а его оставшийся стек поровну распределится между остальными активными игроками\. Если это последнее выбытие из двух оставшихся игроков, весь стек перейдёт победителю, а турнир завершится автоматически\. Для операции должны быть известны стеки всех активных игроков\.$/,
  );
  if (eliminationConfirmation)
    return `Player “${eliminationConfirmation[1]}” will be marked as eliminated, and their remaining stack will be distributed evenly among the other active players. If this is the last elimination with only two players left, the entire stack will go to the winner and the tournament will end automatically. The current stacks of all active players must be known.`;
  const reinstateConfirmation = source.match(
    /^Игрок «(.+)» вернётся в игру\. Места уже выбывших участников будут пересчитаны\.$/,
  );
  if (reinstateConfirmation)
    return `Player “${reinstateConfirmation[1]}” will return to the game. The places of already eliminated players will be recalculated.`;
  const rebuyConfirmation = source.match(
    /^Записать ребай игроку «(.+)»\? Взнос будет добавлен в журнал турнира и призовой фонд\.$/,
  );
  if (rebuyConfirmation)
    return `Record a rebuy for player “${rebuyConfirmation[1]}”? The buy-in will be added to the tournament log and prize pool.`;
  const addonConfirmation = source.match(
    /^Записать аддон игроку «(.+)»\? Взнос будет добавлен в журнал турнира и призовой фонд\.$/,
  );
  if (addonConfirmation)
    return `Record an add-on for player “${addonConfirmation[1]}”? The buy-in will be added to the tournament log and prize pool.`;

  const ordinalPlace = source.match(/^(\d+)-е место$/);
  if (ordinalPlace) return `Place ${ordinalPlace[1]}`;
  const exactIcmPlayers = source.match(/^Точный расчёт · до (\d+) игроков$/);
  if (exactIcmPlayers)
    return `Exact calculation · up to ${exactIcmPlayers[1]} players`;

  const participantRemoteConfirmation = source.match(
    /^(.+) будет отмечен как выбывший\. Изменение применится на компьютере организатора\.$/,
  );
  if (participantRemoteConfirmation)
    return `${participantRemoteConfirmation[1]} will be marked as eliminated. The change will be applied on the organiser's computer.`;
  const participantReinstateConfirmation = source.match(
    /^(.+) будет возвращён в турнир\. Места выбывших участников могут измениться\.$/,
  );
  if (participantReinstateConfirmation)
    return `${participantReinstateConfirmation[1]} will be returned to the tournament. The places of eliminated players may change.`;
  const remotePurchaseConfirmation = source.match(
    /^(.+): действие будет передано компьютеру организатора и учтено в турнире\.$/,
  );
  if (remotePurchaseConfirmation)
    return `${remotePurchaseConfirmation[1]}: the action will be sent to the organiser's computer and recorded in the tournament.`;
  const remoteEliminationCommand = source.match(/^Выбытие: (.+)$/);
  if (remoteEliminationCommand)
    return `Elimination: ${remoteEliminationCommand[1]}`;
  const remoteReinstateCommand = source.match(/^Возврат: (.+)$/);
  if (remoteReinstateCommand)
    return `Reinstatement: ${remoteReinstateCommand[1]}`;
  const remoteRebuyCommand = source.match(/^Ребай: (.+)$/);
  if (remoteRebuyCommand) return `Rebuy: ${remoteRebuyCommand[1]}`;
  const remoteAddonCommand = source.match(/^Аддон: (.+)$/);
  if (remoteAddonCommand) return `Add-on: ${remoteAddonCommand[1]}`;
  const remoteStackCommand = source.match(/^Изменение стека: (.+)$/);
  if (remoteStackCommand) return `Stack update: ${remoteStackCommand[1]}`;
  const remoteSessionLost = source.match(
    /^Сессия пульта потеряна\. Подключите его повторно\.$/,
  );
  if (remoteSessionLost) return "The remote session was lost. Reconnect it.";

  const undoAria = source.match(
    /^Отменить (позднюю регистрацию|покупку ребая|покупку аддона|переименование турнира|переименование игрока|изменение стека|возвращение игрока|выбытие игрока) (.+)$/,
  );
  if (undoAria) {
    const actionLabels: Record<string, string> = {
      "позднюю регистрацию": "late registration",
      "покупку ребая": "rebuy purchase",
      "покупку аддона": "add-on purchase",
      "переименование турнира": "tournament rename",
      "переименование игрока": "player rename",
      "изменение стека": "stack change",
      "возвращение игрока": "player reinstatement",
      "выбытие игрока": "player elimination",
    };
    const action = actionLabels[undoAria[1]] ?? undoAria[1];
    return `Undo ${action} for ${undoAria[2] === "игрока" ? "player" : undoAria[2]}`;
  }
  const entriesCount = source.match(/^(\d+) записей$/);
  if (entriesCount) return `${entriesCount[1]} entries`;
  const showMoreCount = source.match(/^Показать ещё (\d+)$/);
  if (showMoreCount) return `Show ${showMoreCount[1]} more`;
  const levelLower = source.match(/^уровень (\d+)$/);
  if (levelLower) return `level ${levelLower[1]}`;
  const rowLower = source.match(/^строка (\d+)$/);
  if (rowLower) return `row ${rowLower[1]}`;
  const decreaseFieldValue = source.match(/^Уменьшить значение поля (.+)$/);
  if (decreaseFieldValue)
    return `Decrease value for ${translateText("en", decreaseFieldValue[1])}`;
  const increaseFieldValue = source.match(/^Увеличить значение поля (.+)$/);
  if (increaseFieldValue)
    return `Increase value for ${translateText("en", increaseFieldValue[1])}`;
  const payoutPercentage = source.match(/^Процент (\d+) места$/);
  if (payoutPercentage) return `Place ${payoutPercentage[1]} percentage`;
  const payoutPlaceRemoval = source.match(/^Удалить призовое место (\\d+)$/);
  if (payoutPlaceRemoval) return `Remove payout place ${payoutPlaceRemoval[1]}`;
  const placeLower = source.match(/^место (\d+)$/);
  if (placeLower) return `place ${placeLower[1]}`;
  const restoredPlace = source.match(/^восстановлено (\d+) место$/);
  if (restoredPlace) return `restored place ${restoredPlace[1]}`;
  const restoredPlaces = source.match(/^восстановлено мест: (\d+)$/);
  if (restoredPlaces) return `places restored: ${restoredPlaces[1]}`;
  const previousPlace = source.match(/^прежнее место (\d+)$/);
  if (previousPlace) return `previous place ${previousPlace[1]}`;
  const anteAmount = source.match(/^анте (.+)$/);
  if (anteAmount) return `ante ${anteAmount[1]}`;
  const amountContribution = source.match(/^взнос (.+)$/);
  if (amountContribution) return `buy-in ${amountContribution[1]}`;
  const refundAmount = source.match(/^возврат взноса (.+)$/);
  if (refundAmount) return `buy-in refund ${refundAmount[1]}`;
  const chipsAmount = source.match(/^([+−-])(.+) фишек$/);
  if (chipsAmount) return `${chipsAmount[1]}${chipsAmount[2]} chips`;
  const durationRemaining = source.match(/^осталось (.+)$/);
  if (durationRemaining) return `remaining ${durationRemaining[1]}`;
  const chipStackChange = source.match(/^(.+): (.+) → (.+) фишек$/);
  if (chipStackChange)
    return (
      chipStackChange[1] +
      ": " +
      chipStackChange[2] +
      " → " +
      chipStackChange[3] +
      " chips"
    );
  const stackDistribution = source.match(/^распределение стеков: (.+)$/);
  if (stackDistribution) return `stack distribution: ${stackDistribution[1]}`;
  const stackRestoration = source.match(/^восстановление стеков: (.+)$/);
  if (stackRestoration) return `stack restoration: ${stackRestoration[1]}`;
  const timerUndoByName = source.match(/^Отменить действие (.+)$/);
  if (timerUndoByName) return `Undo action ${timerUndoByName[1]}`;
  const horseRebuy = source.match(/^Ребай игрока «(.+)» записан\.$/);
  if (horseRebuy) return `Rebuy for player “${horseRebuy[1]}” recorded.`;
  const horseAddon = source.match(/^Аддон игрока «(.+)» записан\.$/);
  if (horseAddon) return `Add-on for player “${horseAddon[1]}” recorded.`;
  const horseElimination = source.match(/^Выбытие игрока «(.+)» записано\.$/);
  if (horseElimination)
    return `Elimination of player “${horseElimination[1]}” recorded.`;
  const horseStackLabel = source.match(/^Small Bet, уровень (\d+)$/);
  if (horseStackLabel) return `Small Bet, level ${horseStackLabel[1]}`;
  const standardHorseLevels = source.match(
    /^Для этого старта доступно уровней в стандартной лестнице: (\d+)\.$/,
  );
  if (standardHorseLevels)
    return `The standard ladder has ${standardHorseLevels[1]} levels available for this starting value.`;
  const horseEliminationConfirmation = source.match(
    /^Игрок «(.+)» будет исключён из активного списка, а его стек распределится между оставшимися участниками\. Операцию можно отменить через историю\.$/,
  );
  if (horseEliminationConfirmation)
    return `Player “${horseEliminationConfirmation[1]}” will be removed from the active list, and their stack will be distributed among the remaining players. This action can be undone in the history.`;
  return source;
}
