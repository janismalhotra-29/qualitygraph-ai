import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ALL_ROUTES = [
  "/",
  "/actions",
  "/batches",
  "/defect-types",
  "/experiments",
  "/factories",
  "/graph",
  "/history",
  "/how-many",
  "/impact",
  "/import",
  "/inspections",
  "/machine-settings",
  "/machines",
  "/maintenance",
  "/materials",
  "/reports",
  "/root-cause",
  "/savings",
  "/similar-defects",
  "/studio",
  "/supplier-letter",
  "/suppliers",
  "/trace",
  "/what-if",
];

test.describe("Real Browser WCAG 2.2 AA Accessibility Audit", () => {
  for (const route of ALL_ROUTES) {
    test(`Route ${route} passes axe-core WCAG 2.2 AA & heading/overflow checks`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(route, { waitUntil: "networkidle" });
      await page.waitForSelector("main h1", { timeout: 15_000 });
      await page.waitForTimeout(300);

      const axeResults = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();

      expect(
        axeResults.violations,
        `Axe violations on ${route}: ${JSON.stringify(
          axeResults.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.length,
            help: v.help,
            targets: v.nodes.slice(0, 3).map((n) => n.target),
          }))
        )}`
      ).toEqual([]);

      // Heading hierarchy check (at least 1 h1; no skipped heading levels)
      const headings = await page.evaluate(() =>
        Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"))
          .filter((el) => el.checkVisibility())
          .map((el) => Number(el.tagName.slice(1)))
      );
      expect(headings.length).toBeGreaterThan(0);
      expect(headings[0]).toBe(1);
      for (let i = 1; i < headings.length; i++) {
        expect(headings[i] - headings[i - 1]).toBeLessThanOrEqual(1);
      }

      // No unintended horizontal overflow at 1280px
      const overflowDesktop = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowDesktop).toBeLessThanOrEqual(4);
    });
  }

  test("Walkthrough stage buttons expose aria-pressed and aria-label", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForSelector('[aria-label="Walkthrough stages"]', { timeout: 15_000 });

    const stageButtons = page.locator('[aria-label="Walkthrough stages"] button');
    await expect(stageButtons).toHaveCount(4);
    await expect(stageButtons.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(stageButtons.nth(0)).toHaveAttribute(
      "aria-label",
      "Stage 1: Yard"
    );
    await expect(stageButtons.nth(1)).toHaveAttribute("aria-pressed", "false");
  });

  test("Data pages open without errors and without asking a server", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/") || !/^(blob|data):|127\.0\.0\.1|localhost/.test(r.url())) outside.push(r.url());
    });
    for (const route of ["/", "/graph", "/root-cause", "/impact", "/reports", "/trace", "/experiments"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("main [role=alert]"), `error shown on ${route}`).toHaveCount(0);
    }
    expect(outside).toEqual([]);
  });

  test("From a photo to a held batch, saved after a reload", async ({ page }) => {
    await page.goto("/studio");
    await page.getByRole("button", { name: "Scratches" }).click();
    await expect(page.getByRole("heading", { name: "Defect found: scratches" })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Which batch is it from?").selectOption({ label: "BTH-2026-119, VH-72 CNC Housing" });
    await page.getByRole("button", { name: "Save as defective" }).click();
    await expect(page.getByText("2 of its 13 inspected parts have now failed")).toBeVisible();
    await page.getByRole("button", { name: "Hold this batch" }).click();
    await expect(page.getByText("on hold and will not ship")).toBeVisible();

    await page.goto("/");
    await expect(page.getByText("19 of its 61 inspected parts were defective")).toBeVisible();
    await expect(page.getByRole("button", { name: "Clear BTH-2026-119 after inspection" })).toBeVisible();
    await page.getByRole("button", { name: /^Hold all 2/ }).click();
    await expect(page.getByText("2 batches on hold")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /^Hold all 2/ })).toBeVisible();

    await page.getByRole("button", { name: "Start the demo again" }).click();
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByText("18 of its 60 inspected parts were defective")).toBeVisible();
  });

  test("The history undoes a change, and the letter and summary follow the records", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Share summary" }).click();
    await expect(page.getByRole("textbox")).toHaveValue(/Do not ship: 3 batches/);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("tab", { name: "Control chart" }).click();
    await expect(page.getByText(/^3 days set off the alarm/)).toBeVisible();
    await page.getByRole("button", { name: /^Hold all 3/ }).click();
    // The app confirms a change once it is saved.
    await expect(page.getByRole("status").getByText("3 batches on hold")).toBeVisible();

    await page.goto("/history");
    await expect(page.locator("main").getByText("3 batches on hold")).toBeVisible();
    await page.locator("main").getByRole("button", { name: "Undo" }).click();
    await expect(page.locator("main").getByText(/^Undone/)).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Hold all 3/ })).toBeVisible();

    await page.goto("/supplier-letter");
    const letter = page.getByLabel("Text of the letter");
    await expect(letter).toHaveValue(/18 of 60 inspected parts failed/);
    await page.getByLabel("Your name").fill("Asha Rao");
    await expect(letter).toHaveValue(/Asha Rao/);
    await expect(page.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", /Asha%20Rao/);
  });

  test("A held batch cannot leave without a check or a reason", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Clear BTH-2026-118 after inspection" }).click();
    const dialog = page.getByRole("dialog", { name: "BTH-2026-118 is not ready to ship" });
    await expect(dialog.getByText(/Inspect the other 168 parts/)).toBeVisible();
    await dialog.getByRole("button", { name: "Clear anyway" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox").fill("Sorted by hand");
    await dialog.getByRole("button", { name: "Clear anyway" }).click();
    await expect(page.getByText("BTH-2026-118 cleared without a complete check: Sorted by hand")).toBeVisible();
  });

  test("A backup can be downloaded and restored", async ({ page }) => {
    await page.goto("/history", { waitUntil: "networkidle" });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download backup" }).click();
    const path = await (await download).path();
    await page.locator('input[type="file"]').setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: await readFile(path),
    });
    await expect(page.getByLabel("Select plant")).toContainText("PrecisionForge, Plant A (restored)");
    await page.goto("/");
    await expect(page.getByText("18 of its 60 inspected parts were defective")).toBeVisible();
  });

  test("A wrong address explains itself", async ({ page }) => {
    await page.goto("/nothing-here");
    await expect(page.getByRole("heading", { name: "There is no page here" })).toBeVisible();
  });

  test("A spreadsheet on the photo page leads to the import page", async ({ page }) => {
    await page.goto("/studio", { waitUntil: "networkidle" });
    await page.locator('input[type="file"]').setInputFiles("e2e/inspection-log.xlsx");
    await page.getByRole("link", { name: "Import this sheet" }).click();
    await expect(page.getByRole("heading", { name: "Import your records" })).toBeVisible();
  });

  test("An added action shows up in the list and can be started", async ({ page }) => {
    await page.goto("/actions", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add an action" }).click();
    await page.getByLabel("What needs to be done").fill("Check the coolant filter");
    await page.getByLabel("Who does it").fill("Ravi");
    await page.getByRole("button", { name: "Add action", exact: true }).click();
    await page.getByRole("button", { name: "Check the coolant filter" }).click();
    const drawer = page.getByRole("dialog", { name: "Check the coolant filter" });
    await drawer.getByRole("button", { name: "In progress" }).click();
    await expect(drawer.getByRole("button", { name: "In progress" })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("row", { name: /Check the coolant filter/ })).toContainText("In progress");
  });

  test("A real factory's sheet: the app asks what the results mean, then names the machine", async ({ page }) => {
    await page.goto("/import", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add your plant" }).click();
    await page.getByLabel("Plant name").fill("My printing plant");
    await page.getByRole("button", { name: "Add plant" }).click();
    await page.locator("input[type=file]").setInputFiles("public/plants/printing-plant.csv");
    await expect(page.getByText("Answer the question above first.")).toBeVisible();
    await page.getByRole("group", { name: "Meaning of noband" }).getByRole("button", { name: "Good part" }).click();
    await page.getByRole("group", { name: "Meaning of band", exact: true }).getByRole("button", { name: "Bad part" }).click();
    await page.getByRole("button", { name: "Add 540 rows" }).click();
    await expect(page.getByText("540 rows added.")).toBeVisible();
    await page.getByRole("link", { name: "See the dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Check machine 815 first" })).toBeVisible();
    await expect(page.getByText("Were good parts still written down after 24 Nov 1991?")).toBeVisible();
    await page.goto("/machine-settings");
    await expect(page.getByRole("heading", { name: "Everything that was compared" })).toBeVisible();
  });

  test("Every page survives a switch to a plant with other records", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
    for (const route of ALL_ROUTES.filter((r) => r !== "/studio")) {
      await page.goto(route, { waitUntil: "networkidle" });
      const plants = page.getByLabel("Select plant");
      for (const id of ["real_printing_plant", "fac_apex_castings", "fac_precision_forge"]) {
        await plants.selectOption(id);
        await page.waitForTimeout(150);
      }
      await expect(page.locator("main h1").first()).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("Replay shows the dashboard as of the first warning, then returns to today", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /first warning/ }).click();
    await expect(page.getByText("4 of its 12 inspected parts were defective")).toBeVisible();
    await page.getByRole("button", { name: "Replay day by day" }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Replay day by day" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("18 of its 60 inspected parts were defective")).toBeVisible();
  });

  test("A visitor adds a plant and imports an Excel file into it", async ({ page }) => {
    await page.goto("/import", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add your plant" }).click();
    await page.getByLabel("Plant name").fill("Sharma Engineering");
    await page.getByRole("button", { name: "Add plant" }).click();
    await expect(page.getByLabel("Select plant")).toContainText("Sharma Engineering");
    await page.locator('input[type="file"]').setInputFiles("e2e/inspection-log.xlsx");
    await expect(page.getByRole("heading", { name: "40 rows ready to add" })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await page.getByRole("button", { name: "Add 40 rows" }).click();
    await page.getByRole("link", { name: "See the dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Check material lot HEAT-22 first" })).toBeVisible();
  });

  test("Floor plan shows the details of the selected machine", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const machine = page.getByRole("button", { name: /MCH-PRS-03/ });
    await machine.click();
    await expect(machine).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: /Amada/ })).toBeVisible();
  });

  test("The visitor can skip to the dashboard from inside the plant", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Walk into the plant" }).click();
    await page.getByRole("button", { name: "Skip to dashboard" }).click();
    await expect(page.getByRole("heading", { name: /Check material lot/ })).toBeInViewport();
  });

  test("Checks photos on the device", async ({ page }) => {
    await page.goto("/studio");
    for (const [sample, verdict] of [["Scratches", "scratches"], ["Patches", "patches"], ["Inclusion", "inclusion"]]) {
      await page.getByRole("button", { name: sample }).click();
      await expect(page.getByRole("heading", { name: `Defect found: ${verdict}` })).toBeVisible({ timeout: 30_000 });
    }
    // The detector was never taught cracks, so a miss must not read as a pass.
    await page.locator('input[type="file"]').first().setInputFiles("public/plants/media/sample_crack_flange.png");
    await expect(page.getByText("This is not a pass")).toBeVisible();

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("Reduced motion shows still scenes and never starts the 3D canvas", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Stage 4: Trace" }).click();
    await expect(page.getByText("Back to the source")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
  });

  test("Phones get stills made for their shape", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 860 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const shown = await page.locator('[aria-label="Plant walkthrough"] img').first().evaluate((img: HTMLImageElement) => img.currentSrc);
    expect(shown).toContain("approach-phone.webp");
  });

  test("Without 3D, the walk shows the stills one after the other", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Walk into the plant" }).click();
    for (const title of ["On the shop floor", "At the inspection cell", "Back to the source"]) {
      await expect(page.getByText(title)).toBeVisible();
    }
  });

  test("Trace names the selected plant's own suspects", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Stage 4: Trace" }).click();
    const caption = page.getByRole("region", { name: "Plant walkthrough" }).getByText(/^Parts from .* fail/);
    const first = await caption.textContent();
    await page.getByLabel("Select plant").selectOption({ index: 1 });
    await expect(caption).not.toHaveText(first ?? "");
  });

  test("Keyboard-only navigation shows visible focus and skips to main content", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/batches", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("main", { timeout: 15_000 });

    await page.keyboard.press("Tab");
    const firstFocused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? { tag: el.tagName, text: el.textContent?.trim() } : null;
    });
    expect(firstFocused?.tag).toBe("A");

    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
    }
    const activeInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return {
        tag: el.tagName,
        width: rect.width,
        height: rect.height,
        outlineStyle: style.outlineStyle,
        boxShadow: style.boxShadow,
      };
    });
    expect(activeInfo).not.toBeNull();
    expect(activeInfo!.width).toBeGreaterThan(0);
    expect(
      activeInfo!.outlineStyle !== "none" || activeInfo!.boxShadow !== "none"
    ).toBe(true);
  });

  test("RecordDetailDrawer opens with role=dialog and closes on Escape", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/batches", { waitUntil: "networkidle" });
    await page.locator("table tbody tr").first().click();
    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("Responsive mobile viewport (375px) has no horizontal overflow on key routes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const route of ["/", "/batches", "/studio", "/graph"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("main", { timeout: 15_000 });
      await page.waitForTimeout(350);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow on ${route} at 375px`).toBeLessThanOrEqual(4);
    }
  });

  test("ReactFlow nodes on /graph expose non-empty accessible names", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/graph", { waitUntil: "networkidle" });
    await page.waitForSelector(".react-flow__node", { timeout: 15_000 });
    const nodeLabels = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".react-flow__node")).map((el) =>
        (el.getAttribute("aria-label") || "").trim()
      )
    );
    expect(nodeLabels.length).toBeGreaterThan(0);
    expect(nodeLabels.every((lbl) => lbl.length > 0)).toBe(true);
  });

  test("/batches has no horizontal page overflow at 200% text resize", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/batches", { waitUntil: "networkidle" });
    await page.waitForSelector("table tbody tr", { timeout: 15_000 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "32px";
    });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(4);
  });
});
