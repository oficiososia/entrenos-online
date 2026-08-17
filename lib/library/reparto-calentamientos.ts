/**
 * EL REPARTO — a qué bloque le toca cada pieza del catálogo.
 *
 * ── EL PROBLEMA, MEDIDO EN BD (2026-08-17) ──────────────────────────────────
 * El catálogo es rico y está desconectado: 52 piezas de calentamiento de
 * natación con 52 formas distintas, y **5 punteros para 432 bloques**. Bici usa
 * UNA pieza para 114 bloques, carrera UNA para 226, y 70 bloques de natación no
 * tienen ninguna. En vueltas a la calma, 13 piezas y 3 en uso.
 *
 * ── ESTE MÓDULO NO ESCRIBE NADA ─────────────────────────────────────────────
 * Es una función pura: entran bloques y piezas, sale una propuesta. La única
 * escritura de todo el camino vive detrás del botón del entrenador
 * (`aplicarReparto` → `updateBlockWarmupCooldown`).
 *
 * ── POR QUÉ NO ELIGE «LA MEJOR» ─────────────────────────────────────────────
 * `warmup-picker.ts` lo dice con sus datos delante: el foco técnico —lo que de
 * verdad distingue una preparación de otra— **no ordena** (r con el tamaño
 * −0,109, p=0,341). Una máquina que eligiera la mejor estaría inventando un
 * criterio que él no tiene.
 *
 * Y hay una razón aritmética además de la doctrinal: desde que la banda de
 * natación es ABSOLUTA (1.300-2.100, objetivo 1.600 — su decisión del
 * 2026-08-16), el objetivo es EL MISMO para los 162 bloques de natación. Elegir
 * por cercanía al objetivo devolvería la misma pieza en los 162: exactamente la
 * enfermedad que se quiere curar, con otra pieza.
 *
 * Así que el reparto hace lo único honesto que queda:
 *   1. El valorador decide QUIÉNES ENCAJAN (tamaño y zona) — no se toca.
 *   2. Entre las que encajan, se ROTA, para que ninguna cargue con todo.
 *
 * Medido sobre las filas reales: la rotación reparte 43 piezas distintas entre
 * los 162 bloques de natación, donde antes había 4.
 *
 * ── LA BANDA POR ZONA DE BICI Y CARRERA, POR FIN EJECUTADA ──────────────────
 * `bandaPorZonaBiciCarrera` (su decisión del 2026-08-16: fuera del agua manda la
 * INTENSIDAD, no el tamaño del principal) la aplicaba `warmup-proposal-for-block.ts`
 * y NO la aplicaba `valorarPiezas`, que se quedaba con el ratio de respaldo. Dos
 * versiones de la misma regla con números distintos divergen en silencio: aquí
 * se le pasa al valorador la banda por zona metida en `bandaAbsoluta`, que es el
 * campo que ya manda sobre el ratio. Ni un motor nuevo ni una regla duplicada.
 *
 * ── LA VUELTA A LA CALMA NO TIENE TAMAÑO MEDIDO ─────────────────────────────
 * Y no se le inventa uno. La ficha del bloque ya lo dejó escrito: los ratios
 * están calibrados contra piezas de CALENTAMIENTO, y reutilizarlos «le pondría
 * en boca del coach un número que él no ha fijado». Juzgar una vuelta a la calma
 * de 400 m contra la banda de 1.300-2.100 marca 142 de 162 bloques como «se
 * queda corta» — ruido puro. Así que en `cooldown` el eje de tamaño se APAGA y
 * queda el de disciplina; y se dice en pantalla, no se calla.
 */

import {
  valorarPiezas,
  type AvisoEncaje,
  type PiezaCandidata,
  type PiezaValorada,
} from "@/lib/library/warmup-picker";
import { ajustarCalentamiento } from "@/lib/library/warmup-cooldown-resolver";
import {
  bandaPorZonaBiciCarrera,
  scalingConfigForDiscipline,
  type WarmupMeasureUnit,
  type WarmupScalingConfig,
} from "@/lib/library/warmup-doctrine";

