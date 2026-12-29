import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import * as ts from "typescript";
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

      const scriptKind = filePath.endsWith(".tsx")
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS;
      const sourceFile = ts.createSourceFile(
        filePath,
        fileContent,
        ts.ScriptTarget.Latest,
        true,
        scriptKind,
      );

      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "t" &&
          node.arguments.length > 0
        ) {
          const argument = node.arguments[0];
          if (
            ts.isStringLiteral(argument) ||
            ts.isNoSubstitutionTemplateLiteral(argument)
          ) {
            const source = argument.text;
            if (
              /[А-Яа-яЁё]/u.test(source) &&
              translateText("en", source) === source
            ) {
              const line =
                sourceFile.getLineAndCharacterOfPosition(
                  node.getStart(sourceFile),
                ).line + 1;
              missingTranslations.push(
                `${relative(process.cwd(), filePath)}:${line} — ${source}`,
              );
            }
          }
        }

        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    expect(missingTranslations).toEqual([]);
  });

  it("leaves unknown values untouched instead of inventing a translation", () => {
    expect(translateText("en", "Player provided tournament name")).toBe(
      "Player provided tournament name",
    );
  });
});
