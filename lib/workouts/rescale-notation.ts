/**
 * MECÁNICA (b) DE SU DOCTRINA: BAJAR LOS METROS EN PROPORCIÓN.
 *
 * Literal del bloque de doctrina que él dictó (`COLUMN_SYSTEM`,
 * `lib/ai/catalog-generators.ts`):
 *
 *   «DOS MECÁNICAS, y SOLO dos, para bajar un escalón. Elige UNA por escalón:
 *    (a) QUITAR una serie/repetición entera: "10x400Z4" → "9x400Z4".
 *    (b) BAJAR LOS METROS de las series en proporción: "10x400Z4" → "10x300Z4".»
 *
 * Y confirmado por él sobre este caso concreto, 2026-08-14:
 *   «sí, por el ejemplo ese de 8x75 en vez de 8x100 es una buena forma de
 *    reescalarlo: le estás quitando volumen para niveles inferiores»
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SE REESCRIBEN LOS NÚMEROS, NO EL TEXTO. Esta es LA distinción de diseño.
 *
 * Un intento anterior (borrado) tenía una GRAMÁTICA PROPIA que troceaba el texto
 * y lo volvía a imprimir. Fallaba de dos maneras: no sabía leer su notación real
 * (se rendía en 72 de 72 piezas medidas) y, al reimprimir, se comía el material
 * (`AL`, `PA`, `PN`), el estilo (`M`, `ESP`, `BR`) y el vocabulario técnico.
 *
 * Aquí NO se reimprime nada. Se localizan los números de DISTANCIA dentro del
 * texto original y se sustituyen in situ; todo lo demás —cada espacio, cada
 * palabra, cada descanso— sale byte a byte como él lo escribió.
 *
 * EL PARSER DEL PROYECTO ES EL VERIFICADOR, no el reescritor:
 *   1. Se parsea el original y se sacan sus distancias, en orden.
 *   2. Se escanea el texto buscando números que PARECEN distancia.
 *   3. Si la lista del escáner NO coincide exactamente con la del parser
 *      (mismo número de elementos, mismos valores, mismo orden), SE ABANDONA.
 *      Esa coincidencia es lo que da la certeza de estar tocando el número
 *      correcto sin necesidad de que el escáner sea perfecto.
 *   4. Se sustituye, se RE-PARSEA, y se comprueba que solo han cambiado las
 *      distancias: mismas repeticiones, mismas zonas, mismo número de pasos.
 *      Si algo más se movió, SE ABANDONA.
 *
 * Abandonar devuelve `null` y el llamante recurre a la mecánica (a).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { parseWorkoutDescription, type DisciplineCode } from "./parser";
import type { Step, WorkoutStructure } from "./structure";

/* ========================================================================== */
/* La piscina manda                                                            */
/* ========================================================================== */

/**
 * Paso de redondeo PREFERIDO para un conjunto de distancias.
 *
 * Doctrina suya, restricción DURA: «toda distancia debe ser múltiplo de 25 m —
 * la longitud real de la piscina — y de 50 m si el entreno ya va de 50 en 50».
 *
 * El múltiplo de 25 es la regla DURA; el de 50 es una PREFERENCIA de
 * granularidad, y por eso `reescalarMetros` prueba primero con 50 y baja a 25
 * si con 50 no hay escalón. Sin esa segunda pasada se perdía justo el ejemplo
 * que él aprobó: `8x100` → `8x75`, que con paso 50 redondea de vuelta a 100 y
 * no baja nada. Su propia doctrina lo respalda dos veces — ofrece `10x175` como
 * salida válida de `10x250`, y llama escalón a `8x50Z6` → `8x25Z6`.
 */
export function pasoDePiscina(distancias: readonly number[]): 25 | 50 {
  if (distancias.length === 0) return 25;
  return distancias.every((d) => d % 50 === 0) ? 50 : 25;
}

/**
 * Redondea al múltiplo válido, sin bajar de un largo.
 *
 * «NO EXISTE un "4x180". Por eso la mecánica (b) NO conserva la proporción
 * exacta: se REDONDEA al múltiplo válido. […] Antes una proporción aproximada
 * que una distancia que no se puede nadar.»
 */
export function redondearAPiscina(
  metros: number,
  paso: 25 | 50,
  /**
   * En un empate exacto (`37,5` con paso 25), ¿hacia abajo?
   *
   * Al BAJAR de nivel, sí: redondear hacia arriba en un empate deshace la
   * rebaja entera (`8x50Z6` al 75% da 37,5 → hacia arriba vuelve a 50 y no hay
   * escalón; hacia abajo da 25, que es el escalón que su doctrina nombra
   * explícitamente). Él mismo ofrece las dos salidas del empate como válidas:
   * «el 75% de "10x250" sería 187,5 → baja a "10x200" o "10x175"».
   */
  empateAbajo = false,
): number {
  const enPasos = metros / paso;
  const redondeado = empateAbajo
    ? Math.ceil(enPasos - 0.5) // empate exacto → hacia abajo
    : Math.round(enPasos);
  return Math.max(paso, redondeado * paso);
}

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

