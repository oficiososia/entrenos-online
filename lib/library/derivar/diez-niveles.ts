/**
 * EL PLAN DE «GENERAR PARA LOS DIEZ» — puro, sin base.
 *
 * Qué hace: desde un peldaño en el nivel k, encadena hacia abajo (k−1 … 1) y
 * hacia arriba (k+1 … 10) con el MISMO motor que pinta la rejilla
 * (`derivarPeldano`), y dice qué haría en cada nivel con el sitio de ese
 * peldaño (su `variation_index`). Diseño: `docs/specs/rejilla-derivada/
 * propuesta.md` §6 y §7 P8; sustituye, para este camino, el núcleo de
 * `propagateFamily` (`resolveWithRule`, que escalaba la estructura y dejaba la
 * notación en BLANCO): aquí siempre hay notación, la suya cambiada en números,
 * y no hace falta `scaling_rule`.
 *
 * ── CÓMO ELIGE CADA PASO (corregido el 15-oct tras la revisión) ─────────────
 * La primera versión bajaba un escalón por nivel con la −vol de la casilla y
 * leía la columna que reproducía: escondiendo su columna (un peldaño NUEVO, el
 * caso real) acertaba el 3,5 % de los textos y el volumen caía a 0,52 del suyo
 * en N1, porque nunca hacía meseta (él la hace en el 37 % de sus pasos) y
 * cada paso quitaba al menos una repetición. Ahora:
 *  1. CADA NIVEL APUNTA A SU VOLUMEN: el de la semilla × lo que pesa ese nivel
 *     frente al suyo en la celda (`pesosDeNivel`: la mediana de SUS peldaños de
 *     cada nivel; si un nivel no tiene ninguno, `zone_volume_*` del bloque; si
 *     tampoco, el paso por defecto). El objetivo sale de la semilla, no del
 *     paso anterior: un error no se arrastra.
 *  2. MESETA: si quedarse igual queda tan cerca del objetivo como la mejor
 *     derivada (o el nivel pesa lo mismo que el de al lado), se copia sin
 *     tocar, como él.
 *  3. LA MECÁNICA SUYA: entre las derivadas igual de cerca del objetivo (o a
 *     menos de `margenDeMecanica`), la de la mecánica que más usa él en ESA
 *     celda (las frecuencias del oráculo, `ctx.orden`).
 *  4. Si su columna tiene SU paso entre esos dos niveles (su historia de este
 *     `variation_index`), manda su paso: su meseta, o bajar por densidad.
 *
 * LO QUE MIDE EL ORÁCULO, para no leerlo de más: «un solo mecanismo explica el
 * cambio» de sus pasos (161 de 197), con los números de llegada tomados de SU
 * texto. NO mide el tamaño del paso. El tamaño lo pone el objetivo de volumen
 * de arriba, y lo mide el test de columna escondida (`diez-niveles.test.ts`).
 *
 * ── LAS REGLAS DE CADA SITIO (su respuesta del 15-oct, §8.4) ─────────────────
 *  · un peldaño SUYO (`esDelEntrenador`, con notación) se respeta, y la cadena
 *    sigue desde el suyo: su escalera manda sobre la derivada;
 *  · un candado (nivel o peldaño) se respeta;
 *  · un sitio vacío se escribe;
 *  · uno de máquina (generado, compuesto, `unknown`…) o sin notación: según
 *    `sobreMaquina`. «respetar» (por defecto, «generar para los diez»): no se
 *    pisa, se devuelve como «ocupado» con su ocupante. «sustituir» (rehacer los
 *    de máquina, `rehacer-maquina.ts`): se reescribe EN SU SITIO, guardando
 *    antes el texto sustituido.
 *
 * Quién lo llama: `lib/library/generar-diez-niveles.ts`,
 * `lib/library/rehacer-maquina.ts` y sus tests.
 */

import { esDelEntrenador } from "@/lib/library/version-lineage";
import { OPERADORES, type Operador } from "@/lib/workouts/operadores";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import { derivarPeldano, dondeLoEscribe, type ContextoDeCelda, type Derivada } from "@/lib/library/derivar-nivel";

