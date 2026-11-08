/**
 * bloques-en-su-notacion.ts — los BLOQUES de una línea de natación en su
 * notación de TrainingPeaks, con su posición en el texto, y si el reparto de
 * dentro de la repetición cuadra con su dosis. Puro: sin BD ni LLM.
 *
 * Por qué existe (juicio del coordinador, 26-oct-2026, v2): su TP pega la
 * sesión ENTERA en una sola línea («4x100/10" AL pa 1- M/ESP/BZ/CR 1- 25
 * SUB/50Z1 6x100/10" … 8x50/10" prog 1-4 6x200/20"Z1 variado 200Z1»), y el
 * escalado por nivel que miraba «el principio de la línea» solo tocaba el
 * primer bloque; y el lector daba por bueno «6x100/15" TUBO 1- 25 REM-25 Z1
 * 1- 50 Z1», que suma 50 m en una repetición de 100.
 *
 * ── Un bloque ────────────────────────────────────────────────────────────────
 *   · REPETICIONES: «8x50/10"…», «10x100 Z3 r20"» (N, x, la dosis D);
 *   · SUELTO: unos metros solos — al principio de la línea, con su salida
 *     («200/20"»), al final («… 200Z1»), o más largos que la dosis del bloque
 *     en el que caerían («6x100/10" 25PROG 75Z1 600 AL.»: 600 no cabe en 100).
 * Su contenido es lo que va hasta el siguiente bloque.
 *
 * ── El reparto (`repartoQueNoCuadra`) ───────────────────────────────────────
 * Las piezas de dentro de una repetición («25PMD-25Z1») suman D o un divisor
 * exacto de D (se repiten: «25REM-25Z1» en 100 = ×2). Con ROTACIONES («1- A
 * 1- B»: cada grupo es UNA repetición), cada grupo con piezas suma D exacto;
 * con cuentas («3/50Z1-25ESP 3/25N1BZO-50Z1»), un divisor, como sin rotación.
 * No cuentan: el rango de un progresivo («PROG 1-3», «prog 0-100»), los
 * ciclos («5CL»), los segundos y las cuentas («3/50Z1»: 3 de).
 *
 * ── Las VUELTAS de una cabecera `Kx` (`vueltasDeLaPosicion`, ronda 4c) ─────
 * Sus textos de una línea abren vueltas con una cabecera suelta (`3x`, `2X`),
 * y el lector no siempre sabe a qué alcanza: pegada a una pieza (`3x 4x100/30" Z6`,
 * `4x 2x200Z2/10"+2x100Z4/20"`) alcanza solo a ese grupo; seguida de una
 * ROTACIÓN, solo a su siguiente pieza (`4X (1BRPA-1PA-1pa-1N) 400/30" Z2
 * 2x200/20 Z2`: la rotación es la de los 400); seguida de un trozo suelto o de
 * una descripción, a todo lo que queda de su parte, hasta el `-----` o el final
 * (`2X 1400Z1 5x200/15" Z2`, `------ 3x BR PA Z2 400/20" 4x100/10" -----`).
 * Con ella, `metrosDelCambio`: los metros de una repetición de más.
 *
 * Lo usan `lib/grupos/nado-en-su-notacion.ts` (escalar por nivel y comprobar
 * lo que propone swim-pro), el lector (`parseWorkoutDescription`, un aviso) y
 * la progresión (`metrosDelCambio`: lo que declara y su techo,
 * lib/periodization/progresar-por-tendencia.ts).
 */

export interface BloqueEnSuNotacion {
  tipo: "repeticiones" | "suelto";
  /** Dónde empieza y acaba el bloque en la línea (el contenido incluido). */
  desde: number;
  hasta: number;
  /** Repeticiones (1 en un suelto) y su dosis en metros. */
  reps: number;
  dosis: number;
  /** Dónde está el número que se cambia al escalar (las repeticiones, o los metros del suelto). */
  numeroDesde: number;
  numeroHasta: number;
  /** Lo que va detrás de la cabeza («/10" 25PMD-25Z1»). */
  contenido: string;
}

