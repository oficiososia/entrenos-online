/**
 * VERIFICA una columna de niveles (N1..N10) contra la doctrina del entrenador.
 *
 * ── Por qué existe ──────────────────────────────────────────────────────────
 * `COLUMN_SYSTEM` (lib/ai/catalog-generators.ts) le PIDE al modelo las reglas
 * de escalado del entrenador —escalonado, una mecánica por escalón, la piscina
 * manda, el recupero no es un dial— y después **nadie comprueba que las haya
 * cumplido**. El resultado, medido el 2026-08-14 sobre la única columna que ese
 * generador ha producido en natación (Z3 · activar, bloques 524-532):
 *
 *     N1=6x100  N2=7x100  N3=8x100  N4=9x100  N5=10x100
 *     N6=10x100 N7=11x100 N8=12x100 N9=13x100 N10=14x100
 *     salida:   c/2'30" … c/1'30"
 *
 * Viola TRES de sus reglas a la vez: es la rampa suave que el prompt prohíbe
 * expresamente (10 valores distintos de 10), mueve las dos mecánicas en cada
 * escalón, y usa el recupero como dial de escalado en los diez.
 *
 * Sus columnas reales, en cambio (medidas en el catálogo):
 *
 *     nado Z6 · progresión      4 valores distintos   N1=N2=N3 · N4=N5 · N6=N7 · N8=N9=N10
 *     nado Z7 · mantenimiento   4                     N1..N4 · N5=N6 · N7=N8 · N9=N10
 *     nado Z6 · activar         5
 *     nado Z8 · mantenimiento   2 en 6 niveles
 *
 * Es el patrón más repetido de este proyecto: **una regla que se escribe, se
 * muestra y no se aplica.** Este módulo la aplica.
 *
 * NO decide qué hacer con una columna que falla —eso es del llamante— pero
 * devuelve cada incumplimiento por separado y en castellano, para poder
 * enseñárselo al entrenador o realimentar al modelo.
 */

import { measureHardness } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { readComposition } from "@/lib/workouts/composition";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";

export interface NivelColumna {
  level_n: number;
  text: string;
}

export interface HallazgoColumna {
  /** Regla incumplida, en la forma en que él la dictó. */
  regla:
    | "escalonado"
    | "una_mecanica_por_escalon"
    | "recupero_como_dial"
    | "piscina"
    | "volumen_no_monotono"
    | "fragmentacion_al_reves"
    | "no_parsea";
  /** Niveles implicados. */
  niveles: number[];
  detalle: string;
}

export interface VerificacionColumna {
  hallazgos: HallazgoColumna[];
  /** Cuántos textos DISTINTOS hay en la columna. Su mediana real es 7. */
  valoresDistintos: number;
  /** Volumen en zona medido por nivel (null = no medible). */
  volumenPorNivel: Array<{ level_n: number; volumen: number | null }>;
}

/**
 * Máximo de textos distintos tolerado en una columna de 10 niveles. Medido
 * sobre sus escaleras reales: la mediana es 7 y sus columnas de natación van de
 * 2 a 5. Diez de diez es la rampa suave que su doctrina prohíbe. Se expone
 * porque es un PARÁMETRO DE DOCTRINA y lo calibra él, no este código.
 */
export const MAX_VALORES_DISTINTOS = 7;

/** Cuánto tiene que moverse una magnitud para contar como "movida". */
const EPS_RELATIVO = 0.02;

interface Medida {
  level_n: number;
  text: string;
  volumen: number | null;
  /** Distancias/duraciones de repetición, en orden. */
  piezas: number[];
  /** Nº total de repeticiones de trabajo. */
  reps: number;
  /** Descansos declarados (r=/salida), para detectar el recupero como dial. */
  descansos: number[];
}

function medirNivel(n: NivelColumna, disciplina: DisciplineCode, zona: string): Medida {
  const base: Medida = { level_n: n.level_n, text: n.text, volumen: null, piezas: [], reps: 0, descansos: [] };
  const p = parseWorkoutDescription(n.text, disciplina);
  if (p.status !== "parsed" || !p.structure || !isValidStructure(p.structure)) return base;

  const st = p.structure as WorkoutStructure;
  const m = measureHardness(st, { targetZone: zona });
  const comp = readComposition(st, zona);
  return {
    ...base,
    volumen: m.measurable ? m.zoneSeconds : null,
    piezas: comp ? comp.parts.map((x) => x.piece) : [],
    reps: comp ? comp.parts.reduce((s, x) => s + x.reps, 0) : 0,
    // El descanso puede venir como recupero (`r=15"`) o como SALIDA (`c/2'30"`).
    // En natación lo normal es la salida, y sin mirarla no se ve que la columna
    // esté usando el recupero como dial de escalado.
    descansos: comp
      ? comp.parts
          .map((x) => x.restSeconds ?? x.sendOffSeconds)
          .filter((x): x is number => typeof x === "number")
      : [],
  };
}

const movido = (a: number, b: number): boolean =>
  Math.max(a, b) > 0 && Math.abs(a - b) / Math.max(a, b) > EPS_RELATIVO;

/**
 * Comprueba las reglas de escalado de nivel que su doctrina fija y que hoy solo
 * viven dentro de un prompt. `poolLengthM` solo aplica a natación.
 */
