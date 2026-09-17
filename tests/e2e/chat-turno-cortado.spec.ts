import { test, expect, type Page } from "@playwright/test";

import { openNewChat } from "../helpers/chat";
import {
  mockChatStream,
  mockChatStreamColgado,
  mockChatStreamCortado,
  singleProposalEvents,
  toolSinRespuestaEvents,
} from "../helpers/mocks";

/**
 * EL TURNO QUE NO TERMINA — verificado en pantalla, sin gastar un token.
 *
 * El 2026-08-27 el coach vio dos veces esto: el chip «Ejecutando <tool>…» con
 * el contador subiendo, quieto para siempre, y un mensaje guardado de CERO
 * caracteres. Dos llamadas, $2,58 — el 44,3 % del gasto de la app en toda su
 * vida.
 *
 * La IA está sin crédito (`insufficient_quota`), así que estos tests usan
 * DOBLES: un `/api/chat` que anuncia una tool y se corta, y otro que no
 * contesta para poder pulsar «Detener». La forma de los eventos es la misma
 * que emite `streamText().toUIMessageStreamResponse()` — lo que el cliente ve
 * es idéntico.
 *
 * Todos son `@flow`: cuestan cero.
 */

const PROMPT = "añádeme una columna más larga a esta rejilla, solo propónmela";

/** El hilo. Todo lo que se comprueba tiene que estar DENTRO del log. */
function hilo(page: Page) {
  return page.getByRole("log");
}

/**
 * Captura la pantalla con el último mensaje A LA VISTA.
 *
 * El auto-scroll del hilo (`scrollTop = scrollHeight`) deja el contenido por
 * encima del viewport en la ventana del test, y la captura salía en negro aun
 * con el DOM correcto. Esto es del arnés, no de la app.
 */
async function capturar(page: Page, nombre: string) {
  const ultimo = hilo(page).locator("> div > div").last();
  await ultimo.scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: `tests/e2e/_shots/${nombre}.png` });
}

async function enviar(page: Page, texto = PROMPT) {
  const composer = await openNewChat(page);
  await composer.fill(texto);
  await page.keyboard.press("Enter");
}

test.describe("Turno cortado @flow @auth-required", () => {
  test.skip(
    !process.env["E2E_USER_EMAIL"] || !process.env["E2E_USER_PASSWORD"],
    "Requiere usuario test autenticado",
  );
  test.setTimeout(180_000);

  test("el chip de una tool que nunca responde DEJA de girar", async ({
    page,
  }) => {
    await mockChatStreamCortado(page, toolSinRespuestaEvents());
    await enviar(page);

    // El estado que faltaba: la tool queda dicha, no girando.
    const cortada = hilo(page).getByTestId("tool-cortada");
    await expect(cortada).toBeVisible({ timeout: 30_000 });
    await expect(cortada).toHaveAttribute("data-estado", "sin-respuesta");
    await expect(cortada).toContainText("grow_cell_matrix");
    await expect(cortada).toContainText(/se cort[oó] sin respuesta/i);

    // Y el spinner se ha ido: ningún «Ejecutando…» sobrevive al corte.
    await expect(hilo(page).getByText(/^Ejecutando/)).toHaveCount(0);

    await capturar(page, "turno-cortado-1-chat-tool-sin-respuesta");
  });

  test("un turno de CERO caracteres dice qué ha pasado", async ({ page }) => {
    // Lo que el coach vio el 27-ago: nada. Ni texto, ni tool, ni error.
    await mockChatStreamCortado(page, []);
    await enviar(page);

    await expect(
      hilo(page).getByText(/no te he respondido|se ha cortado/i).first(),
    ).toBeVisible({ timeout: 30_000 });

    await capturar(page, "turno-cortado-2-chat-burbuja-vacia");
  });

  test("«Detener» deja marca, y distinta de «se colgó»", async ({ page }) => {
    await mockChatStreamColgado(page, 60_000);
    await enviar(page);

    // Mientras el turno está vivo, el botón es «Detener».
    const detener = page.getByRole("button", { name: /detener|parar|stop/i });
    await expect(detener).toBeVisible({ timeout: 30_000 });
    await capturar(page, "turno-cortado-3-chat-antes-de-detener");

    await detener.click();

    // LO QUE ANTES NO PASABA: queda escrito quién paró esto.
    await expect(
      hilo(page).getByText(/has parado la respuesta/i).first(),
    ).toBeVisible({ timeout: 20_000 });

    await capturar(page, "turno-cortado-4-chat-detener-deja-marca");
  });

  test("un turno SANO no se marca como cortado (sin falsos positivos)", async ({
    page,
  }) => {
    // La regresión que más daño haría: avisar de corte en turnos buenos.
    await mockChatStream(
      page,
      singleProposalEvents({}, "He preparado esta propuesta para Miguel."),
    );
    await enviar(page, "propónme algo");

    await expect(
      hilo(page).getByText(/He preparado esta propuesta/i).first(),
    ).toBeVisible({ timeout: 30_000 });

    // Ni chip de corte, ni aviso, ni spinner colgado.
    await expect(hilo(page).getByTestId("tool-cortada")).toHaveCount(0);
    await expect(hilo(page).getByText(/se ha cortado/i)).toHaveCount(0);
    await expect(hilo(page).getByText(/has parado la respuesta/i)).toHaveCount(0);
    await expect(hilo(page).getByText(/^Ejecutando/)).toHaveCount(0);

    await capturar(page, "turno-cortado-5-chat-turno-sano");
  });

  test("recargar NO resucita el spinner de una tool colgada", async ({
    page,
  }) => {
    // El chip eterno sobrevivía a recargar: `hydrateInitialMessages` devolvía
    // la tool a `input-available` y el contador empezaba otra vez desde cero.
    await mockChatStreamCortado(page, toolSinRespuestaEvents());
    await enviar(page);
    await expect(hilo(page).getByTestId("tool-cortada")).toBeVisible({
      timeout: 30_000,
    });

    const url = page.url();
    await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
    expect(page.url()).toBe(url);

    // Tras recargar: nada gira. (Si el servidor no llegó a persistir la tool,
    // el hilo sale limpio — que también es correcto; lo prohibido es el
    // spinner.)
    await expect(hilo(page).getByText(/^Ejecutando/)).toHaveCount(0);

    await capturar(page, "turno-cortado-6-chat-tras-recargar");
  });
});
