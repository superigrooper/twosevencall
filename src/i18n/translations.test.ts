import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translateText } from "./translations";

describe("English translations", () => {
  it("keeps Russian text unchanged for the default language", () => {
    expect(translateText("ru", "Мои турниры")).toBe("Мои турниры");
  });

  it("translates shared navigation and tournament labels", () => {
    expect(translateText("en", "Мои турниры")).toBe("My tournaments");
    expect(translateText("en", "Турнирный менеджер")).toBe(
      "Tournament manager",
    );
    expect(translateText("en", "Фиксированный лимит")).toBe("Fixed limit");
  });

  it("translates dynamic level, player, place, and break labels", () => {
    expect(translateText("en", "Уровень 12")).toBe("Level 12");
    expect(translateText("en", "Игрок 4")).toBe("Player 4");
    expect(translateText("en", "3 место")).toBe("Place 3");
    expect(translateText("en", "Перерыв после уровня 8")).toBe(
      "Break after level 8",
    );
  });

  it("translates local draft purchase rules, payout profiles and dynamic payout labels", () => {
    expect(translateText("en", "Настроить правила и выплаты")).toBe(
      "Configure rules and payouts",
    );
    expect(
      translateText(
        "en",
        "Настройте ребаи, аддоны, позднюю регистрацию и распределение призового фонда.",
      ),
    ).toBe(
      "Configure rebuys, add-ons, late registration and prize-pool distribution.",
    );
    expect(translateText("en", "Стоимость")).toBe("Cost");
    expect(translateText("en", "место")).toBe("place");
    expect(translateText("en", "Уменьшить значение поля Процент 3 места")).toBe(
      "Decrease value for field Place 3 percentage",
    );
    expect(translateText("en", "Домашняя")).toBe("Home");
    expect(translateText("en", "Стандартная")).toBe("Standard");
    expect(translateText("en", "Процент 3 места")).toBe("Place 3 percentage");
    expect(translateText("en", "Удалить призовое место 4")).toBe(
      "Remove payout place 4",
    );
  });

  it("translates local live participant operations and their results", () => {
    expect(translateText("en", "Зарегистрировать")).toBe("Register");
    expect(
      translateText("en", "Активные игроки отсортированы по размеру стека."),
    ).toBe("Active players are sorted by stack size.");
    expect(translateText("en", "Ребай")).toBe("Rebuy");
    expect(translateText("en", "Аддон")).toBe("Add-on");
    expect(translateText("en", "Изменить стек")).toBe("Edit stack");
    expect(translateText("en", "Стек игрока Anna")).toBe(
      "Stack for player Anna",
    );
    expect(translateText("en", "Участник зарегистрирован.")).toBe(
      "Player registered.",
    );
    expect(translateText("en", "Ребай записан.")).toBe("Rebuy recorded.");
    expect(translateText("en", "Аддон записан.")).toBe("Add-on recorded.");
    expect(translateText("en", "Игрок возвращён в игру.")).toBe(
      "Player returned to the game.",
    );
    expect(
      translateText(
        "en",
        "Перед выбытием укажите текущие стеки всех активных игроков.",
      ),
    ).toBe(
      "Enter the current stacks for all active players before eliminating anyone.",
    );
    expect(
      translateText(
        "en",
        "Это последнее выбытие. Турнир завершится автоматически.",
      ),
    ).toBe(
      "This is the final elimination. The tournament will complete automatically.",
    );
  });

  it("translates composed tournament history details", () => {
    expect(translateText("en", "Покупка ребая · взнос 500 · +100 фишек")).toBe(
      "Rebuy purchase · buy-in 500 · +100 chips",
    );
    expect(translateText("en", "уровень 3 · осталось 10:30 · вручную")).toBe(
      "level 3 · remaining 10:30 · manually",
    );
    expect(translateText("en", "Отменить паузу таймера")).toBe(
      "Undo timer pause",
    );
    expect(translateText("en", "Отменить позднюю регистрацию Alex")).toBe(
      "Undo late registration for Alex",
    );
  });

  it("translates dynamic ICM limit messages", () => {
    expect(
      translateText(
        "en",
        "Точный расчёт ICM поддерживает не более 12 игроков.",
      ),
    ).toBe("Exact ICM calculations support up to 12 players.");
  });

  it("translates generated accessibility labels", () => {
    expect(translateText("en", "Имя игрока 3")).toBe("Player name 3");
    expect(translateText("en", "Удалить игрока Alex")).toBe(
      "Remove player Alex",
    );
    expect(translateText("en", "Количество фишек 500 у игрока 2")).toBe(
      "Number of 500 chips for player 2",
    );
  });

  it("translates H.O.R.S.E. history and generic control labels", () => {
    expect(translateText("en", "Уже отмечено раздач:")).toBe(
      "Hands recorded so far:",
    );
    expect(translateText("en", "уровней ставок")).toBe("Small Bet levels");
    expect(translateText("en", "отрезков")).toBe("segments");
    expect(translateText("en", "Начало:")).toBe("Started:");
    expect(translateText("en", "Полных кругов на уровень:")).toBe(
      "Full cycles per level:",
    );
    expect(translateText("en", "Удалить структуру")).toBe("Delete structure");
    expect(translateText("en", "Уменьшить значение")).toBe("Decrease value");
    expect(translateText("en", "Увеличить значение")).toBe("Increase value");
  });

  it("translates tournament structure presets and setup guidance", () => {
    expect(translateText("en", "Регулярный")).toBe("Regular");
    expect(translateText("en", "Турбо")).toBe("Turbo");
    expect(translateText("en", "Гипер")).toBe("Hyper");
    expect(translateText("en", "Гипер-турбо")).toBe("Hyper-Turbo");
    expect(
      translateText(
        "en",
        "Здесь доступны ранее сохранённые пользовательские структуры; новые можно сохранить в редакторе ниже.",
      ),
    ).toBe(
      "Previously saved user structures are available here; you can save new ones in the editor below.",
    );
    expect(
      translateText(
        "en",
        "Показаны первые 14 строк. Полная сетка сохранена в турнире.",
      ),
    ).toBe(
      "The first 14 rows are shown. The full structure is saved with the tournament.",
    );
    expect(
      translateText(
        "en",
        "Добавляй уровни и перерывы вручную или загружай готовую структуру JSON.",
      ),
    ).toBe(
      "Add levels and breaks manually, or load a ready-made structure from JSON.",
    );
  });

  it("translates the local backup import workflow and validation errors", () => {
    const translations = [
      ["Перенос данных", "Data transfer"],
      ["Импорт резервной копии браузера", "Import a browser backup"],
      [
        "Импорт добавляет данные и не удаляет существующие турниры или шаблоны.",
        "The import adds data and does not delete existing tournaments or templates.",
      ],
      [
        "В этой резервной копии нет турниров или шаблонов для импорта в SQLite.",
        "This backup contains no tournaments or templates to import into SQLite.",
      ],
      [
        "Резервная копия не содержит сохранённых турниров и шаблонов.",
        "The backup contains no saved tournaments or templates.",
      ],
      [
        "Настройки таймера, данные H.O.R.S.E. и сохранённые списки игроков остаются в исходном JSON-файле и не импортируются в SQLite.",
        "Timer settings, H.O.R.S.E. data and saved player lists remain in the original JSON file and are not imported into SQLite.",
      ],
      [
        "Размер файла резервной копии превышает 25 МБ.",
        "The backup file exceeds 25 MB.",
      ],
      [
        "Версия хранилища турниров не поддерживается для импорта.",
        "This tournament storage version is not supported for import.",
      ],
    ] as const;

    for (const [source, expected] of translations) {
      expect(translateText("en", source)).toBe(expected);
    }

    expect(
      translateText(
        "en",
        "У турнира Friday Main указана неизвестная разновидность игры.",
      ),
    ).toBe("Tournament “Friday Main” specifies an unknown game type.");
    expect(
      translateText(
        "en",
        "Повторяются ID участников турнира Friday Main: p1, p2.",
      ),
    ).toBe("Duplicate participant IDs in tournament “Friday Main”: p1, p2.");
    expect(
      translateText("en", "Выплаты ICM турнира Friday Main повреждены."),
    ).toBe("ICM settlement for tournament “Friday Main” is corrupted.");
    expect(
      translateText("en", "В резервной копии повторяются ID турниров: t1, t2."),
    ).toBe("The backup contains duplicate tournament IDs: t1, t2.");
    expect(
      translateText("en", "В резервной копии повторяются ID шаблонов: s1, s2."),
    ).toBe("The backup contains duplicate template IDs: s1, s2.");
    expect(
      translateText("en", "В резервной копии повторяются ID событий: e1, e2."),
    ).toBe("The backup contains duplicate event IDs: e1, e2.");
  });

  it("translates backup persistence states and export messages", () => {
    const translations = [
      ["Проверяем настройки браузера…", "Checking browser settings…"],
      [
        "Браузер предоставил постоянное хранилище для данных сайта.",
        "The browser has granted persistent storage for this site.",
      ],
      [
        "Браузер поддерживает запрос постоянного хранилища, но пока его не предоставил.",
        "The browser supports persistent storage requests but has not granted one yet.",
      ],
      [
        "Браузер не предоставил постоянное хранилище.",
        "The browser did not grant persistent storage.",
      ],
      [
        "Этот браузер не поддерживает запрос постоянного хранилища. Регулярно сохраняйте резервные копии.",
        "This browser does not support persistent storage requests. Save backups regularly.",
      ],
      [
        "Не удалось проверить разрешение браузера.",
        "Could not check the browser's storage permission.",
      ],
      [
        "Резервная копия подготовлена и загружается на устройство.",
        "The backup has been prepared and is downloading to this device.",
      ],
      ["Выбрать файл", "Choose a file"],
    ] as const;

    for (const [source, expected] of translations) {
      expect(translateText("en", source)).toBe(expected);
    }
  });

  it("translates the backup restore preview warning", () => {
    expect(
      translateText(
        "en",
        "При восстановлении отсутствующие в копии хранилища будут очищены.",
      ),
    ).toBe(
      "Any stores missing from the backup will be cleared during restoration.",
    );
  });

  it("translates backup validation and restore errors", () => {
    const translations = [
      [
        "Файл не является резервной копией TWOSEVENCALL поддерживаемого формата.",
        "This file is not a supported TWOSEVENCALL backup.",
      ],
      [
        "Структура резервной копии повреждена или содержит неподдерживаемые данные.",
        "The backup file is damaged or contains unsupported data.",
      ],
      [
        "Указана некорректная дата резервной копии.",
        "The backup contains an invalid date.",
      ],
      [
        "Файл не содержит корректный JSON.",
        "The file does not contain valid JSON.",
      ],
      [
        "Не удалось восстановить резервную копию и полностью вернуть прежние данные. Проверьте свободное место в хранилище.",
        "The backup could not be restored, and the previous data could not be fully recovered. Check the available storage space.",
      ],
      [
        "Не удалось записать резервную копию. Исходные данные возвращены.",
        "The backup could not be written. Your original data has been restored.",
      ],
    ] as const;

    for (const [source, expected] of translations) {
      expect(translateText("en", source)).toBe(expected);
    }
  });

  it.each([
    ["poker-timer", "the classic timer"],
    ["horse-mode", "H.O.R.S.E. mode"],
    ["raise-up-tournaments", "tournament manager data"],
    ["raise-up-saved-player-lists-v1", "saved player lists"],
  ])("translates backup storage errors for %s", (storageKey, storageLabel) => {
    expect(
      translateText(
        "en",
        `Не удалось прочитать локальные данные: ${storageKey}.`,
      ),
    ).toBe(`Could not read local data for ${storageLabel}.`);

    expect(
      translateText(
        "en",
        `Локальные данные имеют неизвестный формат: ${storageKey}.`,
      ),
    ).toBe(`Local data for ${storageLabel} has an unsupported format.`);
  });

  it("translates every literal key passed to t() in the application source", () => {
    const sourceRoot = resolve(process.cwd(), "src");
    const sourceFiles: string[] = [];

    const collectSourceFiles = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const filePath = join(directory, entry.name);
        if (entry.isDirectory()) {
          collectSourceFiles(filePath);
        } else if (
          (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
          !entry.name.endsWith(".test.ts") &&
          !entry.name.endsWith(".test.tsx") &&
          !entry.name.endsWith(".spec.ts") &&
          !entry.name.endsWith(".spec.tsx") &&
          !entry.name.endsWith(".d.ts")
        ) {
          sourceFiles.push(filePath);
        }
      }
    };

    collectSourceFiles(sourceRoot);

    const missingTranslations: string[] = [];
    for (const filePath of sourceFiles) {
      const fileContent = readFileSync(filePath, "utf8");
      if (!fileContent.includes("useLanguage")) continue;

      const translationCallPattern = /\bt\(\s*"((?:\\.|[^"\\])*)"\s*,?\s*\)/g;

      for (const match of fileContent.matchAll(translationCallPattern)) {
        const source = JSON.parse(`"${match[1]}"`);
        if (
          /[А-Яа-яЁё]/u.test(source) &&
          translateText("en", source) === source
        ) {
          const line = fileContent
            .slice(0, match.index ?? 0)
            .split("\n").length;
          missingTranslations.push(
            `${relative(process.cwd(), filePath)}:${line} — ${source}`,
          );
        }
      }
    }

    expect(missingTranslations).toEqual([]);
  });

  it("leaves unknown values untouched instead of inventing a translation", () => {
    expect(translateText("en", "Player provided tournament name")).toBe(
      "Player provided tournament name",
    );
  });
});
