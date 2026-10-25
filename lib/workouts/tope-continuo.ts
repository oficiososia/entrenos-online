/**
 * tope-continuo.ts — el tope de TRAMO CONTINUO por disciplina y zona (ley dura
 * §2.1 de su doctrina de escalera, y la Z1 por función de `doctrina-z1.ts`), y
 * la detección de contexto de puerto que lo cambia en bici Z4.
 *
 * Puro y sin servidor: lo leen el generador de peldaños con IA
 * (`lib/ai/rung-generator.ts`, que lo reexporta) y el motor de la rejilla
 * derivada (`lib/library/derivar-nivel.ts`), que se pinta en un componente de
 * cliente. Vivía dentro del generador de IA y arrastraba `next/headers` a la
 * pantalla de la biblioteca (16-oct); por eso está aquí.
 */

import type { BaseFunction } from "@/lib/periodization/session-objective";
import { topeContinuidadZ1 } from "@/lib/periodization/doctrina-z1";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

type Unit = "s" | "m";

/**
 * Tope de tramo continuo por disciplina×zona (doctrina §2.1, techos
 * observados). `sClimb` es el tope alternativo en contexto de puerto/cuesta
 * (solo bici Z4: "60' en puerto / 2' en llano — el contexto manda"),
 * detectado vía `hasClimbContext` sobre el `target.modifier` del paso.
 *
 * ── Z4 NADO: la fila que faltaba (añadida 2026-08-15) ───────────────────────
 * `doctrina-escalera.md` §2.1 dejaba Z4 nado en "muestra corta", y este
 * comprobador leyó ese hueco como "sin tope": `continuousCapFor` devolvía
 * `null` y `checkHardLaw` callaba ante un `1x1700Z4` de natación. Pero el hueco
 * era de ESE documento, no del sistema: `docs/metodologias/umbral-natacion-z4.md`
 * §4 («Máximo CONTINUO en umbral — constraint DURA del sistema») sí lo mide, y
 * su regla (a) es literal: *un tramo continuo de Z4 en un main repetible ≤ ~800
 * m* (Nikitakis 2019 sobre `10x200` a CS; el continuo a CS acumula más lactato
 * y 30-40% no completa 30 min). Un «—» en una tabla de doctrina significa NO
 * MEDIDO, no SIN LÍMITE.
 *
 * Lo que ese documento dice y aquí NO se codifica, a propósito: su regla (b),
 * «por encima de ~600 m continuos → fraccionar». Prescribe una ACCIÓN, no un
 * rechazo, y `checkHardLaw` solo tiene canal de rechazo — meterla como
 * violación contradiría el límite duro de 800 del propio documento y dejaría
 * fuera de la ley un tramo que el documento admite. Si hace falta que se vea,
 * lo que falta es un canal de AVISO, y esa es una decisión del entrenador.
 * Medido el 2026-08-15 sobre los 22 peldaños de natación·Z4 del catálogo
 * medibles en metros: **0** caen entre 600 y 800 m, así que hoy codificar la
 * regla (b) no cambiaría ni una fila.
 *
 * Lo que sí hay: **10 de esos 22** llevan un tramo continuo POR ENCIMA de 800 m
 * (`975m continuo Z4` … `1900m continuo Z4`, workouts 3563/3566/3568/3569/3570
 * y 3574/3576/3579/3580/3581). Este comprobador solo mira texto GENERADO, así
 * que no los invalida — pero son justo la forma que la regla (a) prohíbe como
 * *main repetible*, y la regla (c) del mismo documento sí admite como
 * TEST/referencia (`T30`, `1x1500`). Cuál de las dos cosas son es una lectura
 * suya, no del validador.
 *
 * Z3 nado sigue sin tope: ningún documento lo mide todavía.
 *
 * ── Z4 BICI EN LLANO: DE 2' A SU TRAMO MÁS LARGO (16-oct-2026) ──────────────
 * El tope de 2' en llano (doctrina §2.1) chocaba con lo que ÉL escribe: de sus
 * 19 bicis de ~2 h con Z4 en el corpus, 14 llevan tramos de Z4 de más de 2'
 * sin puerto (`2x16' Z4 en llano`, `10x3' Z4`). Su decisión del 16-oct («Pide
 * un entreno», `docs/specs/pide-un-entreno/propuesta.md` §8.5): subirlo a lo
 * que él escribe. Medido ese día sobre `corpus_sesiones` (46 sesiones de bici
 * con Z4 y sin puerto/subida/cuesta/rampa en el texto): el tramo más largo es
 * `20' Z4` (2025-03-01 y 2025-03-14, sesiones de 2h25-2h30), seguido de
 * `2x16' Z4 en llano` (2025-04-30); la mediana, 4'. La propuesta decía 16'
 * porque solo miraba las de 2 h. **Es un valor de doctrina**: lo cambia él
 * aquí (`TOPE_Z4_BICI_LLANO_S`), con su fuente al lado.
 */
export const TOPE_Z4_BICI_LLANO_S = 1200;
const FUENTE_Z4_BICI_LLANO =
  "su tramo más largo en llano: 20' Z4 (corpus_sesiones, 46 bicis con Z4, medido 16-oct-2026)";

const CONTINUOUS_CAP: Record<
  DisciplineCode,
  Partial<Record<string, { s?: number; sClimb?: number; m?: number; fuente?: string }>>