export type AccionDeNivel =
  /** El nivel donde está la semilla. */
  | "semilla"
  /** Sitio vacío: se escribe la derivada. */
  | "escribir"
  /** Había uno de máquina y `sobreMaquina: "sustituir"`: se reescribe en su sitio. */
  | "sustituir"
  /** Hay un peldaño suyo: se respeta y la cadena sigue desde el suyo. */
  | "suyo"
  /** Nivel o peldaño con candado. */
  | "bloqueado"
  /** Uno de máquina, o sin notación, con `sobreMaquina: "respetar"`: no se pisa. */
  | "ocupado_maquina"
  /** Ninguna derivada sobrevive a los rechazos: la cadena se corta aquí. */
  | "sin_derivada";

export interface Ocupante {
  workout_id: number;
  texto: string;
  source: string | null;
  peldano_locked?: boolean;
}

export interface NivelPlaneado {
  nivel: number;
  accion: AccionDeNivel;
  /** Lo que habría en ese sitio: la derivada, o el suyo. `null` si se cortó. */
  texto: string | null;
  /** El operador del paso; `null` en la semilla, lo suyo y las mesetas. */
  operador: Operador | null;
  coincide_con: { nivel: number; variation_index: number } | null;
  ocupante: Ocupante | null;
  /** Volumen al que apuntaba este nivel (unidad de la semilla); `null` si no se calculó. */
  objetivo: number | null;
  /** Volumen de lo que queda en el sitio. */
  volumen: number | null;
}

export interface SemillaDiezNiveles {
  nivel: number;
  variation_index: number;
  texto: string;
  workout_id: number | null;
}

/** Qué hay en el sitio (nivel, `variation_index` de la semilla). */
export type Ocupacion = (nivel: number) => { ocupante: Ocupante | null; nivelBloqueado: boolean };

export interface OpcionesDeCadena {
  /** Qué hacer con un sitio de máquina. Defecto «respetar». */
  sobreMaquina?: "respetar" | "sustituir";
  /**
   * Margen (fracción del objetivo) dentro del cual, entre derivadas, manda la
   * mecánica que él más usa en la celda en vez de la más cercana. Defecto 0:
   * la mecánica suya DESEMPATA entre las igual de cerca. Medido con su columna
   * escondida (15-oct, 288 niveles): margen 0 → 101 textos suyos exactos;
   * 0,03 → 98; 0,05 → 95; 0,10 → 72. Ensancharlo cambia volumen bueno por una
   * mecánica que, con números de otra pieza, ya no es la suya.
   */
  margenDeMecanica?: number;
  /**
   * Sin ninguna derivada válida, se copia el de arriba (meseta) si queda a
   * menos de esto del objetivo; si no, la cadena se corta. Defecto 0,10.
   */
  mesetaMaxima?: number;
}

const CADENA_POR_DEFECTO: Required<OpcionesDeCadena> = {
  sobreMaquina: "respetar",
  margenDeMecanica: 0,
  mesetaMaxima: 0.1,
};

/* ========================================================================== */
/* El volumen de cada nivel                                                    */
/* ========================================================================== */

