/**
 * LAS LECTURAS DEL REPARTO — de la base de datos a la entrada del motor puro.
 *
 * SOLO LECTURA. Ni una escritura: la única de todo el camino vive detrás del
 * botón del entrenador (`aplicarReparto`).
 *
 * Este módulo hace lo que el motor puro (`reparto-calentamientos.ts`) no puede
 * hacer: hablar con la base. Y hace UNA cosa que merece nombre propio — agregar
 * las series de cada pieza a un tamaño y a un número de activaciones, con
 * `contarActivaciones`, que es donde vive la regla de las tres señales.
 *
 * QUÉ BLOQUES ENTRAN — los tres estados, y se le enseñan los tres:
 *   · SIN pieza                → el hueco.
 *   · CON la genérica          → los 340 de bici y carrera que comparten una.
 *   · CON una pieza cualquiera → para poder revisar lo que ya hay.
 * Filtrar por dentro cuál de los tres se enseña es decisión de la pantalla, no
 * de la consulta: una consulta que esconde filas produce un recuento que no
 * cuadra con lo que se ve.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
// PostgREST corta en 1.000 filas y no avisa. Se reutiliza el recorredor que ya
// existe en vez de escribir aquí un segundo bucle de `.range()`: dos remedios
// para el mismo fallo divergen, y este repositorio ya sabe cómo acaba eso.
import { leerTodasLasPaginas } from "@/lib/library/queries";
import { contarActivaciones } from "@/lib/library/warmup-picker";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-doctrine";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";
import {
  proponerReparto,
  type BloqueDelReparto,
  type DisciplinaReparto,
  type FilaDelReparto,
  type PiezaDelReparto,
  type TipoDePieza,
} from "@/lib/library/reparto-calentamientos";

type Db = SupabaseClient<Database>;

/** `piece_kind` que cuentan como calentamiento (los dos actos + el legacy). */
const KINDS_CALENTAMIENTO = ["warmup", "preparation", "activation"] as const;

const DISCIPLINAS: readonly DisciplinaReparto[] = ["natacion", "ciclismo", "carrera"];

function esDisciplinaConocida(code: string | null | undefined): code is DisciplinaReparto {
  return code != null && (DISCIPLINAS as readonly string[]).includes(code);
}

export interface RepartoCargado {
  filas: FilaDelReparto[];
  /**
   * Lo que NO se pudo leer, dicho con nombre y apellidos. Un fallo de consulta
   * jamás se enseña como «no hay datos» (P0 catalogado, 12 instancias).
   */
  fallosDeLectura: string[];
}

/** Un bloque tal y como sale de la consulta paginada. */
interface BloqueLeido {
  id: number;
  name: string | null;
  owner_user_id: string | null;
  discipline_id: number;
  zone_id: number;
  level_id: number;
  default_warmup_session_id: string | null;
  default_cooldown_session_id: string | null;
  is_whole_workout: boolean | null;
  zone_volume_meters: number | null;
  zone_volume_seconds: number | null;
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
}

/** Una pieza tal y como sale de la consulta paginada. */
interface PiezaLeida {
  id: string;
  name: string;
  piece_kind: string | null;
  /** Nulo de verdad: una pieza puede no tener disciplina (las genéricas). */
  discipline_id: number | null;
  /**
   * Veces que él la escribió. `null` en las COMPUESTAS a propósito: él nunca
   * escribió el conjunto. Desempata el reparto — ver `desempate` en
   * `lib/library/warmup-picker.ts`.
   */
  historical_uses: number | null;
}

export interface CargarRepartoParams {
  kind: TipoDePieza;
  /** Si se pasa, solo esa disciplina. Sin ella, las tres. */
  disciplineCode?: DisciplinaReparto | null;
}

/**
 * Lee bloques y piezas, y devuelve la propuesta de reparto ya hecha.
 *
 * El orden de las filas es el que decide qué pieza le toca a cada bloque (la
 * rotación va por orden de entrada), así que se ORDENA en la consulta y no
 * después: `discipline_id, zone_id, level_id, id`. Así los diez peldaños de una
 * misma casilla salen seguidos y reciben piezas distintas, que es lo que se
 * quiere ver.
 */
