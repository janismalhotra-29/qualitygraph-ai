import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ALL_ROUTES = [
  "/",
  "/actions",
  "/batches",
  "/experiments",
  "/factories",
  "/graph",
  "/impact",
  "/import",
  "/inspections",
  "/intelligence",
  "/investigation",
  "/machines",
  "/materials",
  "/reports",
  "/root-cause",
  "/studio",
  "/suppliers",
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
          .filter((el) => {
            const style = window.getComputedStyle(el);
            return style.display !== "none" && style.visibility !== "hidden";
          })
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

  test("With the server down, the dashboard and data pages still work from saved data", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Walk into the plant" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Check material lot/ })).toBeVisible();
    await expect(page.getByText("Showing saved demo data")).toBeVisible();

    await page.goto("/inspections?view=records", { waitUntil: "domcontentloaded" });
    await expect(page.locator("tbody tr").first()).toBeVisible();
    for (const route of ["/graph", "/root-cause", "/impact", "/reports", "/intelligence?tab=blast", "/experiments"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("main [role=alert]"), `error shown on ${route}`).toHaveCount(0);
    }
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

  test("Checks a photo on the device, with the server down", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/studio");
    for (const [sample, verdict] of [["Scratches", "scratches"], ["Patches", "patches"], ["Inclusion", "inclusion"]]) {
      await page.getByRole("button", { name: sample }).click();
      await expect(page.getByRole("heading", { name: `Defect found: ${verdict}` })).toBeVisible({ timeout: 30_000 });
    }
    // The detector was never taught cracks, so a miss must not read as a pass.
    await page.locator('input[type="file"]').first().setInputFiles("public/demo-data/media/sample_crack_flange.png");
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
    await page.goto("/batches?view=batches", { waitUntil: "networkidle" });
    for (let attempt = 0; attempt < 2; attempt++) {
      if (await page.locator("table tbody tr.qg-table-row").first().isVisible().catch(() => false)) {
        break;
      }
      await page.reload({ waitUntil: "networkidle" });
    }
    await page.waitForSelector("table tbody tr.qg-table-row", { timeout: 15_000 });

    const firstRow = page.locator("table tbody tr.qg-table-row").first();
    await firstRow.click();

    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden({ timeout: 5_000 });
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

  test("/batches?view=batches has no horizontal page overflow at 200% text resize", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/batches?view=batches", { waitUntil: "networkidle" });
    await page.waitForSelector("table tbody tr.qg-table-row", { timeout: 15_000 });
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