/** Distancias de la estructura, en orden de aparición. */
function distanciasDeEstructura(structure: WorkoutStructure | null): number[] {
  return huellaDeEstructura(structure)
    .map((h) => h.distancia)
    .filter((d): d is number => d != null && d > 0);
}

/** ¿Son iguales dos huellas salvo en las distancias? */
function mismaHuellaSalvoDistancias(a: HuellaPaso[], b: HuellaPaso[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.tipo !== y.tipo) return false;
    if (x.zona !== y.zona) return false;
    if (x.reps !== y.reps) return false;
    if (x.duracion !== y.duracion) return false;
  }
  return true;
}

/* ========================================================================== */
/* Escáner de números que PARECEN distancia                                    */
/* ========================================================================== */

interface Candidato {
  inicio: number;
  fin: number;
  valor: number;
}

/**
 * Números del texto que parecen una DISTANCIA en metros.
 *
 * Deliberadamente heurístico: no hace falta que acierte siempre, porque su
 * salida se CONTRASTA con la del parser y, si no coinciden, se abandona. Lo que
 * sí hace falta es que no invente — de ahí las exclusiones:
 *
 *   · seguido de `"` `'` `’` `”`  → es TIEMPO (`/10"`, `c/2'30"`, `R';3'`)
 *   · seguido de `x` o `X`        → es un CONTADOR de repeticiones (`8x100`)
 *   · precedido de `Z` o `z`      → es una ZONA (`Z4`)
 *   · precedido de `C` o `c`      → es RESPIRACIÓN o salida (`C3`, `c/2'`)
 *   · precedido de `%`            → es un porcentaje (`95%RZ6`)
 *   · precedido de `'` o `’`      → son los segundos de un minutaje (`1'30`)
 *   · dentro de `prog N-M`        → es el reparto de una progresión autorregulada
 *   · NO múltiplo de 25           → no es una distancia nadable, es prosa
 *                                   (`1 Z1 1 ESP`, `6/Z1`, `10 CL`)
 *
 * Esa última es la que más falsos positivos quita: en una piscina no existe
 * una distancia de 1, de 6 ni de 10 metros.
 */
