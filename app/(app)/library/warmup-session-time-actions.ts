"use server";

/**
 * EN CUÁNTO SE LE QUEDA LA SESIÓN SI PONE ESTA PIEZA CON ESE PELDAÑO.
 *
 * **SOLO LEE.** Ni un `insert`, ni un `update`, ni un `delete`: esta pantalla
 * responde una pregunta, no cuelga la pieza en ningún sitio. Colgarla es otro
 * botón y tiene su propio camino (`aplicarReparto`, `reparto-actions.ts`).
 *
 * ── QUÉ COMPONE ─────────────────────────────────────────────────────────────
 * Las TRES partes de la sesión, cada una de su sitio:
 *   · LA PIEZA que está mirando ocupa SU sitio y no otro: si es un
 *     calentamiento va delante, y si es una vuelta a la calma va detrás. La
 *     otra pieza la pone el bloque (`default_warmup_session_id` /
 *     `default_cooldown_session_id`). El panel enseña el botón «Cómo queda» en
 *     los dos estantes, así que tratar siempre la pieza como calentamiento
 *     habría medido la sesión al revés en la mitad de los casos.
 *   · principal     → los peldaños del bloque (`workouts` de ese `block_id`,
 *     con `variation_index`), y si el bloque no tiene ninguno, su propia
 *     `workout_blocks.structure`.
 *
 * ── POR QUÉ SE MIDEN TODOS LOS PELDAÑOS DEL BLOQUE, Y NO EL PRIMERO ─────────
 * Un bloque no es UN entreno: es una escalera. En el bloque 3 el peldaño 1 es
 * `22x400Z3 r=15"` y el 10 es `9000Z3`. Enseñar el tiempo del primero y
 * llamarlo «la sesión» es exactamente el defecto que ya costó caro en la
 * biblioteca — el «1 m» pintado encima de una escalera de 48 a 60 minutos.
 * Así que se miden TODOS y se enseñan todos: la pantalla no tiene que elegir
 * por él cuál es «el» entreno del bloque.
 *
 * ── LAS CUATRO REGLAS DURAS, Y DÓNDE VIVE CADA UNA ──────────────────────────
 *  1. **Nunca un dato parcial servido como el dato.** El total lo decide
 *     `tiempoDeLaSesion` (`lib/library/tiempo-de-la-sesion.ts`): basta con que
 *     una parte falte o no se pueda medir para que `totalSegundos` sea `null` y
 *     `porQueNoHayTotal` lo explique. Aquí no se suma nada por encima de eso.
 *     El PERFIL DE ZONAS tiene su propia versión de la regla: solo se compone
 *     cuando las tres partes están y son legibles (`porQueNoHayPerfil` si no).
 *  2. **Es el ritmo DEL NIVEL.** El umbral sale de `level_thresholds` por
 *     `(discipline_id, level_id)` del bloque, nunca de un atleta.
 *     `avisoDeProcedencia` viaja hasta la pantalla y se pinta literal.
 *  3. **Un error se ve como error.** Un fallo de consulta devuelve `ok:false`
 *     con su mensaje. Jamás se convierte en «este bloque no tiene vuelta a la
 *     calma», que es el P0 con 12 instancias catalogadas.
 *  4. **La pieza va TAL CUAL, sin el ajuste al tamaño del peldaño.** La
 *     pregunta es «si pongo ESTA pieza con ese peldaño, cómo queda», y lo que
 *     se mide es la pieza que él está mirando. El escalado
 *     (`resolveScaledWarmupSegments`) es otra pregunta —cuánto se serviría de
 *     verdad— y ya tiene su sitio en el reparto y en la ficha del bloque.
 *
 * ── LO QUE ESTA PANTALLA DESTAPA (medido en BD el 2026-08-20) ───────────────
 * De los 502 bloques del catálogo, carrera (226) y bici (114) tienen las DOS
 * piezas puestas en el 100%: ahí sale un total de verdad. **Natación tiene 162
 * bloques, 92 con calentamiento, 20 con vuelta a la calma y CERO con las dos**,
 * así que hoy ninguna sesión de piscina puede dar total y lo que se ve es el
 * hueco. No es un fallo de esta pantalla: es lo que hay, dicho por primera vez.
 *
 * ── QUÉ REUTILIZA (nada de esto se reimplementa aquí) ───────────────────────
 *  · `tiempoDeLaSesion` / `ritmoDelNivelDesdeUmbral` — el tiempo y el ritmo.
 *  · `parseWorkoutDescription` — el texto de sus series → estructura.
 *  · `sessionZoneSplit` — el reparto por zona de cada parte.
 *  · `pieceToTrainingPeaks` / `workoutToTrainingPeaks` /
 *    `composeTrainingPeaksSession` — el formato TP de la casa.
 *  · `fetchLevelThresholds` (`lib/athletes/queries.ts`) y `getZoneDefinitions`
 *    (`lib/export/zone-defs-query.ts`) — umbral y bandas.
 * La forma de leer las piezas (embed `workouts(structure, description)` sobre
 * `session_segments`, ordenado por `position`) es la MISMA que usan la ficha
 * del bloque y `componerSesionParaCopiar`, para que la misma pieza no diga dos
 * cosas distintas según desde dónde se mire.
 */