export function verificarColumna(
  niveles: readonly NivelColumna[],
  opts: { discipline_code: DisciplineCode; zone_code: string; poolLengthM?: number; maxValoresDistintos?: number },
): VerificacionColumna {
  const hallazgos: HallazgoColumna[] = [];
  const ordenados = [...niveles].sort((a, b) => a.level_n - b.level_n);
  const medidas = ordenados.map((n) => medirNivel(n, opts.discipline_code, opts.zone_code));

  for (const m of medidas) {
    if (m.volumen == null) {
      hallazgos.push({
        regla: "no_parsea",
        niveles: [m.level_n],
        detalle: `N${m.level_n} no se puede medir: "${m.text}"`,
      });
    }
  }

  // ── ESCALONADO ────────────────────────────────────────────────────────────
  // "Los 10 niveles NO son 10 entrenos distintos: son unos POCOS escalones que
  // se repiten. DOS o incluso TRES niveles consecutivos llevan EXACTAMENTE el
  // mismo entreno." (su doctrina, literal en COLUMN_SYSTEM)
  const normal = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  const valoresDistintos = new Set(ordenados.map((n) => normal(n.text))).size;
  const tope = opts.maxValoresDistintos ?? MAX_VALORES_DISTINTOS;
  if (valoresDistintos > tope) {
    hallazgos.push({
      regla: "escalonado",
      niveles: ordenados.map((n) => n.level_n),
      detalle:
        `${valoresDistintos} entrenos distintos en ${ordenados.length} niveles (tope ${tope}). ` +
        `Su doctrina PROHÍBE la rampa suave con un valor distinto en cada nivel: dos o tres ` +
        `niveles seguidos llevan el mismo entreno tal cual.`,
    });
  }

  // ── Comparaciones entre niveles CONSECUTIVOS ──────────────────────────────
  for (let i = 1; i < medidas.length; i++) {
    const ant = medidas[i - 1]!;
    const act = medidas[i]!;
    if (ant.volumen == null || act.volumen == null) continue;

    const igualTexto = normal(ant.text) === normal(act.text);
    if (igualTexto) continue; // un escalón repetido: nada que comprobar

    // VOLUMEN MONÓTONO: al subir de nivel nunca baja.
    if (act.volumen < ant.volumen - 1e-9) {
      hallazgos.push({
        regla: "volumen_no_monotono",
        niveles: [ant.level_n, act.level_n],
        detalle: `N${act.level_n} (${Math.round(act.volumen)}) tiene MENOS volumen que N${ant.level_n} (${Math.round(ant.volumen)}).`,
      });
    }

    // UNA MECÁNICA POR ESCALÓN: o cambian las repeticiones, o cambia el tamaño
    // de la pieza — no las dos.
    const cambiaReps = ant.reps !== act.reps;
    const maxAnt = ant.piezas.length ? Math.max(...ant.piezas) : 0;
    const maxAct = act.piezas.length ? Math.max(...act.piezas) : 0;
    const cambiaPieza = movido(maxAnt, maxAct);
    if (cambiaReps && cambiaPieza) {
      hallazgos.push({
        regla: "una_mecanica_por_escalon",
        niveles: [ant.level_n, act.level_n],
        detalle:
          `de N${ant.level_n} a N${act.level_n} se mueven LAS DOS mecánicas: repeticiones ` +
          `${ant.reps}→${act.reps} y pieza ${maxAnt}→${maxAct}. Su doctrina exige elegir UNA por escalón.`,
      });
    }

    // EL RECUPERO NO ES UN DIAL DE ESCALADO.
    if (ant.descansos.length > 0 && ant.descansos.length === act.descansos.length) {
      const cambiaDescanso = ant.descansos.some((d, k) => movido(d, act.descansos[k]!));
      if (cambiaDescanso) {
        hallazgos.push({
          regla: "recupero_como_dial",
          niveles: [ant.level_n, act.level_n],
          detalle:
            `de N${ant.level_n} a N${act.level_n} cambia el recupero (${ant.descansos.join("/")} → ` +
            `${act.descansos.join("/")}). Su doctrina: "no uses el recupero como dial de escalado".`,
        });
      }
    }

    // FRAGMENTACIÓN EN UNA SOLA DIRECCIÓN: al BAJAR de nivel las repeticiones
    // son iguales o MÁS CORTAS, nunca más largas. Visto de abajo arriba: la
    // pieza del nivel superior no puede ser MENOR que la del inferior.
    if (maxAnt > 0 && maxAct > 0 && maxAct < maxAnt && !cambiaReps) {
      hallazgos.push({
        regla: "fragmentacion_al_reves",
        niveles: [ant.level_n, act.level_n],
        detalle:
          `N${act.level_n} usa piezas MÁS CORTAS (${maxAct}) que N${ant.level_n} (${maxAnt}) sin cambiar ` +
          `repeticiones. Al subir de nivel la fragmentación no crece.`,
      });
    }
  }

  // ── LA PISCINA MANDA (solo natación) ──────────────────────────────────────
  if (opts.discipline_code === "natacion") {
    const pool = opts.poolLengthM ?? 25;
    for (const m of medidas) {
      const malas = m.piezas.filter((d) => d % pool !== 0);
      if (malas.length > 0) {
        hallazgos.push({
          regla: "piscina",
          niveles: [m.level_n],
          detalle: `N${m.level_n} usa ${malas.join(", ")} m, que no son múltiplo de ${pool}. No existe un "4x180".`,
        });
      }
    }
  }

  return {
    hallazgos,
    valoresDistintos,
    volumenPorNivel: medidas.map((m) => ({ level_n: m.level_n, volumen: m.volumen })),
  };
}
