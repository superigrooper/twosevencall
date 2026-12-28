import { expect, test } from "@playwright/test";

test.describe("Interface language", () => {
  test("switches between Russian and English and persists across routes and reloads", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: "Управление турнирами" }),
    ).toBeVisible();

    await page.getByTestId("language-en").click();

    await expect(
      page.getByRole("heading", { name: "Tournament management" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByTestId("language-en")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.locator('a[href="/tournaments"]').first().click();
    await expect(
      page.getByRole("heading", { name: "My tournaments" }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "My tournaments" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByTestId("language-en")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByTestId("language-ru").click();
    await expect(
      page.getByRole("heading", { name: "Мои турниры" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  });
});
