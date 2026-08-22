/**
 * EL LISTÓN DEL GENERADOR — clase `modelo`: **ESTA CUESTA DINERO**.
 *
 * ── Por qué está separada de las otras dos clases ───────────────────────────
 * Las de código son gratis y las de lectura cuestan tiempo. Esta llama al
 * modelo y gasta dólares de verdad, así que:
 *
 *   · NO corre nunca junto a las demás. El runner la salta salvo que se le
 *     pida a ella sola y con `--gastar`.
 *   · El precio se dice ANTES, no después. `costeEstimadoUsd` está en el
 *     registro para que la pantalla y la consola puedan enseñarlo sin llamar
 *     a nadie.
 *   · Lo que se guarda es el coste REAL de la llamada, no la estimación: el
 *     guion registra el uso en `ai_usage` como cualquier llamada de la
 *     aplicación y lo imprime con los precios de `lib/ai/pricing.ts`.
 *
 * ── Reutiliza el guion entero, no su lógica ─────────────────────────────────
 * `scripts/eval/_liston-generador.ts` ya mide las tres puertas (innegociable ·
 * de su familia · riqueza) y ya está probado. Aquí NO se reescribe: se lanza y
 * se lee lo que dice. Si su salida cambia de forma y no se puede leer, esta
 * comprobación queda **rota** y se pinta rota. Nunca inventa un número.
 */
import { npx } from "../proceso";
import type { Medida } from "../tipos";

const GUION = "scripts/eval/_liston-generador.ts";

/**
 * Lo que cuesta una pasada, medido: una llamada = una columna entera.
 * Es la cifra que se enseña ANTES de gastar.
 */
export const COSTE_POR_COLUMNA_USD = 0.045;

/** El comando exacto, para poder lanzarlo a mano y para enseñarlo en pantalla. */
export const COMANDO =
  "npm run salud -- --solo liston-generador --gastar";

/** `sin ninguna violación   |   12 (80%) | …` → los porcentajes de cada tanda. */
const FILA_SIN_VIOLACIONES = /^sin ninguna violación\s*\|(.+)$/m;
const CABECERA_TANDAS = /^\s{34}\|(.+)$/m;
const COSTE = /^(LIBRE .+?)\s*\|.*\|\s*([\d.]+)\s*\|\s*[\d.]+\s*$/gm;

function leerPorcentaje(celda: string): number | null {
  const m = /\((\d+)%\)/.exec(celda);
  return m ? Number(m[1]) : null;
}

export async function medirListon(raiz: string, gastar: boolean): Promise<Medida[]> {
  if (!gastar) {
    throw new Error(
      `esta comprobación llama al modelo y cuesta ~$${COSTE_POR_COLUMNA_USD.toFixed(3)} por columna. ` +
        `No se lanza sola. Para lanzarla: ${COMANDO}`,
    );
  }

  const r = npx(["tsx", "--tsconfig", "scripts/eval/tsconfig.json", GUION, "--holdout"], {
    cwd: raiz,
  });
  if (!r.ok) {
    throw new Error(
      `\`${GUION}\` falló (salida ${r.codigo ?? "?"}): ${(r.stderr || r.stdout).trim().slice(-600)}`,
    );
  }
  const salida = r.stdout;

  const fila = FILA_SIN_VIOLACIONES.exec(salida);
  const cab = CABECERA_TANDAS.exec(salida);
  if (!fila || !cab) {
    throw new Error(
      `no se ha podido leer la tabla de las tres puertas en la salida de \`${GUION}\`. ` +
        `Últimas líneas: ${salida.trim().slice(-400)}`,
    );
  }
  const nombres = cab[1]!.split("|").map((s) => s.trim());
  const celdas = fila[1]!.split("|").map((s) => s.trim());

  const medidas: Medida[] = [];
  for (let i = 0; i < nombres.length && i < celdas.length; i++) {
    const nombre = nombres[i]!;
    if (!nombre.startsWith("LIBRE")) continue;
    const pct = leerPorcentaje(celdas[i]!);
    const n = /^(\d+)/.exec(celdas[i]!);
    if (pct === null || !n) continue;
    // La población es el total de casillas de la tanda: n / (pct/100).
    const total = Math.round(Number(n[1]) / (pct / 100));
    medidas.push({
      clave: `liston-innegociable-${nombre.replace(/\s+/g, "-").toLowerCase()}`,
      titulo: `${nombre}: casillas que no habría que borrar`,
      n: Number(n[1]),
      poblacion: { n: total, que: "casillas generadas en la columna del caso" },
      unidad: "casillas",
      mejor: "mas",
      deberia: null,
    });
  }

  if (medidas.length === 0) {
    throw new Error(
      `la tabla se leyó pero no traía ninguna tanda del generador libre. ` +
        `Últimas líneas: ${salida.trim().slice(-400)}`,
    );
  }

  // El coste REAL medido, no la estimación. Se anota en la primera medida.
  const costes: string[] = [];
  for (const m of salida.matchAll(COSTE)) costes.push(`${m[1]!.trim()}: $${m[2]}`);
  if (costes.length > 0) medidas[0]!.muestras = costes;

  return medidas;
}

/** El coste real gastado, leído de la salida del guion. `null` si no se pudo leer. */
export function costeGastado(muestras: readonly string[] | undefined): number | null {
  if (!muestras) return null;
  let total = 0;
  let visto = false;
  for (const s of muestras) {
    const m = /\$([\d.]+)/.exec(s);
    if (m) {
      total += Number(m[1]);
      visto = true;
    }
  }
  return visto ? total : null;
}
