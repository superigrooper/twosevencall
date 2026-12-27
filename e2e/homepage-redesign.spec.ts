import { expect, test } from "@playwright/test";

test.describe("Главная страница — компоновка", () => {
  test("выделяет турнирный менеджер и группирует остальные функции", async ({
    page,
  }) => {
    await page.goto("/");

    const primary = page.getByTestId("home-primary-navigation");
    const modes = page.getByTestId("home-mode-navigation");
    const service = page.getByTestId("home-service-navigation");

    await expect(
      page.getByRole("heading", { name: "Управление турнирами" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Турнирный менеджер" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Режимы и инструменты" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Приложение и данные" }),
    ).toBeVisible();

    await expect(primary.locator("a[href]")).toHaveCount(1);
    await expect(primary.locator('a[href="/tournaments"]')).toContainText(
      "Основной сценарий",
    );
    await expect(primary.locator('a[href="/tournaments"]')).toContainText(
      "Мои турниры",
    );
    await expect(modes.locator("a[href]")).toHaveCount(3);
    await expect(service.locator("a[href]")).toHaveCount(3);

    for (const route of ["/timer", "/horse", "/tools"]) {
      await expect(modes.locator(`a[href="${route}"]`)).toBeVisible();
    }
    for (const route of ["/guide", "/backup", "/contacts"]) {
      await expect(service.locator(`a[href="${route}"]`)).toBeVisible();
    }
    await expect(page.locator('main a[href="/info"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/handbook"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/rules"]')).toHaveCount(0);
  });

  test("сохраняет доступность и не создаёт горизонтальную прокрутку", async ({
    page,
  }) => {
    await page.goto("/");

    for (const viewport of [
      { width: 320, height: 800 },
      { width: 768, height: 1024 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport);

      await expect(page.getByTestId("home-primary-navigation")).toBeVisible();
      await expect(page.getByTestId("home-mode-navigation")).toBeVisible();
      await expect(page.getByTestId("home-service-navigation")).toBeVisible();
      await expect(page.getByTestId("app-brand-link")).toBeVisible();

      const hasHorizontalOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(hasHorizontalOverflow).toBe(false);
    }
  });
});
