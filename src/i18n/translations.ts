export type AppLanguage = "ru" | "en";

const english: Record<string, string> = {
  "После подтверждения турнир будет завершён, а рассчитанные выплаты и использованные стеки появятся в его итогах. Перед завершением можно вручную скорректировать стек каждого игрока: расчёт ICM обновляется автоматически. Общая сумма фишек должна сохраняться. Кнопка восстановления вернёт исходные стеки турнира.":
    "Once confirmed, the tournament will be completed, and the calculated payouts and used stacks will appear in its results. You can adjust each player's stack manually before completion; ICM recalculates automatically. The total number of chips must stay the same. The restore button returns the tournament's original stacks.",
  "Перейти к содержимому": "Skip to content",
  "Язык интерфейса": "Interface language",
  Русский: "Russian",
  Английский: "English",
  Темно: "Dark",
  Светло: "Light",
  "Выбор темы": "Theme",
  "Темно: темная тема": "Dark theme",
  "Светло: светлая тема": "Light theme",
  Онлайн: "Online",
  Офлайн: "Offline",
  "Есть подключение к интернету": "Internet connection available",
  "Нет подключения к интернету": "No internet connection",
  Установить: "Install",
  "Как установить": "How to install",
  "Установить приложение": "Install app",
  "Как установить приложение": "How to install the app",
  "Установить TWOSEVENCALL": "Install TWOSEVENCALL",
  "Как установить TWOSEVENCALL": "How to install TWOSEVENCALL",
  "Установка TWOSEVENCALL": "Install TWOSEVENCALL",
  Понятно: "Got it",
  "Открой сайт в Safari, нажми «Поделиться» и выбери «На экран Домой».":
    "Open the website in Safari, tap Share, then choose Add to Home Screen.",
  "В Chrome открой меню ⋮ и выбери «Установить приложение» или «Добавить на главный экран».":
    "In Chrome, open the ⋮ menu and choose Install app or Add to Home screen.",
  "В Safari нажми «Поделиться» в панели инструментов и выбери «Добавить в Dock».":
    "In Safari, open the Share menu in the toolbar and choose Add to Dock.",
  "В Chrome открой меню ⋮ → «Трансляция, сохранение и отправка» → «Установить страницу как приложение». Также значок установки может появиться справа в адресной строке.":
    "In Chrome, open ⋮ → Cast, save and share → Install page as app. An install icon may also appear on the right side of the address bar.",
  "Открой меню браузера и найди команду «Установить приложение» или «Добавить на главный экран».":
    "Open your browser menu and look for Install app or Add to Home screen.",
  "TWOSEVENCALL — на главную": "TWOSEVENCALL — Home",
  "Коммит сборки": "Build commit",
  "Основной сценарий": "Main workflow",
  "Перейти к созданию": "Create a tournament",
  "Открыть раздел": "Open section",
  "Турнирный менеджер": "Tournament manager",
  "Управление турнирами": "Tournament management",
  "Создавайте турниры, ведите регистрацию и финансы, управляйте блайндами, таймером, участниками и итоговыми отчётами.":
    "Create tournaments, manage registration and finances, control blind levels and timers, track players, and review final reports.",
  "Основное рабочее пространство для подготовки, проведения и завершения турниров.":
    "Your main workspace for setting up, running, and completing tournaments.",
  "Режимы и инструменты": "Game modes and tools",
  "Дополнительные таймеры и расчёты для проведения игры.":
    "Additional timers and calculations for running a game.",
  "Приложение и данные": "App and data",
  "Резервные копии, сведения о работе приложения и обратная связь.":
    "Backups, app information, and feedback.",
  "Открыть менеджер": "Open manager",
  "Мои турниры": "My tournaments",
  "Создавайте турниры, ведите участников и взносы, управляйте блайндами, выплатами и итогами.":
    "Create tournaments, manage players and buy-ins, and track blinds, payouts, and results.",
  "Быстрая игра": "Quick game",
  "Запустите классический таймер блайндов, анте и перерывов.":
    "Run the classic timer for blinds, antes, and breaks.",
  "H.O.R.S.E.": "H.O.R.S.E.",
  "Отдельный режим на пять дисциплин, раздачи и структуру лимитов.":
    "A dedicated five-game mode with hand tracking and fixed-limit structures.",
  Инструменты: "Tools",
  "Калькулятор ICM и расчёт разделения мелких фишек.":
    "ICM calculator and chip colour-up calculations.",
  "О приложении": "About the app",
  "Руководство по турнирному менеджеру, режимам игры, настройкам и данным.":
    "Guides to the tournament manager, game modes, settings, and data.",
  "Данные и резервные копии": "Data and backups",
  "Сохраните настройки и турниры в файл или восстановите их.":
    "Export your settings and tournaments to a file, or restore them.",
  Контакты: "Contact",
  "Репозиторий проекта, вопросы, сообщения об ошибках и предложения.":
    "Project repository, questions, bug reports, and suggestions.",
  "Практические расчёты": "Practical calculations",
  "Связь и обратная связь": "Contact and feedback",
  "Для вопросов, сообщений об ошибках и предложений по развитию TWOSEVENCALL используйте страницы проекта на GitHub.":
    "For questions, bug reports, and suggestions about TWOSEVENCALL, use the project's GitHub pages.",
  "Репозиторий TWOSEVENCALL": "TWOSEVENCALL repository",
  "Исходный код приложения, история изменений и информация о проекте.":
    "Application source code, change history, and project information.",
  "Открыть репозиторий ↗": "Open repository ↗",
  "Вопросы и предложения": "Questions and suggestions",
  "Создайте Issue, чтобы сообщить об ошибке, задать вопрос или предложить улучшение.":
    "Create an issue to report a bug, ask a question, or suggest an improvement.",
  "Перейти к вопросам и предложениям ↗": "Go to questions and suggestions ↗",
  "Инструменты для расчётов во время подготовки и проведения покерного турнира.":
    "Tools for calculations when preparing and running a poker tournament.",
  "Калькулятор ICM": "ICM calculator",
  "Рассчитайте стоимость стеков, распределение призовых и варианты сделки между игроками.":
    "Calculate chip value, prize distribution, and possible deals between players.",
  "Разделение фишек": "Chip colour-up",
  "Рассчитайте обмен мелких номиналов на крупные и определите остатки для chip race.":
    "Calculate exchanges from smaller to larger denominations and determine chip-race remainders.",
  "TWOSEVENCALL · Руководство по приложению": "TWOSEVENCALL · App guide",
  "TWOSEVENCALL — менеджер для подготовки, проведения и анализа покерных турниров. Здесь описаны работа с участниками, блайндами, взносами, таймером, выплатами, историей и отчётами.":
    "TWOSEVENCALL is a tool for preparing, running, and reviewing poker tournaments. This guide covers players, blinds, buy-ins, the timer, payouts, history, and reports.",
  "Установка приложения": "Install the app",
  "Добавьте TWOSEVENCALL на главный экран для быстрого запуска.":
    "Add TWOSEVENCALL to your home screen for quick access.",
  "Разделы руководства": "Guide sections",
  "Начало работы": "Getting started",
  "Пресеты и структуры": "Presets and structures",
  "Инструменты и данные": "Tools and data",
  "Версия и сборка": "Version and build",
  "Менеджер турниров": "Tournament manager",
  "Дополнительные режимы": "Additional modes",
  "Черновики и шаблоны — в чём разница":
    "Drafts and templates — what's the difference?",
  "Открыть «Мои турниры» →": "Open My tournaments →",
  Вернуться: "Go back",
  Назад: "Back",
  Далее: "Next",
  Отмена: "Cancel",
  Сохранить: "Save",
  Удалить: "Delete",
  Изменить: "Edit",
  Переименовать: "Rename",
  Открыть: "Open",
  Продолжить: "Continue",
  Результаты: "Results",
  "Создать турнир": "Create tournament",
  Турниры: "Tournaments",
  Черновик: "Draft",
  Идёт: "Running",
  Завершён: "Completed",
  "На паузе": "Paused",
  Игроки: "Players",
  "Бай-ин": "Buy-in",
  Структура: "Structure",
  Уровней: "levels",
  "Изменён:": "Updated:",
  "Пока нет сохранённых турниров": "No saved tournaments yet",
  "Создайте турнир — настройки будут сохраняться автоматически, и вы сможете вернуться к черновику позже.":
    "Create a tournament. Your settings are saved automatically, and you can return to the draft later.",
  "Создать первый турнир": "Create your first tournament",
  "Руководство по турнирному менеджеру →": "Tournament manager guide →",
  "Шаблоны настроек": "Settings templates",
  "Здесь появятся настройки, которые вы сохраните при создании турнира.":
    "Settings you save while creating a tournament will appear here.",
  Использовать: "Use",
  "Удалить турнир?": "Delete tournament?",
  "Удалить шаблон?": "Delete template?",
  "Переименовать шаблон": "Rename template",
  "Удалить турнир": "Delete tournament",
  "Название шаблона": "Template name",
  "Турнирный режим с уровнями лимитов и сменой дисциплин":
    "Tournament mode with limit levels and rotating games",
  "Кеш-игра · фиксированный лимит и смена дисциплин":
    "Cash game · fixed limits and rotating games",
  "Экран не засыпает": "Keep screen awake",
  "Блокировка засыпания экрана активна": "Screen wake lock is active",
  "Открыть экран H.O.R.S.E. для телевизора": "Open the H.O.R.S.E. TV display",
  "Выйти из ТВ-режима": "Exit TV mode",
  "ТВ-режим": "TV mode",
  "Текущая дисциплина": "Current game",
  "Турнир завершён": "Tournament completed",
  Перерыв: "Break",
  "Фиксированный лимит": "Fixed limit",
  "Уровень ставок": "Limit level",
  "Следующий уровень": "Next level",
  "Следующая дисциплина": "Next game",
  "Начать перерыв": "Start break",
  "Продолжить турнир": "Resume tournament",
  "Все дисциплины текущего уровня завершены.":
    "All games at this level are complete.",
  "Структура завершена": "Structure complete",
  "До конца перерыва": "Break time remaining",
  "Перерыв завершён": "Break finished",
  "Таймер запущен автоматически": "Timer started automatically",
  "Можно продолжить турнир раньше окончания перерыва.":
    "You can resume the tournament before the break ends.",
  "Последовательность дисциплин H.O.R.S.E.": "H.O.R.S.E. game order",
  Круг: "Cycle",
  Пресеты: "Presets",
  Настройки: "Settings",
  "На главную": "Home",
  "Выйти из полноэкранного режима": "Exit full screen",
  "Восстановление данных": "Data recovery",
  "Резервная копия": "Backup",
  Экспорт: "Export",
  Импорт: "Import",
  Подтвердить: "Confirm",
  "Загружаем турниры…": "Loading tournaments…",
  "Черновики, текущие турниры, результаты и сохранённые настройки.":
    "Drafts, active tournaments, results, and saved settings.",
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
  Стандартные: "Standard",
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
  Стандартное: "Standard",
  "Большой блайнд": "Big blind",
  Стоимость: "Cost",
  "Стоимость ребая": "Rebuy cost",
  "Фишки за ребай": "Chips per rebuy",
  "Ребаи доступны до уровня": "Rebuys available through level",
  "Максимум на игрока": "Maximum per player",
  "Без ограничений": "Unlimited",
  "Стоимость аддона": "Add-on cost",
  "Фишки за аддон": "Chips per add-on",
  "Схема выплат": "Payout structure",
  Пользовательская: "Custom",
  "Добавить призовое место": "Add payout place",
  "Вернуть автоматическое распределение": "Restore automatic distribution",
  "Основные параметры": "Main settings",
  Название: "Name",
  "Бай-ин / стартовый стек": "Buy-in / starting stack",
  "Призовой фонд сейчас": "Current prize pool",
  "Структура блайндов": "Blind structure",
  "уровней,": "levels,",
  "перерывов. Первый уровень:": "breaks. First level:",
  Длительность: "Duration",
  Анте: "Ante",
  включено: "On",
  выключено: "Off",
  "Дополнительные покупки": "Re-entries and add-ons",
  Ребаи: "Rebuys",
  "Не разрешены": "Not allowed",
  Аддон: "Add-on",
  "Не разрешён": "Not allowed",
  "Поздняя регистрация": "Late registration",
  Закрыта: "Closed",
  "В перерыве после": "During the break after",
  "Распределение призовых": "Prize distribution",
  "Состав участников": "Player roster",
  "Имя не указано": "Name not provided",
  "Игроки ещё не добавлены.": "No players added yet.",
  "Перед запуском нужно исправить": "Please fix the following before starting",
  "Вернуться к настройкам": "Back to settings",
  "Сохранить как шаблон": "Save as template",
  "Шаблон сохраняет настройки турнира, но не список игроков.":
    "The template saves tournament settings, but not the player list.",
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
  Указать: "Set",
  "Завершить турнир?": "Finish tournament?",
  "Можно вернуться к игре, приостановить турнир и выйти в меню или перейти к расчёту ICM. При переходе к калькулятору данные сохраняются, а таймер останавливается.":
    "You can return to the game, pause the tournament and go to the menu, or open the ICM calculator. When opening the calculator, your data is saved and the timer is stopped.",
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
  Действия: "Actions",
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
  Стек: "Stack",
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
  "Турнир и все связанные с ним результаты будут удалены без возможности восстановления.":
    "The tournament and all related results will be permanently deleted.",
  "Сохранённый шаблон будет удалён. Уже созданные турниры не изменятся.":
    "The saved template will be deleted. Existing tournaments will not be affected.",
  "Укажите новое название сохранённого шаблона.":
    "Enter a new name for the saved template.",
  "Длительность перерыва, мин.": "Break duration, min",
  "Список будет удалён из локального хранилища браузера. Это не повлияет на уже созданные турниры.":
    "The list will be removed from this browser's local storage. Existing tournaments will not be affected.",
  "Участник будет удалён из текущего черновика. До запуска турнира можно восстановить его исходную регистрацию и стартовый бай-ин.":
    "The player will be removed from this draft. Their original registration and starting buy-in can be restored before the tournament starts.",
  "Открыть отдельный режим для телевизора": "Open the separate TV display",
  "Перейти в полноэкранный режим": "Enter full-screen mode",
  "Открыть обычный полноэкранный режим": "Open standard full-screen mode",
  "Возвращает к предыдущей строке структуры, включая перерыв":
    "Go back to the previous structure row, including a break",
  "Переходит к следующему уровню ставок": "Move to the next betting level",
  Уровень: "Level",
  "Структура и сохранённая сетка уровней будут удалены без возможности восстановления.":
    "The structure and saved level schedule will be permanently deleted.",
  "Структура ставок": "Betting structure",
  "Задай параметры построения и проверь получившуюся лестницу Small Bet /\n          Big Bet. Big Bet автоматически равен двум Small Bet.":
    "Set the generation parameters and review the resulting Small Bet / Big Bet ladder. Big Bet is automatically twice Small Bet.",
  "Параметры размера ставок": "Bet sizing parameters",
  "Стандартная лестница": "Standard ladder",
  "Фиксированный шаг": "Fixed increment",
  "Следующие значения берутся из стандартной лестницы\n                    приложения.":
    "The following values are taken from the app's standard ladder.",
  "Сформировать черновик": "Generate draft",
  "Отменить правки": "Discard changes",
  "В черновике нет уровней. Сформируй сетку или добавь уровень\n                  вручную.":
    "There are no levels in the draft. Generate a structure or add a level manually.",
  "+ Добавить уровень": "+ Add level",
  "Применить структуру и начать заново": "Apply structure and start over",
  "Подготавливаем турнирную сетку и список игроков…":
    "Preparing the tournament structure and player list…",
  "Все изменения настроек применяются только к этому черновику.":
    "All setting changes apply only to this draft.",
  "Закрыть регистрацию после уровня": "Close registration after level",
  "Разрешить ребаи": "Allow rebuys",
  "Максимум ребаев на игрока": "Maximum rebuys per player",
  "0 — без ограничения.": "0 — unlimited.",
  "Ребаи до уровня": "Rebuys through level",
  "Разрешить аддон": "Allow add-on",
  "Аддон в перерыве после": "Add-on during the break after",
  "Настройки становятся недоступны после запуска. Для поздней\n            регистрации и ребаев можно выбрать последний доступный уровень;\n            аддон привязан к конкретному перерыву.":
    "These settings are locked once the tournament starts. Choose the last available level for late registration and rebuys; the add-on is tied to a specific break.",
  "Добавить игрока": "Add player",
  "Имя для поздней регистрации": "Name for late registration",
  Ребай: "Rebuy",
  Выбыл: "Eliminated",
  "Вернуть в игру": "Reinstate",
  "Добавьте не менее двух игроков, чтобы запустить турнир.":
    "Add at least two players to start the tournament.",
  "Для запуска требуется минимум два игрока.":
    "At least two players are required to start.",
  "Новый турнир H.O.R.S.E.": "New H.O.R.S.E. tournament",
  "В сводке и истории отображаются последние 20 полностью завершённых\n          турниров, сохранённых в этом браузере.":
    "The summary and history show the 20 most recent fully completed tournaments saved in this browser.",
  "Турниров в истории": "Tournaments in history",
  "Всего раздач": "Total hands",
  "Завершено отрезков": "Completed rounds",
  "Статистика по дисциплинам": "Game statistics",
  раздач: "hands",
  "Текущий незавершённый турнир": "Current unfinished tournament",
  "Последние завершённые турниры": "Recently completed tournaments",
  "Пока нет завершённых турниров. Первый результат появится здесь после\n            прохождения всей структуры.":
    "There are no completed tournaments yet. The first result will appear here after the full structure has been completed.",
  "Подготавливаем турнир…": "Preparing tournament…",
  "Создание турнира": "Create tournament",
  "Черновик сохраняется автоматически": "Draft is saved automatically",
  "Участники турнира": "Tournament players",
  "Каждый добавленный игрок получает один стартовый бай-ин.":
    "Each added player receives one starting buy-in.",
  "+ Добавить игрока": "+ Add player",
  "Список пока пуст. Добавьте участников или продолжите настройку\n                  и вернитесь к регистрации позже.":
    "The list is empty. Add players now, or continue setup and return to registration later.",
  "Можно вернуть исходную регистрацию и стартовый бай-ин, пока\n                    турнир не запущен.":
    "The original registration and starting buy-in can be restored until the tournament starts.",
  "Восстановить игрока": "Restore player",
  "Сохраняются только имена. Список можно загрузить в новый\n                    турнир и изменить.":
    "Only names are saved. You can load the list into a new tournament and edit it.",
  "Сохранить список игроков": "Save player list",
  "Сохранить список": "Save list",
  "Сохранённые списки доступны только для чтения. Их исходные\n                  данные не будут перезаписаны в этой вкладке.":
    "Saved lists are read-only. Their original data will not be overwritten in this tab.",
  "Текущий список": "Current list",
  Загрузить: "Load",
  "Пока нет сохранённых списков игроков.": "No saved player lists yet.",
  "Редактирование списка": "Edit list",
  "+ Добавить игрока в список": "+ Add player to list",
  "Сохранить изменения": "Save changes",
  "Здесь доступны ранее сохранённые пользовательские структуры;\n                  новые можно сохранить в редакторе ниже.":
    "Previously saved custom structures are available here. You can save new ones in the editor below.",
  "Использовать анте": "Use ante",
  "Предварительный просмотр структуры": "Structure preview",
  "Мин.": "Min.",
  "Показаны первые 14 строк. Полная сетка сохранена в турнире.":
    "The first 14 rows are shown. The full structure is saved with the tournament.",
  "Собственная сетка турнира": "Custom tournament structure",
  "Добавляй уровни и перерывы вручную или загружай готовую\n                  структуру JSON.":
    "Add levels and breaks manually, or load a prepared JSON structure.",
  "Аддон в перерыве после уровня": "Add-on during the break after level",
  "Аддон можно будет приобрести только в перерыве сразу после\n                  выбранного уровня. Один аддон на игрока.":
    "The add-on can only be purchased during the break immediately after the selected level. One add-on per player.",
  "Разрешить позднюю регистрацию": "Allow late registration",
  "Регистрация открыта до уровня": "Registration open through level",
  "Поздняя регистрация позволяет добавить нового участника. Это не\n                то же самое, что ребай.":
    "Late registration lets you add a new player. It is not the same as a rebuy.",
  "Текущий призовой фонд": "Current prize pool",
  "Бай-ины участников. Ребаи и аддоны будут добавляться по ходу\n                  турнира.":
    "Player buy-ins. Rebuys and add-ons are added as the tournament progresses.",
  "Призовые места": "Payout places",
  "+ Добавить призовое место": "+ Add payout place",
  "← Назад": "← Back",
  "Турнир не найден или был удалён.":
    "Tournament not found or has been deleted.",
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
  Участники: "Players",
  "Сохранить стек": "Save stack",
  "При уменьшении разница перейдёт остальным\n                                  активным игрокам, при увеличении она будет\n                                  списана с них поровну.":
    "When reduced, the difference is distributed among the other active players. When increased, the extra chips are deducted from them equally.",
  "+ Ребай": "+ Rebuy",
  "+ Аддон": "+ Add-on",
  Вернуть: "Reinstate",
  "Итоги турнира": "Tournament results",
  "Скачать CSV": "Download CSV",
  Победитель: "Winner",
  "Место не определено": "Place not determined",
  Выигрыш: "Winnings",
  "Турнир завершён досрочно. Места оставшихся игроков не\n                определены, поэтому выплаты им не рассчитаны.":
    "The tournament ended early. The remaining players' places are undetermined, so their payouts have not been calculated.",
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
  "Применить настройки и вернуться к таймеру":
    "Apply settings and return to timer",
  "Применение параметров пересоздаст расписание и сбросит таймер к\n          первому блоку.":
    "Applying these settings rebuilds the schedule and resets the timer to the first level.",
  "Перерыв после уровня": "Break after level",
  "Лимит остаётся прежним": "The limit stays the same",
  "Меняется только дисциплина H → O → R → S → E.":
    "Only the game changes: H → O → R → S → E.",
  "После завершения всех дисциплин и кругов":
    "After all games and cycles are complete",
  "Завершено раздач": "Hands completed",
  "Раздача завершена": "Hand completed",
  Сбросить: "Reset",
  "Раздачу отмечает дилер или организатор после её завершения.":
    "The dealer or organiser marks a hand as complete after it has finished.",
  "Кеш-игра": "Cash game",
  Турнир: "Tournament",
  "Для Razz, Stud и Stud Hi-Lo; по умолчанию 50%.":
    "For Razz, Stud, and Stud Hi-Lo; defaults to 50%.",
  "0 — без автоматических перерывов": "0 — no automatic breaks",
  "Длительность перерыва (мин)": "Break duration (min)",
  "Таймер запускается при начале перерыва":
    "The timer starts when the break begins",
  "↩ Выйти из полноэкранного режима": "↩ Exit full screen",
  "Проверяем настройки браузера…": "Checking browser settings…",
  "Браузер предоставил постоянное хранилище для данных сайта.":
    "The browser granted persistent storage for this site.",
  "Браузер поддерживает запрос постоянного хранилища, но пока его не предоставил.":
    "The browser supports persistent storage requests but has not granted one yet.",
  "Браузер не предоставил постоянное хранилище.":
    "The browser did not grant persistent storage.",
  "Этот браузер не поддерживает запрос постоянного хранилища. Регулярно сохраняйте резервные копии.":
    "This browser does not support persistent storage requests. Create backups regularly.",
  "Не удалось проверить разрешение браузера.":
    "Could not check the browser permission.",
  "Произошла неизвестная ошибка.": "An unknown error occurred.",
  "Резервная копия подготовлена и загружается на устройство.":
    "The backup has been prepared and is downloading to your device.",
  "Файл слишком большой. Максимальный размер — 25 МБ.":
    "The file is too large. Maximum size is 25 MB.",
  "Файл проверен. Данные готовы к восстановлению.":
    "File verified. Data is ready to be restored.",
  "Данные приложения": "App data",
  "Настройки и результаты TWOSEVENCALL хранятся в браузере на этом устройстве. Резервная копия помогает перенести данные на другое устройство или восстановить их после очистки браузера.":
    "TWOSEVENCALL settings and results are stored in this browser on this device. A backup lets you transfer data to another device or restore it after clearing your browser.",
  "Экспорт локальных данных": "Export local data",
  "Создать резервную копию": "Create a backup",
  "Один JSON-файл содержит все основные данные приложения:":
    "A single JSON file contains the app's main data:",
  "Настройки и структуры классического таймера":
    "Classic timer settings and structures",
  "Прогресс и история H.O.R.S.E.": "H.O.R.S.E. progress and history",
  "Турниры, результаты и шаблоны": "Tournaments, results, and templates",
  "Файл формируется прямо в браузере и никуда не отправляется.":
    "The file is created directly in your browser and is not sent anywhere.",
  "Скачать резервную копию": "Download backup",
  "Импорт из файла": "Import from file",
  "Восстановить данные": "Restore data",
  "Выберите ранее скачанный файл TWOSEVENCALL. Перед восстановлением приложение проверит его формат и совместимость.":
    "Select a previously downloaded TWOSEVENCALL file. The app will check its format and compatibility before restoring.",
  "Файл резервной копии": "Backup file",
  "JSON, не более 25 МБ": "JSON, up to 25 MB",
  "Файл проверен": "File verified",
  "Готов к импорту": "Ready to import",
  "При восстановлении отсутствующие в копии хранилища будут очищены.":
    "During restore, storage areas missing from the backup will be cleared.",
  "Восстановить из файла": "Restore from file",
  "Хранение данных": "Data storage",
  "Постоянное хранилище браузера": "Persistent browser storage",
  "Браузер может защищать данные сайта от автоматической очистки при нехватке места. TWOSEVENCALL автоматически проверяет поддержку постоянного хранилища. Здесь можно повторить запрос вручную — решение принимает сам браузер.":
    "The browser can protect site data from automatic cleanup when storage is low. TWOSEVENCALL checks for persistent storage support automatically. You can request it manually here; the browser makes the final decision.",
  "Отправляем запрос…": "Sending request…",
  "Постоянное хранилище предоставлено": "Persistent storage granted",
  "Запросить постоянное хранилище": "Request persistent storage",
  "Постоянное хранилище не является гарантией сохранности данных и может быть недоступно в некоторых браузерах. Храните резервные копии отдельно от устройства, на котором проводится турнир.":
    "Persistent storage does not guarantee that data will be preserved and may be unavailable in some browsers. Keep backups separately from the device used to run the tournament.",
  "Восстановить данные из файла": "Restore data from file",
  "Не удалось выполнить расчёт ICM.": "Could not calculate ICM.",
  "Выберите сохранённый турнир.": "Select a saved tournament.",
  "В турнире должно оставаться не менее двух игроков.":
    "At least two players must remain in the tournament.",
  "Не заполнен текущий стек игрока «": "Current stack is missing for player “",
  "». Укажите стеки на экране турнира и повторите импорт.":
    "”. Enter stacks on the tournament screen and import again.",
  "В турнире нет положительного призового фонда.":
    "The tournament has no positive prize pool.",
  "В настройках турнира нет положительных призовых выплат.":
    "The tournament settings contain no positive payouts.",
  "Оставшихся призовых мест больше, чем игроков. Проверьте уже назначенные места.":
    "There are more remaining paid places than players. Check the places already assigned.",
  "Не удалось найти сохранённый турнир. Вернитесь к списку турниров и откройте его снова.":
    "Could not find the saved tournament. Return to the tournament list and open it again.",
  "Этот турнир уже завершён и не может быть рассчитан повторно.":
    "This tournament is already complete and cannot be calculated again.",
  "Сначала поставьте турнир на паузу, затем откройте ICM-калькулятор.":
    "Pause the tournament before opening the ICM calculator.",
  "Не удалось сохранить ICM-сделку. Проверьте стеки и призовые выплаты турнира.":
    "Could not save the ICM deal. Check the stacks and tournament payouts.",
  "Резерв для победителя не может превышать общий призовой фонд.":
    "The winner reserve cannot exceed the total prize pool.",
  "Поставьте таймер на паузу перед завершением турнира по ICM.":
    "Pause the timer before settling the tournament by ICM.",
  "В сделке ICM можно корректировать стеки, но состав и имена игроков должны совпадать с турниром.":
    "In an ICM deal, stacks can be adjusted, but the player roster and names must match the tournament.",
  "Для завершения турнира используйте исходную сетку призовых выплат.":
    "Use the original payout structure to complete the tournament.",
  "Сумма стеков должна оставаться равной":
    "The total stack must remain equal to",
  "Сейчас:": "Current:",
  "Для завершения турнира установите резерв победителю равным нулю.":
    "Set the winner reserve to zero to complete the tournament.",
  "Проверьте стеки и призовые выплаты.": "Check the stacks and payouts.",
  "Данные турнира": "Tournament data",
  "загружены автоматически. Таймер приостановлен. После расчёта можно сохранить ICM-сделку или вернуться к турниру.":
    "were imported automatically. The timer is paused. After the calculation, you can save the ICM deal or return to the tournament.",
  "Рассчитайте денежную долю каждого участника по текущим стекам и распределению призовых мест. Данные можно ввести вручную или загрузить из активного турнира.":
    "Calculate each player's monetary share based on current stacks and the payout structure. Enter the data manually or import it from an active tournament.",
  "Вернуться к турниру": "Return to tournament",
  "Загрузить данные из турнира": "Import tournament data",
  "Будут импортированы оставшиеся игроки, их текущие стеки и рассчитанные выплаты.":
    "The remaining players, their current stacks, and calculated payouts will be imported.",
  "Загружаем сохранённые турниры…": "Loading saved tournaments…",
  "Активных турниров пока нет. Можно заполнить данные вручную.":
    "There are no active tournaments yet. You can enter the data manually.",
  "Загружено:": "Imported:",
  "игроков. Данные можно проверить и при необходимости изменить.":
    "players. You can review and edit the data if needed.",
  "игроков готовы к импорту.": "players are ready to import.",
  "Игроки и стеки": "Players and stacks",
  "игроков · всего фишек:": "players · total chips:",
  "Стек каждого игрока можно изменить вручную. Результаты ICM пересчитываются автоматически; общая сумма фишек должна сохраняться.":
    "Each player's stack can be edited manually. ICM results recalculate automatically; the total number of chips must stay the same.",
  "Восстановить стеки из турнира": "Restore stacks from tournament",
  "Призовые выплаты": "Payouts",
  "Введите сумму за каждое оплачиваемое место.":
    "Enter the amount for each paid place.",
  "+ Добавить место": "+ Add place",
  место: "place",
  "Удалить призовое место": "Remove payout place",
  "Общий призовой фонд": "Total prize pool",
  "Условия сделки": "Deal settings",
  "Можно оставить часть фонда за первое место. Остаток будет распределён между игроками пропорционально их ICM-эквити.":
    "You can reserve part of the prize pool for first place. The remainder will be distributed among players in proportion to their ICM equity.",
  "Резерв победителю": "Winner reserve",
  "Эта сумма не распределяется сейчас и дополнительно достанется победителю. Выплаты по сделке в таблице рассчитаны из оставшейся части фонда.":
    "This amount is not distributed now and will be awarded to the winner in addition. Deal payouts in the table are calculated from the remaining prize pool.",
  "Результаты расчёта": "Calculation results",
  "ICM учитывает вероятности занять каждое оплачиваемое место, а не только долю фишек.":
    "ICM considers the probability of finishing in each paid place, not just the chip share.",
  "Точный расчёт · до": "Exact calculation · up to",
  "Шанс 1-го места": "1st place chance",
  "После сделки": "After deal",
  "Без имени": "Unnamed",
  "ICM — математическая оценка доли призового фонда при равной стоимости фишек. Chip chop делит фонд строго пропорционально стекам и не учитывает структуру выплат.":
    "ICM is a mathematical estimate of each player's share of the prize pool, assuming chips have equal value. Chip chop divides the prize pool strictly in proportion to stacks and ignores the payout structure.",
  "Расчёт справочный; условия сделки согласуют сами участники.":
    "This calculation is for reference; the players agree on the terms of the deal.",
  "Завершение турнира по ICM": "Settle tournament by ICM",
  "После подтверждения турнир будет завершён, а рассчитанные выплаты и использованные стеки появятся в его итогах. Перед завершением можно вручную скорректировать стек каждого игрока: расчёт ICM обновляется автоматически. Общая сумма фишек должна сохраняться.":
    "Once confirmed, the tournament will be completed, and the calculated payouts and used stacks will appear in its results. You can adjust each player's stack manually before completion; ICM recalculates automatically. The total number of chips must stay the same.",
  "Кнопка восстановления вернёт исходные стеки турнира.":
    "The restore button returns the tournament's original stacks.",
  "Завершить турнир и сохранить ICM-выплаты":
    "Complete tournament and save ICM payouts",
  "Убрать мелкие фишки": "Colour up small chips",
  "Рассчитайте обмен всех номиналов ниже выбранного на фишки следующего номинала. Остатки для chip race будут показаны отдельно.":
    "Calculate the exchange of all denominations below the selected one into the next denomination. Chip-race remainders are shown separately.",
  "Номиналы фишек": "Chip denominations",
  "Удаляются все номиналы меньше выбранного. Выбранный и более крупные номиналы остаются в игре.":
    "All denominations below the selected one are removed. The selected denomination and larger ones remain in play.",
  "+ Добавить следующий номинал": "+ Add next denomination",
  "Самый маленький остающийся номинал": "Smallest denomination remaining",
  "Стеки игроков": "Player stacks",
  "Загрузите игроков и их общие стеки из активного турнира, затем вручную укажите количество фишек каждого номинала.":
    "Import players and their total stacks from an active tournament, then enter the number of chips of each denomination manually.",
  "Загрузить из текущего турнира": "Import from current tournament",
  "Нет активного турнира. Игроков можно добавить вручную.":
    "No active tournament. You can add players manually.",
  "Источник:": "Source:",
  "При загрузке список игроков будет заменён; количество фишек по номиналам нужно заполнить вручную.":
    "Importing replaces the player list; chip counts for each denomination must be entered manually.",
  "Стек в турнире": "Tournament stack",
  "Количество фишек": "Chip count",
  "Результат обмена": "Colour-up result",
  "Все мелкие номиналы суммируются отдельно у каждого игрока и обмениваются на максимально возможное число фишек номиналом":
    "For each player, all smaller denominations are totalled and exchanged for the maximum possible number of chips of denomination",
  "Стек до": "Stack before",
  "Стоимость снятых": "Value removed",
  "Выдать фишек": "Issue chips",
  "Остаток для race": "Race remainder",
  "Стек после обмена": "Stack after",
  "Остаток для chip race — стоимость мелких фишек, которую нельзя обменять на целую фишку нового номинала. Проведите chip race по правилам вашего турнира и отдельно зафиксируйте, кому достались дополнительные фишки. Калькулятор не назначает победителя race автоматически.":
    "The chip-race remainder is the value of small chips that cannot be exchanged for a whole chip of the new denomination. Run the chip race according to your tournament rules and record who receives the extra chips. The calculator does not assign a race winner automatically.",
  "Расчёт справочный; перед выдачей фишек сверяйте фактические стеки.":
    "This calculation is for reference; verify the actual stacks before issuing chips.",
  "Инструменты турнира": "Tournament tools",
  "ICM-калькулятор": "ICM calculator",
  "TWOSEVENCALL объединяет два самостоятельных игровых режима. Классический турнирный таймер работает по времени уровней и перерывов. H.O.R.S.E. переключает дисциплины после заданного числа раздач. У режимов отдельные настройки, структуры и сохранённый игровой прогресс.":
    "TWOSEVENCALL combines two independent game modes. The classic tournament timer runs on timed levels and breaks. H.O.R.S.E. rotates games after a set number of hands. Each mode has its own settings, structures, and saved progress.",
  "Создание турнира, регистрация участников, учёт взносов и стеков, выплаты, история операций и итоговый отчёт.":
    "Tournament creation, player registration, buy-in and stack tracking, payouts, operation history, and final reports.",
  "Классический таймер для быстрой игры и H.O.R.S.E. с учётом раздач, сменой дисциплин и структурой Small Bet / Big Bet.":
    "A classic timer for quick games, plus H.O.R.S.E. with hand tracking, rotating games, and Small Bet / Big Bet structures.",
  "Турнирный менеджер предназначен для подготовки, проведения и завершения турниров. Он хранит настройки, участников, взносы, состояние таймера и результаты конкретной сессии. Откройте раздел «Мои турниры», чтобы создать новый турнир или вернуться к уже начатому.":
    "The tournament manager is designed to prepare, run, and complete tournaments. It stores settings, players, buy-ins, timer state, and results for each session. Open My tournaments to create a new tournament or return to an existing one.",
  "Незавершённое создание конкретного турнира. Черновик создаётся автоматически при открытии мастера, а изменения сохраняются по мере ввода. Можно выйти к списку турниров и продолжить настройку позже — отдельная команда сохранения не нужна.":
    "An unfinished tournament setup. A draft is created automatically when the wizard opens, and changes are saved as you enter them. You can return to the tournament list and continue later; no separate save action is needed.",
  "Отдельно сохранённая копия настроек для повторного использования. В шаблон входят бай-ин, стартовый стек, структура блайндов, правила ребаев и аддонов, поздняя регистрация и схема выплат. Список участников, таймер и состояние конкретного турнира в шаблон не входят.":
    "A separately saved copy of settings for reuse. A template includes the buy-in, starting stack, blind structure, rebuy and add-on rules, late registration, and payout structure. The player list, timer, and state of a specific tournament are not included.",
  "Чтобы создать шаблон, нажмите «Сохранить как шаблон» в мастере. Позже на странице «Мои турниры» можно создать новый черновик на основе шаблона. При этом исходный шаблон останется доступен для следующих турниров. Команда «К списку турниров» только закрывает мастер: текущий черновик уже сохранён автоматически.":
    "To create a template, choose Save as template in the wizard. Later, you can create a new draft from it on the My tournaments page. The original template remains available for future tournaments. Back to tournaments only closes the wizard; the current draft has already been saved automatically.",
  "В верхней части мастера расположены номера этапов. Нажмите номер, чтобы перейти к нужному разделу напрямую. Возвращаться через кнопку «Назад» для каждого перехода не требуется; уже введённые данные остаются в черновике.":
    "The wizard displays numbered steps at the top. Select a number to jump directly to that section. You do not need to use Back for each step; entered data remains in the draft.",
  "Игроки и бай-ин.": "Players and buy-in.",
  "Задайте название турнира, размер бай-ина и стартовый стек. Добавьте участников по именам. Каждый зарегистрированный игрок получает один стартовый бай-ин. При необходимости загрузите сохранённый список имён, обновите его или сохраните новый. Удаление участника из черновика, замена текущего состава сохранённым списком, перезапись активного списка и сохранение под уже существующим названием требуют подтверждения.":
    "Set the tournament name, buy-in amount, and starting stack. Add players by name. Each registered player receives one starting buy-in. You can load a saved name list, update it, or save a new one. Removing a player from a draft, replacing the current roster with a saved list, overwriting an active list, and saving under an existing name require confirmation.",
  "Блайнды.": "Blinds.",
  "Выберите стандартный или пользовательский пресет либо соберите сетку вручную. Настройте начальный большой блайнд, длительность уровней, правило роста блайндов, анте и перерывы. Каждую строку можно изменить отдельно; уровни и перерывы можно вставлять в нужное место и удалять. При необходимости импортируйте или экспортируйте структуру в JSON. Если генерация сетки или импорт JSON заменит ручные несохранённые изменения, приложение предварительно попросит подтверждение.":
    "Choose a standard or custom preset, or build the structure manually. Configure the starting big blind, level duration, blind progression, ante, and breaks. Each row can be edited; levels and breaks can be inserted or removed. You can also import or export the structure as JSON. The app asks for confirmation before replacing unsaved manual changes with a generated structure or JSON import.",
  "Ребаи и аддоны.": "Rebuys and add-ons.",
  "Включите или отключите дополнительные покупки, задайте их стоимость и количество фишек, ограничение по уровню и правила доступности. Аддон можно привязать к перерыву после выбранного уровня. Здесь же настраивается поздняя регистрация.":
    "Enable or disable additional purchases, set their cost and chip amount, level limits, and availability rules. An add-on can be tied to the break after a selected level. Late registration is configured here as well.",
  "Выплаты.": "Payouts.",
  "Выберите профиль распределения призового фонда или настройте призовые места вручную. Доли всех мест в сумме должны составлять 100%; рядом отображаются рассчитанные денежные выплаты.":
    "Choose a prize-pool distribution profile or configure paid places manually. The percentages must add up to 100%; calculated payouts are displayed alongside them.",
  "Проверка.": "Review.",
  "Проверьте название, параметры, список участников, структуру блайндов и выплаты. Если всё готово, нажмите «Начать турнир». Если обязательные данные отсутствуют или некорректны, приложение покажет ошибки и не запустит сессию.":
    "Review the name, settings, player list, blind structure, and payouts. When everything is ready, choose Start tournament. If required information is missing or invalid, the app displays errors and will not start the session.",
  "В редакторе структуры доступны стандартная лестница, фиксированный шаг, рост в процентах и множитель. Укажите число игровых уровней и правило округления. Нажмите «Сформировать сетку по выбранному правилу», чтобы применить параметры к таблице: изменение параметров само по себе не перезаписывает уже созданные строки. После генерации можно вручную исправить большой и малый блайнды, анте и длительность, а также добавить отдельные уровни и перерывы.":
    "The structure editor supports a standard ladder, fixed increments, percentage growth, and multipliers. Set the number of play levels and the rounding rule. Choose Generate structure to apply the parameters to the table; changing parameters alone does not overwrite existing rows. After generation, you can edit the small and big blinds, ante, and duration manually, and add individual levels or breaks.",
  "Кнопка «Пересчитать ниже» обновляет большие блайнды следующих игровых уровней по текущему правилу, сохраняя перерывы на своих местах.":
    "Recalculate below updates the big blinds for following play levels using the current rule while keeping breaks in place.",
  "Включите «Разрешить нестандартные значения блайндов», чтобы использовать собственные значения, шаги, проценты или множители.":
    "Enable Allow custom blind values to use your own values, increments, percentages, or multipliers.",
  "«Сохранить как шаблон» сохраняет параметры всего турнира. Если нужно сохранить только сетку для повторного применения в приложении, используйте поле «Сохранить структуру в “Мои структуры”» в редакторе блайндов.":
    "Save as template stores all tournament settings. To save only a blind structure for reuse in the app, use Save structure to My structures in the blind editor.",
  "JSON-файл содержит настройки, правило генерации и таблицу. Если в редакторе есть несохранённые изменения, импорт заменит их только после подтверждения. Для применения изменений к турниру сохраните сетку кнопкой внизу редактора.":
    "The JSON file contains settings, the generation rule, and the table. If the editor contains unsaved changes, importing replaces them only after confirmation. To apply changes to the tournament, save the structure using the button at the bottom of the editor.",
  "После запуска откроется экран с таймером, текущим и следующим уровнем, призовым фондом, статистикой и списком участников. Таймер можно запускать, ставить на паузу и вручную переключать уровни. При переходе между уровнями структура и длительность берутся из сохранённой сетки.":
    "After the tournament starts, the screen shows the timer, current and next levels, prize pool, statistics, and player list. You can start or pause the timer and switch levels manually. Level values and durations come from the saved structure.",
  "Когда остаётся один активный игрок, турнир завершается автоматически: последнему участнику присваивается первое место, а таймер останавливается. Ручное завершение возможно только после того, как определены места всех участников.":
    "When only one active player remains, the tournament ends automatically: the last player is assigned first place and the timer stops. Manual completion is available only after all players' places have been determined.",
  "В истории турнира сохраняются регистрация, покупки, изменения стеков, выбытия и действия таймера. Для некоторых последних операций доступна отмена, если состояние турнира не изменилось после них. Отмена добавляет отдельное компенсирующее событие: исходная запись остаётся в журнале и помечается как отменённая. Ручное завершение и сделку ICM, а также автоматическое завершение после последнего выбытия можно отменить только при наличии полного снимка и пока завершение остаётся последней операцией.":
    "The tournament history records registration, purchases, stack changes, eliminations, and timer actions. Some recent operations can be undone if the tournament state has not changed since then. Undo adds a separate compensating event; the original entry remains in the log and is marked as undone. Manual completion, an ICM deal, and automatic completion after the last elimination can only be undone when a full snapshot is available and completion is still the latest operation.",
  "Для показа текущего турнира на другом устройстве включите удалённую ТВ-трансляцию на странице управления. ТВ-ссылка открывает экран только для просмотра. Отдельная ссылка мобильного пульта позволяет с доверенного телефона управлять таймером, регистрацией, ребаями, аддонами, стеками и выбытием игроков. Не публикуйте эти ссылки открыто: ссылка пульта предоставляет доступ к управлению. Локальный турнир на компьютере организатора продолжает работать без сети. На ТВ-устройстве последний полученный публичный снимок хранится в IndexedDB до 24 часов и может быть показан офлайн с предупреждением «ОФЛАЙН»; он не обновляется без сети и не является текущим состоянием турнира. На мобильном пульте только команда «Пауза» может кратковременно ожидать отправки после восстановления связи — не более 30 секунд и только после подключения пульта. Незавершённая команда и её идентификатор сохраняются в localStorage телефона, поэтому очередь и проверка результата восстанавливаются после перезагрузки страницы; данные доступа в эту запись не входят. Возобновление таймера, смена уровня и все действия с игроками требуют онлайн-подтверждения компьютера организатора. Выбытие, возвращение игрока, ребай и аддон на мобильном пульте также требуют отдельного подтверждения.":
    "To show a tournament on another device, enable remote TV streaming on the control page. The TV link opens a read-only display. A separate mobile remote link lets a trusted phone control the timer, registration, rebuys, add-ons, stacks, and player eliminations. Do not share these links publicly: the remote link grants control access. The organiser's local tournament continues to run without a network connection. On the TV device, the latest public snapshot is stored in IndexedDB for up to 24 hours and can be shown offline with an OFFLINE warning; it is not updated without a network connection and may not reflect the current tournament state. On the mobile remote, only the Pause command may wait briefly to be sent after connectivity returns — for no more than 30 seconds and only after the remote has connected. A pending command and its ID are saved in the phone's localStorage, so the queue and result check are restored after a page reload; access credentials are not included. Resuming the timer, changing levels, and all player actions require online confirmation from the organiser's computer. Eliminations, player reinstatements, rebuys, and add-ons on the mobile remote also require separate confirmation.",
  "Настройки, черновики, участники, таймер, взносы и история турнира сохраняются локально в браузере организатора. Они не синхронизируются между разными браузерами и устройствами как основное хранилище турнира. Для защиты данных регулярно создавайте резервную копию в разделе «Данные и резервные копии».":
    "Tournament settings, drafts, players, timer state, buy-ins, and history are stored locally in the organiser's browser. They are not synchronised between browsers and devices as the tournament's primary storage. To protect your data, create regular backups in Data and backups.",
  "Откройте раздел «Быстрая игра». Над карточкой находятся кнопки «Пресеты» и «Настройки». Карточка показывает текущий уровень, блайнды, анте, оставшееся время и следующий блок расписания. Открытие панелей пресетов и настроек скрывает карточку, но не останавливает отсчёт.":
    "Open Quick game. The Presets and Settings buttons are above the timer card. The card shows the current level, blinds, ante, remaining time, and the next schedule block. Opening the preset or settings panel hides the card but does not stop the countdown.",
  "По окончании блока таймер автоматически переходит к следующей строке расписания и подаёт звуковой сигнал. На последнем блоке расписание завершается. В полноэкранном режиме для выхода можно использовать экранную кнопку или клавишу Escape.":
    "When a block ends, the timer automatically advances to the next schedule row and plays a sound. The schedule ends after the final block. In full-screen mode, use the on-screen button or press Escape to exit.",
  "После изменения параметров используйте кнопку применения настроек. Приложение пересчитает структуру и начнёт её с первого блока на паузе. Если таймер уже запущен или в нём есть прогресс, перед сбросом появится подтверждение. Отмена сохраняет текущее состояние.":
    "After changing settings, choose Apply settings. The app recalculates the structure and starts from the first block in a paused state. If the timer is running or has progressed, confirmation is required before resetting it. Cancelling preserves the current state.",
  "Стандартные пресеты позволяют быстро загрузить готовое расписание. При выборе другого пресета структура перестраивается с начала, а таймер ставится на паузу. Если таймер уже запущен или в нём есть прогресс, перед заменой появится подтверждение.":
    "Standard presets let you load a ready-made schedule quickly. Selecting another preset rebuilds the structure from the beginning and pauses the timer. If the timer is running or has progressed, confirmation is required before replacing it.",
  "Настройте уровни, блайнды, анте и перерывы. При необходимости добавьте, удалите или измените строки.":
    "Configure levels, blinds, ante, and breaks. Add, remove, or edit rows as needed.",
  "В блоке сохранения в «Мои структуры» укажите название и нажмите «Сохранить пресет».":
    "In the Save to My structures section, enter a name and choose Save preset.",
  "Откройте «Пресеты» → «Мои структуры», выберите запись, изучите предварительный просмотр и нажмите «Применить структуру».":
    "Open Presets → My structures, select an entry, review the preview, and choose Apply structure.",
  "Сохранение пресета создаёт копию структуры и параметров, но не меняет текущий таймер. Применение восстанавливает сохранённые уровни и настройки, после чего таймер начинает с первого блока на паузе. Пользовательские записи можно переименовывать и удалять. Название активной структуры отображается в карточке таймера, в том числе в полноэкранном режиме.":
    "Saving a preset creates a copy of the structure and settings without changing the current timer. Applying it restores the saved levels and settings, then starts the timer from the first block in a paused state. Custom entries can be renamed and deleted. The active structure name is shown on the timer card, including in full-screen mode.",
  "Изменяйте длительность уровня, большой блайнд и анте непосредственно в строке.":
    "Edit the level duration, big blind, and ante directly in the row.",
  "Между строками можно вставлять игровые уровни и перерывы; ненужные строки удаляются.":
    "You can insert play levels and breaks between rows, and remove rows you no longer need.",
  "Действие «Пересчитать ниже» обновляет последующие значения блайндов, не затрагивая строки выше.":
    "Recalculate below updates subsequent blind values without changing rows above.",
  "«Сформировать сетку по выбранному правилу» заменяет текущую сетку рассчитанной. Если в ней есть ручные изменения, перед заменой появится подтверждение.":
    "Generate structure replaces the current structure with the calculated one. If it contains manual changes, confirmation is required first.",
  "Кнопка «Сохранить ручную структуру» применяет черновик к таймеру, заменяет текущую сетку и сбрасывает отсчёт к первому блоку на паузе. Это отличается от «Сохранить пресет»: последняя команда только добавляет копию в библиотеку и не переключает активную структуру. Несохранённый черновик редактора при выходе из настроек не применяется.":
    "Save manual structure applies the draft to the timer, replaces the current structure, and resets the countdown to the first block in a paused state. This differs from Save preset, which only adds a copy to the library and does not switch the active structure. An unsaved editor draft is not applied when you leave settings.",
  "В H.O.R.S.E. нет секундного отсчёта игровых уровней: организатор отмечает завершение каждой раздачи кнопкой «Раздача завершена». Дисциплины проходят по кругу H → O → R → S → E: Fixed Limit Hold’em, Fixed Limit Omaha Hi-Lo, Razz, Seven Card Stud и Stud Hi-Lo 8-or-Better.":
    "H.O.R.S.E. does not use a timed countdown for play levels: the organiser marks each completed hand using the Hand completed button. Games rotate in this order: H → O → R → S → E — Fixed Limit Hold'em, Fixed Limit Omaha Hi-Lo, Razz, Seven Card Stud, and Stud Hi-Lo 8-or-Better.",
  "Число раздач в дисциплине определяется количеством игроков на момент её начала.":
    "The number of hands in each game is determined by the number of players when that game begins.",
  "Если изменить число игроков во время дисциплины, новое значение применяется со следующей дисциплины.":
    "If the player count changes during a game, the new value takes effect in the next game.",
  "После заданного числа полных кругов H.O.R.S.E. повышается Small Bet; Big Bet равен двум Small Bet.":
    "After the configured number of complete H.O.R.S.E. cycles, the Small Bet increases. The Big Bet is twice the Small Bet.",
  "После заданного количества уровней может начинаться перерыв. Таймер перерыва запускается автоматически.":
    "A break can start after the configured number of levels. The break timer starts automatically.",
  "В полноэкранном режиме видны текущая и следующая дисциплины, ставки и прогресс раздач.":
    "Full-screen mode shows the current and next games, limits, and hand progress.",
  "В настройках можно выбрать пресет, задать количество игроков, число кругов на уровне, частоту и длительность перерывов, отредактировать последовательность Small Bet и установить процент Bring-in для дисциплин, где он используется. Big Bet рассчитывается автоматически. Применение новой структуры и сброс текущего турнира требуют подтверждения, потому что обнуляют игровой прогресс.":
    "In settings, you can choose a preset, set the player count, cycles per level, break frequency and duration, edit the Small Bet sequence, and set the Bring-in percentage for games that use it. Big Bet is calculated automatically. Applying a new structure or resetting the current tournament requires confirmation because it clears game progress.",
  "Завершённые турниры попадают в историю со сводкой и статистикой дисциплин. Прогресс, история и настройки H.O.R.S.E. сохраняются отдельно от классического таймера в текущем браузере.":
    "Completed tournaments are added to the history with a summary and game statistics. H.O.R.S.E. progress, history, and settings are stored separately from the classic timer in the current browser.",
  "Сохранение и восстановление данных приложения.":
    "Back up and restore app data.",
  "Здесь указаны данные именно той сборки приложения, которая сейчас открыта. Номер коммита ведёт к исходному коду этой версии.":
    "This information describes the exact app build currently open. The commit ID links to the source code for this version.",
  "Настройки, пресеты и история хранятся локально в браузере и не синхронизируются между устройствами. Эта справка посвящена функциям турнирного менеджера; покерный справочник и правила дисциплин в TWOSEVENCALL не дублируются.":
    "Settings, presets, and history are stored locally in the browser and are not synchronised between devices. This guide covers tournament manager features; the poker reference and game rules are not duplicated in TWOSEVENCALL.",
  "Загрузка данных из турнира": "Import tournament data",
  Выбрать: "Select",
  "Открыть турнир": "Open tournament",
  "Нет данных": "No data",
  "Восстановить резервную копию?": "Restore backup?",
  "Восстановить резервную копию из файла": "Restore backup from file",
  "Текущие турниры, настройки, прогресс H.O.R.S.E. и списки игроков будут заменены содержимым резервной копии.":
    "Current tournaments, settings, H.O.R.S.E. progress, and player lists will be replaced by the contents of the backup.",
  "Список пока пуст. Добавьте участников или продолжите настройку и вернитесь к регистрации позже.":
    "The list is empty. Add players now, or continue setup and return to registration later.",
  "Можно вернуть исходную регистрацию и стартовый бай-ин, пока турнир не запущен.":
    "The original registration and starting buy-in can be restored until the tournament starts.",
  "Сохраняются только имена. Список можно загрузить в новый турнир и изменить.":
    "Only names are saved. You can load the list into a new tournament and edit it.",
  "Сохранённые списки доступны только для чтения. Их исходные данные не будут перезаписаны в этой вкладке.":
    "Saved lists are read-only. Their original data will not be overwritten in this tab.",
  "Здесь доступны ранее сохранённые пользовательские структуры; новые можно сохранить в редакторе ниже.":
    "Previously saved custom structures are available here. You can save new ones in the editor below.",
  "Добавляй уровни и перерывы вручную или загружай готовую структуру JSON.":
    "Add levels and breaks manually, or load a prepared JSON structure.",
  "Аддон можно будет приобрести только в перерыве сразу после выбранного уровня. Один аддон на игрока.":
    "The add-on can only be purchased during the break immediately after the selected level. One add-on per player.",
  "Поздняя регистрация позволяет добавить нового участника. Это не то же самое, что ребай.":
    "Late registration lets you add a new player. It is not the same as a rebuy.",
  "Бай-ины участников. Ребаи и аддоны будут добавляться по ходу турнира.":
    "Player buy-ins. Rebuys and add-ons are added as the tournament progresses.",
  "Загружаем турнир…": "Loading tournament…",
  "При уменьшении разница перейдёт остальным активным игрокам, при увеличении она будет списана с них поровну.":
    "When reduced, the difference is distributed among the other active players. When increased, the extra chips are deducted from them equally.",
  "Турнир завершён досрочно. Места оставшихся игроков не определены, поэтому выплаты им не рассчитаны.":
    "The tournament ended early. The remaining players' places are undetermined, so their payouts have not been calculated.",
  "← К таймеру": "← Back to timer",
  "Выбери пресет, чтобы посмотреть его параметры и полную структуру уровней.":
    "Select a preset to view its settings and full level structure.",
  "Уже применён": "Already applied",
  "Стартовые блайнды": "Starting blinds",
  "Время уровня": "Level duration",
  "Игровые уровни": "Play levels",
  "Общее время": "Total time",
  Перерывы: "Breaks",
  Предупреждение: "Warning",
  "Полная структура блайндов": "Full blind structure",
  Время: "Time",
  "В редакторе настроек можно сохранить любую настроенную сетку под своим названием. Сохранение добавляет её в библиотеку, но не меняет текущий таймер. Выберите структуру здесь, чтобы просмотреть её и применить: восстановятся все уровни, блайнды, анте и перерывы, а таймер начнётся с первого блока на паузе.":
    "In the settings editor, you can save any configured structure under its own name. Saving adds it to the library without changing the current timer. Select a structure here to preview and apply it: all levels, blinds, antes, and breaks will be restored, and the timer will start from the first block in a paused state.",
  "Активное название отображается в таймере. Изменения редактора вступают в силу только после сохранения ручной структуры; чтобы сохранить отдельную версию, добавьте её в библиотеку под новым названием.":
    "The active name is displayed on the timer. Editor changes take effect only after you save the manual structure. To save a separate version, add it to the library under a new name.",
  "Пока нет сохранённых структур": "No saved structures yet",
  "Создай структуру в редакторе настроек и сохрани её под своим названием. Она появится здесь.":
    "Create a structure in the settings editor and save it under a name. It will appear here.",
  "Предварительный просмотр сохранённой структуры.":
    "Preview of the saved structure.",
  "Применение параметров пересоздаст расписание и сбросит таймер к первому блоку.":
    "Applying these settings rebuilds the schedule and resets the timer to the first block.",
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
  Управление: "Controls",
  "Старт / Пауза": "Start / Pause",
  "Полноэкранный режим": "Full-screen mode",
  Пробел: "Space",
  "Основные настройки": "Main settings",
  "Стартовый ББ": "Starting BB",
  и: "and",
  "время уровня": "level duration",
  "Пресеты и пользовательские структуры": "Presets and custom structures",
  "Библиотека «Мои структуры»": "My structures library",
  "Откройте «Настройки» и перейдите к редактору структуры.":
    "Open Settings and go to the structure editor.",
  "Ручное редактирование": "Manual editing",
  "Настройки, сброс и история": "Settings, reset, and history",
  "Контакты и обратная связь": "Contact and feedback",
  "Создана:": "Created:",
  Восстановить: "Restore",
  "Активный турнир": "Active tournament",
  "Нет активных турниров": "No active tournaments",
  "Текущий стек": "Current stack",
  Игрок: "Player",
  Всего: "Total",
  "Восстановить резервную копию": "Restore backup",
  "Отменить позднюю регистрацию?": "Undo late registration?",
  "Отменить покупку ребая?": "Undo rebuy purchase?",
  "Отменить покупку аддона?": "Undo add-on purchase?",
  "Отменить запуск турнира?": "Undo tournament start?",
  "Отменить автоматическое завершение турнира?":
    "Undo automatic tournament completion?",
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
  "Поздняя регистрация отменена. Игрок и его взнос удалены, обе записи сохранены в истории.":
    "Late registration undone. The player and their buy-in were removed; both events remain in the history.",
  "Покупка ребая отменена. Взнос и выданные фишки удалены, обе записи сохранены в истории.":
    "Rebuy purchase undone. The buy-in and issued chips were removed; both events remain in the history.",
  "Покупка аддона отменена. Взнос и выданные фишки удалены, обе записи сохранены в истории.":
    "Add-on purchase undone. The buy-in and issued chips were removed; both events remain in the history.",
  "Переименование турнира отменено. Обе записи сохранены в истории.":
    "Tournament rename undone. Both events remain in the history.",
  "Переименование игрока отменено. Обе записи сохранены в истории.":
    "Player rename undone. Both events remain in the history.",
  "Изменение стека отменено. Обе записи сохранены в истории.":
    "Stack change undone. Both events remain in the history.",
  "Возвращение игрока отменено. Места восстановлены, обе записи сохранены в истории.":
    "Player reinstatement undone. Places were restored; both events remain in the history.",
  "Выбытие отменено. Игрок возвращён в игру, обе записи сохранены в истории.":
    "Elimination undone. The player has returned to the game; both events remain in the history.",
  "Пауза отменена. Таймер возобновлён, обе записи сохранены в истории.":
    "Pause undone. The timer has resumed; both events remain in the history.",
  "Возобновление отменено. Таймер остановлен с актуальным остатком, обе записи сохранены в истории.":
    "Resume undone. The timer has stopped with the current remaining time; both events remain in the history.",
  "Переход уровня отменён. Обе записи сохранены в истории.":
    "Level change undone. Both events remain in the history.",
  "Корректировка времени отменена. Обе записи сохранены в истории.":
    "Time adjustment undone. Both events remain in the history.",
  "Запуск турнира отменён. Турнир возвращён в черновик.":
    "Tournament start undone. The tournament has returned to draft.",
  "Автоматическое завершение отменено. Последнее выбытие, места и стеки восстановлены, обе исходные записи сохранены в истории.":
    "Automatic completion undone. The last elimination, places, and stacks were restored; both original events remain in the history.",
  "Завершение отменено. Турнир снова активен, а исходная запись сохранена в истории.":
    "Completion undone. The tournament is active again, and the original event remains in the history.",
  "Это действие уже нельзя отменить в текущем состоянии турнира.":
    "This action can no longer be undone in the tournament's current state.",
  "Отменить сделку по ICM? Турнир снова станет активным. Состав участников, стеки и таймер будут восстановлены по снимку до сделки, а исходная запись останется в истории с отдельной компенсирующей записью.":
    "Undo the ICM deal? The tournament will become active again. The roster, stacks, and timer will be restored from the snapshot taken before the deal, and the original event will remain in the history with a separate compensating event.",
  "Отменить последнее выбытие и автоматическое завершение турнира? Выбывший игрок вернётся в игру, восстановятся стеки и места всех участников, а таймер вернётся к состоянию до выбытия. Исходные записи останутся в истории с отдельными компенсирующими событиями.":
    "Undo the last elimination and automatic tournament completion? The eliminated player will return to the game, all players' stacks and places will be restored, and the timer will return to its state before the elimination. The original events will remain in the history with separate compensating events.",
  "Вернуть турнир в состояние до ручного завершения? Таймер и состав будут восстановлены, исходная запись останется в истории, а в журнал добавится компенсирующая запись.":
    "Return the tournament to its state before manual completion? The timer and roster will be restored, the original event will remain in the history, and a compensating event will be added to the log.",
  "Возобновить таймер на том же уровне с тем же оставшимся временем? В журнал добавится компенсирующая запись.":
    "Resume the timer at the same level with the same remaining time? A compensating event will be added to the log.",
  "Приостановить таймер сейчас с актуальным остатком. Время, прошедшее после возобновления, не будет возвращено.":
    "Pause the timer now with the current remaining time. Time elapsed after resuming will not be restored.",
  "Вернуть таймер к предыдущему уровню и прежнему оставшемуся времени? Это возможно, только пока таймер на паузе и после изменения не было других операций таймера. В историю добавится компенсирующая запись.":
    "Return the timer to the previous level and its previous remaining time? This is possible only while the timer is paused and no other timer operations have occurred since the change. A compensating event will be added to the history.",
  "Вернуть оставшееся время к прежнему значению? Таймер должен оставаться на паузе, а после корректировки не должно быть других операций таймера.":
    "Restore the previous remaining time? The timer must stay paused, and no other timer operations may have occurred since the adjustment.",
  "Удалить позднюю регистрацию игрока": "Remove late registration for player",
  "Удалить покупку ребая игрока": "Remove rebuy purchase for player",
  "Удалить покупку аддона игрока": "Remove add-on purchase for player",
  "Призовые места не заданы": "Payout places are not set",
  Баббл: "Bubble",
  "В призах": "In the money",
  "ДО КОНЦА ТУРНИРА": "UNTIL THE END OF THE TOURNAMENT",
  "РЕБАИ НЕ ПРЕДУСМОТРЕНЫ": "REBUYS NOT AVAILABLE",
  "РЕБАЕВ НЕТ": "NO REBUYS",
  "РЕБАИ НЕДОСТУПНЫ · ТУРНИР ЗАВЕРШЁН":
    "REBUYS UNAVAILABLE · TOURNAMENT COMPLETED",
  "АДДОН НЕ ПРЕДУСМОТРЕН": "ADD-ON NOT AVAILABLE",
  "АДДОН ДОСТУПЕН": "ADD-ON AVAILABLE",
  "АДДОН УЖЕ НЕДОСТУПЕН": "ADD-ON NO LONGER AVAILABLE",
  "АДДОН НЕДОСТУПЕН": "ADD-ON UNAVAILABLE",
  "Дополнительные фишки не предусмотрены": "No additional chips",
  "без лимита на игрока": "no per-player limit",
  "один раз на игрока": "once per player",
  "Поздняя регистрация уже закрыта.": "Late registration is already closed.",
  "Состояние турнира изменилось. Обновите страницу и повторите действие.":
    "The tournament state has changed. Refresh the page and try again.",
  "Игрок уже не находится в игре.": "The player is no longer in the game.",
  "Выбытие не выполнено. Укажите текущие стеки всех активных игроков, чтобы можно было распределить фишки.":
    "Elimination failed. Enter current stacks for all active players so chips can be distributed.",
  "Игрок уже находится в игре.": "The player is already in the game.",
  "Ребай недоступен.": "Rebuy is unavailable.",
  "Аддон недоступен.": "Add-on is unavailable.",
  "Турнир идёт": "Tournament running",
  Организатор: "Organiser",
  "ТУРНИР ЗАВЕРШЁН": "TOURNAMENT COMPLETED",
  "СЕЙЧАС ПЕРЕРЫВ": "ON BREAK",
  "СТРУКТУРА ЗАВЕРШЕНА": "STRUCTURE COMPLETED",
  ОТДЫХ: "BREAK",
  "Без анте": "No ante",
  ПЕРЕРЫВ: "BREAK",
  "Финальный раунд": "Final round",
  Старт: "Start",
  Пауза: "Pause",
  фишек: "chips",
  "Выплата по ICM": "ICM payout",
  "Победитель · 1 место": "Winner · 1st place",
  "В игре": "In play",
  да: "yes",
  нет: "no",
  "Стек:": "Stack:",
  "не указан": "not set",
  "Укажите целое неотрицательное количество фишек.":
    "Enter a whole, non-negative number of chips.",
  "Не удалось обновить стек. Проверьте, что стеки остальных активных игроков известны и при увеличении у них достаточно фишек.":
    "Could not update the stack. Make sure other active players' stacks are known and that they have enough chips when increasing the stack.",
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
  Зарегистрировано: "Registered",
  игроков: "players",
  "всего фишек:": "total chips:",
  "Всего фишек:": "Total chips:",
  зарегистрировано: "registered",
  "Игрок 1": "Player 1",
  "Игрок 2": "Player 2",
  "— отчёт турнира": " — tournament report",
  "Загружаем отчёт турнира…": "Loading tournament report…",
  "Отчёт турнира недоступен": "Tournament report unavailable",
  "Не удалось найти сохранённую сессию в локальном хранилище этого браузера.":
    "Could not find the saved session in this browser's local storage.",
  "К турниру": "Back to tournament",
  "Для PDF откроется окно печати браузера. Выберите «Сохранить как PDF».":
    "The browser print dialog will open. Choose Save as PDF.",
  "Сохранить в PDF / печать": "Save as PDF / Print",
  "TWOSEVENCALL · турнирный менеджер": "TWOSEVENCALL · Tournament manager",
  Создан: "Created",
  Запущен: "Started",
  "ID турнира": "Tournament ID",
  "Сводка турнира": "Tournament summary",
  Участников: "Participants",
  "Осталось в игре": "Remaining in play",
  Выбыло: "Eliminated",
  "Записей в истории": "History entries",
  Продолжительность: "Duration",
  "Завершён на уровне": "Completed at level",
  "Всего внесено": "Total invested",
  "Фишек выдано": "Chips issued",
  "Сумма текущих стеков": "Total current stacks",
  "Есть неизвестные стеки": "Some stacks are unknown",
  "Внимание: сумма записанных стеков отличается от количества фишек по журналу взносов. Это может быть следствием неполных данных старой сессии; отчёт показывает сохранённые значения без исправления истории.":
    "Warning: the recorded stack total differs from the chip count in the buy-in ledger. This may be due to incomplete data from an older session; the report displays saved values without modifying the history.",
  "Участники и результаты": "Players and results",
  Место: "Place",
  Статус: "Status",
  "Бай-ины": "Buy-ins",
  Аддоны: "Add-ons",
  Внесено: "Invested",
  Итог: "Net result",
  "Сделка ICM": "ICM deal",
  "Не указан": "Not specified",
  "Финансовый журнал": "Financial ledger",
  "Каждая запись бай-ина, ребая и аддона приведена отдельно. Суммы берутся из неизменяемого журнала взносов.":
    "Each buy-in, rebuy, and add-on entry is listed separately. Amounts come from the immutable buy-in ledger.",
  "Финансовых записей нет.": "No financial entries.",
  "Дата и время": "Date and time",
  Операция: "Operation",
  Сумма: "Amount",
  Фишки: "Chips",
  Итого: "Total",
  "Структура турнира": "Tournament structure",
  Этап: "Stage",
  "Сетка выплат": "Payout structure",
  Доля: "Share",
  "Сделка по ICM": "ICM deal",
  Сохранена: "Saved",
  распределено: "distributed",
  "Стек для расчёта": "Stack used for calculation",
  Выплата: "Payout",
  "В старой записи не сохранён": "Not saved in the legacy record",
  "История операций": "Operation history",
  "Полная хронология без ограничения количества записей":
    "Complete chronology with no entry limit",
  событий: "events",
  "Сначала ранние события": "Earliest events first",
  "Записей в истории нет.": "No history entries.",
  "Кто:": "Actor:",
  "Устройство:": "Device:",
  "Не записано": "Not recorded",
  Приложение: "App",
  "Мобильный пульт": "Mobile remote",
  Система: "System",
  "Мобильный пульт · старая запись": "Mobile remote · legacy entry",
  "Приложение · старая запись": "App · legacy entry",
  "Источник не записан": "Source not recorded",
  "Оператор пульта · имя не записано": "Remote operator · name not recorded",
  "Не записано · старая запись": "Not recorded · legacy entry",
  "Не записан": "Not recorded",
  "Блайнды не записаны": "Blinds not recorded",
  анте: "ante",
  "Не начат": "Not started",
  "Не достигнут": "Not reached",
  Пройден: "Passed",
  Сыгран: "Played",
  "Завершение турнира": "Tournament completion",
  "Текущий перерыв": "Current break",
  Текущий: "Current",
  Проводится: "Running",
  "мин.": "min",
  " д": "d",
  " ч": "h",
  "неизвестной даты": "an unknown date",
  "Отменено компенсирующей записью от": "Undone by a compensating event on",
  "Компенсирующая запись · отменяет событие":
    "Compensating event · reverses event",
  "Передаём команду компьютеру организатора.":
    "Sending the command to the organiser's computer.",
  "Сессия управления потеряна.": "The control session was lost.",
  "Нет доступа к пульту.": "Remote control access denied.",
  "Трансляция больше недоступна.": "The stream is no longer available.",
  "Оператор пульта": "Remote operator",
  "Текущий турнир": "Current tournament",
  "Игроки в игре": "Players in play",
  Таймер: "Timer",
  "Уровень блайндов": "Blind level",
  "Выберите игрока": "Select a player",
  "В турнире пока нет участников.": "There are no tournament participants yet.",
  Добавить: "Add",
  "Отменить локальную паузу": "Cancel local pause",
  "Освободить пульт": "Release remote control",
  "Передать управление другому устройству без ожидания окончания аренды.":
    "Transfer control to another device without waiting for the lease to expire.",
  "Компьютер организатора остаётся источником данных. Если телефон отключится без освобождения пульта, аренда завершится автоматически.":
    "The organiser's computer remains the source of truth. If the phone disconnects without releasing remote control, the lease will expire automatically.",
  "Отметить выбытие?": "Mark as eliminated?",
  "TWOSEVENCALL · ТВ-ЭКРАН": "TWOSEVENCALL · TV DISPLAY",
  "Подключаем трансляцию": "Connecting to stream",
  "Проверяем доступ и получаем актуальное состояние турнира.":
    "Checking access and retrieving the latest tournament state.",
  "Нет соединения с сервером трансляции.":
    "No connection to the streaming server.",
  "Не удалось подключиться": "Unable to connect",
  "Трансляция остановлена": "Stream stopped",
  "Ссылка недействительна или доступ отозван. Попросите организатора показать новый QR-код.":
    "The link is invalid or access has been revoked. Ask the organiser to show a new QR code.",
  "Организатор остановил трансляцию или срок её действия истёк. Попросите организатора включить её заново.":
    "The organiser stopped the stream or it has expired. Ask the organiser to start it again.",
  "Последний сигнал:": "Last heartbeat:",
  Выбыли: "Eliminated",
  "Последнее обновление": "Last update",
  Состояние: "Status",
  "Сохранённая копия": "Saved snapshot",
  "Таймер запущен": "Timer running",
  "Обновление данных автоматически": "Data updates automatically",
  "Ручная настройка структуры": "Manual structure setup",
  "Настраивай правило роста, количество уровней, длительность, анте и перерывы. Любой пересчёт выполняется только по твоей команде.":
    "Configure blind progression, the number and duration of levels, ante, and breaks. Recalculation happens only when you request it.",
  "Правило роста ББ": "Big blind progression rule",
  "Рост в процентах": "Percentage growth",
  "Игровых уровней": "Play levels",
  "Округлять до": "Round to",
  "Сформировать сетку по выбранному правилу":
    "Generate structure using selected rule",
  "Сетка пересоздаётся только по нажатию кнопки. Ручные изменения не пересчитываются автоматически.":
    "The structure is regenerated only when you press the button. Manual changes are not recalculated automatically.",
  "Мин:": "Min:",
  "ББ:": "BB:",
  "МБ:": "SB:",
  "Перенос структуры": "Transfer structure",
  "Импорт заменит черновик сетки и параметры редактора. Для применения нажми «Сохранить сетку для турнира».":
    "Importing replaces the structure draft and editor settings. To apply it, choose Save structure for tournament.",
  "Сохранить структуру в «Мои структуры»": "Save structure to My structures",
  "Сохранить пресет": "Save preset",
  "Сохраняется копия всей структуры вместе с параметрами турнира. Текущий таймер не изменяется.":
    "A copy of the full structure and tournament settings will be saved. The current timer will not change.",
  "Операций пока нет.": "No operations yet.",
  Отменено: "Undone",
  "Резервная копия также сохранена в браузере.":
    "A recovery copy has also been saved in the browser.",
  Оператор: "Operator",
  МБ: "SB",
  ББ: "BB",
  мин: "min",
  "Ссылка на пульт имеет неверный формат.":
    "The remote control link has an invalid format.",
  "Не удалось подтвердить доступ к снимку турнира.":
    "Could not verify access to the tournament snapshot.",
  "Не удалось обновить состояние турнира.":
    "Could not refresh the tournament state.",
  "Сервер вернул неполные данные турнира.":
    "The server returned incomplete tournament data.",
  "Не удалось подтвердить связь с сервером.":
    "Could not verify the connection to the server.",
  "Сессия пульта потеряна. Подключите его повторно.":
    "The remote session was lost. Reconnect the remote.",
  "ТВ-трансляция остановлена.": "The TV stream has stopped.",
  "Срок управления истёк. Подключите пульт повторно.":
    "The control lease has expired. Reconnect the remote.",
  "Сессия пульта завершилась. Откройте QR-код заново.":
    "The remote session has ended. Scan the QR code again.",
  "Команду не удалось отправить.": "Could not send the command.",
  "Не удалось освободить мобильный пульт.":
    "Could not release the mobile remote.",
  "Не удалось связаться с сервером для освобождения пульта.":
    "Could not contact the server to release the remote.",
  "Введите целое неотрицательное количество фишек.":
    "Enter a whole, non-negative number of chips.",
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
  Предыдущий: "Previous",
  Следующий: "Next",
  выбыл: "eliminated",
  "Отметить выбытие": "Mark elimination",
  "Продолжение таймера": "Timer resumed",
  "Пауза сохранена на телефоне. Ожидаем восстановления связи.":
    "Pause saved on the phone. Waiting for the connection to return.",
  "Сервер уже принял команду. Восстанавливаем подтверждение организатора.":
    "The server has already accepted the command. Restoring the organiser's confirmation.",
  "Уточняем, успел ли сервер принять последнюю команду.":
    "Checking whether the server accepted the last command.",
  Очистить: "Clear",
  "Повторить подключение": "Retry connection",
  "Открыть QR-код заново": "Open the QR code again",
  "Трансляция остановлена.": "The stream has stopped.",
  "Не удалось подтвердить выбытие.": "Could not confirm elimination.",
  "Не удалось вернуть игрока в игру.": "Could not reinstate the player.",
  "Имя оператора": "Operator name",
  "Ссылка для просмотра недействительна. Создайте новый пульт на компьютере организатора.":
    "The viewing link is invalid. Create a new remote on the organiser's computer.",
  "ТВ-трансляция остановлена или срок её действия истёк.":
    "The TV stream has stopped or expired.",
  "Удалить позднюю регистрацию?": "Remove late registration?",
  "Подтвердить ребай": "Confirm rebuy",
  "Подтвердить аддон": "Confirm add-on",
  "Освобождаем пульт…": "Releasing remote…",
  "ТВ-трансляция": "TV stream",
  "Подключить пульт": "Connect remote",
  Множитель: "Multiplier",
  "ОФЛАЙН — показан последний сохранённый снимок. Данные могут быть устаревшими.":
    "OFFLINE — showing the last saved snapshot. Data may be out of date.",
  "Нет соединения с сервером. Показаны последние полученные данные.":
    "No connection to the server. Showing the latest data received.",
  "Нет связи с устройством организатора. Показаны последние полученные данные.":
    "No connection to the organiser's device. Showing the latest data received.",
  "Выйти из полного экрана": "Exit full screen",
  "На весь экран": "Full screen",
  "Удалить эту строку": "Remove this row",
  "Файл JSON структуры турнира": "Tournament structure JSON file",
  "Название структуры": "Structure name",
  "Заменить несохранённую структуру?": "Replace the unsaved structure?",
  "Импортированный JSON заменит текущие изменения в редакторе блайндов. Несохранённая сетка и параметры будут потеряны.":
    "The imported JSON will replace the current changes in the blind editor. Unsaved structure rows and settings will be lost.",
  "Заменить структуру": "Replace structure",
  "Оставить текущую": "Keep current",
  "Пересоздать сетку блайндов?": "Regenerate blind structure?",
  "Текущая сетка будет полностью заменена значениями, рассчитанными из выбранных параметров и правила генерации. Ручные изменения в сетке не сохранятся.":
    "The current structure will be fully replaced with values calculated from the selected settings and generation rule. Manual changes will not be preserved.",
  "Пересоздать сетку": "Regenerate structure",
  "Блайнды пересчитаны": "Blinds recalculated",
  "Значения больших блайндов для последующих уровней пересчитаны по выбранному правилу. Автоматические значения малого блайнда и анте обновлены, а вручную заданные значения сохранены.":
    "Big blind values for subsequent levels have been recalculated using the selected rule. Automatically generated small blind and ante values have been updated, while manually entered values have been preserved.",
  "Закрыть уведомление о сохранении": "Dismiss storage notification",
};