/** Las dos piezas que cuelgan de un bloque. */
export type TipoDePieza = "warmup" | "cooldown";

/** Disciplinas con doctrina de calentamiento medida. */
export type DisciplinaReparto = "natacion" | "ciclismo" | "carrera";

/** Un bloque al que le falta pieza (o le sobra la genérica). */
export interface BloqueDelReparto {
  blockId: number;
  nombre: string | null;
  disciplineCode: DisciplinaReparto;
  /** Zona del principal (`"Z4"`). */
  zona: string | null;
  /** Nivel del peldaño (N1..N10). */
  nivelN: number | null;
  /** Volumen (m) o duración (s) del principal, en la unidad de la disciplina. */
  mainAmount: number | null;
  /** Pieza que tiene puesta hoy. `null` = ninguna. */
  piezaActualId: string | null;
  /** `owner_user_id IS NULL` — bloque del catálogo compartido. */
  esCanonico: boolean;
}

/** Una serie de una pieza, con lo justo para poder ajustarla al peldaño. */
export interface SerieDelReparto {
  texto: string;
  /** Metros o segundos, según la disciplina de la pieza. */
  cantidad: number;
  swimRole: string | null;
}

/** Una pieza del catálogo, ya agregada desde sus series. */
export interface PiezaDelReparto {
  id: string;
  nombre: string;
  /** `null` = compartida, vale para todas las disciplinas. */
  disciplineCode: string | null;
  /** Metros si la pieza mide en metros; `null` si no consta. */
  totalMetros: number | null;
  /** Segundos si la pieza mide en segundos; `null` si no consta. */
  totalSegundos: number | null;
  nSeries: number;
  /** Ver `contarActivaciones` en `warmup-picker.ts`. */
  nActivaciones: number;
  /** Sus series, para poder decir CUÁNTO se sirve de verdad. Vacío = no se sabe. */
  series?: readonly SerieDelReparto[];
}

/** Por qué esta pieza y no otra. Se pinta tal cual: son frases, no códigos. */
export type MotivoDelReparto =
  /** Encaja y se rota con las demás que encajan, para que no repita siempre la misma. */
  | "reparte_entre_las_que_encajan"
  /** Solo hay una pieza que le pegue. */
  | "unica_que_encaja"
  /** Ninguna encaja del todo: se propone la que menos se aleja, con su aviso. */
  | "la_menos_mala";

/** Por qué este bloque se queda sin propuesta. */
export type SinPropuesta =
  /** No hay ninguna pieza de esta disciplina en el catálogo. */
  | "catalogo_vacio"
  /** Las hay, pero ninguna dice cuánto mide en la unidad de este bloque. */
  | "ninguna_con_tamano";

/** Una candidata, lista para pintar en el desplegable de la fila. */
export interface CandidataDelReparto {
  id: string;
  nombre: string;
  /** En la unidad del bloque. `null` = la pieza no declara tamaño. */
  cantidad: number | null;
  avisos: AvisoEncaje[];
}

/** Una fila del reparto: un bloque y la pieza que se le propone. */
export interface FilaDelReparto {
  blockId: number;
  nombre: string | null;
  disciplineCode: DisciplinaReparto;
  zona: string | null;
  nivelN: number | null;
  mainAmount: number | null;
  measure: WarmupMeasureUnit;
  esCanonico: boolean;
  /** Lo que tiene puesto hoy. */
  piezaActual: CandidataDelReparto | null;
  /** Lo que se le propone. `null` = no hay nada que proponerle. */
  propuesta: CandidataDelReparto | null;
  /**
   * Cuánto se SIRVE de verdad de la pieza propuesta en ESTE peldaño, después
   * del ajuste (`ajustarCalentamiento`). `null` = igual que la pieza, o no se
   * pudo calcular. Existe porque, si no, la pantalla enseña «2.800 m» junto a un
   * bloque que va a recibir bastante menos: un número correcto puesto donde se
   * lee como otra cosa. Solo en calentamiento — la vuelta a la calma no se
   * escala (no hay banda calibrada).
   */
  sirve: number | null;
  motivo: MotivoDelReparto | null;
  sinPropuesta: SinPropuesta | null;
  /** TODAS las candidatas de su disciplina, ordenadas por encaje. Alimenta el desplegable. */
  candidatas: CandidataDelReparto[];
  /** Cuántas encajan sin ningún pero. Es el número que hace creíble la rotación. */
  nEncajanLimpias: number;
}

