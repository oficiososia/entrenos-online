/**
 * Auth teardown — persiste el storageState refrescado al terminar cada run.
 *
 * POR QUÉ EXISTE ESTE FICHERO
 * ───────────────────────────
 * @supabase/ssr rota el refresh token en cada respuesta que lo necesita. Cuando
 * el servidor responde con Set-Cookie nuevas, el navegador de Playwright las
 * almacena en el contexto activo — PERO tests/.auth/coach.json sigue teniendo
 * las cookies viejas, que Supabase ya ha revocado. El siguiente run arranca con
 * una sesión muerta y todo lo que falla parece un bug de la app:
 *
 *   - CRUD de fuerza "no persiste"  → era RLS devolviendo vacío por sesión muerta
 *   - Calendario "0 sesiones"       → la query RLS devuelve {} sin datos
 *   - Migración "abortada"          → el fetch devuelve 401 que se traga en silencio
 *
 * La solución: al TERMINAR un run con sesión viva, volver a navegar al servidor
 * con las cookies actuales (que pueden ser distintas a las del fichero) y
 * guardar el storageState resultante. Así coach.json siempre contiene el token
 * más reciente.
 *
 * POR QUÉ UN PROYECTO teardown Y NO globalTeardown
 * ─────────────────────────────────────────────────
 * globalTeardown es un módulo Node sin acceso al browser. Tendríamos que
 * relanzar Chromium desde cero (sin el contexto vivo del run), y eso sería
 * otro probe igual al de auth.setup.ts — sin garantía de capturar las cookies
 * rotadas durante el run.
 *
 * El proyecto teardown (Playwright ≥ 1.44) recibe una `page` real con el
 * storageState que usó el proyecto chromium — es decir, las cookies que el
 * browser acumuló durante el run, incluyendo las rotadas por @supabase/ssr.
 * Basta con navegar a /dashboard (lo que fuerza que el middleware SSR evalúe
 * la sesión y emita cookies frescas) y luego llamar a storageState().
 *
 * POR QUÉ ESCRITURA ATÓMICA (tmp + rename)
 * ─────────────────────────────────────────
 * Si dos runs de Playwright corren a la vez (hoy pasa con agentes en paralelo),
 * una escritura directa puede dejar el fichero a medias (JSON truncado) si el
 * proceso muere entre el open y el close. Con la secuencia:
 *
 *   writeFile(tmp) → readFile(tmp) → válido? → rename(tmp, destino)
 *
 * el fichero de destino nunca está a medias: rename(2) es atómico en POSIX y
 * en Windows (NTFS) cuando origen y destino están en la misma unidad. El peor
 * caso de dos writes simultáneos es que uno de ellos gane la carrera —
 * ambos son válidos, así que el resultado es correcto.
 */

import { test as teardown, chromium } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

const BASE_URL = process.env["E2E_BASE_URL"] ?? "http://localhost:3000";
const AUTH_DIR = path.resolve(process.cwd(), "tests", ".auth");
const STORAGE_STATE = path.join(AUTH_DIR, "coach.json");

/** Devuelve true si el objeto tiene al menos una cookie sb-* válida. */
function hasSbCookies(state: { cookies?: Array<{ name: string }> }): boolean {
  return (
    Array.isArray(state.cookies) &&
    state.cookies.some((c) => c.name.startsWith("sb-"))
  );
}