export function candidatosDeDistancia(texto: string): Candidato[] {
  const out: Candidato[] = [];

  // Rangos de `prog 1-4` / `PROG 1-3`: sus números no son distancias.
  const vetados: Array<[number, number]> = [];
  const progRe = /\bprog\s*\d+\s*-\s*\d+/gi;
  let mp: RegExpExecArray | null;
  while ((mp = progRe.exec(texto)) !== null) {
    vetados.push([mp.index, mp.index + mp[0].length]);
  }
  const estaVetado = (i: number) => vetados.some(([a, b]) => i >= a && i < b);

  const numRe = /\d+/g;
  let m: RegExpExecArray | null;
  while ((m = numRe.exec(texto)) !== null) {
    const inicio = m.index;
    const fin = inicio + m[0].length;
    if (estaVetado(inicio)) continue;

    const siguiente = texto[fin] ?? "";
    const anterior = inicio > 0 ? texto[inicio - 1]! : "";

    if (/["'’”′″]/.test(siguiente)) continue; // tiempo
    if (/[xX]/.test(siguiente)) continue; // contador de repeticiones
    if (/[ZzCc%]/.test(anterior)) continue; // zona · respiración · porcentaje
    if (/['’]/.test(anterior)) continue; // segundos de un minutaje: `1'30`

    const valor = Number(m[0]);
    if (valor < 25 || valor % 25 !== 0) continue; // no es una distancia nadable

    out.push({ inicio, fin, valor });
  }
  return out;
}

/* ========================================================================== */
/* La reescritura                                                              */
/* ========================================================================== */

export interface MetrosReescalados {
  /** Texto con los NÚMEROS cambiados y todo lo demás intacto. */
  texto: string;
  /** Volumen total (m) que respalda `texto`, medido por el parser. */
  metros: number;
  /** Paso de piscina usado (25 o 50). */
  paso: 25 | 50;
}

/**
 * Reescala los METROS de una notación de natación por un factor, redondeando al
 * múltiplo de piscina. Devuelve `null` si no se puede hacer con garantías —
 * y entonces el llamante debe usar la mecánica (a).
 *
 * `factor` < 1 baja de nivel; > 1 sube. Se rechaza `factor <= 0`.
 */
export function reescalarMetros(
  textoOriginal: string,
  factor: number,
  discipline: DisciplineCode = "natacion",
): MetrosReescalados | null {
  if (!(factor > 0) || !textoOriginal.trim()) return null;

  const antes = parseWorkoutDescription(textoOriginal, discipline);
  if (!antes.structure) return null;

  const huellaAntes = huellaDeEstructura(antes.structure);
  const distanciasParser = distanciasDeEstructura(antes.structure);
  if (distanciasParser.length === 0) return null;

  // ── El contraste que da la certeza ──────────────────────────────────────
  // El escáner y el parser tienen que ver EXACTAMENTE las mismas distancias,
  // en el mismo orden. Si no, no se sabe qué número se estaría tocando.
  const candidatos = candidatosDeDistancia(textoOriginal);
  if (candidatos.length !== distanciasParser.length) return null;
  for (let i = 0; i < candidatos.length; i += 1) {
    if (candidatos[i]!.valor !== distanciasParser[i]!) return null;
  }

  // Paso PREFERIDO primero (50 si el entreno va de 50 en 50); si con él no hay
  // escalón —el redondeo devuelve la misma distancia— se baja al múltiplo de
  // 25, que es la regla dura. Ver `pasoDePiscina`.
  // Primera pasada con el paso PREFERIDO y redondeo normal: es la que respeta
  // la granularidad en la que él escribe. El desempate hacia abajo NO se usa
  // aquí — con paso 50 se saltaría dos escalones de golpe (100 al 75% daría 50
  // en vez de 75, y 75 es justo lo que él aprobó).
  const preferido = pasoDePiscina(distanciasParser);
  let paso: 25 | 50 = preferido;
  let nuevas = distanciasParser.map((d) => redondearAPiscina(d * factor, paso));
  // Segunda pasada, de rescate: si con el paso preferido no hubo escalón, se
  // baja al múltiplo de 25 (la regla dura) y AHÍ sí se desempata hacia abajo,
  // porque el empate es lo único que queda entre "bajar" y "no bajar nada".
  if (nuevas.every((d, i) => d === distanciasParser[i]) && preferido === 50) {
    paso = 25;
    nuevas = distanciasParser.map((d) => redondearAPiscina(d * factor, paso, factor < 1));
  }

  // Si sigue sin moverse nada, no hay escalón: que decida el llamante.
  if (nuevas.every((d, i) => d === distanciasParser[i])) return null;

  // ── Sustitución in situ, de derecha a izquierda ─────────────────────────
  // De derecha a izquierda para que los índices de los candidatos que quedan
  // sigan siendo válidos aunque el número nuevo tenga otra longitud.
  let texto = textoOriginal;
  for (let i = candidatos.length - 1; i >= 0; i -= 1) {
    const c = candidatos[i]!;
    texto = texto.slice(0, c.inicio) + String(nuevas[i]) + texto.slice(c.fin);
  }

  // ── Verificación: SOLO pueden haber cambiado las distancias ─────────────
  const despues = parseWorkoutDescription(texto, discipline);
  if (!despues.structure) return null;
  const huellaDespues = huellaDeEstructura(despues.structure);
  if (!mismaHuellaSalvoDistancias(huellaAntes, huellaDespues)) return null;

  const distanciasFinales = distanciasDeEstructura(despues.structure);
  if (distanciasFinales.length !== nuevas.length) return null;
  for (let i = 0; i < nuevas.length; i += 1) {
    if (distanciasFinales[i] !== nuevas[i]) return null;
  }

  return { texto, metros: volumenDeEstructura(despues.structure), paso };
}

/** Volumen total (m) de una estructura, expandiendo repeticiones. */
export function volumenDeEstructura(structure: WorkoutStructure | null): number {
  if (!structure) return 0;
  let total = 0;
  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      const st = s as Step & {
        repeat?: number;
        reps?: number;
        children?: Step[];
        distance_m?: number;
      };
      if (s.type === "repeat" && st.children) {
        visit(st.children, mult * (st.repeat ?? st.reps ?? 1));
      } else if (st.distance_m) {
        total += mult * st.distance_m;
      }
    }
  };
  visit(structure.steps, 1);
  return total;
}

/** Volumen total (m) que el parser mide en un texto. 0 si no se puede medir. */
export function medirMetros(
  texto: string,
  discipline: DisciplineCode = "natacion",
): number {
  const r = parseWorkoutDescription(texto, discipline);
  return volumenDeEstructura(r.structure);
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