export interface EntradaDelReparto {
  kind: TipoDePieza;
  bloques: readonly BloqueDelReparto[];
  piezas: readonly PiezaDelReparto[];
}

/**
 * Config que se le pasa al valorador para un bloque concreto.
 *
 * NO reimplementa ninguna banda: coge la que ya existe y la mete en el campo
 * `bandaAbsoluta`, que es el que `bandaDeCalentamiento` ya trata como
 * prioritario sobre el ratio.
 */
export function configDelBloque(
  disciplineCode: DisciplinaReparto,
  zona: string | null,
  kind: TipoDePieza,
): WarmupScalingConfig {
  const { config } = scalingConfigForDiscipline(disciplineCode);
  if (kind === "cooldown") {
    // Sin banda calibrada, el eje de tamaño se APAGA (ver cabecera). Un rango
    // de 0 a infinito no avisa de nada, que es justo lo correcto aquí: no se
    // sabe, así que no se opina.
    return { ...config, bandaAbsoluta: { min: 0, objetivo: 0, max: Number.MAX_SAFE_INTEGER } };
  }
  if (disciplineCode === "natacion") return config;
  const z = bandaPorZonaBiciCarrera(zona);
  if (!z) return config;
  return { ...config, bandaAbsoluta: { min: z.min, objetivo: z.objetivo, max: z.max } };
}

/**
 * Qué zona se le pasa al valorador — y por qué en la vuelta a la calma es
 * NINGUNA.
 *
 * La regla de zona («Z1 no lleva activación; de Z2 para arriba sí») habla del
 * salto que hay que preparar ANTES del principal. Una vuelta a la calma viene
 * DESPUÉS: no hay nada que preparar, así que el eje de activación no le aplica.
 * Aplicárselo marcaba cada vuelta a la calma de un bloque Z2+ con «esta pieza no
 * trae serie de activación» — un aviso correcto para un calentamiento y sin
 * sentido para lo que viene detrás del esfuerzo.
 *
 * Se pasa `null` y no `"Z1"` a propósito: `pideActivacion(null)` significa «no
 * se sabe, no se juzga», mientras que `"Z1"` significaría «se sabe que NO la
 * lleva» y le quitaría series a la pieza en el ajuste.
 */
export function zonaQueJuzga(kind: TipoDePieza, zona: string | null): string | null {
  return kind === "cooldown" ? null : zona;
}

/** Tamaño de una pieza en la unidad del bloque que la va a recibir. */
function tamanoEnLaUnidad(
  pieza: PiezaDelReparto,
  measure: WarmupMeasureUnit,
): number | null {
  const v = measure === "meters" ? pieza.totalMetros : pieza.totalSegundos;
  return v != null && v > 0 ? v : null;
}

function aCandidata(v: PiezaValorada, cantidad: number | null): CandidataDelReparto {
  return { id: v.pieza.id, nombre: v.pieza.name, cantidad, avisos: v.avisos };
}