function mediana(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * LO QUE PESA CADA NIVEL de la celda, en la unidad de la semilla, como un
 * índice relativo (el nivel 10 no tiene por qué valer 1). Paso a paso entre
 * niveles vecinos: la razón de las medianas de SUS peldaños de los dos niveles
 * si ambos tienen; si no, la de `zone_volume_*` de los dos bloques; si no, el
 * paso por defecto. Medido el 15-oct sobre sus 32 columnas completas del
 * fixture: la mediana de sus peldaños sigue su columna a ±4 % en cada nivel, y
 * `zone_volume_*` a ±5 %.
 */
export function pesosDeNivel(ctx: ContextoDeCelda, unidad: "m" | "s"): Map<number, number> {
  const porNivel = new Map<number, number[]>();
  for (const [clave, s] of ctx.suyos) {
    if (s.unidad !== unidad || s.volumen <= 0) continue;
    const n = Number(clave.split("|")[0]);
    if (!porNivel.has(n)) porNivel.set(n, []);
    porNivel.get(n)!.push(s.volumen);
  }
  const m = (n: number) => mediana(porNivel.get(n) ?? []);
  const z = (n: number) => {
    const nv = ctx.celda.niveles.find((x) => x.nivel === n);
    const v = unidad === "m" ? nv?.zona_m : nv?.zona_s;
    return v && v > 0 ? v : null;
  };
  const pesos = new Map<number, number>([[10, 1]]);
  for (let n = 9; n >= 1; n--) {
    const ma = m(n);
    const mb = m(n + 1);
    const za = z(n);
    const zb = z(n + 1);
    const razon = ma && mb ? ma / mb : za && zb ? za / zb : 1 - ctx.opciones.pasoPorDefecto;
    pesos.set(n, pesos.get(n + 1)! * razon);
  }
  return pesos;
}

/* ========================================================================== */
/* El plan                                                                     */
/* ========================================================================== */

type Paso = { texto: string; operador: Operador | null; coincide_con: NivelPlaneado["coincide_con"]; volumen: number };

/** Entre quedarse (meseta) y las derivadas, la que apunta a su volumen (reglas 1-3 de la cabecera). */
function elegirHaciaElObjetivo(
  ctx: ContextoDeCelda,
  opciones: Required<OpcionesDeCadena>,
  previo: { texto: string; volumen: number },
  candidatas: readonly Derivada[],
  objetivo: number,
  nivel: number,
  vi: number,
): Paso | null {
  const err = (v: number) => Math.abs(v - objetivo) / objetivo;
  const meseta: Paso = {
    texto: previo.texto,
    operador: null,
    coincide_con: dondeLoEscribe(ctx, previo.texto, nivel, vi),
    volumen: previo.volumen,
  };
  if (candidatas.length === 0) return err(previo.volumen) <= opciones.mesetaMaxima ? meseta : null;
  const mejor = Math.min(...candidatas.map((c) => err(c.volumen)));
  if (err(previo.volumen) <= mejor + 1e-9) return meseta;
  const rango = (c: Derivada) => ctx.orden.indexOf(OPERADORES[c.operador].mecanica);
  const elegida = candidatas
    .filter((c) => err(c.volumen) <= mejor + opciones.margenDeMecanica + 1e-9)
    .sort((a, b) => rango(a) - rango(b) || err(a.volumen) - err(b.volumen))[0]!;
  return { texto: elegida.texto, operador: elegida.operador, coincide_con: elegida.coincide_con, volumen: elegida.volumen };
}

/**
 * El plan de los diez niveles. `ocupacion` dice qué hay en cada sitio; el
 * contexto trae la celda (sus peldaños, su tabla de salidas, su oráculo).
 */
export function planearDiezNiveles(
  ctx: ContextoDeCelda,
  semilla: SemillaDiezNiveles,
  ocupacion: Ocupacion,
  opcionesDeCadena: OpcionesDeCadena = {},
): NivelPlaneado[] {
  const opciones = { ...CADENA_POR_DEFECTO, ...opcionesDeCadena };
  const leer = (t: string) => leerSesion(t, ctx.celda.disciplina, { zonaDeCelda: ctx.celda.zona });
  const sesionSemilla = leer(semilla.texto);
  const unidad = sesionSemilla?.unidad ?? "m";
  const pesos = pesosDeNivel(ctx, unidad);
  const vi = semilla.variation_index;

  const plan = new Map<number, NivelPlaneado>();
  plan.set(semilla.nivel, {
    nivel: semilla.nivel,
    accion: "semilla",
    texto: semilla.texto,
    operador: null,
    coincide_con: null,
    ocupante: null,
    objetivo: sesionSemilla?.volumen ?? null,
    volumen: sesionSemilla?.volumen ?? null,
  });

  for (const sentido of [-1, 1] as const) {
    let previo = { texto: semilla.texto, volumen: sesionSemilla?.volumen ?? 0 };
    // El ancla del objetivo: la semilla, o el último peldaño SUYO de la cadena.
    let ancla = { nivel: semilla.nivel, volumen: sesionSemilla?.volumen ?? 0 };
    let roto = false;
    for (let j = semilla.nivel + sentido; j >= 1 && j <= 10; j += sentido) {
      const { ocupante, nivelBloqueado } = ocupacion(j);
      const suyo = ocupante !== null && ocupante.texto.trim().length > 0 && esDelEntrenador(ocupante.source);
      if (ocupante && suyo) {
        const s = leer(ocupante.texto);
        plan.set(j, {
          nivel: j,
          accion: "suyo",
          texto: ocupante.texto,
          operador: null,
          coincide_con: null,
          ocupante,
          objetivo: null,
          volumen: s?.volumen ?? null,
        });
        previo = { texto: ocupante.texto, volumen: s?.volumen ?? 0 };
        if (s && s.unidad === unidad && s.volumen > 0) ancla = { nivel: j, volumen: s.volumen };
        roto = !s;
        continue;
      }
      const objetivo =
        ancla.volumen > 0 ? (ancla.volumen * pesos.get(j)!) / pesos.get(ancla.nivel)! : null;

      let paso: Paso | null = null;
      if (!roto) {
        // Regla 4: SU paso de esta columna entre estos dos niveles, si lo hay.
        const suPaso = ctx.medida.transiciones.find(
          (t) => t.variation_index === vi && t.nivel === Math.max(j, j - sentido),
        )?.explicacion;
        if (suPaso?.tipo === "igual") {
          paso = { texto: previo.texto, operador: null, coincide_con: dondeLoEscribe(ctx, previo.texto, j, vi), volumen: previo.volumen };
        } else if (suPaso?.tipo === "operador" && OPERADORES[suPaso.operador].eje === "densidad") {
          const d = derivarPeldano(ctx, { texto: previo.texto, nivel: j - sentido, variation_index: vi, workout_id: semilla.workout_id })[
            sentido < 0 ? "menos_dens" : "mas_dens"
          ][0];
          if (d) paso = { texto: d.texto, operador: d.operador, coincide_con: d.coincide_con, volumen: d.volumen };
        } else if (suPaso?.tipo === "operador") {
          const d = derivarPeldano(ctx, { texto: previo.texto, nivel: j - sentido, variation_index: vi, workout_id: semilla.workout_id, cadena: true })[
            sentido < 0 ? "menos_vol" : "mas_vol"
          ][0];
          if (d) paso = { texto: d.texto, operador: d.operador, coincide_con: d.coincide_con, volumen: d.volumen };
        } else if (objetivo != null && previo.volumen > 0) {
          const columna = sentido < 0 ? "menos_vol" : "mas_vol";
          const candidatas = derivarPeldano(ctx, {
            texto: previo.texto,
            nivel: j - sentido,
            variation_index: vi,
            workout_id: semilla.workout_id,
            objetivo,
          })[columna];
          paso = elegirHaciaElObjetivo(ctx, opciones, previo, candidatas, objetivo, j, vi);
        }
      }
      if (!paso) {
        roto = true;
        plan.set(j, { nivel: j, accion: "sin_derivada", texto: null, operador: null, coincide_con: null, ocupante, objetivo, volumen: null });
        continue;
      }
      const deMaquina = ocupante !== null; // ocupado y no suyo: de máquina o sin notación
      const accion: AccionDeNivel =
        nivelBloqueado || ocupante?.peldano_locked
          ? "bloqueado"
          : !deMaquina
            ? "escribir"
            : opciones.sobreMaquina === "sustituir"
              ? "sustituir"
              : "ocupado_maquina";
      plan.set(j, {
        nivel: j,
        accion,
        texto: paso.texto,
        operador: paso.operador,
        coincide_con: paso.coincide_con,
        ocupante,
        objetivo,
        volumen: paso.volumen,
      });
      previo = { texto: paso.texto, volumen: paso.volumen };
    }
  }
  return [...plan.values()].sort((a, b) => a.nivel - b.nivel);
}