import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchLevelThresholds } from "@/lib/athletes/queries";
import { getZoneDefinitions } from "@/lib/export/zone-defs-query";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure, type Step } from "@/lib/workouts/structure";
import {
  sessionZoneSplit,
  type ZoneSplitUnit,
} from "@/lib/workouts/session-zone-split";
import {
  composeTrainingPeaksSession,
  pieceToTrainingPeaks,
  workoutToTrainingPeaks,
  type DisciplineCode,
  type PieceSegment,
  type TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import {
  ritmoDelNivelDesdeUmbral,
  tiempoDeLaSesion,
  type BandaDeZona,
  type ClaveDeParte,
  type ParteDeLaSesion,
  type TiempoDeLaSesion,
} from "@/lib/library/tiempo-de-la-sesion";

/* ========================================================================== */
/* Lo que devuelve                                                            */
/* ========================================================================== */

/**
 * El reparto por zona de la sesión ENTERA, aplanado a arrays.
 *
 * `sessionZoneSplit` devuelve un `Map`, y un `Map` cruzando la frontera de una
 * server action es una apuesta sobre la serialización; aquí se devuelven pares
 * y la pantalla rearma el `Map` para dárselo a `<ZoneSplitBar split={…} />`.
 */
export interface PerfilDeZonas {
  /** `[["Z1", 600], ["Z3", 1200]]`, en la unidad de `unidad`. */
  porZona: Array<[string, number]>;
  /** Dosis con magnitud y sin zona declarada. No se descarta: se pinta gris. */
  sinZona: number;
  total: number;
  unidad: ZoneSplitUnit;
}

/** Un peldaño del bloque, con SU sesión completa medida. */
export interface PeldanoMedido {
  /** `workouts.id`, o `null` cuando se midió la `structure` del propio bloque. */
  workoutId: number | null;
  variationIndex: number | null;
  /** Su texto crudo, el que él escribió. Se pinta sin retocar. */
  textoSuyo: string | null;
  /** `workouts.structure` cruda: la necesita el botón de copiar. */
  structure: unknown;
  /** El tiempo de la sesión completa con esta pieza delante. */
  tiempo: TiempoDeLaSesion;
  /** `null` = no se puede componer sin mentir; el porqué va abajo. */
  perfil: PerfilDeZonas | null;
  porQueNoHayPerfil: string | null;
  /** Calentamiento + principal + vuelta, en formato TrainingPeaks. */
  tp: TrainingPeaksDual;
}

export interface ComoQuedaLaSesionData {
  disciplina: DisciplineCode;
  bloque: {
    blockId: number;
    nombre: string | null;
    zona: string | null;
    nivelN: number | null;
  };
  /** Para el botón de copiar, que compone la sesión por su cuenta. */
  calentamientoTp: TrainingPeaksDual | null;
  vueltaTp: TrainingPeaksDual | null;
  /**
   * Partes que NO están puestas. NO son un cero: son un hueco, y mientras haya
   * uno no hay total de la sesión.
   */
  faltaElCalentamiento: boolean;
  faltaLaVuelta: boolean;
  /** Todos los peldaños del bloque, en orden. Nunca uno solo haciéndose pasar por el bloque. */
  peldanos: PeldanoMedido[];
  /**
   * Lo que no se pudo leer o no se pudo entender, con nombre. Se pinta entero,
   * incluido lo feo: es lo que explica por qué falta un total.
   */
  avisos: string[];
}

export type ComoQuedaLaSesionResult =
  | { ok: true; data: ComoQuedaLaSesionData }
  | { ok: false; error: string };

/* ========================================================================== */
/* Piezas internas                                                            */
/* ========================================================================== */

/** PostgREST devuelve las relaciones embebidas como objeto o como array. */
type Embed<T> = T | T[] | null | undefined;

function pick<T>(e: Embed<T>): T | null {
  if (e === null || e === undefined) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

function esDisciplina(code: string | null | undefined): code is DisciplineCode {
  return code === "natacion" || code === "ciclismo" || code === "carrera";
}

/**
 * El marcador de ESTRUCTURA ILEGIBLE.
 *
 * No es `null` a propósito: `null` significa «esa parte no está puesta», y una
 * pieza que SÍ está puesta pero cuyo texto no se puede leer es otra cosa. Pasar
 * esto hace que `tiempoDeLaEstructura` responda `estructura_ilegible`, que es
 * exactamente lo que ha pasado, y la frase que se pinta lo dice.
 */
const ESTRUCTURA_ILEGIBLE: unknown = { ilegible: true };

/** Cómo se nombra cada parte dentro de una frase. Nunca la clave interna. */
const NOMBRE_DE_PARTE: Readonly<Record<ClaveDeParte, string>> = {
  calentamiento: "el calentamiento",
  principal: "el bloque principal",
  vuelta: "la vuelta a la calma",
};

/** `["a", "b", "c"]` → `"a, b y c"`. */
function enumerar(trozos: readonly string[]): string {
  if (trozos.length === 0) return "";
  if (trozos.length === 1) return trozos[0]!;
  return `${trozos.slice(0, -1).join(", ")} y ${trozos[trozos.length - 1]}`;
}

/** El `select` de las series de una pieza. Mismo shape que la ficha del bloque. */
const SELECT_SERIES =
  "position, custom_description, workouts(structure, description)";

interface FilaDeSerie {
  position: number;
  custom_description: string | null;
  workouts: Embed<{ structure: unknown; description: string | null }>;
}

/**
 * Una serie que el lector no puede medir, con SU motivo.
 *
 * Los dos motivos no son el mismo problema y por eso no se dicen igual:
 *  · `unparsed` — no se reconoce ni un paso: su dosis no entra en ningún sitio.
 *  · `partial`  — el parser la lee a medias. Su propio comentario lo dice sin
 *    rodeos: «`partial` no significa "el parser no se enteró", significa "hay
 *    algo aquí que no puedo medir"». Así que tampoco cuenta para el total, y el
 *    aviso repite el motivo EXACTO que dio el parser en vez de inventar otro.
 */
interface SerieIlegible {
  texto: string;
  porQue: string;
  aMedias: boolean;
}

interface PiezaLeida {
  /** `null` = la pieza no está puesta. `ESTRUCTURA_ILEGIBLE` = está y no se lee. */
  structure: unknown | null;
  /** Los segmentos tal cual, para el formato TrainingPeaks (su notación intacta). */
  segmentos: PieceSegment[];
  /** Series que no se pudieron medir. Se dicen, no se tragan. */
  ilegibles: SerieIlegible[];
}

/**
 * Las series de una pieza → UNA estructura, concatenando sus pasos en orden.
 *
 * Una serie que referencia un `workout` aporta su `structure` guardada; una
 * serie suelta se lee con el parser. **Si UNA sola serie no se puede leer, la
 * pieza entera cuenta como ilegible**: sumar el tiempo de las que sí se leen y
 * llamarlo «el calentamiento» sería servir un trozo como si fuera la pieza.
 */
function leerLaPieza(
  filas: readonly FilaDeSerie[],
  disciplina: DisciplineCode,
): PiezaLeida {
  const ordenadas = filas.slice().sort((a, b) => a.position - b.position);
  if (ordenadas.length === 0) {
    return { structure: null, segmentos: [], ilegibles: [] };
  }

  const pasos: Step[] = [];
  const segmentos: PieceSegment[] = [];
  const ilegibles: SerieIlegible[] = [];
  let largoDePiscina: number | undefined;

  for (const fila of ordenadas) {
    const w = pick(fila.workouts);
    const texto = (w?.description ?? fila.custom_description ?? "").trim();
    segmentos.push({ structure: w?.structure, text: texto || null });

    if (isValidStructure(w?.structure)) {
      pasos.push(...w.structure.steps);
      largoDePiscina ??= w.structure.pool_length_m;
      continue;
    }

    if (!texto) {
      ilegibles.push({
        texto: "una serie sin texto guardado",
        porQue: "no hay nada escrito que leer",
        aMedias: false,
      });
      continue;
    }

    const leido = parseWorkoutDescription(texto, disciplina);
    // Solo `parsed` cuenta. Ver `SerieIlegible` para por qué `partial` tampoco.
    if (leido.ok && leido.status === "parsed" && leido.structure) {
      pasos.push(...leido.structure.steps);
      largoDePiscina ??= leido.structure.pool_length_m;
      continue;
    }
    ilegibles.push({
      texto,
      porQue:
        leido.status === "partial"
          ? (leido.warnings[0] ??
            "el lector solo entiende una parte de lo que pone")
          : "no se reconoce ni un paso, así que su dosis no entra en ningún total",
      aMedias: leido.status === "partial",
    });
  }

  if (ilegibles.length > 0) {
    return { structure: ESTRUCTURA_ILEGIBLE, segmentos, ilegibles };
  }

  return {
    structure: {
      version: 1 as const,
      steps: pasos,
      ...(largoDePiscina != null ? { pool_length_m: largoDePiscina } : {}),
    },
    segmentos,
    ilegibles,
  };
}

/**
 * El reparto por zona de la sesión ENTERA, o el motivo de que no se pinte.
 *
 * Dos motivos, y los dos son la misma regla:
 *  · Falta una parte, o una no se puede leer → la barra pintaría dos tercios de
 *    la sesión con el rótulo de la sesión.
 *  · Las partes no van en la MISMA unidad — `sessionZoneSplit` elige metros o
 *    segundos, y si el calentamiento va en metros y el principal en tiempo, una
 *    sola barra estaría enseñando solo una de las dos mitades.
 */
function perfilDeLaSesion(partes: readonly ParteDeLaSesion[]): {
  perfil: PerfilDeZonas | null;
  porQue: string | null;
} {
  const validas: Array<{ clave: ClaveDeParte; structure: unknown }> = [];
  const sinLeer: ClaveDeParte[] = [];
  for (const parte of partes) {
    if (parte.structure == null || !isValidStructure(parte.structure)) {
      sinLeer.push(parte.clave);
      continue;
    }
    validas.push({ clave: parte.clave, structure: parte.structure });
  }

  if (sinLeer.length > 0) {
    return {
      perfil: null,
      porQue: `El perfil es de la sesión entera, y ${enumerar(
        sinLeer.map((c) => NOMBRE_DE_PARTE[c]),
      )} no ${sinLeer.length > 1 ? "cuentan" : "cuenta"}: pintar la barra con lo que queda diría que ése es el perfil de la sesión.`,
    };
  }

  const porUnidad = new Map<ZoneSplitUnit, ClaveDeParte[]>();
  for (const v of validas) {
    const split = sessionZoneSplit(v.structure as never);
    if (split.total <= 0) continue;
    const lista = porUnidad.get(split.unit) ?? [];
    lista.push(v.clave);
    porUnidad.set(split.unit, lista);
  }

  if (porUnidad.size === 0) {
    return {
      perfil: null,
      porQue:
        "Ninguna parte declara dosis (ni metros ni tiempo), así que no hay reparto por zonas que enseñar.",
    };
  }

  // Metros y tiempo en la misma sesión: `sessionZoneSplit` elige UNA unidad, y
  // la barra estaría pintando solo una de las dos mitades con el rótulo de la
  // sesión entera. Se dice CUÁL va en cada unidad — así el aviso no es una
  // negativa, es el diagnóstico.
  if (porUnidad.size > 1) {
    const trozos = [...porUnidad.entries()].map(
      ([unidad, claves]) =>
        `${enumerar(claves.map((c) => NOMBRE_DE_PARTE[c]))} ${
          claves.length > 1 ? "van" : "va"
        } ${unidad === "distance_m" ? "en metros" : "en tiempo"}`,
    );
    return {
      perfil: null,
      porQue: `Esta sesión mezcla unidades: ${trozos.join(", y ")}. Una sola barra pintaría solo una de las dos, así que no se pinta.`,
    };
  }

  const unidad = [...porUnidad.keys()][0]!;
  const porZona = new Map<string, number>();
  let sinZona = 0;
  let total = 0;
  for (const v of validas) {
    const split = sessionZoneSplit(v.structure as never, unidad);
    for (const [zona, dosis] of split.byZone) {
      porZona.set(zona, (porZona.get(zona) ?? 0) + dosis);
    }
    sinZona += split.unknown;
    total += split.total;
  }

  return {
    perfil: { porZona: [...porZona.entries()], sinZona, total, unidad },
    porQue: null,
  };
}

/* ========================================================================== */
/* La action                                                                  */
/* ========================================================================== */

const entradaSchema = z.object({
  /** La pieza que está mirando. */
  sessionId: z.string().uuid(),
  /** El peldaño con el que va. De él salen el principal y la OTRA pieza. */
  blockId: z.number().int().positive(),
  /** Dónde va la pieza: delante (calentamiento) o detrás (vuelta a la calma). */
  tipo: z.enum(["warmup", "cooldown"]),
});

export type ComoQuedaLaSesionInput = z.input<typeof entradaSchema>;

/**
 * Cómo queda la sesión completa con esta pieza delante de ese peldaño.
 *
 * Devuelve TODOS los peldaños del bloque medidos, el perfil de zonas de cada
 * uno y el texto en formato TrainingPeaks. No escribe absolutamente nada.
 */
export async function comoQuedaLaSesion(
  entrada: ComoQuedaLaSesionInput,
): Promise<ComoQuedaLaSesionResult> {
  const parsed = entradaSchema.safeParse(entrada);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos no válidos.",
    };
  }
  const { sessionId, blockId, tipo } = parsed.data;

  try {
    await requireUser();
  } catch {
    return {
      ok: false,
      error: "Sesión caducada: vuelve a entrar para ver cómo queda la sesión.",
    };
  }

  const supabase = await createClient();
  const avisos: string[] = [];

  /* ── 1. El bloque: disciplina, zona, nivel y su vuelta a la calma ───────── */
  const bloqueRes = await supabase
    .from("workout_blocks")
    .select(
      "id, name, notes, structure, discipline_id, level_id, default_warmup_session_id, default_cooldown_session_id, disciplines(code), zones(code), athlete_levels(n)",
    )
    .eq("id", blockId)
    .maybeSingle();

  if (bloqueRes.error) {
    console.error("[comoQuedaLaSesion] bloque:", bloqueRes.error);
    return {
      ok: false,
      error: `No se ha podido leer el peldaño: ${bloqueRes.error.message}`,
    };
  }
  if (!bloqueRes.data) {
    return { ok: false, error: `El bloque ${blockId} ya no existe.` };
  }

  const b = bloqueRes.data as unknown as {
    id: number;
    name: string | null;
    notes: string | null;
    structure: unknown;
    discipline_id: number | null;
    level_id: number | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    disciplines: Embed<{ code: string }>;
    zones: Embed<{ code: string }>;
    athlete_levels: Embed<{ n: number }>;
  };

  const disciplina = pick(b.disciplines)?.code ?? null;
  if (!esDisciplina(disciplina)) {
    return {
      ok: false,
      error:
        "Ese peldaño no es de natación, bici ni carrera, y el tiempo de la sesión solo se sabe calcular para esas tres.",
    };
  }
  const zona = pick(b.zones)?.code ?? null;
  const nivelN = pick(b.athlete_levels)?.n ?? null;

  /* ── 2. Los peldaños del bloque, y las dos piezas ───────────────────────── */
  // La pieza ocupa SU sitio; la otra la pone el bloque. Si el bloque apunta a
  // la misma pieza que se está mirando, se lee una sola vez (es el caso normal
  // cuando la pieza ya está colgada de ese peldaño).
  const idDelCalentamiento =
    tipo === "warmup" ? sessionId : b.default_warmup_session_id;
  const idDeLaVuelta =
    tipo === "cooldown" ? sessionId : b.default_cooldown_session_id;

  const series = (id: string | null) =>
    id
      ? supabase
          .from("session_segments")
          .select(SELECT_SERIES)
          .eq("session_id", id)
          .order("position", { ascending: true })
      : Promise.resolve({ data: null, error: null });

  const [rungsRes, calRes, vueltaRes] = await Promise.all([
    supabase
      .from("workouts")
      .select("id, variation_index, description, structure")
      .eq("block_id", blockId)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true }),
    series(idDelCalentamiento),
    series(idDeLaVuelta),
  ]);

  // Un fallo de consulta NUNCA se sirve como «no hay datos» — si la vuelta a la
  // calma no se pudo leer, decir «este bloque no tiene vuelta» sería mentir.
  for (const [err, que] of [
    [rungsRes.error, "los peldaños del bloque"],
    [calRes.error, "el calentamiento de la sesión"],
    [vueltaRes.error, "la vuelta a la calma de la sesión"],
  ] as const) {
    if (err) {
      console.error("[comoQuedaLaSesion]", que, err);
      return { ok: false, error: `No se ha podido leer ${que}: ${err.message}` };
    }
  }

  const vacia: PiezaLeida = { structure: null, segmentos: [], ilegibles: [] };
  const calentamiento = idDelCalentamiento
    ? leerLaPieza((calRes.data ?? []) as unknown as FilaDeSerie[], disciplina)
    : vacia;
  const vuelta = idDeLaVuelta
    ? leerLaPieza((vueltaRes.data ?? []) as unknown as FilaDeSerie[], disciplina)
    : vacia;

  // La pieza que él está mirando SIN series no es un hueco de la sesión: es que
  // no hay nada que poner, y el diálogo no tiene pregunta que responder.
  const laPieza = tipo === "warmup" ? calentamiento : vuelta;
  if (laPieza.structure == null) {
    return {
      ok: false,
      error:
        "Esta pieza no tiene series guardadas, así que no hay nada que poner en la sesión.",
    };
  }

  const faltaElCalentamiento = calentamiento.structure == null;
  const faltaLaVuelta = vuelta.structure == null;
  if (idDelCalentamiento && faltaElCalentamiento) {
    avisos.push(
      "El bloque tiene un calentamiento asignado, pero esa pieza no tiene ni una serie guardada.",
    );
  }
  if (idDeLaVuelta && faltaLaVuelta) {
    avisos.push(
      "El bloque tiene una vuelta a la calma asignada, pero esa pieza no tiene ni una serie guardada.",
    );
  }
  const frase = (parte: string, s: SerieIlegible) =>
    s.aMedias
      ? `En ${parte}, «${s.texto}» solo se lee a medias, así que no cuenta para el total: ${s.porQue}`
      : `En ${parte} no se puede medir «${s.texto}»: ${s.porQue}.`;
  for (const s of calentamiento.ilegibles) {
    avisos.push(frase("el calentamiento", s));
  }
  for (const s of vuelta.ilegibles) {
    avisos.push(frase("la vuelta a la calma", s));
  }

  /* ── 3. El ritmo DEL NIVEL (regla 2) ────────────────────────────────────── */
  let umbralSegundos: number | null = null;
  try {
    const umbrales = await fetchLevelThresholds();
    const fila = umbrales.find(
      (u) => u.discipline_id === b.discipline_id && u.level_id === b.level_id,
    );
    umbralSegundos = fila?.z4_pace_seconds ?? null;
    if (fila == null) {
      avisos.push(
        `No consta el umbral${nivelN != null ? ` del nivel N${nivelN}` : ""} en esta disciplina, así que los metros no se pasan a tiempo.`,
      );
    }
  } catch (err) {
    // Un error de lectura es un ERROR, no «no consta el umbral».
    avisos.push(
      `No se ha podido leer el umbral del nivel: ${
        err instanceof Error ? err.message : "error desconocido"
      }. Sin él no se estima ningún ritmo.`,
    );
  }

  const definiciones = await getZoneDefinitions();
  const bandas: BandaDeZona[] = [
    ...(definiciones.get(disciplina)?.values() ?? []),
  ].map((d) => ({
    zone_code: d.zoneCode,
    pct_low: d.pctLow,
    pct_high: d.pctHigh,
  }));
  if (bandas.length === 0 && disciplina !== "ciclismo") {
    avisos.push(
      "No hay bandas de zona para esta disciplina, así que no se puede pasar de metros a tiempo.",
    );
  }

  const ritmo = ritmoDelNivelDesdeUmbral({
    disciplina,
    umbralSegundos,
    bandas,
    nivelN,
  });

  /* ── 4. Los formatos TrainingPeaks de las dos piezas ────────────────────── */
  const calentamientoTp = faltaElCalentamiento
    ? null
    : pieceToTrainingPeaks(calentamiento.segmentos, disciplina);
  const vueltaTp = faltaLaVuelta
    ? null
    : pieceToTrainingPeaks(vuelta.segmentos, disciplina);

  /* ── 5. Cada peldaño, con su sesión entera ──────────────────────────────── */
  type Rung = {
    id: number | null;
    variation_index: number | null;
    description: string | null;
    structure: unknown;
  };

  const rungs = (rungsRes.data ?? []) as unknown as Rung[];
  // Sin escalera, la estructura del propio bloque hace de principal — el mismo
  // repliegue que ya hace la ficha del bloque para «Estructura».
  const principales: Rung[] =
    rungs.length > 0
      ? rungs
      : [
          {
            id: null,
            variation_index: null,
            description: b.notes,
            structure: b.structure,
          },
        ];

  if (rungs.length === 0 && !isValidStructure(b.structure)) {
    avisos.push(
      "Este bloque no tiene peldaños escritos y su propia estructura tampoco se puede leer, así que no hay bloque principal que medir.",
    );
  }

  const peldanos: PeldanoMedido[] = principales.map((rung) => {
    const partes: ParteDeLaSesion[] = [
      { clave: "calentamiento", structure: calentamiento.structure },
      {
        clave: "principal",
        // Una `structure` que no se puede leer NO es una parte ausente: se
        // marca ilegible para que el motivo que se pinte sea el verdadero.
        structure: isValidStructure(rung.structure)
          ? rung.structure
          : ESTRUCTURA_ILEGIBLE,
      },
      { clave: "vuelta", structure: vuelta.structure },
    ];

    const tiempo = tiempoDeLaSesion(partes, disciplina, ritmo);
    const { perfil, porQue } = perfilDeLaSesion(partes);

    const tp = composeTrainingPeaksSession({
      main: workoutToTrainingPeaks(rung.structure, rung.description, disciplina),
      warmup: calentamientoTp,
      cooldown: vueltaTp,
    });

    return {
      workoutId: rung.id,
      variationIndex: rung.variation_index,
      textoSuyo: rung.description,
      structure: rung.structure,
      tiempo,
      perfil,
      porQueNoHayPerfil: porQue,
      tp,
    };
  });

  return {
    ok: true,
    data: {
      disciplina,
      bloque: { blockId: b.id, nombre: b.name, zona, nivelN },
      calentamientoTp,
      vueltaTp,
      faltaElCalentamiento,
      faltaLaVuelta,
      peldanos,
      avisos,
    },
  };
}
