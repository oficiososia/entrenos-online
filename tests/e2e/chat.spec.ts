import { test, expect } from "@playwright/test";

import {
  AI_REPLY_TIMEOUT,
  openNewChat,
  starterPrompts,
  waitForAssistantReply,
} from "../helpers/chat";

const hasAuth =
  !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];
const runAi = process.env["RUN_AI_TESTS"] === "true";

test.describe("Chat IA @auth-required", () => {
  test.skip(!hasAuth, "Requiere usuario test autenticado");

  // El índice /chat puede listar muchas conversaciones y tardar bastante en
  // compilar/hidratarse en frío; el server action de "Nueva conversación"
  // revalida esa página antes de redirigir. Damos margen amplio por encima del
  // default (60s) — openNewChat reintenta la navegación hasta 3 veces.
  test.setTimeout(180_000);

  test("la conversación nueva muestra empty state con starter prompts", async ({
    page,
  }) => {
    // El composer y los starter prompts viven en `/chat/[id]`, no en el índice.
    await openNewChat(page);

    // Assert — al menos 1 starter prompt visible (conversación vacía).
    await expect(starterPrompts(page).first()).toBeVisible({ timeout: 10_000 });
  });

  test("click en starter prefilla el composer", async ({ page }) => {
    // Arrange
    const composer = await openNewChat(page);
    const starter = starterPrompts(page).first();
    await expect(starter).toBeVisible({ timeout: 10_000 });

    // Act
    const starterText = (await starter.textContent())?.trim() ?? "";
    await starter.click();

    // Assert — el click prefilla el composer (vía setComposerPrefill →
    // useEffect). Es asíncrono: esperamos a que el textarea tenga valor.
    await expect(composer).not.toHaveValue("", { timeout: 5_000 });
    const value = (await composer.inputValue()).trim();
    expect(value.length).toBeGreaterThan(0);
    // El texto del prompt suele coincidir parcialmente con el valor prefillado.
    expect(starterText.toLowerCase()).toContain(value.slice(0, 8).toLowerCase());
  });

  test("@ai-required envía un prompt simple y recibe respuesta", async ({
    page,
  }) => {
    test.skip(!runAi, "Requiere RUN_AI_TESTS=true (gasta crédito OpenAI)");
    // Las respuestas reales de GPT-5 (incluso simples) pueden tardar >30s con
    // el preámbulo de tools del system prompt. Damos margen amplio al test.
    test.setTimeout(120_000);

    const composer = await openNewChat(page);
    await composer.fill("Hola, responde con una palabra: ok");
    await page.keyboard.press("Enter");

    // Espera respuesta del asistente. El DOM no marca los mensajes con
    // data-role/data-message-role; esperamos a que el indicador "Pensando…"
    // desaparezca (stream terminado) y a que aparezca texto del asistente.
    await waitForAssistantReply(page);
    await expect(page.getByRole("log").getByText(/ok/i).first()).toBeVisible({
      timeout: AI_REPLY_TIMEOUT,
    });
  });
});