const CABEZA_DE_REPETICIONES = /(?<![\d\w/"'.,-])(\d{1,3})(\s*[xX]\s*)(\d{2,4})(?!\s*[xX\d])(?=\s*(?:\/|Z\d|[A-Za-zÁ-úñÑ(]|r\s*=?\s*\d|$))/g;
const SUELTO = /(?<![\d\w/"'.,-])(\d{2,4})(?![\d.,]|\s*[xX])/g;

/** El rango de un progresivo («PROG 1-3», «prog 0-100») no son piezas ni rotaciones. */
function sinRangosDeProgresivo(s: string): string {
  return s.replace(/\bprog\s*\d+\s*-\s*\d+/gi, (m) => " ".repeat(m.length));
}

/** Los bloques de UNA línea, en orden; un separador «-----» corta (su TP los pega en la misma línea). PURA. */
export function bloquesDeLaLinea(linea: string): BloqueEnSuNotacion[] {
  const out: BloqueEnSuNotacion[] = [];
  let desde = 0;
  for (const m of [...linea.matchAll(/-{3,}/g), null]) {
    const hasta = m ? m.index! : linea.length;
    for (const b of bloquesDelTramo(linea.slice(desde, hasta))) {
      out.push({ ...b, desde: b.desde + desde, hasta: b.hasta + desde, numeroDesde: b.numeroDesde + desde, numeroHasta: b.numeroHasta + desde });
    }
    if (m) desde = m.index! + m[0].length;
  }
  return out;
}

function bloquesDelTramo(linea: string): BloqueEnSuNotacion[] {
  const cabezas: Array<Omit<BloqueEnSuNotacion, "hasta" | "contenido">> = [];
  for (const m of linea.matchAll(CABEZA_DE_REPETICIONES)) {
    cabezas.push({
      tipo: "repeticiones",
      desde: m.index!,
      reps: Number(m[1]),
      dosis: Number(m[3]),
      numeroDesde: m.index!,
      numeroHasta: m.index! + m[1]!.length,
    });
  }
  const finDeCabeza = (c: (typeof cabezas)[number]) => {
    const m = /^\d{1,3}\s*[xX]\s*\d{2,4}/.exec(linea.slice(c.desde));
    return c.desde + (m ? m[0].length : 0);
  };
  // Los sueltos: fuera de las cabezas, y solo donde un número NO puede ser una pieza del bloque de antes.
  const limpia = sinRangosDeProgresivo(linea);
  for (const m of limpia.matchAll(SUELTO)) {
    const i = m.index!;
    const n = Number(m[1]);
    if (cabezas.some((c) => i >= c.desde && i < finDeCabeza(c))) continue;
    const resto = limpia.slice(i + m[1]!.length);
    const antes = limpia.slice(0, i);
    // Detrás de una cuenta o una rotación («3/50Z1», «1- 50 Z1») es una pieza.
    if (/(?:^|\s)\d\s*[-/]\s*$/.test(antes) || /[-/]\s*$/.test(antes)) continue;
    // Un número pegado a una pieza («25 REM-25») o a segundos/ciclos no es un bloque.
    if (/^\s*(?:["']|CL\b|-)/i.test(resto)) continue;
    const previa = [...cabezas].filter((c) => c.desde < i).sort((a, b) => b.desde - a.desde)[0];
    const alPrincipio = antes.trim() === "";
    const conSalida = /^\s*\/\s*\d/.test(resto);
    const alFinal = /^\s*Z\d\s*\.?\s*$/i.test(resto) || resto.trim() === "";
    const noCabe = previa != null && n > previa.dosis;
    if (n < 100 && !conSalida && !alPrincipio) continue;
    if (!(alPrincipio || conSalida || alFinal || noCabe || previa == null)) continue;
    cabezas.push({ tipo: "suelto", desde: i, reps: 1, dosis: n, numeroDesde: i, numeroHasta: i + m[1]!.length });
  }
  cabezas.sort((a, b) => a.desde - b.desde);
  return cabezas.map((c, k) => {
    const hasta = k + 1 < cabezas.length ? cabezas[k + 1]!.desde : linea.length;
    const inicioContenido = c.tipo === "repeticiones" ? finDeCabeza(c) : c.numeroHasta;
    return { ...c, hasta, contenido: linea.slice(inicioContenido, hasta) };
  });
}

/**
 * Las rotaciones de un contenido: «2- Z1 2- RESP 2- TCA» → [2, 2, 2] (cada
 * grupo, cuántas repeticiones); «3/50Z1-25ESP 3/25N1BZO-50Z1» → [3, 3]. Menos
 * de dos grupos no es una rotación. PURA.
 */
export function rotacionesDe(contenido: string): number[] {
  const c = sinRangosDeProgresivo(contenido);
  const out = [...c.matchAll(/(?:^|\s)(\d)\s*(?:-(?!\d)|\/(?=\s*\d))/g)].map((m) => Number(m[1]));
  return out.length >= 2 ? out : [];
}

/** El ciclo de un bloque de repeticiones: las repeticiones van en múltiplos de él (1 = ninguno). PURA. */
export function cicloDelBloque(b: Pick<BloqueEnSuNotacion, "reps" | "contenido">): number {
  const prog = /(?<!\d)\bPROG\s*(\d)\s*-\s*(\d)\b/i.exec(b.contenido);
  const p = prog ? Number(prog[2]) - Number(prog[1]) + 1 : 1;
  const rot = rotacionesDe(b.contenido).reduce((s, x) => s + x, 0);
  const mcm = (a: number, c: number) => {
    const mcd = (x: number, y: number): number => (y === 0 ? x : mcd(y, x % y));
    return (a * c) / mcd(a, c);
  };
  let ciclo = 1;
  if (p > 1 && b.reps % p === 0) ciclo = mcm(ciclo, p);
  if (rot > 1 && b.reps % rot === 0) ciclo = mcm(ciclo, rot);
  return ciclo;
}

/** Las piezas (m) de un trozo de contenido: «25 REM-25 Z1» → [25, 25]. PURA. */
function piezasDelTrozo(s: string): number[] {
  return [...sinRangosDeProgresivo(s).matchAll(/(?<![\d\wÁ-úñÑ])(\d{2,3})(?![\d/]|\s*(?:CL\b|["']|[xX]))/gi)].map((m) => Number(m[1]));
}

/**
 * Los bloques cuyo reparto no cuadra con su dosis (vacío = cuadran), en
 * palabras: «6x100/15" TUBO 1- 25 REM-25 Z1 1- 50 Z1: 50 m en una repetición de 100». PURA.
 */
export function repartoQueNoCuadra(texto: string): string[] {
  const out: string[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    for (const b of bloquesDeLaLinea(linea)) {
      if (b.tipo !== "repeticiones") continue;
      const contenido = b.contenido.replace(/^\s*\/\s*\d+\s*["']{0,2}\.?/, " ");
      const rot = rotacionesDe(contenido);
      const grupos = rot.length > 0 ? sinRangosDeProgresivo(contenido).split(/(?:^|\s)\d\s*(?:-(?!\d)|\/(?=\s*\d))/).slice(1) : [contenido];
      for (const g of grupos) {
        const piezas = piezasDelTrozo(g);
        if (piezas.length === 0) continue;
        const s = piezas.reduce((a, x) => a + x, 0);
        // «1- A 1- B»: cada grupo es una repetición entera; «3/A 3/B» (3 de) y sin rotación, se puede repetir dentro.
        const exacto = rot.length > 0 && /(?:^|\s)\d\s*-(?!\d)/.test(sinRangosDeProgresivo(contenido));
        const cuadra = exacto ? s === b.dosis : s <= b.dosis && b.dosis % s === 0;
        if (!cuadra) {
          out.push(`«${linea.slice(b.desde, b.hasta).trim()}»: ${s} m en una repetición de ${b.dosis}`);
          break;
        }
      }
    }
  }
  return out;
}

/** Una pieza de repeticiones al principio de una palabra: «4x100/30"», «2x200Z2/10"+…» (la dosis, de 2 a 4 cifras). */
const PIEZA_AL_PRINCIPIO = /^\d{1,3}\s*[xX]\s*\d{2,4}(?!\s*[xX\d])/;
/** Una cabecera de vueltas suelta: «3x», «2X». */
const CABECERA_DE_VUELTAS = /^(\d{1,3})[xX]$/;

/**
 * Las vueltas que alcanzan a la posición `i` de un nado en su notación (ver la cabecera del módulo): la cabecera
 * `Kx` más cercana por detrás, en su misma parte. 1 si ninguna. PURA.
 */
export function vueltasDeLaPosicion(texto: string, i: number): number {
  const cortes = [...texto.matchAll(/-{3,}/g)].map((m) => [m.index!, m.index! + m[0].length] as const);
  const desde = Math.max(0, ...cortes.filter(([, f]) => f <= i).map(([, f]) => f));
  const cierre = cortes.find(([a]) => a >= i);
  const hasta = cierre ? cierre[0] : texto.length;
  const palabras = [...texto.slice(desde, hasta).matchAll(/\S+/g)].map((m) => ({ t: m[0], inicio: desde + m.index!, fin: desde + m.index! + m[0].length }));
  const k = palabras.findIndex((w) => w.inicio <= i && i < w.fin);
  if (k < 0) return 1;
  for (let j = k - 1; j >= 0; j--) {
    const m = CABECERA_DE_VUELTAS.exec(palabras[j]!.t);
    if (!m) continue;
    const K = Number(m[1]);
    const siguiente = palabras[j + 1]?.t ?? "";
    // Pegada a una pieza de repeticiones: solo a ese grupo.
    if (PIEZA_AL_PRINCIPIO.test(siguiente)) return j + 1 === k ? K : 1;
    // Seguida de una ROTACIÓN (`(1BRPA-1PA-1pa-1N)`: cada vuelta, la suya), solo a su siguiente pieza.
    if (/^\(\s*\d/.test(siguiente)) return palabras.findIndex((w, x) => x > j + 1 && /^\d/.test(w.t)) === k ? K : 1;
    // Seguida de un trozo suelto (`2X 1400Z1 5x200/15" Z2`, el C1) o de una descripción (`3x BR PA Z2 400/20" 4x100/10"`):
    // a todo lo que queda de su parte.
    return K;
  }
  return 1;
}

/**
 * Los METROS que añade (o quita) a un nado cambiar las REPETICIONES de una pieza `NxD` (y nada más), en su
 * notación: (N' − N) × D × las vueltas que la alcanzan (`vueltasDeLaPosicion`). null si el cambio no es ese (las
 * vueltas de una cabecera, una dosis): entonces, lo que diga el lector. PURA.
 */
export function metrosDelCambio(antes: string, despues: string): number | null {
  if (antes === despues) return 0;
  let i = 0;
  while (i < antes.length && i < despues.length && antes[i] === despues[i]) i++;
  while (i > 0 && /\d/.test(antes[i - 1]!)) i--;
  const pieza = new RegExp(CABEZA_DE_REPETICIONES.source, "y");
  pieza.lastIndex = i;
  const ma = pieza.exec(antes);
  pieza.lastIndex = i;
  const mb = pieza.exec(despues);
  if (!ma || !mb || ma[3] !== mb[3]) return null;
  if (antes.slice(i + ma[0].length) !== despues.slice(i + mb[0].length)) return null;
  return (Number(mb[1]) - Number(ma[1])) * Number(ma[3]) * vueltasDeLaPosicion(antes, i);
}
