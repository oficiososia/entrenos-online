/**
 * variedad-del-nado.ts — QUE EL NADO DEL GRUPO NO SE REPITA: el aviso de
 * repetición de la tarjeta y el orden de las alternativas del modal. Puro: sin
 * BD ni LLM; apto para el navegador (lo usa la rejilla, que ya tiene el plan
 * entero leído).
 *
 * ── «EL MISMO NADO» (decisión de Miguel, 25-oct-2026) ───────────────────────
 * SOLO IDÉNTICO: el mismo entreno de la biblioteca (`workoutId`) o el mismo
 * texto (sin mayúsculas ni espacios de más). La misma forma con más volumen
 * (2x2 → 2x3, 6x100 → 8x100) es SU progresión por volumen en zona y no avisa;
 * por eso aquí no se compara la forma (`mismaFormaQue` es otra pregunta).
 *
 * ── EL AVISO ────────────────────────────────────────────────────────────────
 * Un nado que lleva `SEMANAS_SEGUIDAS_PARA_AVISAR` semanas seguidas el mismo
 * día de la semana avisa en su tarjeta (`repeticionesDelPlan`). Cuenta hacia
 * atrás desde cada hueco: el del 5-oct avisa si el lunes del 28-sep era el
 * mismo; el del 28-sep, no.
 *
 * ── LAS ALTERNATIVAS ────────────────────────────────────────────────────────
 * Lo no usado recientemente ese mismo día va delante (`ordenarPorNoUsado`):
 * `usosRecientes` mira `SEMANAS_DE_MEMORIA` semanas hacia atrás.
 *
 * Quién lo llama: `components/grupos/plan-del-grupo/semanas-del-grupo.tsx`
 * (el aviso) y `lib/grupos/alternativas-del-hueco.ts` (el orden y lo que no
 * se repite).
 */

/** ⚠️ PARÁMETRO DE DOCTRINA — semanas seguidas con el mismo nado el mismo día para avisar (Miguel, 25-oct: 2). */
export const SEMANAS_SEGUIDAS_PARA_AVISAR = 2;

/** ⚠️ PARÁMETRO — cuántas semanas hacia atrás cuenta «usado recientemente» al ordenar alternativas. */
export const SEMANAS_DE_MEMORIA = 6;

/** Lo mínimo de un hueco para comparar nados (`HuecoDelGrupo` lo cumple). */
export interface NadoDelPlan {
  id: string;
  /** Lunes ISO de su semana. */
  weekStart: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  disciplina: string;
  workoutId: number | null;
  titulo: string | null;
  borrado?: boolean;
}

/** El texto de un nado, comparable: sin mayúsculas, sin espacios de más. PURA. */
export function normalizarNado(texto: string): string {
  return texto.toLocaleLowerCase("es").replace(/\s+/g, " ").trim();
}

/** La firma de «el mismo nado»: el entreno de la biblioteca o el texto. null = no comparable. PURA. */
export function firmaDelNado(h: Pick<NadoDelPlan, "workoutId" | "titulo">): string | null {
  if (h.workoutId != null) return `w:${h.workoutId}`;
  const t = normalizarNado(h.titulo ?? "");
  return t ? `t:${t}` : null;
}