export async function cargarReparto(
  supabase: Db,
  params: CargarRepartoParams,
): Promise<RepartoCargado> {
  const { kind } = params;
  const fallosDeLectura: string[] = [];

  const kindsPieza: readonly string[] =
    kind === "warmup" ? KINDS_CALENTAMIENTO : ["cooldown"];

  /* ── LAS TRES GRANDES VAN PAGINADAS (2026-08-22) ──────────────────────────
     Ninguna de las tres lo estaba, y el docblock de arriba ya decía por qué
     importa aquí más que en ningún sitio: *«una consulta que esconde filas
     produce un recuento que no cuadra con lo que se ve»*. Eso es exactamente lo
     que hace PostgREST al cortar en 1.000 — devuelve 200 con menos filas y no
     avisa—, así que la propia regla de este módulo se rompía sola en cuanto el
     catálogo creciera.

     Y no se podía arreglar antes sin querer: `leerTodasLasPaginas` vivía privada
     en `queries.ts`. Se ha exportado ese mismo día. Un remedio que solo alcanza
     al fichero donde vive no es un remedio.

     Las tres pequeñas (disciplinas, zonas, niveles) son tablas de dimensión de
     decenas de filas y se quedan como estaban: paginar un catálogo de tres
     disciplinas es ruido, no rigor. */
  const [discRes, zonesRes, levelsRes, blocksRes, piecesRes] = await Promise.all([
    supabase.from("disciplines").select("id, code"),
    supabase.from("zones").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
    leerTodasLasPaginas<BloqueLeido>((desde, hasta) =>
      supabase
        .from("workout_blocks")
        .select(
          "id, name, owner_user_id, discipline_id, zone_id, level_id, default_warmup_session_id, default_cooldown_session_id, is_whole_workout, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds",
        )
        // El orden NO es solo para paginar: decide qué pieza le toca a cada
        // bloque (la rotación va por orden de entrada), así que los diez
        // peldaños de una casilla tienen que salir seguidos. Que sirva además
        // para que la paginación sea determinista es la misma exigencia vista
        // desde el otro lado.
        .order("discipline_id", { ascending: true })
        .order("zone_id", { ascending: true })
        .order("level_id", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
    leerTodasLasPaginas<PiezaLeida>((desde, hasta) =>
      supabase
        .from("workout_sessions")
        .select("id, name, piece_kind, discipline_id, historical_uses")
        .in("piece_kind", kindsPieza as string[])
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, hasta),
    ),
  ]);

  for (const [err, que] of [
    [discRes.error?.message ?? null, "las disciplinas"],
    [zonesRes.error?.message ?? null, "las zonas"],
    [levelsRes.error?.message ?? null, "los niveles"],
    [blocksRes.error, "los bloques del catálogo"],
    [piecesRes.error, "las piezas de la biblioteca"],
  ] as const) {
    if (err) fallosDeLectura.push(`No se ha podido leer ${que}: ${err}`);
  }

  const discById = new Map(
    (discRes.data ?? []).map((d) => [d.id as number, d.code as string]),
  );
  const zoneById = new Map(
    (zonesRes.data ?? []).map((z) => [z.id as number, z.code as string]),
  );
  const levelById = new Map(
    (levelsRes.data ?? []).map((l) => [l.id as number, l.n as number]),
  );

  const piezasRaw = piecesRes.filas;

  // Las series de esas piezas, para saber su tamaño y su activación. Se piden
  // por `session_id` y no por `segment_kind`: una pieza de vuelta a la calma
  // guardada por el copiloto lleva `segment_kind='cooldown'`, pero las del
  // histórico no siempre — filtrar por ahí dejaría piezas sin tamaño, y una
  // pieza sin tamaño no se propone (se quedaría fuera en silencio).
  let segmentos: Array<{
    session_id: string;
    volume_meters: number | null;
    duration_seconds: number | null;
    swim_role: string | null;
    custom_description: string | null;
  }> = [];
  if (piezasRaw.length > 0) {
    // PAGINADA. El `.in()` acota el FILTRO, no el TOPE de PostgREST: N piezas
    // traen bastantes más de N series, así que ésta cruza las mil antes que la
    // de las piezas. Y una serie que no llega no se ve como un error: se ve como
    // una pieza que mide menos de lo que mide, o como una que «no tiene tamaño»
    // y por eso no se propone.
    const { filas, error } = await leerTodasLasPaginas<(typeof segmentos)[number]>(
      (desde, hasta) =>
        supabase
          .from("session_segments")
          .select("session_id, volume_meters, duration_seconds, swim_role, custom_description")
          .in(
            "session_id",
            piezasRaw.map((p) => p.id as string),
          )
          .order("session_id", { ascending: true })
          .order("position", { ascending: true })
          .range(desde, hasta),
    );
    if (error) {
      fallosDeLectura.push(
        `No se ha podido leer el contenido de las piezas: ${error}. Sin él no se puede saber cuánto mide cada una.`,
      );
    }
    segmentos = filas;
  }

  const seriesPorPieza = new Map<string, typeof segmentos>();
  for (const s of segmentos) {
    const arr = seriesPorPieza.get(s.session_id) ?? [];
    arr.push(s);
    seriesPorPieza.set(s.session_id, arr);
  }

  const piezas: PiezaDelReparto[] = piezasRaw.map((p) => {
    const series = seriesPorPieza.get(p.id as string) ?? [];
    const metros = series.reduce((acc, s) => acc + (s.volume_meters ?? 0), 0);
    const segundos = series.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);
    const enMetros = metros > 0;
    return {
      id: p.id as string,
      nombre: p.name as string,
      disciplineCode:
        p.discipline_id == null
          ? null
          : (discById.get(p.discipline_id as number) ?? null),
      totalMetros: metros > 0 ? metros : null,
      totalSegundos: segundos > 0 ? segundos : null,
      nSeries: series.length,
      // Su desempate: a igual encaje de banda gana la que él más repite.
      vecesEscrita: (p.historical_uses as number | null) ?? null,
      nActivaciones: contarActivaciones({
        pieceKind: (p.piece_kind as string | null) ?? null,
        series: series.map((s) => ({
          swimRole: s.swim_role,
          texto: s.custom_description,
        })),
      }),
      // Las series enteras, para poder decir CUÁNTO se sirve de verdad en cada
      // peldaño (`cuantoSeSirve`). La cantidad va en la unidad de la pieza: la
      // que tenga rellena, que es la de su disciplina.
      series: series.map((s) => ({
        texto: s.custom_description ?? "",
        cantidad: (enMetros ? s.volume_meters : s.duration_seconds) ?? 0,
        swimRole: s.swim_role,
      })),
    };
  });

  const bloques: BloqueDelReparto[] = [];
  for (const b of blocksRes.filas) {
    const code = discById.get(b.discipline_id as number);
    if (!esDisciplinaConocida(code)) continue;
    if (params.disciplineCode && code !== params.disciplineCode) continue;
    const { measure } = scalingConfigForDiscipline(code);
    bloques.push({
      blockId: b.id as number,
      nombre: (b.name as string | null) ?? null,
      disciplineCode: code,
      zona: zoneById.get(b.zone_id as number) ?? null,
      nivelN: levelById.get(b.level_id as number) ?? null,
      mainAmount: mainAmountForScaling(
        {
          zone_volume_seconds: b.zone_volume_seconds as number | null,
          zone_volume_meters: b.zone_volume_meters as number | null,
          target_volume_meters: b.target_volume_meters as number | null,
          target_duration_seconds: b.target_duration_seconds as number | null,
        },
        measure,
      ),
      piezaActualId:
        kind === "warmup"
          ? ((b.default_warmup_session_id as string | null) ?? null)
          : ((b.default_cooldown_session_id as string | null) ?? null),
      esCanonico: b.owner_user_id === null,
      // El entrenador ya ha dicho que este bloque es la sesión entera: se lee
      // aquí para que el motor puro no le proponga nada. Sin esto, «Aplicar»
      // volvería a colgarle un calentamiento cada vez.
      esEntrenoCompleto: (b.is_whole_workout as boolean | null) === true,
    });
  }

  return { filas: proponerReparto({ kind, bloques, piezas }), fallosDeLectura };
}
