/**
 * REESCALAR LAS DURACIONES de una notación de bici o carrera, in situ —lo que
 * usa `assignment-prescription.ts` para conciliar un texto de catálogo con la
 * duración del plan— sin reimprimir nada: se localizan los números en el texto,
 * se sustituyen y se RE-PARSEA para comprobar que solo cambiaron ellos.
 *
 * ⚠️ AQUÍ YA NO VIVE LA MECÁNICA (b) DE SU DOCTRINA. Ésa es
 * `bajarTodasEnProporcion` (`lib/workouts/operadores.ts`), la única. El
 * `reescalarMetros` que vivía aquí se RETIRÓ el 15-oct-2026 (cero llamantes de
 * la app desde que el escalado de nivel pasó al operador único, comprobado con
 * `git grep`): reescalaba también la `r=` y la `R=` en metros
 * (`3x(200 r=100 + 8x50 C/1’)R=200` ×0,875 → `r=75 … R=175`), y él no las
 * mueve nunca (docs/specs/rejilla-derivada/propuesta.md §8.2). Sus ejemplos
 * aprobados (8x100 → 8x75, 10x400Z4 → 10x300Z4, 10x250 nunca 10x187) viven
 * ahora como tests de la (b) única en `escalado-nivel.test.ts`.
 *
 * EL PARSER DEL PROYECTO ES EL VERIFICADOR, no el reescritor:
 *   1. Se parsea el original y se sacan sus duraciones, en orden.
 *   2. Se escanea el texto buscando números que PARECEN minutos.
 *   3. Si la lista del escáner NO coincide exactamente con la del parser
 *      (mismo número de elementos, mismos valores, mismo orden), SE ABANDONA.
 *   4. Se sustituye, se RE-PARSEA, y se comprueba que solo han cambiado las
 *      duraciones: mismas repeticiones, mismas zonas, mismo número de pasos.
 *      Si algo más se movió, SE ABANDONA.
 *
 * Abandonar devuelve `null` y el llamante decide.
 */

import { parseWorkoutDescription, type DisciplineCode } from "./parser";
import type { Step, WorkoutStructure } from "./structure";

/* ========================================================================== */
/* Lectura de la estructura                                                    */
/* ========================================================================== */

/** Huella de un paso: lo que NO puede cambiar al reescalar. */
interface HuellaPaso {
  tipo: string;
  zona: string | null;
  reps: number | null;
  /** Distancia del paso; es lo ÚNICO que se permite cambiar. */
  distancia: number | null;
  duracion: number | null;
}

function huellaDeEstructura(structure: WorkoutStructure | null): HuellaPaso[] {
  const out: HuellaPaso[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      const st = s as Step & {
        repeat?: number;
        reps?: number;
        children?: Step[];
        distance_m?: number;
        duration_s?: number;
      };
      out.push({
        tipo: s.type,
        zona: (s as { target?: { zone?: string } }).target?.zone ?? null,
        reps: st.repeat ?? st.reps ?? null,
        distancia: st.distance_m ?? null,
        duracion: st.duration_s ?? null,
      });
      if (st.children) visit(st.children);
    }
  };
  if (structure) visit(structure.steps);
  return out;
}

/* ========================================================================== */
/* La misma mecánica (b), en DURACIÓN — bici y carrera                        */
/* ========================================================================== */

/**
 * En bici y carrera no hay largos de piscina: la unidad natural en la que él
 * escribe es el MINUTO (`10' Z1 · 3' Z2 · 2' Z3`). La mecánica es la misma
 * —bajar la dosis en proporción sin tocar nada más— y las garantías también:
 * escáner contrastado con el parser, sustitución in situ, verificación por
 * re-parseo.
 *
 * `paso` en segundos; por defecto 60 (un minuto), que es como los escribe.
 */
export function redondearAMinutos(segundos: number, paso = 60, empateAbajo = false): number {
  const enPasos = segundos / paso;
  const redondeado = empateAbajo ? Math.ceil(enPasos - 0.5) : Math.round(enPasos);
  return Math.max(paso, redondeado * paso);
}

/** Duraciones de la estructura, en orden de aparición. */
function duracionesDeEstructura(structure: WorkoutStructure | null): number[] {
  return huellaDeEstructura(structure)
    .map((h) => h.duracion)
    .filter((d): d is number => d != null && d > 0);
}

/** ¿Son iguales dos huellas salvo en las duraciones? */
function mismaHuellaSalvoDuraciones(a: HuellaPaso[], b: HuellaPaso[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.tipo !== y.tipo) return false;
    if (x.zona !== y.zona) return false;
    if (x.reps !== y.reps) return false;
    if (x.distancia !== y.distancia) return false;
  }
  return true;
}

interface CandidatoMin {
  inicio: number;
  fin: number;
  /** Minutos. */
  valor: number;
}

/**
 * Números del texto que son MINUTOS: un entero seguido de `'` (o `’`) que NO
 * lleve detrás los segundos de un minutaje compuesto (`2'30"` es un tiempo de
 * salida, no una dosis).
 */
export function candidatosDeMinutos(texto: string): CandidatoMin[] {
  const out: CandidatoMin[] = [];
  const re = /(\d+)\s*['’]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const fin = m.index + m[0].length;
    // `2'30` / `1'30"` → minutaje compuesto: no es una dosis que escalar.
    if (/^\s*\d/.test(texto.slice(fin))) continue;
    out.push({ inicio: m.index, fin: m.index + m[1]!.length, valor: Number(m[1]) });
  }
  return out;
}

export interface DuracionReescalada {
  texto: string;
  /** Segundos totales que respalda `texto`, medidos por el parser. */
  segundos: number;
}

/**
 * Mecánica (b) para bici/carrera: baja los MINUTOS en proporción, sin tocar
 * zonas, estructura ni prosa. `null` si no se puede con garantías.
 */
export function reescalarDuraciones(
  textoOriginal: string,
  factor: number,
  discipline: DisciplineCode = "ciclismo",
): DuracionReescalada | null {
  if (!(factor > 0) || !textoOriginal.trim()) return null;

  const antes = parseWorkoutDescription(textoOriginal, discipline);
  if (!antes.structure) return null;
  const huellaAntes = huellaDeEstructura(antes.structure);
  const duracionesParser = duracionesDeEstructura(antes.structure);
  if (duracionesParser.length === 0) return null;

  const candidatos = candidatosDeMinutos(textoOriginal);
  if (candidatos.length !== duracionesParser.length) return null;
  for (let i = 0; i < candidatos.length; i += 1) {
    if (candidatos[i]!.valor * 60 !== duracionesParser[i]!) return null;
  }

  const bajando = factor < 1;
  const nuevas = duracionesParser.map((d) => redondearAMinutos(d * factor, 60, bajando));
  if (nuevas.every((d, i) => d === duracionesParser[i])) return null;

  let texto = textoOriginal;
  for (let i = candidatos.length - 1; i >= 0; i -= 1) {
    const c = candidatos[i]!;
    texto = texto.slice(0, c.inicio) + String(nuevas[i]! / 60) + texto.slice(c.fin);
  }

  const despues = parseWorkoutDescription(texto, discipline);
  if (!despues.structure) return null;
  if (!mismaHuellaSalvoDuraciones(huellaAntes, huellaDeEstructura(despues.structure))) return null;
  const finales = duracionesDeEstructura(despues.structure);
  if (finales.length !== nuevas.length) return null;
  for (let i = 0; i < nuevas.length; i += 1) {
    if (finales[i] !== nuevas[i]) return null;
  }

  return { texto, segundos: finales.reduce((a, b) => a + b, 0) };
}
