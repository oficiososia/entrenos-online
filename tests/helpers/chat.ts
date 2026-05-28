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

/**
 * Timeout para esperar respuestas REALES de GPT-5. Las llamadas con tools
 * (list_my_athletes, search_workouts, propose_*) tardan habitualmente 20-30s,
 * y se han observado picos cercanos a 30s. 90s deja margen de sobra sin colgar
 * la suite indefinidamente.
 */
export const AI_REPLY_TIMEOUT = 90_000;

/**
 * Espera a que el asistente produzca una respuesta visible en el thread.
 *
 * El DOM NO expone `data-message-role`/`data-role` en los mensajes del
 * assistant (ver components/chat/chat-message.tsx). El thread es el contenedor
 * `role="log"`; los mensajes del assistant son burbujas de texto con clase
 * `bg-muted` (vs. `bg-primary` del usuario) y/o cards de propuesta.
 *
 * Como no hay un selector estable por rol para "mensaje del assistant",
 * esperamos a que aparezca CUALQUIER señal de respuesta del asistente:
 *  - una ProposalCard (botón "Aceptar propuesta"), o
 *  - un ProposalBatchCard (texto "Plan propuesto"), o
 *  - el indicador "Pensando…" desaparece y queda texto del asistente.
 *
 * Para aserciones más específicas, los tests siguen usando locators directos
 * (texto esperado, botón "Aceptar propuesta", etc.) con AI_REPLY_TIMEOUT.
 *
 * @param expectedTextPattern Patrón opcional de texto que debe contener la
 *   respuesta del asistente (p. ej. el nombre del atleta).
 */
export async function waitForAssistantReply(
  page: Page,
  expectedTextPattern?: RegExp,
): Promise<void> {
  const log = page.getByRole("log");

  if (expectedTextPattern) {
    await expect(
      log.getByText(expectedTextPattern).first(),
    ).toBeVisible({ timeout: AI_REPLY_TIMEOUT });
    return;
  }

  // Sin patrón concreto: esperamos a que el indicador "Pensando…" desaparezca,
  // señal de que el stream terminó y hay respuesta renderizada.
  await expect(log.getByText(/pensando…/i)).toHaveCount(0, {
    timeout: AI_REPLY_TIMEOUT,
  });
}