/**
 * Propone qué pieza le toca a cada bloque. PURA — no escribe nada.
 *
 * El orden de las filas de salida es el de entrada, para que la pantalla pueda
 * ordenarlas como quiera sin que la propuesta cambie debajo.
 *
 * DETERMINISTA: la rotación se hace por «grupo de bloques que comparten el mismo
 * conjunto de candidatas», y dentro del grupo por el orden de entrada. La misma
 * entrada da siempre la misma propuesta — si no, el entrenador vería una
 * propuesta distinta cada vez que refresca y no podría confiar en ninguna.
 */
export function proponerReparto(entrada: EntradaDelReparto): FilaDelReparto[] {
  const { kind, bloques, piezas } = entrada;

  // Fase 1 — valorar cada bloque y quedarse con su pool.
  interface Preparado {
    bloque: BloqueDelReparto;
    measure: WarmupMeasureUnit;
    candidatas: CandidataDelReparto[];
    limpias: CandidataDelReparto[];
    conAviso: CandidataDelReparto[];
    hayDeSuDisciplina: boolean;
  }

  const preparados: Preparado[] = bloques.map((bloque) => {
    const { measure } = scalingConfigForDiscipline(bloque.disciplineCode);
    const config = configDelBloque(bloque.disciplineCode, bloque.zona, kind);

    const candidatasCrudas: PiezaCandidata[] = piezas.map((p) => ({
      id: p.id,
      name: p.nombre,
      disciplineCode: p.disciplineCode,
      totalAmount: tamanoEnLaUnidad(p, measure),
      nSeries: p.nSeries,
      nActivaciones: p.nActivaciones,
    }));

    const valoradas = valorarPiezas(
      candidatasCrudas,
      {
        disciplineCode: bloque.disciplineCode,
        mainAmount: bloque.mainAmount,
        mainZone: zonaQueJuzga(kind, bloque.zona),
      },
      config,
    );

    const deSuDisciplina = valoradas.filter((v) => v.excluida == null);
    const candidatas = deSuDisciplina.map((v) => aCandidata(v, v.pieza.totalAmount));

    // Una pieza sin tamaño EN ESTA UNIDAD no se propone. No es un capricho: la
    // vuelta a la calma compartida de bici/carrera vive con `discipline_id`
    // NULL y sus 600 SEGUNDOS en la columna de segundos — servida a un bloque de
    // natación, ese 600 se leería como 600 metros. Seguir estando en el
    // desplegable sí (elegirla es suya); proponerla, no.
    const conTamano = candidatas.filter((c) => c.cantidad != null);

    return {
      bloque,
      measure,
      candidatas,
      limpias: conTamano.filter((c) => c.avisos.length === 0),
      conAviso: conTamano.filter((c) => c.avisos.length > 0),
      hayDeSuDisciplina: deSuDisciplina.length > 0,
    };
  });

  // Fase 2 — rotar dentro de cada grupo que comparte el mismo pool.
  const cursor = new Map<string, number>();

  return preparados.map((p) => {
    const base = {
      blockId: p.bloque.blockId,
      nombre: p.bloque.nombre,
      disciplineCode: p.bloque.disciplineCode,
      zona: p.bloque.zona,
      nivelN: p.bloque.nivelN,
      mainAmount: p.bloque.mainAmount,
      measure: p.measure,
      esCanonico: p.bloque.esCanonico,
      piezaActual:
        p.bloque.piezaActualId != null
          ? (p.candidatas.find((c) => c.id === p.bloque.piezaActualId) ?? {
              id: p.bloque.piezaActualId,
              nombre: "",
              cantidad: null,
              avisos: [] as AvisoEncaje[],
            })
          : null,
      candidatas: p.candidatas,
      nEncajanLimpias: p.limpias.length,
    };

    const pool = p.limpias.length > 0 ? p.limpias : p.conAviso;
    if (pool.length === 0) {
      return {
        ...base,
        propuesta: null,
        sirve: null,
        motivo: null,
        sinPropuesta: p.hayDeSuDisciplina
          ? ("ninguna_con_tamano" as const)
          : ("catalogo_vacio" as const),
      };
    }

    const firma = `${p.bloque.disciplineCode}|${pool.map((c) => c.id).join(",")}`;
    const i = cursor.get(firma) ?? 0;
    cursor.set(firma, i + 1);
    const elegida = pool[i % pool.length]!;

    const motivo: MotivoDelReparto =
      p.limpias.length === 0
        ? "la_menos_mala"
        : pool.length === 1
          ? "unica_que_encaja"
          : "reparte_entre_las_que_encajan";

    return {
      ...base,
      propuesta: elegida,
      sirve: cuantoSeSirve(kind, p.bloque, p.measure, piezas, elegida.id),
      motivo,
      sinPropuesta: null,
    };
  });
}

