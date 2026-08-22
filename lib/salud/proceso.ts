/**
 * LANZAR UN GUION QUE YA EXISTE, sin reescribir su lógica.
 *
 * Dos comprobaciones se apoyan en guiones ya escritos y probados
 * (`_inventario-biblioteca.ts`, `_liston-generador.ts`). Llamarlos en vez de
 * copiar lo que hacen es deliberado: el censo que ya cazó un commit sigue
 * siendo EL MISMO censo, no una segunda versión que puede divergir.
 *
 * Lo único que aporta este fichero es lanzar `npx` bien en Windows, que tiene
 * más trampa de la que parece:
 *
 *   · `execFileSync("npx", …, { shell: true })` funciona pero Node avisa
 *     (DEP0190) de que los argumentos se concatenan sin escapar.
 *   · `execFileSync("npx.cmd", …)` sin shell falla con `EINVAL`: desde Node 20
 *     lanzar un `.cmd` sin shell está prohibido.
 *
 * Así que se monta el comando a mano y se entrecomilla cada argumento. Todos
 * los argumentos de este módulo son literales del repo —rutas de guiones y
 * banderas—, nunca texto que venga de fuera.
 */
import { execSync } from "node:child_process";

/** Entrecomillado defensivo: las rutas del repo pueden llevar espacios. */
function comillas(a: string): string {
  return /^[\w./@=-]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, "\\$1")}"`;
}

export interface SalidaDeGuion {
  ok: boolean;
  /** Código de salida. `null` si el proceso ni siquiera arrancó. */
  codigo: number | null;
  stdout: string;
  stderr: string;
}

/**
 * Lanza `npx <args>` y devuelve su salida. NO lanza excepción por un código de
 * salida distinto de cero: hay guiones (como el censo con `--check`) para los
 * que 1 es una respuesta, no un fallo. Quien llama decide.
 */
export function npx(
  args: readonly string[],
  opciones: { cwd: string; maxBuffer?: number },
): SalidaDeGuion {
  const comando = ["npx", ...args].map(comillas).join(" ");
  try {
    const stdout = execSync(comando, {
      cwd: opciones.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
      maxBuffer: opciones.maxBuffer ?? 64 * 1024 * 1024,
    });
    return { ok: true, codigo: 0, stdout, stderr: "" };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return {
      ok: false,
      codigo: err.status ?? null,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? String(e),
    };
  }
}
