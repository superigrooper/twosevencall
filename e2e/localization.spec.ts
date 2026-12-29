import { expect, type Page, test } from "@playwright/test";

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
  { path: "/info", label: "legacy info redirect" },
  {
    path: "/timer/constructor",
    label: "legacy structure constructor redirect",
  },
  { path: "/backup", label: "backup page" },
  { path: "/contacts", label: "contacts page" },
] as const;

const englishDeepLinkRoutes = [
  {
    path: "/tournaments/session?id=missing",
    label: "tournament session deep link",
  },
  {
    path: "/tournaments/report?id=missing",
    label: "tournament report deep link",
  },
  {
    path: "/tournaments/missing",
    label: "legacy tournament session deep link",
  },
  { path: "/tournaments/tv?id=invalid", label: "TV viewer deep link" },
  { path: "/tournaments/remote?id=invalid", label: "mobile remote deep link" },
] as const;

async function expectNoRussianUiText(page: Page, context: string) {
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
      const value = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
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
    `Russian UI text remains in ${context}:\\n${JSON.stringify(untranslated, null, 2)}`,
  ).toEqual([]);
}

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

      await expectNoRussianUiText(page, route.path);
    });
  }
});

test.describe("English localization in deep-link states", () => {
  for (const route of englishDeepLinkRoutes) {
    test(`${route.label} contains no untranslated Russian UI text`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem("twosevencall:language", "en");
      });
      await page.goto(route.path);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expectNoRussianUiText(page, route.path);
    });
  }
});

test.describe("Backup localization", () => {
  test("keeps backup export, import, persistence states, and confirmation in English", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: {
          persisted: async () => false,
          persist: async () => false,
        },
      });
    });
    await page.goto("/backup");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", { name: "Data and backups" }),
    ).toBeVisible();
    await expect(
      page.getByText("Choose a file", { exact: true }),
    ).toBeVisible();

    const persistenceStatus = page.getByTestId("storage-persistence-status");
    await expect(persistenceStatus).toContainText(
      "The browser supports persistent storage requests but has not granted one yet.",
    );
    await page
      .getByRole("button", { name: "Request persistent storage" })
      .click();
    await expect(persistenceStatus).toHaveText(
      "The browser did not grant persistent storage.",
    );
    await expectNoRussianUiText(page, "backup storage permission denied");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download backup" }).click();
    await downloadPromise;
    await expect(page.getByTestId("backup-message")).toHaveText(
      "The backup has been prepared and is downloading to this device.",
    );
    await expectNoRussianUiText(page, "backup export success message");

    await page.getByTestId("backup-file-input").setInputFiles({
      name: "broken-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from("{broken"),
    });
    await expect(page.getByTestId("backup-message")).toHaveText(
      "The file does not contain valid JSON.",
    );
    await expectNoRussianUiText(page, "backup JSON validation error");

    const validBackup = {
      app: "twosevencall",
      schemaVersion: 1,
      createdAt: "2026-12-29T08:00:00.000Z",
      data: {
        "poker-timer": null,
        "horse-mode": null,
        "raise-up-tournaments": null,
        "raise-up-saved-player-lists-v1": null,
      },
    };
    await page.getByTestId("backup-file-input").setInputFiles({
      name: "valid-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(validBackup)),
    });
    await expect(page.getByTestId("backup-preview")).toContainText(
      "Ready to import",
    );
    await expectNoRussianUiText(page, "validated backup preview");

    await page.getByRole("button", { name: "Restore from file" }).click();
    const restoreDialog = page.getByRole("alertdialog");
    await expect(restoreDialog).toBeVisible();
    await expectNoRussianUiText(page, "backup restore confirmation");
    await restoreDialog.getByRole("button", { name: "Cancel" }).click();
  });
});

