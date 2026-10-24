import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * QUÉ CUENTA usa el arnés de Playwright — el único sitio que lo decide.
 *
 *   · `prueba` (POR DEFECTO): la cuenta de ENTRENADOR DE PRUEBA
 *     (`entrenador.prueba@entrenos.test`, rol 'prueba', datos inventados;
 *     la crea `npm run entrenador:prueba -- --apply`). Su sesión se graba en
 *     `tests/.auth/coach-prueba.json`. ES LA QUE USAN LOS AGENTES para
 *     verificar en pantalla.
 *   · `real` (solo con `E2E_CUENTA=real`): la cuenta REAL del entrenador,
 *     `tests/.auth/coach.json`. No se usa para verificar: lo que se toca ahí
 *     son sus atletas y su biblioteca de verdad.
 *
 * Credenciales (solo para re-loguear si la sesión grabada caducó):
 *   · prueba → `E2E_TEST_COACH_EMAIL` / `E2E_TEST_COACH_PASSWORD`, que el
 *     script deja en `.env.local`. De `.env.local` se leen SOLO esas dos
 *     variables (nunca la service role: con ella activa, los helpers de
 *     limpieza de `db.ts` borrarían por los ids del entrenador real);
 *   · real → `E2E_USER_EMAIL` / `E2E_USER_PASSWORD` de `.env.test`.
 *
 * Lo usan `playwright.config.ts`, `tests/auth.setup.ts`,
 * `tests/auth.teardown.ts` y `tests/helpers/auth.ts`.
 */

export type CuentaE2E = "prueba" | "real";

export const CUENTA: CuentaE2E = process.env["E2E_CUENTA"] === "real" ? "real" : "prueba";

export const AUTH_DIR = path.resolve(process.cwd(), "tests", ".auth");

export const STORAGE_STATE = path.join(AUTH_DIR, CUENTA === "prueba" ? "coach-prueba.json" : "coach.json");

/** El nombre del fichero de sesión, para los mensajes. */
export const NOMBRE_DEL_STORAGE = path.relative(process.cwd(), STORAGE_STATE).replace(/\\/g, "/");

/** Las dos variables de la cuenta de prueba, leídas de `.env.local` sin cargar nada más. */
function deEnvLocal(clave: string): string | undefined {
  if (process.env[clave]) return process.env[clave];
  try {
    const parsed = dotenv.parse(fs.readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8"));
    return parsed[clave];
  } catch {
    return undefined;
  }
}

export function credencialesDeLaCuenta(): { email: string; password: string } | null {
  const email = CUENTA === "prueba" ? deEnvLocal("E2E_TEST_COACH_EMAIL") : process.env["E2E_USER_EMAIL"];
  const password = CUENTA === "prueba" ? deEnvLocal("E2E_TEST_COACH_PASSWORD") : process.env["E2E_USER_PASSWORD"];
  if (!email || !password) return null;
  return { email, password };
}

/** Qué variables faltan, en palabras, para los mensajes del setup. */
export const VARIABLES_DE_LA_CUENTA =
  CUENTA === "prueba"
    ? "E2E_TEST_COACH_EMAIL / E2E_TEST_COACH_PASSWORD en .env.local (las escribe `npm run entrenador:prueba -- --apply`)"
    : "E2E_USER_EMAIL / E2E_USER_PASSWORD en .env.test";
