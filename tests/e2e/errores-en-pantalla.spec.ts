import { test, expect, type Page } from "@playwright/test";

import { openNewChat } from "../helpers/chat";
import { mockChatStream } from "../helpers/mocks";

/**
 * LO QUE EL ENTRENADOR VE CUANDO LA IA FALLA — comprobado en pantalla, sin
 * gastar un token.
 *
 * El caso: la cuenta de OpenAI está SIN CRÉDITO (`insufficient_quota`), y un
 * globo del chat pintó el error tal cual — en inglés y con el enlace de
 * facturación. Había DOS caminos de error en `/api/chat` y solo uno pasaba por
 * la traducción:
 *
 *   - `createUIMessageStream({ onError })` → cubre lo que se lanza dentro de
 *     `execute`. Ése sí tenía frase en español.
 *   - `result.toUIMessageStream()` → el stream DEL MODELO, que iba SIN
 *     `onError` y por tanto usaba el default del SDK (`getErrorMessage`:
 *     `error.message` tal cual, o `JSON.stringify(error)` para los errores de
 *     tool que ejecuta el proveedor).
 *
 * Estos tests atacan el SEGUNDO camino, que es el que se escapaba, y lo hacen
 * con DOBLES: un `/api/chat` que emite exactamente los eventos que emitía el
 * SDK con el error crudo dentro. Si la puerta (`lib/errores.ts`) está bien
 * cableada, en pantalla no queda ni una palabra en inglés.
 *
 * Coste: cero. Son `@flow`.
 */

/**
 * El texto LITERAL que `@ai-sdk/openai` pone en `error.message` cuando la
 * cuenta se queda sin saldo. No es inventado: el proveedor hace
 * `errorToMessage: (data) => data.error.message` sobre el cuerpo de OpenAI
 * (node_modules/@ai-sdk/openai/dist/index.js:52). Esto es, palabra por
 * palabra, lo que el entrenador tenía delante.
 */
const CRUDO_SIN_CREDITO =
  "You exceeded your current quota, please check your plan and billing details. " +
  "For more information on this error, read the docs: " +
  "https://platform.openai.com/docs/guides/error-codes/api-errors.";

const PROMPT = "genérame una sesión de natación de una hora";

function hilo(page: Page) {
  return page.getByRole("log");
}

/**
 * Captura con el último mensaje A LA VISTA. El auto-scroll del hilo deja el
 * contenido por encima del viewport en la ventana del test y la captura sale
 * en negro aunque el DOM esté bien. Es del arnés, no de la app.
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

/** Una tool que revienta con el error crudo del proveedor. */
function toolQueRevientaEvents(toolName = "generate_swim_session"): object[] {
  return [
    { type: "tool-input-start", toolCallId: "call-quota", toolName },
    { type: "tool-input-available", toolCallId: "call-quota", toolName, input: {} },
    {
      type: "tool-output-error",
      toolCallId: "call-quota",
      toolName,
      errorText: CRUDO_SIN_CREDITO,
    },
    { type: "finish" },
  ];
}

/** El stream entero que revienta con el error crudo del proveedor. */
function streamQueRevientaEvents(): object[] {
  return [{ type: "error", errorText: CRUDO_SIN_CREDITO }, { type: "finish" }];
}