> = {
  natacion: {
    Z4: { m: 800, fuente: "umbral-natacion-z4.md §4, regla (a)" },
    Z5: { m: 400 },
    Z6: { m: 100 },
    Z7: { m: 100 },
    Z8: { m: 75 },
  },
  ciclismo: {
    Z4: { s: TOPE_Z4_BICI_LLANO_S, sClimb: 3600, fuente: FUENTE_Z4_BICI_LLANO },
    Z5: { s: 900 },
    Z6: { s: 1200 },
    Z7: { s: 50 },
    Z8: { s: 30 },
  },
  carrera: {
    Z4: { m: 15000 },
    Z5: { s: 300 },
    Z6: { m: 400 },
    Z7: { s: 110 },
    Z8: { m: 500 },
  },
};

/* ========================================================================== */
/* Ley dura (helpers puros, exportados para test directo)                    */
/* ========================================================================== */

const PUERTO = /puerto|cuesta|subida|subiendo|climb/i;

/**
 * ¿Un texto habla de puerto o cuesta? EL ÚNICO test de puerto: lo usan
 * `hasClimbContext` (sobre el `modifier` de cada paso) y la ley dura
 * (`ley-dura.ts`, que lo reexporta) sobre el contexto escrito aparte. Antes
 * eran dos expresiones y la de la estructura no conocía «subiendo»: su
 * `6x8’ PZ4, subiendo puerto` se medía en llano (16-oct).
 */
export function esContextoDePuerto(contexto: string | null | undefined): boolean {
  return contexto != null && PUERTO.test(contexto);
}

/**
 * ¿Algún paso lleva un `modifier` de puerto/cuesta? (doctrina §2.1, bici Z4).
 *
 * EXPORTADA (2026-08-16) porque el tope continuo de bici Z4 depende de ella
 * («60' en puerto / 2' en llano — el contexto manda») y quien pregunta por el
 * tope desde fuera —la matriz de una celda— tiene las estructuras de sus
 * peldaños pero no puede reimplementar esta detección sin fabricar la segunda
 * copia de una regla de doctrina.
 */
export function hasClimbContext(structure: WorkoutStructure): boolean {
  let found = false;
  const visit = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children) visit(s.children);
      if (esContextoDePuerto(s.target?.modifier)) found = true;
    }
  };
  visit(structure.steps ?? []);
  return found;
}

/** El tope de tramo continuo de una zona, con la fuente que lo respalda. */
export interface TopeContinuo {
  /** El tope, en la unidad pedida (`s` o `m`). */
  cap: number;
  /** El documento del que sale. Viaja con el número, nunca por separado. */
  fuente: string;
}

/**
 * EL LECTOR LIMPIO DE `CONTINUOUS_CAP` — el único, y ahora exportado.
 *
 * La fuente viaja con el número porque no todas las filas vienen del mismo
 * sitio: la de Z4 nado es de `umbral-natacion-z4.md` §4 y el resto de
 * `doctrina-escalera.md` §2.1. El mensaje de violación citaba §2.1 para todas —
 * una cita falsa en la mitad de los casos en cuanto se añadió la primera fila
 * de otra procedencia.
 *
 * ── Por qué se exporta (2026-08-16) ─────────────────────────────────────────
 * `lib/library/matriz-celda.ts` medía el techo de pieza de una celda como «el
 * tramo más largo que ÉL escribe aquí», y su propio comentario declaraba que la
 * tabla de doctrina existía pero «su lector no está exportado y desde aquí no se
 * puede consultar». Consecuencia medida: la matriz **nunca podía proponer nada
 * más continuo de lo que él ya había escrito**, aunque la doctrina lo permitiera.
 * En natación·Z4 su tope son 800 m y una celda suya con piezas de hasta 400 se
 * quedaba en 400: la medición se había convertido en techo.
 *
 * Firma con `climbContext` como BOOLEANO y no con la estructura: el contexto de
 * puerto es una propiedad de la CELDA (todos sus peldaños), no del entreno
 * suelto que se esté mirando. Quien tenga una estructura lo deriva con
 * `hasClimbContext`, que también está exportada.
 *
 * ── LA Z1 ENTRA POR ARRIBA, Y POR FUNCIÓN (2026-08-29) ─────────────────────
 * La tabla de aquí empieza en Z4: `continuousCapFor("natacion","Z1","m")`
 * devolvía `null`, o sea «sin tope», y por ahí se coló el `4800m continuo Z1`
 * del N10 — **4× el tirón más largo que el entrenador escribe en dos
 * temporadas** (1.200 m). Su Z1 no lleva un tope único, porque él no firma uno:
 * «un rodaje suave admite más continuo que una sesión con intención». Por eso
 * el tope de Z1 vive en `doctrina-z1.ts`, indexado por FUNCIÓN, y se consulta
 * ANTES que esta tabla. En bici y carrera no hay entrada de Z1 a propósito: el
 * continuo largo es su forma normal (83/87 y 51/51 de sus sesiones fáciles van
 * sin partir), y poner un tope ahí sería el tope de volumen con otro nombre.
 */
export function continuousCapFor(
  disc: DisciplineCode,
  zone: string,
  unit: Unit,
  climbContext = false,
  baseFunction?: BaseFunction | null,
): TopeContinuo | null {
  if (zone.toUpperCase() === "Z1") {
    const z1 = topeContinuidadZ1(disc, unit, baseFunction);
    return z1 ? { cap: z1.cap, fuente: z1.fuente } : null;
  }
  const entry = CONTINUOUS_CAP[disc]?.[zone.toUpperCase()];
  if (!entry) return null;
  const cap =
    unit === "s"
      ? entry.sClimb && climbContext
        ? entry.sClimb
        : (entry.s ?? null)
      : (entry.m ?? null);
  if (cap == null) return null;
  // El tope de puerto sigue siendo el de §2.1; la fuente de la fila es la del llano.
  const dePuerto = unit === "s" && entry.sClimb != null && climbContext;
  return { cap, fuente: dePuerto ? "doctrina §2.1" : (entry.fuente ?? "doctrina §2.1") };
}
