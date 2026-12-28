import { expect, test } from "@playwright/test";

const englishRoutes = [
  { path: "/", label: "home page" },
  { path: "/tournaments", label: "tournament manager" },
  { path: "/tournaments/new", label: "tournament setup wizard" },
  { path: "/timer", label: "quick game timer" },
  { path: "/horse", label: "H.O.R.S.E. mode" },
  { path: "/tools", label: "tools page" },
  { path: "/calculator", label: "ICM calculator" },
  { path: "/color-up", label: "chip colour-up" },
  { path: "/guide", label: "app guide" },
  { path: "/backup", label: "backup page" },
  { path: "/contacts", label: "contacts page" },
] as const;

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

    await expect(
      page.getByText(
        "Create tournaments, manage registration and finances, and control blinds, the timer, participants, and final reports.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText(
        "The main workspace for preparing, running, and completing tournaments.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Additional timers and tools for running a game.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Backups, app information, and feedback.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Create tournaments, manage players and buy-ins, and control blinds, payouts, and results.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText("Run the classic timer for blinds, antes, and breaks.", {
        exact: true,
      }),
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

test.describe("English localization coverage", () => {
  for (const route of englishRoutes) {
    test(`${route.label} contains no untranslated Russian UI text`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem("twosevencall:language", "en");
      });
      await page.goto(route.path);
      await expect(page.locator("h1").first()).toBeVisible({
        timeout: 15_000,
      });
      await expect
        .poll(() => page.locator("html").getAttribute("lang"))
        .toBe("en");

      const untranslated = await page.evaluate(() => {
        const findings: Array<{
          type: string;
          value: string;
          element: string;
        }> = [];
        const cyrillic = /[А-Яа-яЁё]/u;
        const ignored =
          "script, style, noscript, svg, [hidden], [aria-hidden='true']";
        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
        );

        while (walker.nextNode()) {
          const node = walker.currentNode;
          const parent = node.parentElement;
          const value = node.textContent?.replace(/\\s+/g, " ").trim() ?? "";
          if (!parent || !value || parent.closest(ignored)) continue;
          if (cyrillic.test(value)) {
            findings.push({
              type: "text",
              value,
              element: parent.tagName.toLowerCase(),
            });
          }
        }

        const translatedAttributes = [
          "aria-label",
          "aria-description",
          "title",
          "placeholder",
          "alt",
        ];
        for (const element of document.body.querySelectorAll("*")) {
          if (element.closest(ignored)) continue;
          for (const attribute of translatedAttributes) {
            const value = element.getAttribute(attribute)?.trim();
            if (value && cyrillic.test(value)) {
              findings.push({
                type: attribute,
                value,
                element: element.tagName.toLowerCase(),
              });
            }
          }
        }

        return findings;
      });

      expect(
        untranslated,
        `Russian UI text remains on ${route.path}:\\n${JSON.stringify(untranslated, null, 2)}`,
      ).toEqual([]);
    });
  }
});
