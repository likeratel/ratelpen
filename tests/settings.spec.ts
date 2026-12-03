import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/?view=settings");
  await expect(
    page.getByRole("heading", { name: "ratelpen Settings" }),
  ).toBeVisible();
});

test("records a shortcut and saves the settings", async ({ page }) => {
  const field = page.getByLabel("Toggle draw mode", { exact: true });
  await expect(field).toHaveValue("Alt+Tab");

  await field.click();
  await page.keyboard.press("Alt+Shift+KeyK");
  await expect(field).toHaveValue("Alt+Shift+K");

  await page.getByLabel("Disappear after (seconds)").fill("8");
  await expect(page.getByText("Unsaved changes")).toBeVisible();

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
});

test("rejects a shortcut without a modifier", async ({ page }) => {
  const field = page.getByLabel("Clear all screens", { exact: true });
  await field.click();
  await page.keyboard.press("KeyK");
  await expect(field).toHaveValue("Alt+Shift+C");
  await expect(page.getByRole("alert")).toContainText(
    "Add Command, Control or Option/Alt",
  );
});

test("disables a shortcut with the clear button", async ({ page }) => {
  await page.getByRole("button", { name: "Disable Toggle spotlight" }).click();
  await expect(
    page.getByLabel("Toggle spotlight", { exact: true }),
  ).toHaveValue("");
});

test("blocks saving out-of-range values", async ({ page }) => {
  await page.getByLabel("Radius (px)").fill("5");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Fix the highlighted fields before saving."),
  ).toBeVisible();
  await expect(
    page.getByText("Enter a whole number from 20 to 300."),
  ).toBeVisible();
});

test("shows the core's error when a shortcut is unavailable", async ({
  page,
}) => {
  const field = page.getByLabel("Toggle draw mode", { exact: true });
  await field.click();
  await page.keyboard.press("ControlOrMeta+KeyQ");
  await expect(field).toHaveValue("CmdOrCtrl+Q");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "already used by another app",
  );
});

test("rebinds a drawing key and saves it", async ({ page }) => {
  const first = page.getByLabel("Pen, key 1", { exact: true });
  await expect(first).toHaveValue("P");

  await first.click();
  await page.keyboard.press("KeyQ");
  await expect(first).toHaveValue("Q");

  const second = page.getByLabel("Pen, key 2", { exact: true });
  await second.click();
  await page.keyboard.press("Alt+KeyP");
  await expect(second).not.toHaveValue("");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  const saved = await page.evaluate(
    () => window.__ratelpenFake?.snapshot().settings.drawKeys.pen,
  );
  expect(saved).toEqual(["Q", "Alt+P"]);
});

test("refuses a reserved drawing key", async ({ page }) => {
  const field = page.getByLabel("Eraser, key 1", { exact: true });
  await field.click();
  await page.keyboard.press("Digit3");
  await expect(field).toHaveValue("E");
  await expect(page.getByRole("alert")).toContainText("That key is fixed");
});

test("blocks saving a drawing key used twice, until reset", async ({
  page,
}) => {
  const field = page.getByLabel("Line, key 1", { exact: true });
  await field.click();
  await page.keyboard.press("KeyH");
  await expect(
    page.getByText("Each drawing key can be used only once."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Fix the highlighted fields before saving."),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Reset drawing keys to defaults" })
    .click();
  await expect(field).toHaveValue("L");
  await expect(
    page.getByText("Each drawing key can be used only once."),
  ).toHaveCount(0);
});

test("removes a drawing key with its clear button", async ({ page }) => {
  await page.getByRole("button", { name: "Remove Fading ink, key 1" }).click();
  await expect(
    page.getByLabel("Fading ink, key 1", { exact: true }),
  ).toHaveValue("");
});

test("lists the scissors and clear keys", async ({ page }) => {
  await expect(page.getByLabel("Scissors, key 1", { exact: true })).toHaveValue(
    "D",
  );
  await expect(page.getByLabel("Eraser, key 1", { exact: true })).toHaveValue(
    "E",
  );
  const clear = page.getByLabel(
    "Delete the selection, or clear all screens, key 2",
    { exact: true },
  );
  await expect(clear).toHaveValue("");
});

test("chooses what leaving draw mode does to the drawings", async ({
  page,
}) => {
  const choice = page.getByLabel("When leaving draw mode");
  await expect(choice).toHaveValue("hide");
  await choice.selectOption({ label: "Keep them on screen" });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  const saved = await page.evaluate(
    () => window.__ratelpenFake?.snapshot().settings.exitDrawings,
  );
  expect(saved).toBe("keep");
});

test("lists the select tool with V and the selection keys", async ({
  page,
}) => {
  await expect(page.getByLabel("Select, key 1", { exact: true })).toHaveValue(
    "V",
  );
  const fixed = page.locator(".key-table");
  await expect(fixed).toContainText("Copy the selection");
  await expect(fixed).toContainText("Paste (on this screen)");
  await expect(fixed).toContainText("Nudge the selection 1 px (Shift: 10 px)");
});

test("refuses an arrow key or the copy key as a drawing key", async ({
  page,
}) => {
  const field = page.getByLabel("Pen, key 2", { exact: true });
  await field.click();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("alert")).toContainText("That key is fixed");
  await expect(field).toHaveValue("");
  await field.click();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(field).toHaveValue("");
});
