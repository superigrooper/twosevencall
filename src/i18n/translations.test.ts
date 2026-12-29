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

  it("leaves unknown values untouched instead of inventing a translation", () => {
    expect(translateText("en", "Player provided tournament name")).toBe(
      "Player provided tournament name",
    );
  });
});
