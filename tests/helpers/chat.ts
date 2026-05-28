import { expect, type Locator, type Page } from "@playwright/test";

/**
 * El composer del chat (Textarea con placeholder "Pregúntame…") vive en
 * `/chat/[id]`, NO en el índice `/chat`. El índice solo lista conversaciones y
 * ofrece el botón "Nueva conversación" (NewConversationButton), que hace un
 * insert + `redirect("/chat/[id]")` vía server action.
 *
 * Estrategia (Opción A — flujo de UI realista): vamos a `/chat`, pulsamos
 * "Nueva conversación" y esperamos el redirect a la conversación nueva, donde
 * ya está montado el composer y el empty state con los starter prompts.
 *
 * Devuelve el locator del composer (textarea) ya visible y listo para escribir.
 */
export async function openNewChat(page: Page): Promise<Locator> {
  await page.goto("/chat");
  await page
    .getByRole("button", {
      name: /nueva conversaci[oó]n|empieza una conversaci[oó]n/i,
    })
    .first()
    .click();
  // Espera el redirect a la conversación concreta.
  await page.waitForURL(/\/chat\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
  const composer = page.getByPlaceholder(/Pregúntame/i);
  await expect(composer).toBeVisible({ timeout: 10_000 });
  return composer;
}

/**
 * Locator de los starter prompts del empty state, restringido al contenedor
 * con role="log" (el thread) para no capturar otros botones de la página
 * (Enviar, FAB, etc.).
 */
export function starterPrompts(page: Page): Locator {
  return page
    .getByRole("log")
    .getByRole("button")
    .filter({
      hasText: /(genera la semana|sug[ií]ereme|para miguel|c[oó]mo va)/i,
    });
}