export function translateText(language: AppLanguage, source: string): string {
  if (language === "ru") return source;
  const exact = english[source];
  if (exact) return exact;
  const levelMatch = /^Уровень (\d+)$/.exec(source);
  if (levelMatch) return `Level ${levelMatch[1]}`;
  const playerMatch = /^Игрок (\d+)$/.exec(source);
  if (playerMatch) return `Player ${playerMatch[1]}`;
  const placeMatch = /^(\d+) место$/.exec(source);
  if (placeMatch) return `Place ${placeMatch[1]}`;
  const breakMatch = /^Перерыв после уровня (\d+)$/.exec(source);
  if (breakMatch) return `Break after level ${breakMatch[1]}`;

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
  const stepNavigation = source.match(/^Перейти к этапу «(.+)»$/);
  if (stepNavigation) return `Go to step “${stepNavigation[1]}”`;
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

  const bubble = source.match(/^(\d+) до баббла$/);
  if (bubble) return bubble[1] + " to bubble";
  const rebuyLevel = source.match(/^ДО УРОВНЯ (\d+)$/);
  if (rebuyLevel) return "UNTIL LEVEL " + rebuyLevel[1];
  const rebuyAvailable = source.match(/^РЕБАИ ДОСТУПНЫ ДО УРОВНЯ (\d+)$/);
  if (rebuyAvailable)
    return "REBUYS AVAILABLE UNTIL LEVEL " + rebuyAvailable[1];
  const addonBreak = source.match(/^АДДОН В ПЕРЕРЫВЕ ПОСЛЕ УРОВНЯ (\d+)$/);
  if (addonBreak) return "ADD-ON DURING BREAK AFTER LEVEL " + addonBreak[1];
  const rebuyDetails = source.match(
    /^\+(\d+) фишек · (без лимита на игрока|до (\d+) на игрока)$/,
  );
  if (rebuyDetails)
    return (
      "+" +
      rebuyDetails[1] +
      " chips · " +
      (rebuyDetails[2] === "без лимита на игрока"
        ? "no per-player limit"
        : "up to " + rebuyDetails[3] + " per player")
    );
  const addonDetails = source.match(/^\+(\d+) фишек · один раз на игрока$/);
  if (addonDetails) return "+" + addonDetails[1] + " chips · once per player";
  const playerAdded = source.match(/^Игрок «(.+)» добавлен\.$/);
  if (playerAdded) return "Player “" + playerAdded[1] + "” added.";
  const eliminatedPlayer = source.match(
    /^Выбытие: (.+)\. Остаток стека распределён между активными игроками\.$/,
  );
  if (eliminatedPlayer)
    return (
      "Eliminated: " +
      eliminatedPlayer[1] +
      ". Remaining chips were distributed among active players."
    );
  const reinstatedPlayer = source.match(/^Игрок (.+) возвращён в игру\.$/);
  if (reinstatedPlayer)
    return "Player " + reinstatedPlayer[1] + " returned to the game.";
  const rebuyRecorded = source.match(/^Ребай записан: (.+)\.$/);
  if (rebuyRecorded) return "Rebuy recorded: " + rebuyRecorded[1] + ".";
  const addonRecorded = source.match(/^Аддон записан: (.+)\.$/);
  if (addonRecorded) return "Add-on recorded: " + addonRecorded[1] + ".";
  const stackUpdated = source.match(
    /^Стек игрока «(.+)» обновлён; разница распределена между активными игроками\.$/,
  );
  if (stackUpdated)
    return (
      "Stack for “" +
      stackUpdated[1] +
      "” updated; the difference was distributed among active players."
    );
  const stackUnchanged = source.match(/^Стек игрока «(.+)» не изменился\.$/);
  if (stackUnchanged)
    return "Stack for “" + stackUnchanged[1] + "” has not changed.";
  const stackSaved = source.match(
    /^Первый известный стек игрока «(.+)» сохранён\.$/,
  );
  if (stackSaved) return "First known stack for “" + stackSaved[1] + "” saved.";
  const finishPlace = source.match(/^Выбыл · (\d+) место$/);
  if (finishPlace) return "Eliminated · place " + finishPlace[1];
  const placeLabel = source.match(/^(\d+) место · (\d+)%$/);
  if (placeLabel) return "Place " + placeLabel[1] + " · " + placeLabel[2] + "%";
  const anteLabel = source.match(/^Анте: (.+)$/);
  if (anteLabel) return "Ante: " + anteLabel[1];
  const durationLabel = source.match(/^Длительность: (.+) мин$/);
  if (durationLabel) return "Duration: " + durationLabel[1] + " min";
  const levelLabel = source.match(/^Уровень (\d+)$/);
  if (levelLabel) return "Level " + levelLabel[1];
  const totalRegistered = source.match(/^(\d+) зарегистрировано$/);
  if (totalRegistered) return totalRegistered[1] + " registered";
  const registeredPlaces = source.match(/^(\d+) место$/);
  if (registeredPlaces) return "Place " + registeredPlaces[1];
  const participantStackAction = source.match(/^Стек игрока (.+)$/);
  if (participantStackAction)
    return "Stack for player " + participantStackAction[1];
  const playerEntries = source.match(/^Ребаи: (\d+) · Аддон: (да|нет)$/);
  if (playerEntries)
    return (
      "Rebuys: " +
      playerEntries[1] +
      " · Add-on: " +
      (playerEntries[2] === "да" ? "yes" : "no")
    );
  const chipsStack = source.match(/^Стек: (.+)$/);
  if (chipsStack) return "Stack: " + chipsStack[1];
  const investedSummary = source.match(
    /^Внесено: (.+) · Ребаи: (.+) · Аддон: (да|нет)$/,
  );
  if (investedSummary)
    return (
      "Invested: " +
      investedSummary[1] +
      " · Rebuys: " +
      investedSummary[2] +
      " · Add-on: " +
      (investedSummary[3] === "да" ? "yes" : "no")
    );

  const rebuyToEnd = source.match(/^РЕБАИ ДОСТУПНЫ ДО КОНЦА ТУРНИРА$/);
  if (rebuyToEnd) return "REBUYS AVAILABLE UNTIL THE END OF THE TOURNAMENT";
  const eliminationConfirmation = source.match(
    /^Игрок «(.+)» будет отмечен как выбывший, а его оставшийся стек поровну распределится между остальными активными игроками\. Если это последнее выбытие из двух оставшихся игроков, весь стек перейдёт победителю, а турнир завершится автоматически\. Для операции должны быть известны стеки всех активных игроков\.$/,
  );
  if (eliminationConfirmation)
    return (
      "Player “" +
      eliminationConfirmation[1] +
      "” will be marked as eliminated, and their remaining stack will be distributed evenly among the other active players. If this is the last elimination with only two players left, the entire stack will go to the winner and the tournament will end automatically. The current stacks of all active players must be known."
    );
  const reinstateConfirmation = source.match(
    /^Игрок «(.+)» вернётся в игру\. Места уже выбывших участников будут пересчитаны\.$/,
  );
  if (reinstateConfirmation)
    return (
      "Player “" +
      reinstateConfirmation[1] +
      "” will return to the game. The places of already eliminated players will be recalculated."
    );
  const rebuyConfirmation = source.match(
    /^Записать ребай игроку «(.+)»\? Взнос будет добавлен в журнал турнира и призовой фонд\.$/,
  );
  if (rebuyConfirmation)
    return (
      "Record a rebuy for player “" +
      rebuyConfirmation[1] +
      "”? The buy-in will be added to the tournament log and prize pool."
    );
  const addonConfirmation = source.match(
    /^Записать аддон игроку «(.+)»\? Взнос будет добавлен в журнал турнира и призовой фонд\.$/,
  );
  if (addonConfirmation)
    return (
      "Record an add-on for player “" +
      addonConfirmation[1] +
      "”? The buy-in will be added to the tournament log and prize pool."
    );

  const ordinalPlace = source.match(/^(\d+)-е место$/);
  if (ordinalPlace) return "Place " + ordinalPlace[1];
  const exactIcmPlayers = source.match(/^Точный расчёт · до (\d+) игроков$/);
  if (exactIcmPlayers)
    return "Exact calculation · up to " + exactIcmPlayers[1] + " players";

  const participantRemoteConfirmation = source.match(
    /^(.+) будет отмечен как выбывший\. Изменение применится на компьютере организатора\.$/,
  );
  if (participantRemoteConfirmation)
    return (
      participantRemoteConfirmation[1] +
      " will be marked as eliminated. The change will be applied on the organiser's computer."
    );
  const participantReinstateConfirmation = source.match(
    /^(.+) будет возвращён в турнир\. Места выбывших участников могут измениться\.$/,
  );
  if (participantReinstateConfirmation)
    return (
      participantReinstateConfirmation[1] +
      " will be returned to the tournament. The places of eliminated players may change."
    );
  const remotePurchaseConfirmation = source.match(
    /^(.+): действие будет передано компьютеру организатора и учтено в турнире\.$/,
  );
  if (remotePurchaseConfirmation)
    return (
      remotePurchaseConfirmation[1] +
      ": the action will be sent to the organiser's computer and recorded in the tournament."
    );
  const remoteEliminationCommand = source.match(/^Выбытие: (.+)$/);
  if (remoteEliminationCommand)
    return "Elimination: " + remoteEliminationCommand[1];
  const remoteReinstateCommand = source.match(/^Возврат: (.+)$/);
  if (remoteReinstateCommand)
    return "Reinstatement: " + remoteReinstateCommand[1];
  const remoteRebuyCommand = source.match(/^Ребай: (.+)$/);
  if (remoteRebuyCommand) return "Rebuy: " + remoteRebuyCommand[1];
  const remoteAddonCommand = source.match(/^Аддон: (.+)$/);
  if (remoteAddonCommand) return "Add-on: " + remoteAddonCommand[1];
  const remoteStackCommand = source.match(/^Изменение стека: (.+)$/);
  if (remoteStackCommand) return "Stack update: " + remoteStackCommand[1];
  const remoteSessionLost = source.match(
    /^Сессия пульта потеряна\. Подключите его повторно\.$/,
  );
  if (remoteSessionLost) return "The remote session was lost. Reconnect it.";
  return source;
}