test.describe("Tournament structure editor localization", () => {
  test("keeps the editor, mobile insertion menu, and JSON errors in English", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    await page.goto("/tournaments/new");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page
      .getByTestId("tournament-setup-progress")
      .getByRole("button", { name: "2 Blinds", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: "Configure structure manually",
        exact: true,
      })
      .click();
    const editor = page.getByTestId("tournament-structure-editor");
    await expect(editor).toBeVisible();
    await expectNoRussianUiText(page, "tournament structure editor");

    await page.setViewportSize({ width: 390, height: 844 });
    await editor
      .getByTestId("tournament-structure-insert-trigger")
      .first()
      .click();
    await expect(
      editor.getByTestId("tournament-structure-insertion-menu"),
    ).toBeVisible();
    await expectNoRussianUiText(page, "mobile structure insertion menu");

    await editor
      .getByTestId("tournament-structure-insertion-menu")
      .getByTestId("tournament-structure-insert-break")
      .click();
    await expectNoRussianUiText(page, "structure editor with inserted break");

    await editor
      .getByRole("checkbox", { name: "Allow custom blind values" })
      .check();
    await expectNoRussianUiText(
      page,
      "structure editor with custom blind values",
    );

    await editor.getByTestId("tournament-structure-json-input").setInputFiles({
      name: "broken-structure.json",
      mimeType: "application/json",
      buffer: Buffer.from("{not-json"),
    });
    await expect(
      editor.getByTestId("tournament-structure-json-status"),
    ).toContainText("Could not read the file: it is not valid JSON.");
    await expectNoRussianUiText(page, "structure editor JSON validation error");
  });
});

test.describe("H.O.R.S.E. active tournament localization", () => {
  test("translates registration notifications and the running tournament panel", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    await page.goto("/horse");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.getByLabel("Player name").fill("Alice");
    await page.getByRole("button", { name: "Add player", exact: true }).click();
    await expect(
      page.getByText("Player “Alice” added.", { exact: true }),
    ).toBeVisible();
    await expectNoRussianUiText(page, "H.O.R.S.E. first player added");

    await page.getByLabel("Player name").fill("Boris");
    await page.getByRole("button", { name: "Add player", exact: true }).click();
    await expect(
      page.getByText("Player “Boris” added.", { exact: true }),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: "Late registration" }).check();
    await expectNoRussianUiText(page, "H.O.R.S.E. registration settings");

    await page
      .getByRole("button", { name: "Start tournament", exact: true })
      .click();
    await expect(
      page.getByText("H.O.R.S.E. tournament started.", { exact: true }),
    ).toBeVisible();
    await expectNoRussianUiText(page, "H.O.R.S.E. running tournament");

    await page.getByPlaceholder("Name for late registration").fill("Charlie");
    await page
      .getByRole("button", { name: "Late registration", exact: true })
      .click();
    await expect(
      page.getByText("Player “Charlie” registered.", { exact: true }),
    ).toBeVisible();
    await expectNoRussianUiText(page, "H.O.R.S.E. late registration");
  });
});

test.describe("Active TV publisher localization", () => {
  test("keeps the active TV and mobile remote sharing panel in English", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    await page.goto("/tournaments/new");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.getByLabel("Tournament name").fill("TV localization test");
    const addPlayer = page.getByRole("button", { name: /Add player/ }).first();
    await page.getByLabel("New player name").fill("Anna");
    await addPlayer.click();
    await page.getByLabel("New player name").fill("Boris");
    await addPlayer.click();

    for (let step = 0; step < 4; step += 1) {
      await page.getByRole("button", { name: /^Next:/ }).click();
    }

    await page
      .getByRole("button", { name: "Start tournament", exact: true })
      .click();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expect(page.getByTestId("tournament-tv-publisher")).toBeVisible();
    await expectNoRussianUiText(page, "running tournament manager session");

    await page
      .getByRole("button", { name: "Start TV broadcast", exact: true })
      .click();
    await expect(page.getByTestId("tournament-tv-share-url")).toHaveValue(
      /\/tournaments\/tv\?id=/,
    );
    await expect(page.getByTestId("tournament-remote-share-url")).toHaveValue(
      /\/tournaments\/remote\?id=/,
    );
    await expectNoRussianUiText(
      page,
      "active TV publisher and mobile remote sharing",
    );

    const tvPage = await page.context().newPage();
    await tvPage.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    const tvUrl = await page
      .getByTestId("tournament-tv-share-url")
      .inputValue();
    await tvPage.goto(tvUrl);
    await expect(tvPage.getByTestId("tournament-tv-viewer")).toBeVisible({
      timeout: 15_000,
    });
    await expectNoRussianUiText(tvPage, "live TV viewer screen");
    await tvPage.close();

    const remotePage = await page.context().newPage();
    await remotePage.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    const remoteUrl = await page
      .getByTestId("tournament-remote-share-url")
      .inputValue();
    await remotePage.goto(remoteUrl);
    await expect(
      remotePage.getByTestId("tournament-remote-status"),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      remotePage.getByTestId("tournament-remote-player"),
    ).toBeVisible();
    await expectNoRussianUiText(remotePage, "active mobile remote controller");
    await remotePage.close();
  });
});