test.describe("Errores de IA en pantalla @flow @auth-required", () => {
  test.skip(
    !process.env["E2E_USER_EMAIL"] || !process.env["E2E_USER_PASSWORD"],
    "Requiere usuario test autenticado",
  );
  test.setTimeout(180_000);

  test("una tool sin crédito NO enseña el error de OpenAI", async ({ page }) => {
    await mockChatStream(page, toolQueRevientaEvents());
    await enviar(page);

    const log = hilo(page);

    // Lo que tiene que leer: que es falta de saldo, que NO es un fallo de la
    // app, y que lo arregla él recargando.
    await expect(log.getByText(/se ha quedado sin saldo/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(log).toContainText(/no es un fallo de la aplicaci[oó]n/i);
    await expect(log).toContainText(/cr[eé]dito/i);

    // Y lo que NO puede quedar en pantalla: ni una palabra del error original.
    await expect(log).not.toContainText("quota");
    await expect(log).not.toContainText("billing");
    await expect(log).not.toContainText("exceeded");
    await expect(log).not.toContainText("platform.openai.com");

    await capturar(page, "errores-1-tool-sin-credito");
  });

  test("el stream entero sin crédito tampoco lo enseña", async ({ page }) => {
    await mockChatStream(page, streamQueRevientaEvents());
    await enviar(page);

    const log = hilo(page);
    await expect(log.getByText(/se ha quedado sin saldo/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(log).not.toContainText(/quota|billing|exceeded|openai\.com/i);

    await capturar(page, "errores-2-stream-sin-credito");
  });

  test("la IA saturada dice que ESPERE, no que recargue", async ({ page }) => {
    // El mismo 429 de OpenAI significa dos cosas distintas según el cuerpo, y
    // lo que el entrenador tiene que hacer es lo contrario en cada caso. Si
    // esto se rompe, le estaremos diciendo que pague cuando solo tenía que
    // esperar un minuto.
    await mockChatStream(page, [
      {
        type: "error",
        errorText:
          "Rate limit reached for gpt-5-mini in organization org-xxx on tokens per min (TPM). " +
          "Please try again in 300ms.",
      },
      { type: "finish" },
    ]);
    await enviar(page);

    const log = hilo(page);
    await expect(log.getByText(/saturada/i)).toBeVisible({ timeout: 30_000 });
    await expect(log).toContainText(/espera un minuto/i);
    await expect(log).not.toContainText(/saldo|cr[eé]dito|recarg/i);
    await expect(log).not.toContainText(/rate limit|organization/i);

    await capturar(page, "errores-3-ia-saturada");
  });

  test("un error que no sabemos nombrar NO se queda mudo", async ({ page }) => {
    // El peor caso no es el error feo: es el que no se ve. Aunque la puerta no
    // reconozca la familia, en pantalla tiene que quedar algo que diga que no
    // ha salido y que está anotado.
    await mockChatStream(page, [
      { type: "error", errorText: "ECONNRESET socket hang up at TLSSocket.onHangUp" },
      { type: "finish" },
    ]);
    await enviar(page);

    const log = hilo(page);
    await expect(log.getByText(/no he conseguido conectar|algo ha fallado/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(log).not.toContainText(/ECONNRESET|TLSSocket|hang up/i);

    await capturar(page, "errores-4-desconocido-no-mudo");
  });
});

test.describe("Exportar: el fallo no sustituye la página @flow @auth-required", () => {
  test.skip(
    !process.env["E2E_USER_EMAIL"] || !process.env["E2E_USER_PASSWORD"],
    "Requiere usuario test autenticado",
  );
  test.setTimeout(180_000);

  test("un export que falla deja un aviso, no un JSON a pantalla completa", async ({
    page,
  }) => {
    // El botón creaba un `<a href>` y le daba `click()` SIN el atributo
    // `download` (el comentario del código decía que lo llevaba; no lo
    // llevaba). Con una respuesta de error el navegador NAVEGABA, y el
    // entrenador se quedaba mirando `{"error":"No encontrado."}` en una
    // pestaña en blanco, sin plan y sin forma de volver más que el «atrás».
    await page.route("**/api/export/trainingpeaks**", async (route) => {
      await route.fulfill({
        status: 404,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error: "No encontrado." }),
      });
    });

    // Se entra por la lista y no por un id fijo: el id del seed caduca, y un
    // test que se cae porque el dato cambió no dice nada sobre el arreglo.
    // `?testAthletes=1` porque en esta cuenta TODOS los planes cuelgan de
    // atletas de prueba, que la lista esconde por defecto: sin el parámetro la
    // pantalla dice «Sin periodizaciones activas» y no hay plan que abrir.
    await page.goto("/periodization?testAthletes=1");

    // Un UUID en el href: `a[href^="/periodization/"]` a secas pilla primero
    // el enlace de «nueva», que no es un plan.
    const primerPlan = page
      .locator(
        // `nueva` y `comparar` también viven bajo /periodization/ y no son planes.
        'a[href*="/periodization/"]:not([href*="nueva"]):not([href*="comparar"]):not([href$="/periodization"])',
      )
      .first();
    await primerPlan.waitFor({ timeout: 30_000 });
    await primerPlan.click();

    // La señal de «ya estoy en el plan» es el botón, no la URL: según el plan,
    // el enlace de la lista puede llevar a la pestaña de objetivos o a la de
    // calendario, y encajar la URL a mano solo añade una forma de fallar que no
    // tiene nada que ver con lo que se está comprobando.
    const boton = page.getByRole("button", { name: /Exportar plan \(CSV\)/i });
    await boton.waitFor({ timeout: 45_000 });
    const urlDelPlan = page.url();
    await boton.click();

    // 1) Sigue en el plan: no ha navegado a ninguna parte.
    await expect(page).toHaveURL(urlDelPlan);
    // 2) La página NO se ha convertido en el JSON.
    await expect(page.locator("body")).not.toContainText('{"error"');
    // 3) Y se lo ha dicho, en su idioma y con algo que hacer.
    const aviso = page.getByText(/ya no est[áa]|refresca la p[áa]gina/i).first();
    await expect(aviso).toBeVisible({ timeout: 10_000 });

    // La captura va del aviso y no de la página entera: el toast se desvanece
    // solo, y para cuando se captura la pantalla completa ya se ha ido.
    await aviso.screenshot({ path: "tests/e2e/_shots/errores-5-export-aviso.png" });
  });
});
