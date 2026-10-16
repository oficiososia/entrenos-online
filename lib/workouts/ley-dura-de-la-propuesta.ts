/**
 * ley-dura-de-la-propuesta.ts — LA MISMA comprobación que «Pide un entreno»
 * para los otros caminos que escriben entrenos: la ley dura
 * (`violacionesDeLeyDura`, `ley-dura.ts`) y los descansos acotados a lo que él
 * escribe (`acotadoDeDescanso`, `repertorio-de-descanso.ts`). Aquí NO hay
 * reglas nuevas: solo se aplican esas dos sobre una ESTRUCTURA ya escrita.
 * Puro salvo `proponerConLeyDura`, que recibe la llamada al modelo de fuera.
 *
 *   · `acotarDescansos` — cada recuperación DENTRO de una serie, a sus
 *     extremos (`enSegundos` / `enMetros`), y la `R=` de detrás de una serie
 *     de varias piezas, a sus extremos entre bloques (`entreBloques`). Las de
 *     arriba (fuera de todo grupo) no se tocan: no son el descanso de ninguna
 *     serie.
 *   · `controlarLeyDura` — acota y luego mide la ley dura.
 *   · `proponerConLeyDura` — el patrón del pedido: si lo del modelo no cumple,
 *     UN reintento con las violaciones literales; si sigue sin cumplir, se
 *     devuelve con ellas para que quien llama las enseñe (nunca en silencio).
 *   · `rechazoDeProgresion` — una progresión que ROMPE la ley (violaciones que
 *     antes no tenía) o deja un descanso bajo su suelo que antes no lo estaba.
 *   · `violacionesDeBloques` — la ley sobre una sesión de bloques planos
 *     (duración + zona), la forma que escribe `generate-week-v2`.
 *
 * Quién lo llama: `lib/ai/tools.ts` (`generate_variation`, `modify_workout`,
 * `progress_workout`) y `app/api/ai/generate-week-v2/route.ts`.
 */

import { descansoEnSuRejilla } from "@/lib/workouts/grano";
import { violacionesDeLeyDura } from "@/lib/workouts/ley-dura";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { acotadoDeDescanso } from "@/lib/workouts/repertorio-de-descanso";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* ========================================================================== */
/* La zona                                                                      */
/* ========================================================================== */

function numeroDeZona(z: string | null | undefined): number | null {
  const m = z ? /Z\s*(\d)/i.exec(z) : null;
  return m ? Number(m[1]) : null;
}

/**
 * La zona del trabajo: la declarada (la de la celda), y si no hay, la más alta
 * escrita en la estructura. `null` si no hay ninguna.
 */
export function zonaDeTrabajo(structure: WorkoutStructure, zonaDeclarada: string | null | undefined): string | null {
  const declarada = numeroDeZona(zonaDeclarada);
  if (declarada != null) return `Z${declarada}`;
  let alta: number | null = null;
  const mirar = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.type === "interval" || s.type === "ramp") {
        for (const z of [s.target?.zone, s.ramp_to?.zone]) {
          const n = numeroDeZona(z);
          if (n != null && (alta == null || n > alta)) alta = n;
        }
      }
      if (s.children) mirar(s.children);
    }
  };
  mirar(structure.steps ?? []);
  return alta != null ? `Z${alta}` : null;
}

/** La zona movida `delta` escalones, dentro de Z1-Z8 (como `shiftZone`). */
export function desplazarZona(zona: string, delta: number): string {
  const n = numeroDeZona(zona);
  if (n == null) return zona;
  return `Z${Math.min(8, Math.max(1, n + Math.round(delta)))}`;
}

/* ========================================================================== */
/* Los descansos                                                                */
/* ========================================================================== */

function escrito(valor: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${valor} m`;
  const m = Math.floor(valor / 60);
  const s = Math.round(valor % 60);
  if (m === 0) return `${s}"`;
  return s === 0 ? `${m}'` : `${m}'${String(s).padStart(2, "0")}"`;
}

/** Un descanso de serie, con dónde está (orden de recorrido) y su acotado. */
interface DescansoDeSerie {
  indice: number;
  paso: Step;
  unidad: "s" | "m";
  valor: number;
  acotado: number;
}

/**
 * Los descansos de las series (dentro de un `repeat`), cada uno con el valor
 * que le da su doctrina. Recorre en orden fijo: el `indice` sirve para
 * comparar dos versiones de la MISMA forma (una progresión no cambia la forma).
 */
