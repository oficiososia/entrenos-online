/**
 * ley-dura.ts — LA LEY DURA de su doctrina de escalera sobre UNA estructura
 * escrita entera: lo que un entreno no puede llevar nunca, sea suyo, derivado
 * o propuesto por la IA. Puro: sin BD, sin modelo, apto para el navegador.
 *
 * Qué comprueba (doctrina §2):
 *   · menos de 30 repeticiones en total (§2.2);
 *   · ningún tramo continuo por encima del tope de su zona
 *     (`continuousCapFor`, `tope-continuo.ts`, con el contexto de puerto); el
 *     tramo de la zona de la celda se mide con `measureHardness`, que junta
 *     las piezas seguidas sin descanso (`6x8' PZ4` sin recuperación son 48');
 *   · en el agua, metros múltiplos de 25;
 *   · nada de `1x(…)` con recuperación detrás (n = 1);
 *   · en el agua, ninguna recuperación bajo el piso de su zona
 *     (`pisoDescansoDeCelda`).
 *
 * Quién lo llama: la verificación de «Pide un entreno»
 * (`lib/library/pedido/verificar.ts`). Usa las MISMAS piezas que el rechazo de
 * la rejilla derivada (`derivar-nivel.ts`) y `checkHardLaw`
 * (`lib/ai/rung-generator.ts`): el tope, el contexto de puerto y el piso viven
 * una vez. Unir esos dos recorridos en este es el P1 de la propuesta, pendiente.
 */

import { measureHardness } from "@/lib/workouts/hardness";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { pisoDescansoDeCelda } from "@/lib/workouts/piso-descanso";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { continuousCapFor, hasClimbContext } from "@/lib/workouts/tope-continuo";

/** Doctrina §2.2: «<30 repeticiones SIEMPRE». */
export const REPETICIONES_MAXIMAS = 29;

/** La longitud de piscina con la que se mide el «múltiplo de». */
export const PISCINA_M = 25;

export interface OpcionesDeLey {
  /** El contexto escrito aparte («subiendo puerto»): sube el tope de bici·Z4. */
  contextoDePuerto?: boolean;
}

const PUERTO = /puerto|cuesta|subida|subiendo|climb/i;

/** ¿Un contexto escrito aparte habla de puerto o cuesta? */
export function esContextoDePuerto(contexto: string | null | undefined): boolean {
  return contexto != null && PUERTO.test(contexto);
}

function recorrer(steps: readonly Step[], f: (s: Step, padre: Step | null) => void, padre: Step | null = null) {
  for (const s of steps) {
    f(s, padre);
    if (s.children) recorrer(s.children, f, s);
  }
}

function minutos(valor: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${valor} m`;
  const m = Math.floor(valor / 60);
  const s = Math.round(valor % 60);
  return s === 0 ? `${m}'` : `${m}'${String(s).padStart(2, "0")}"`;
}

/**
 * Las violaciones de la ley dura, en palabras suyas. `[]` = la cumple.
 * `zonaDeCelda` es la zona pedida (la del trabajo).
 */
export function violacionesDeLeyDura(
  structure: WorkoutStructure,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  opciones: OpcionesDeLey = {},
): string[] {
  const fuera: string[] = [];
  const zona = zonaDeCelda.toUpperCase();
  const puerto = opciones.contextoDePuerto === true || hasClimbContext(structure);

  const reps = summarizeWorkload(structure).total_reps;
  if (reps > REPETICIONES_MAXIMAS) fuera.push(`${reps} repeticiones: menos de 30 siempre`);

  // El tramo de la zona pedida, con las piezas seguidas sin descanso juntas.
  const m = measureHardness(structure, { cellZone: zona, targetZone: zona });
  if (m.unit) {
    const tope = continuousCapFor(disciplina, zona, m.unit, puerto);
    if (tope && m.longestBoutSeconds > tope.cap) {
      fuera.push(`tramo continuo de ${minutos(m.longestBoutSeconds, m.unit)} en ${zona}: el tope es ${minutos(tope.cap, m.unit)} (${tope.fuente})`);
    }
  }

  const piso = pisoDescansoDeCelda(disciplina, zona);
  const vistos = new Set<string>();
  const una = (t: string) => {
    if (!vistos.has(t)) {
      vistos.add(t);
      fuera.push(t);
    }
  };
  recorrer(structure.steps ?? [], (s, padre) => {
    if (s.type === "interval" || s.type === "ramp") {
      const z = ((s.type === "ramp" ? s.ramp_to?.zone : s.target?.zone) ?? zona).toUpperCase();
      const unidad = s.distance_m !== undefined ? "m" : "s";
      const valor = s.distance_m ?? s.duration_s ?? 0;
      if (disciplina === "natacion" && unidad === "m" && valor % PISCINA_M !== 0) una(`${valor} m no es múltiplo de ${PISCINA_M}`);
      // Las otras zonas, pieza a pieza (la de la celda ya se ha medido arriba).
      if (z !== zona && z !== "Z1") {
        const tope = continuousCapFor(disciplina, z, unidad, puerto);
        if (tope && valor > tope.cap) una(`tramo de ${minutos(valor, unidad)} en ${z}: el tope es ${minutos(tope.cap, unidad)} (${tope.fuente})`);
      }
    }
    if (s.type === "repeat" && s.reps === 1 && s.children?.some((x) => x.type === "rest")) {
      una("1x con recuperación detrás");
    }
    if (s.type === "rest" && piso != null && padre && s.duration_s !== undefined && s.duration_s < piso) {
      una(`recuperación de ${s.duration_s}" bajo el piso de ${zona} (${piso}")`);
    }
  });
  return fuera;
}
