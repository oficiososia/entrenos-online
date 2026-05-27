import { test, expect } from "@playwright/test";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];
const runAi = process.env["RUN_AI_TESTS"] === "true";

test.describe("Chat IA @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  test("/chat muestra empty state con starter prompts", async ({ page }) => {
    // Act
    await page.goto("/chat");

    // Assert — al menos 1 starter prompt visible
    const starters = page.getByRole("button").filter({
      hasText: /(asígname|crea|propón|genera|plan|entreno)/i,
    });
    await expect(starters.first()).toBeVisible({ timeout: 10_000 });
  });

  test("click en starter prefilla el composer", async ({ page }) => {
    // Arrange
    await page.goto("/chat");
    const starter = page
      .getByRole("button")
      .filter({ hasText: /(asígname|crea|propón|genera|plan)/i })
      .first();
    if ((await starter.count()) === 0) test.skip();

    // Act
    const starterText = (await starter.textContent()) ?? "";
    await starter.click();

    // Assert — el composer (textarea) contiene el texto del starter.
    const composer = page.getByRole("textbox").last();
    const value = (await composer.inputValue()).trim();
    expect(value.length).toBeGreaterThan(0);
    // El texto del prompt suele coincidir parcialmente.
    expect(starterText.toLowerCase()).toContain(value.slice(0, 5).toLowerCase());
  });

  test("@ai-required envía un prompt simple y recibe respuesta", async ({
    page,
  }) => {
    test.skip(!runAi, "Requiere RUN_AI_TESTS=true (gasta crédito OpenAI)");

    await page.goto("/chat");
    const composer = page.getByRole("textbox").last();
    await composer.fill("Hola, responde con una palabra: ok");
    await page.keyboard.press("Enter");

    // Espera respuesta del asistente (algún texto nuevo en la conversación).
    await expect(
      page.locator('[data-role="assistant"], [data-message-role="assistant"]'),
    ).toBeVisible({ timeout: 30_000 });
  });
});