function lunesAntes(lunes: string, semanas: number): string {
  const d = new Date(`${lunes}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7 * semanas);
  return d.toISOString().slice(0, 10);
}

/** Las firmas de natación de cada (lunes, día). */
function firmasPorDia(huecos: readonly NadoDelPlan[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const h of huecos) {
    if (h.borrado || h.disciplina !== "natacion") continue;
    const f = firmaDelNado(h);
    if (!f) continue;
    const k = `${h.weekStart}|${h.dia}`;
    const s = out.get(k) ?? new Set<string>();
    s.add(f);
    out.set(k, s);
  }
  return out;
}

/** La repetición de un hueco de natación: cuántas semanas seguidas lleva el mismo nado ese día (contando la suya). */
export interface RepeticionDelNado {
  semanasSeguidas: number;
  /** `semanasSeguidas >= n`. */
  avisa: boolean;
}

/**
 * Para cada hueco de natación vivo, cuántas semanas seguidas (hacia atrás,
 * contando la suya) lleva el mismo nado el mismo día. Solo entran los que
 * avisan o repiten (≥ 2). PURA.
 */
export function repeticionesDelPlan(
  huecos: readonly NadoDelPlan[],
  n: number = SEMANAS_SEGUIDAS_PARA_AVISAR,
): Map<string, RepeticionDelNado> {
  const porDia = firmasPorDia(huecos);
  const out = new Map<string, RepeticionDelNado>();
  for (const h of huecos) {
    if (h.borrado || h.disciplina !== "natacion") continue;
    const f = firmaDelNado(h);
    if (!f) continue;
    let seguidas = 1;
    while (porDia.get(`${lunesAntes(h.weekStart, seguidas)}|${h.dia}`)?.has(f)) seguidas++;
    if (seguidas >= 2) out.set(h.id, { semanasSeguidas: seguidas, avisa: seguidas >= Math.max(1, n) });
  }
  return out;
}

/**
 * Lo nadado ese mismo día en las `semanas` anteriores al hueco: firma → hace
 * cuántas semanas (la más reciente). No incluye el propio hueco. PURA.
 */
export function usosRecientes(
  huecos: readonly NadoDelPlan[],
  hueco: Pick<NadoDelPlan, "weekStart" | "dia">,
  semanas: number = SEMANAS_DE_MEMORIA,
): Map<string, number> {
  const porDia = firmasPorDia(huecos);
  const out = new Map<string, number>();
  for (let k = 1; k <= semanas; k++) {
    for (const f of porDia.get(`${lunesAntes(hueco.weekStart, k)}|${hueco.dia}`) ?? []) {
      if (!out.has(f)) out.set(f, k);
    }
  }
  return out;
}

/** Los textos de lo usado (los de las firmas `t:`), para no proponerlos otra vez. PURA. */
export function textosUsados(usos: ReadonlyMap<string, number>): string[] {
  return [...usos.keys()].filter((f) => f.startsWith("t:")).map((f) => f.slice(2));
}

/**
 * Lo no usado recientemente delante; entre lo usado, lo usado hace más
 * semanas antes. Estable dentro de cada grupo. Devuelve cada alternativa con
 * `usadaHace` (null = no usada en la memoria). PURA.
 */
export function ordenarPorNoUsado<T extends { workoutId: number | null; texto: string }>(
  alternativas: readonly T[],
  usos: ReadonlyMap<string, number>,
): Array<T & { usadaHace: number | null }> {
  const conUso = alternativas.map((a, i) => {
    const fw = a.workoutId != null ? usos.get(`w:${a.workoutId}`) : undefined;
    const ft = usos.get(`t:${normalizarNado(a.texto)}`);
    const hace = fw ?? ft ?? null;
    return { a: { ...a, usadaHace: hace }, i };
  });
  return conUso
    .sort((x, y) => {
      const hx = x.a.usadaHace;
      const hy = y.a.usadaHace;
      if (hx == null && hy != null) return -1;
      if (hx != null && hy == null) return 1;
      if (hx != null && hy != null && hx !== hy) return hy - hx;
      return x.i - y.i;
    })
    .map((x) => x.a);
}

/** ⚠️ PARÁMETRO DE DOCTRINA — cuánto puede apartarse del volumen de la principal una alternativa (el volumen en zona es lo innegociable). */
export const TOLERANCIA_DE_VOLUMEN = 0.05;

/** ¿Este volumen respeta el de la principal (±`tolerancia`)? Sin volumen de referencia, todo vale. PURA. */
export function respetaElVolumen(metros: number | null, referencia: number | null, tolerancia: number = TOLERANCIA_DE_VOLUMEN): boolean {
  if (referencia == null || !(referencia > 0)) return true;
  if (metros == null || !(metros > 0)) return false;
  return Math.abs(metros - referencia) / referencia <= tolerancia;
}
