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

  test("FactoryHeroStory stage buttons expose aria-pressed and aria-label", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "networkidle" });
    for (let attempt = 0; attempt < 2; attempt++) {
      const stages = page.locator('[aria-label="Walkthrough stages"]');
      if (await stages.isVisible().catch(() => false)) break;
      const retryBtn = page.getByRole("button", { name: "Retry Connection" });
      if (await retryBtn.isVisible().catch(() => false)) {
        await retryBtn.click();
        await page.waitForLoadState("networkidle");
      } else {
        await page.waitForTimeout(500);
      }
    }
    await page.waitForSelector('[aria-label="Walkthrough stages"]', { timeout: 15_000 });

    const stageButtons = page.locator('[aria-label="Walkthrough stages"] button');
    await expect(stageButtons).toHaveCount(4);
    await expect(stageButtons.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(stageButtons.nth(0)).toHaveAttribute(
      "aria-label",
      /Stage 01: Facility Exterior Approach/
    );
    await expect(stageButtons.nth(1)).toHaveAttribute("aria-pressed", "false");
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