test.describe("Quick game interactive localization", () => {
  test("keeps presets, previews, settings, and confirmation dialogs in English", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    await page.goto("/timer");
    await expect
      .poll(() => page.locator("html").getAttribute("lang"))
      .toBe("en");

    const panel = page.getByTestId("timer-config-panel");
    await page.getByRole("button", { name: "Presets" }).click();
    await expect(panel).toBeVisible();
    await expectNoRussianUiText(page, "quick game standard presets");

    const standardPresets = [
      { id: "regular", name: "Regular" },
      { id: "turbo", name: "Turbo" },
      { id: "hyper", name: "Hyper" },
      { id: "hyper-turbo", name: "Hyper-Turbo" },
    ] as const;

    for (const preset of standardPresets) {
      const presetButton = panel.getByTestId(
        `timer-standard-preset-${preset.id}`,
      );
      await expect(presetButton).toContainText(preset.name);
      await presetButton.click();
      await expectNoRussianUiText(
        page,
        `quick game preset preview: ${preset.name}`,
      );
    }

    await panel.getByRole("button", { name: /My structures/ }).click();
    await expectNoRussianUiText(page, "quick game saved structures tab");
    await panel.getByRole("button", { name: /Back to timer/ }).click();

    await page.getByRole("button", { name: "Settings" }).click();
    await expectNoRussianUiText(page, "quick game settings");
    await page.getByLabel("Use ante:").check();
    await expectNoRussianUiText(page, "quick game settings with ante");

    await panel.getByRole("button", { name: /Back to timer/ }).click();
    await page.getByRole("button", { name: "Start", exact: true }).click();

    await page.getByRole("button", { name: "Presets" }).click();
    await panel.getByRole("button", { name: "Turbo", exact: true }).click();
    await panel
      .getByRole("button", { name: "Select preset", exact: true })
      .click();
    const presetDialog = page.getByRole("alertdialog");
    await expect(presetDialog).toBeVisible();
    await expectNoRussianUiText(
      page,
      "quick game preset replacement confirmation",
    );
    await presetDialog.getByRole("button", { name: "Cancel" }).click();

    await panel.getByRole("button", { name: /Back to timer/ }).click();
    await page.getByRole("button", { name: "Settings" }).click();
    await panel
      .getByRole("button", {
        name: "Apply settings and return to the timer",
      })
      .click();
    const settingsDialog = page.getByRole("alertdialog");
    await expect(settingsDialog).toBeVisible();
    await expectNoRussianUiText(page, "quick game settings reset confirmation");
    await settingsDialog.getByRole("button", { name: "Cancel" }).click();
  });
});

test.describe("Quick game timer display localization", () => {
  test("translates the active preset, ante, breaks, and TV screen", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("twosevencall:language", "en");
    });
    await page.goto("/timer");
    await expect
      .poll(() => page.locator("html").getAttribute("lang"))
      .toBe("en");

    await page.getByRole("button", { name: "Presets" }).click();
    const panel = page.getByTestId("timer-config-panel");
    await panel
      .getByRole("button", { name: "Hyper-Turbo", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Select preset", exact: true })
      .click();

    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expectNoRussianUiText(
      page,
      "quick game timer with Hyper-Turbo preset",
    );

    await page.evaluate(() => {
      Object.defineProperty(document, "fullscreenEnabled", {
        configurable: true,
        value: false,
      });
    });
    await page.getByRole("button", { name: "TV mode" }).click();
    await expect(page.getByTestId("timer-tv-card")).toBeVisible();
    await expectNoRussianUiText(page, "quick game TV display");

    const tvControls = page.getByTestId("timer-tv-controls");
    for (let index = 0; index < 3; index += 1) {
      await tvControls.getByRole("button", { name: "Next level" }).click();
    }
    await expect(page.getByTestId("timer-level")).toContainText("ON BREAK");
    await expectNoRussianUiText(page, "quick game TV break display");

    await page.getByRole("button", { name: "Exit TV mode" }).click();
    await expect(page.getByTestId("timer-card")).toBeVisible();
    await expectNoRussianUiText(page, "quick game break timer display");
  });
});