function descansosDeSerie(structure: WorkoutStructure, disciplina: DisciplineCode, zona: string): DescansoDeSerie[] {
  const out: DescansoDeSerie[] = [];
  let indice = 0;
  const recorrer = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.type !== "repeat" || !s.children) {
        if (s.children) recorrer(s.children);
        continue;
      }
      const hijos = s.children;
      const trabajos = hijos.filter((x) => x.type !== "rest");
      const primera = hijos.find((x) => x.type === "interval" || x.type === "ramp");
      const unidadDelTrabajo: "s" | "m" =
        primera?.distance_m !== undefined ? "m" : primera?.duration_s !== undefined ? "s" : disciplina === "natacion" ? "m" : "s";
      const piezaS = primera?.duration_s ?? null;
      const acotado = acotadoDeDescanso(disciplina, zona, unidadDelTrabajo);
      // La R= de una SERIE (varias piezas u otra serie dentro): lo de detrás
      // de su último trabajo. Misma lectura que `violacionesDeLeyDura`.
      const esSerie = hijos.some((x) => x.type === "repeat") || trabajos.length >= 2;
      let ultimo = -1;
      hijos.forEach((x, i) => {
        if (x.type !== "rest") ultimo = i;
      });
      hijos.forEach((x, i) => {
        if (x.type === "repeat") {
          recorrer([x]);
          return;
        }
        if (x.type !== "rest") return;
        const i0 = indice++;
        const entreBloques = esSerie && i > ultimo;
        let unidad: "s" | "m";
        let valor: number;
        if (x.duration_s !== undefined && x.duration_s > 0) {
          unidad = "s";
          valor = x.duration_s;
        } else if (x.distance_m !== undefined && x.distance_m > 1) {
          // `distance_m = 1` es el descanso ABIERTO: no tiene dosis.
          unidad = "m";
          valor = x.distance_m;
        } else return;
        let nuevo = valor;
        if (entreBloques) {
          // `entreBloques` va en la unidad del TRABAJO: si el descanso está en
          // otra, no hay con qué compararlo.
          if (unidad === unidadDelTrabajo) nuevo = acotado.entreBloques(valor);
        } else {
          nuevo = unidad === "s" ? acotado.enSegundos(valor, piezaS) : acotado.enMetros(valor);
        }
        out.push({ indice: i0, paso: x, unidad, valor, acotado: nuevo });
      });
    }
  };
  recorrer(structure.steps ?? []);
  return out;
}

export interface DescansosAcotados {
  structure: WorkoutStructure;
  /** Cada cambio, literal («r=30" → r=1': su suelo en carrera·Z4»). */
  correcciones: string[];
}

/** Los descansos de sus series a lo que él escribe. No muta la entrada. */
export function acotarDescansos(structure: WorkoutStructure, disciplina: DisciplineCode, zona: string): DescansosAcotados {
  const copia = JSON.parse(JSON.stringify(structure)) as WorkoutStructure;
  const correcciones: string[] = [];
  const celda = `${disciplina}·${zona}`;
  for (const d of descansosDeSerie(copia, disciplina, zona)) {
    if (d.acotado === d.valor) continue;
    if (d.unidad === "s") d.paso.duration_s = d.acotado;
    else d.paso.distance_m = d.acotado;
    const porque = d.unidad === "m" && disciplina === "natacion" ? "de su lista" : d.acotado > d.valor ? "su suelo" : "su techo";
    correcciones.push(`r=${escrito(d.valor, d.unidad)} → r=${escrito(d.acotado, d.unidad)}: ${porque} en ${celda}`);
  }
  return { structure: copia, correcciones };
}

/* ========================================================================== */
/* La comprobación                                                              */
/* ========================================================================== */

export interface ControlDeLeyDura {
  /** La estructura con los descansos acotados. */
  structure: WorkoutStructure;
  correcciones: string[];
  /** Lo que incumple la ley dura, en palabras suyas. `[]` = la cumple. */
  violaciones: string[];
}

/** Acota los descansos y mide la ley dura sobre lo acotado. */
export function controlarLeyDura(structure: WorkoutStructure, disciplina: DisciplineCode, zona: string): ControlDeLeyDura {
  const { structure: acotada, correcciones } = acotarDescansos(structure, disciplina, zona);
  return { structure: acotada, correcciones, violaciones: violacionesDeLeyDura(acotada, disciplina, zona) };
}

export interface ReintentoDeLeyDura {
  anterior: WorkoutStructure;
  violaciones: readonly string[];
}

export type ResultadoConLeyDura<E> =
  | {
      ok: true;
      /** `null` = no se pudo comprobar (sin disciplina o sin zona). */
      control: ControlDeLeyDura | null;
      structure: WorkoutStructure;
      intentos: number;
    }
  | { ok: false; error: E; intentos: number };

