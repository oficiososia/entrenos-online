/**
 * fuerza-escrita.ts — LEER LA SESIÓN DE FUERZA tal como se escribe en un hueco
 * o en un Libre («Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30» + «Trabajo acumulado:
 * Cargada Press de banca Sentadillas…», el formato de `tituloDeDosisDeFuerza`
 * y `describeStrengthSession`, y el de lo importado de TrainingPeaks, que
 * llega SIN comas entre ejercicios) para pintarla como estructura: la dosis en
 * una línea y los ejercicios en lista. Solo lee: no corrige ni completa nada;
 * lo que no reconoce devuelve null y se enseña el texto tal cual. Lo pinta
 * `components/workouts/tarjeta-de-entreno.tsx`. PURO.
 */

export interface FuerzaEscrita {
  /** «3×8 (20)». */
  dosis: string;
  /** «~65% 1RM». */
  intensidad: string | null;
  /** «1′30″», «20″/3′». */
  descanso: string | null;
  /** «acumulado», «en circuito», «acumulado por pares». */
  formato: string | null;
  ejercicios: string[];
}

/** «1m30» → «1′30″», «20"/3m00» → «20″/3′». */
function descansoCorto(r: string): string {
  return r
    .replace(/(\d+)m(\d{2})/g, (_t, m: string, s: string) => (s === "00" ? `${m}′` : `${m}′${s}″`))
    .replace(/(\d+)\s*["”″]/g, "$1″")
    .replace(/(\d+)'/g, "$1′");
}

/** Palabras que unen un nombre de ejercicio aunque lo que sigue vaya en mayúscula («Press de Hombro»). */
const UNE = new Set(["de", "del", "con", "a", "al", "en", "y", "+"]);

/** «Cargada Press de banca Sentadillas» → los tres (o por comas, si las trae). */
function partirEjercicios(t: string): string[] {
  const limpio = t.replace(/\.\s*$/, "").trim();
  if (!limpio) return [];
  if (/[,·;]/.test(limpio)) return limpio.split(/\s*[,·;]\s*/).map((x) => x.trim()).filter(Boolean);
  const palabras = limpio.split(/\s+/);
  const out: string[] = [];
  for (const [i, p] of palabras.entries()) {
    const nuevo = /^[A-ZÁÉÍÓÚÑ0-9]/.test(p) && (i === 0 || !UNE.has(palabras[i - 1]!.toLocaleLowerCase("es")));
    if (nuevo || out.length === 0) out.push(p);
    else out[out.length - 1] += ` ${p}`;
  }
  return out;
}

/**
 * UNA dosis en su primera línea y NADA más en ella: «3 x 8 (20) ~65% 1RM. R:1m30».
 * Lo que sobre («tempo lento», un segundo ejercicio con su dosis) hace que no se lea.
 */
const LINEA_DE_DOSIS = /^(\d+)\s*[xX×]\s*(\d+)(?:\s*\((\d+)\))?\s*(~?\s*\d+\s*%\s*1RM)?\.?\s*(?:R:\s*([^\s]+?))?\.?\s*$/i;
/** Lo de debajo: «Trabajo acumulado: …» entero (sin «Antes:» ni «Al final:», que no se reparten aquí). */
const TRABAJO = /^Trabajo\s+([^:]+):\s*([^:]*)$/i;

/**
 * La sesión de fuerza de un texto; null si no es UNA dosis (sola en su línea)
 * con, debajo, nada o su «Trabajo …: ejercicios». Nunca deja una palabra
 * fuera: lo que no encaja entero no se lee, y se enseña el texto tal cual. PURA.
 */
export function leerFuerzaEscrita(texto: string | null | undefined): FuerzaEscrita | null {
  const t = (texto ?? "").replace(/^\s*Fuerza\s*(?:·|\r?\n)\s*/i, "").trim();
  const [linea = "", ...resto] = t.split(/\r?\n/);
  const dosis = LINEA_DE_DOSIS.exec(linea.trim());
  if (!dosis) return null;
  const cuerpo = resto.join(" ").trim();
  const trabajo = cuerpo ? TRABAJO.exec(cuerpo) : null;
  if (cuerpo && !trabajo) return null;
  return {
    dosis: `${dosis[1]}×${dosis[2]}${dosis[3] ? ` (${dosis[3]})` : ""}`,
    intensidad: dosis[4] ? dosis[4].replace(/\s+/g, " ").replace(/~\s+/, "~").replace(/(\d)\s+%/, "$1%") : null,
    descanso: dosis[5] ? descansoCorto(dosis[5]) : null,
    formato: trabajo ? trabajo[1]!.trim().toLocaleLowerCase("es") : null,
    ejercicios: trabajo ? partirEjercicios(trabajo[2]!) : [],
  };
}