teardown("persist refreshed session", async () => {
  // ── 1) Lanzar un browser efímero con el storageState actual ──────────────
  // Usamos directamente chromium (no el `page` inyectado por Playwright) porque
  // el proyecto teardown hereda el storageState del proyecto chromium a través
  // del fichero en disco — no de memoria compartida. La navegación a /dashboard
  // provoca que el middleware de @supabase/ssr evalúe la sesión y, si el token
  // se ha rotado durante el run, emita cookies actualizadas via Set-Cookie.

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (err) {
    console.warn(
      `[auth.teardown] ⚠ No se pudo lanzar Chromium — coach.json NO actualizado.\n` +
        `  Detalle: ${(err as Error).message}`,
    );
    return;
  }

  let freshState: { cookies: Array<unknown>; origins: Array<unknown> };

  try {
    // Abrimos con el storageState existente para heredar las cookies del run.
    const context = await browser.newContext({
      storageState: STORAGE_STATE,
      baseURL: BASE_URL,
    });
    const page = await context.newPage();

    try {
      await page.goto("/dashboard", {
        waitUntil: "commit", // solo necesitamos que el server procese la sesión
        timeout: 15_000,
      });
    } catch (err) {
      const msg = (err as Error).message;
      // Si el servidor no responde, no tocamos coach.json.
      if (
        msg.includes("ERR_CONNECTION_REFUSED") ||
        msg.includes("ECONNREFUSED") ||
        msg.includes("ERR_NAME_NOT_RESOLVED")
      ) {
        console.warn(
          `[auth.teardown] ⚠ Dev server (${BASE_URL}) no responde — coach.json NO actualizado.`,
        );
        await context.close();
        return;
      }
      // Timeout u otro error: logueamos pero seguimos para intentar capturar
      // las cookies que tenga el contexto (pueden ser más frescas que el fichero).
      console.warn(
        `[auth.teardown] ⚠ Navegación a /dashboard falló (${msg}). ` +
          `Se intentará guardar el storageState actual igualmente.`,
      );
    }

    // Capturamos el estado DESPUÉS de la navegación (puede incluir cookies rotadas).
    freshState = await context.storageState() as typeof freshState;
    await context.close();
  } finally {
    await browser.close();
  }

  // ── 2) Validar antes de escribir ──────────────────────────────────────────
  // Nunca sobrescribimos coach.json con un estado sin cookies sb-*. Si la
  // sesión murió durante el run y no se pudo renovar, el fichero existente
  // (aunque caducado) es más útil que un JSON vacío que bloquearía el diagnóstico.
  if (!hasSbCookies(freshState as { cookies?: Array<{ name: string }> })) {
    console.warn(
      "[auth.teardown] ⚠ El storageState capturado NO contiene cookies sb-*.\n" +
        "  Motivo probable: la sesión murió durante el run y @supabase/ssr no pudo\n" +
        "  renovarla (refresh token revocado o expirado).\n" +
        "  coach.json NO ha sido sobrescrito — conserva el estado anterior.\n" +
        "  Acción: regenera la sesión con 'npx playwright test --project=setup'.",
    );
    return;
  }

  // ── 3) Escritura atómica: tmp → rename ────────────────────────────────────
  // rename(2) es atómico en NTFS (misma unidad) y POSIX. Dos runs simultáneos
  // que lleguen aquí a la vez producen dos tmp distintos; uno de los rename gana
  // y el resultado es siempre un JSON completo y válido.
  const tmpPath = path.join(
    os.tmpdir(),
    `coach-${process.pid}-${Date.now()}.json.tmp`,
  );

  try {
    await fs.mkdir(AUTH_DIR, { recursive: true });
    await fs.writeFile(tmpPath, JSON.stringify(freshState, null, 2), "utf8");

    // Verificación de integridad: que lo escrito sea JSON válido con cookies.
    const written = JSON.parse(await fs.readFile(tmpPath, "utf8")) as {
      cookies?: Array<{ name: string }>;
    };
    if (!hasSbCookies(written)) {
      throw new Error("El tmp escrito no supera la validación de cookies sb-*");
    }

    await fs.rename(tmpPath, STORAGE_STATE);

    const sbCount = written.cookies!.filter((c) => c.name.startsWith("sb-")).length;
    console.log(
      `[auth.teardown] ✓ coach.json actualizado con el storageState refrescado ` +
        `(${sbCount} cookie(s) sb-*). La próxima ejecución arrancará con tokens frescos.`,
    );
  } catch (err) {
    // Limpiamos el tmp si existe.
    try {
      await fs.unlink(tmpPath);
    } catch {
      /* ignorar */
    }
    console.error(
      `[auth.teardown] ✗ No se pudo persistir el storageState:\n  ${(err as Error).message}\n` +
        `  coach.json NO ha sido modificado.`,
    );
  }
});