/**
 * El patrón del pedido sobre una llamada que devuelve una estructura: si no
 * cumple la ley dura, UN reintento con sus violaciones; si sigue sin cumplir,
 * la última se devuelve CON sus violaciones. Si el reintento falla, vale la
 * primera, también con las suyas.
 */
export async function proponerConLeyDura<E>(
  generar: (reintento: ReintentoDeLeyDura | null) => Promise<{ ok: true; structure: WorkoutStructure } | { ok: false; error: E }>,
  disciplina: DisciplineCode | null,
  zonaDeclarada: string | null,
): Promise<ResultadoConLeyDura<E>> {
  const primera = await generar(null);
  if (!primera.ok) return { ok: false, error: primera.error, intentos: 1 };
  const zona = zonaDeTrabajo(primera.structure, zonaDeclarada);
  if (!disciplina || !zona) return { ok: true, control: null, structure: primera.structure, intentos: 1 };
  const control = controlarLeyDura(primera.structure, disciplina, zona);
  if (control.violaciones.length === 0) return { ok: true, control, structure: control.structure, intentos: 1 };

  const segunda = await generar({ anterior: control.structure, violaciones: control.violaciones });
  if (!segunda.ok) return { ok: true, control, structure: control.structure, intentos: 2 };
  const control2 = controlarLeyDura(segunda.structure, disciplina, zonaDeTrabajo(segunda.structure, zonaDeclarada) ?? zona);
  return { ok: true, control: control2, structure: control2.structure, intentos: 2 };
}

/* ========================================================================== */
/* Las progresiones                                                             */
/* ========================================================================== */

/**
 * Por qué una progresión NO vale, o `[]`. No vale si:
 *   · rompe la ley dura en algo que la base no rompía (tope continuo,
 *     repeticiones, piso del agua…);
 *   · deja un descanso de serie bajo su suelo (`acotadoDeDescanso` lo
 *     subiría) que en la base no estaba ahí o era más largo.
 * La forma no cambia en una progresión, así que los descansos se comparan por
 * su orden.
 */
export function rechazoDeProgresion(
  antes: WorkoutStructure,
  despues: WorkoutStructure,
  disciplina: DisciplineCode,
  zonaAntes: string,
  zonaDespues: string,
): string[] {
  const leyAntes = new Set(violacionesDeLeyDura(antes, disciplina, zonaAntes));
  const fuera = violacionesDeLeyDura(despues, disciplina, zonaDespues).filter((v) => !leyAntes.has(v));

  // Bajo su suelo = el acotado lo SUBE más allá de lo que lo mueve su rejilla
  // (dentro de sus extremos el acotado solo lo redondea a su grano). En el
  // agua los metros se ELIGEN de su lista: eso no es un suelo.
  const bajoSuelo = (s: WorkoutStructure, z: string) =>
    descansosDeSerie(s, disciplina, z).filter((d) =>
      d.unidad === "s" ? d.acotado > descansoEnSuRejilla(d.valor) : disciplina !== "natacion" && d.acotado > d.valor,
    );
  const previos = new Map(bajoSuelo(antes, zonaAntes).map((d) => [d.indice, d.valor]));
  for (const d of bajoSuelo(despues, zonaDespues)) {
    const previo = previos.get(d.indice);
    if (previo != null && previo <= d.valor) continue;
    fuera.push(`recuperación de ${escrito(d.valor, d.unidad)} bajo su suelo en ${disciplina}·${zonaDespues} (${escrito(d.acotado, d.unidad)})`);
  }
  return fuera;
}

/* ========================================================================== */
/* Las sesiones por bloques (generate-week-v2)                                  */
/* ========================================================================== */

/** Un bloque plano de sesión: una duración en una zona, uno detrás de otro. */
export interface BloquePlano {
  duration_s: number;
  zone_code: string;
}

/**
 * La ley dura de una sesión escrita como bloques planos (sin descansos: cada
 * bloque es un tramo en su zona; los de zona baja cortan el tramo de la zona
 * de trabajo como cualquier recuperación). `[]` = la cumple.
 */
export function violacionesDeBloques(bloques: readonly BloquePlano[], disciplina: DisciplineCode, zona: string): string[] {
  const structure: WorkoutStructure = {
    version: 1,
    steps: bloques.map((b) => ({ type: "interval" as const, duration_s: b.duration_s, target: { zone: b.zone_code } })),
  };
  return violacionesDeLeyDura(structure, disciplina, zona);
}