/**
 * Cuánto de la pieza llega de verdad a este peldaño.
 *
 * NO reimplementa el ajuste: llama al de siempre (`ajustarCalentamiento`), el
 * mismo que usan la ficha del bloque y el copiado a TrainingPeaks. Si devolviera
 * otro número, la pantalla del reparto y la del bloque se contradirían.
 *
 * `null` cuando no cambia nada (no hay nota que dar) o cuando no se puede
 * calcular — sin las series de la pieza no se inventa una cifra.
 */
function cuantoSeSirve(
  kind: TipoDePieza,
  bloque: BloqueDelReparto,
  measure: WarmupMeasureUnit,
  piezas: readonly PiezaDelReparto[],
  piezaId: string,
): number | null {
  // La vuelta a la calma NO se escala: no hay banda calibrada para ella y
  // reutilizar la del calentamiento sería ponerle en la boca un número que no
  // ha fijado. Mismo criterio que la ficha del bloque.
  if (kind !== "warmup") return null;
  const pieza = piezas.find((p) => p.id === piezaId);
  const series = pieza?.series;
  if (!series || series.length === 0) return null;
  if (series.some((s) => !(s.cantidad > 0))) return null;

  const r = ajustarCalentamiento({
    segments: series.map((s) => ({
      text: s.texto,
      amount: s.cantidad,
      swimRole: s.swimRole,
    })),
    mainAmount: bloque.mainAmount,
    mainZone: bloque.zona,
    measure,
    // La MISMA banda con la que se ha juzgado el encaje: si aquí se colara otra,
    // la pieza podría encajar contra un rango y servirse contra otro.
    config: configDelBloque(bloque.disciplineCode, bloque.zona, kind),
    discipline: bloque.disciplineCode,
  });
  return r.totalServido !== r.totalOriginal ? r.totalServido : null;
}

/**
 * Cuántos bloques cambiarían de verdad si se aceptara la propuesta entera.
 *
 * Se cuenta APARTE de las filas porque es EL número que hay que decirle antes de
 * escribir, y decir «412 filas» cuando 30 de ellas ya tienen esa misma pieza
 * puesta sería inflar la cifra que él usa para decidir.
 */
export function resumenDelReparto(filas: readonly FilaDelReparto[]): {
  conPropuesta: number;
  cambian: number;
  yaLaTienen: number;
  sinPropuesta: number;
  canonicos: number;
  conAviso: number;
  piezasDistintas: number;
} {
  let cambian = 0;
  let yaLaTienen = 0;
  let sinPropuesta = 0;
  let canonicos = 0;
  let conAviso = 0;
  const piezas = new Set<string>();

  for (const f of filas) {
    if (!f.propuesta) {
      sinPropuesta += 1;
      continue;
    }
    piezas.add(f.propuesta.id);
    if (f.propuesta.avisos.length > 0) conAviso += 1;
    if (f.piezaActual?.id === f.propuesta.id) {
      yaLaTienen += 1;
      continue;
    }
    cambian += 1;
    if (f.esCanonico) canonicos += 1;
  }

  return {
    conPropuesta: filas.length - sinPropuesta,
    cambian,
    yaLaTienen,
    sinPropuesta,
    canonicos,
    conAviso,
    piezasDistintas: piezas.size,
  };
}
