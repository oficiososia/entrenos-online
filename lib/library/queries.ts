/**
 * Consultas server-only de la biblioteca: navegación y catálogo (`fetchLibraryCatalog`, `parseLibraryNav`),
 * plantillas de calentamiento y vuelta a la calma, sesiones del entrenador y utilidades de lectura paginada
 * (`leerTodasLasPaginas`). Reexporta los tipos puros de lib/library/types.ts.
 * Lo llaman, entre otros, app/(app)/library/celda/[disc]/[zone]/[obj]/page.tsx, app/(app)/library/blocks/[blockId]/layout.tsx
 * y app/(app)/library/copilot-cell-actions.ts.
 */
import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createServerClient } from "@supabase/ssr";
import { cacheTag, cacheLife } from "next/cache";

import {
  PROGRESSION_MECHANICS,
  type ProgressionMechanic,
} from "@/lib/workouts/hardness-metrics";
import { splitSpineAndHanging } from "@/lib/library/hanging-alternatives";
import { extractDisplayName } from "@/lib/library/display-name";
// Mismo helper que usan `lib/athletes/queries.ts` y `roster-queries.ts` para el
// fallback 42703: es el precedente de los módulos de query.
import { isMissingColumnError } from "@/lib/athletes/test-visibility";
import {
  parseProgressionSemantics,
  type ProgressionSemantics,
} from "@/lib/periodization/progression-semantics";
// Los dos estantes del panel de calentamientos. El tipo vive en el modulo PURO
// para que el panel de cliente lo pueda importar sin arrastrar este fichero,
// que es server-only.
import type { PiezaDelEstante } from "@/lib/library/estantes-de-calentamiento";

// Importar los tipos puros (también re-exportados a continuación para no romper
// imports server existentes). Los componentes "use client" deben importar
// directamente desde "@/lib/library/types" para evitar arrastrar este módulo
// server-only.
import {
  VALID_ZONE_CODES,
  OBJECTIVE_CODES,
  type DisciplineCode,
  type ZoneCode,
  type LibraryCatalog,
  type SessionCardData,
  type SessionsByDiscipline,
  type TemplateCardData,
  type TemplatesByDiscipline,
  type SidebarTipo,
  type SidebarDisc,
  type LadderDisc,
  type LibraryNav,
  type BlockAxisFilters,
  type ObjectiveCode,
  type StructureStatus,
  type SessionSegmentSummary,
} from "@/lib/library/types";

export type {
  DisciplineCode,
  ZoneCode,
  LibraryCatalog,
  SessionCardData,
  SessionsByDiscipline,
  TemplateCardData,
  TemplatesByDiscipline,
  SidebarTipo,
  SidebarDisc,
  LadderDisc,
  LibraryNav,
  BlockAxisFilters,
  ObjectiveCode,
  StructureStatus,
  SessionSegmentSummary,
};
export {
  VALID_ZONE_CODES,
  OBJECTIVE_CODES,
};

export const DEFAULT_TIPO: SidebarTipo = "block";
export const DEFAULT_DISC: SidebarDisc = "natacion";

export function createStaticClient(cookieList: Array<{ name: string; value: string }>) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieList;
        },
        setAll() {}
      }
    }
  );
}

export function parseLibraryNav(
  raw: Record<string, string | string[] | undefined>
): LibraryNav {
  const get = (key: string): string => {
    const v = raw[key];
    if (Array.isArray(v)) return v[0] ?? "";
    return v ?? "";
  };

  const typeVal = get("type");
  const discVal = get("disc");

  const validTypes: SidebarTipo[] = [
    "block",
    "warmup",
    "cooldown",
    "session",
    "transition",
  ];
  const validDiscs: SidebarDisc[] = ["natacion", "ciclismo", "carrera", "gimnasio"];

  const type = validTypes.includes(typeVal as SidebarTipo)
    ? (typeVal as SidebarTipo)
    : DEFAULT_TIPO;

  const disc = validDiscs.includes(discVal as SidebarDisc)
    ? (discVal as SidebarDisc)
    : DEFAULT_DISC;

  // --- Axis filters (only used when type === "block") ---
  const zoneVal = get("zone").toUpperCase();
  const zone = (VALID_ZONE_CODES as ReadonlyArray<string>).includes(zoneVal)
    ? (zoneVal as ZoneCode)
    : null;

  const objVal = get("obj");
  const obj = (OBJECTIVE_CODES as ReadonlyArray<string>).includes(objVal)
    ? (objVal as ObjectiveCode)
    : null;

  const lvlRaw = Number.parseInt(get("lvl"), 10);
  const lvl =
    Number.isFinite(lvlRaw) && lvlRaw >= 1 && lvlRaw <= 10 ? lvlRaw : null;

  const axisFilters: BlockAxisFilters = { zone, obj, lvl };

  return { type, disc, axisFilters };
}



/**
 * Nombre para mostrar de un bloque (un SELECT de `notes`) — para la migaja de
 * pan del segmento `[blockId]` desde
 * `app/(app)/library/blocks/[blockId]/layout.tsx` SIN pagar la query
 * completa de detalle (workouts + ladder + tags + calentamientos/vueltas a
 * la calma...) que hace la page. Usa el MISMO cómputo que la propia page para
 * su `<h1>`, INCLUYENDO la columna `name`: hasta el 2026-08-16 ninguna de las
 * dos la leía —existe desde `20260619120000`— y las dos pintaban la primera
 * línea de `notes`, así que una nota técnica de migración salía de titular y
 * de migaja de pan. Si un día divergen, vuelven a decir cosas distintas del
 * mismo bloque.
 *
 * RLS-scoped igual que la query de detalle (owner_user_id = auth.uid() OR
 * canónico): si el bloque no existe o no es visible, devuelve `null` y el
 * layout no registra ninguna etiqueta.
 */
export const fetchBlockDisplayName = cache(
  async function fetchBlockDisplayName(
    blockId: number,
  ): Promise<{ id: number; displayName: string } | null> {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("workout_blocks")
      .select("id, name, notes")
      .eq("id", blockId)
      .maybeSingle();
    if (error) {
      console.error("[fetchBlockDisplayName]", error);
      return null;
    }
    if (!data) return null;
    return {
      id: data.id,
      displayName: extractDisplayName(data.notes, `Bloque #${data.id}`, data.name),
    };
  },
);

/**
 * Fetches the catalogue rows needed to render the filters. Tiny tables.
 * Memoizado con React.cache para deduplicar por request.
 */
export const fetchLibraryCatalog = cache(
  async function fetchLibraryCatalog(): Promise<LibraryCatalog> {
  const supabase = await createClient();
  const [
    { data: disciplines },
    { data: zones },
    { data: objectives },
    { data: athleteLevels },
  ] = await Promise.all([
    supabase
      .from("disciplines")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("zones")
      .select("id, code, discipline_id, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("objectives")
      .select("id, code, name, order_index")
      .order("order_index", { ascending: true }),
    supabase
      .from("athlete_levels")
      .select("id, n")
      .order("n", { ascending: true }),
  ]);

  const disciplineRows = disciplines ?? [];
  const zoneRows = zones ?? [];
  const objectiveRows = objectives ?? [];

  const codeById = new Map<number, string>();
  for (const d of disciplineRows) codeById.set(d.id, d.code);

  const zonesByDiscipline: Record<
    string,
    Array<{ id: number; code: string; order_index: number }>
  > = {};
  const allZoneCodesSet = new Set<string>();
  for (const z of zoneRows) {
    const dCode = codeById.get(z.discipline_id);
    if (!dCode) continue;
    if (!zonesByDiscipline[dCode]) zonesByDiscipline[dCode] = [];
    zonesByDiscipline[dCode].push({
      id: z.id,
      code: z.code,
      order_index: z.order_index,
    });
    allZoneCodesSet.add(z.code);
  }

  // Sort each discipline's zones by order_index ascending.
  for (const code of Object.keys(zonesByDiscipline)) {
    zonesByDiscipline[code].sort((a, b) => a.order_index - b.order_index);
  }

  const allZoneCodes = Array.from(allZoneCodesSet).sort();

  return {
    disciplines: disciplineRows,
    zonesByDiscipline,
    allZoneCodes,
    objectives: objectiveRows,
    levels: Array.from({ length: 10 }, (_, i) => i + 1),
    levelRows: (athleteLevels ?? []).map((l) => ({ id: l.id, n: l.n })),
  };
},
);
/* -------------------------------------------------------------------------- */
/* Templates (warmup / cooldown) — system + user                              */
/* -------------------------------------------------------------------------- */

interface TemplateQueryArgs {
  segmentKind: "warmup" | "cooldown";
  disciplines: string[]; // codes
  q: string;
}

/**
 * Lista las plantillas (sistema + del coach actual) cuyos segmentos coinciden
 * con `segmentKind`. Filtra por disciplina vía join.
 *
 * RLS: la política `SELECT owner is null OR owner = auth.uid()` ya entrega
 * tanto el seed (owner_user_id NULL) como las sesiones del coach.
 *
 * Las sesiones del coach que sirven como "calentamiento personalizado" tienen
 * `kind='session'` con un único segmento `segment_kind='warmup'` (idem cooldown).
 * Las plantillas del sistema tienen `kind='template'` y un único segmento.
 *
 * Ambas se incluyen en la misma lista. `source` permite distinguir en la UI.
 */
/**
 * Disciplinas que COMPARTEN las piezas multidisciplina (discipline_id IS NULL).
 * Decisión (docs/specs/entrenos-complejos/arco-calentamientos.md): el nado
 * (`natacion`) NO comparte — su calentamiento es propio y varía por IA. Bici
 * (`ciclismo`) y carrera SÍ reciben las piezas sin disciplina.
 */
export const SHARED_MULTIDISC_CODES: ReadonlySet<string> = new Set([
  "ciclismo",
  "carrera",
]);

/**
 * ¿Deben incluirse las piezas MULTIDISCIPLINA (discipline_id IS NULL) para este
 * filtro de disciplinas? Sin filtro (biblioteca completa) → sí, para que sean
 * visibles. Con filtro → solo si alguna de las pedidas comparte (bici/carrera).
 */
export function shouldIncludeMultidisciplinePieces(
  disciplineCodes: readonly string[],
): boolean {
  if (disciplineCodes.length === 0) return true;
  return disciplineCodes.some((c) => SHARED_MULTIDISC_CODES.has(c));
}

/* -------------------------------------------------------------------------- */
/* POSTGREST CORTA EN 1.000 FILAS, Y NO AVISA                                  */
/* -------------------------------------------------------------------------- */

/**
 * Tamaño de página. Es `db_max_rows` de PostgREST: pedir más no sirve de nada
 * porque el corte lo hace el servidor, y `.limit(20000)` **no lo levanta** —
 * devuelve las mil primeras como si fueran todas.
 */
const TAMANO_DE_PAGINA = 1000;

/**
 * Recorre una consulta entera con `.range()`.
 *
 * Por qué existe: las listas de la biblioteca se leían de una sola tacada. Hoy
 * hay 233 segmentos, así que no pasa nada; a partir de mil, la pantalla
 * empezaría a **esconder fichas en silencio** — que es exactamente el defecto
 * que el panel de calentamientos viene a desterrar. Un catálogo que miente por
 * abajo es peor que un catálogo pequeño.
 *
 * `construir(desde, hasta)` tiene que devolver la MISMA consulta con su
 * `.range()` puesto; el orden es responsabilidad del llamante (sin `order` la
 * paginación no es determinista y una fila puede salir dos veces o ninguna).
 *
 * ── EXPORTADA DESDE EL 2026-08-22, Y ÉSE ERA MEDIO PROBLEMA ────────────────
 * Vivía privada, así que `reparto-queries.ts` y compañía **no podían usarla
 * aunque quisieran** y se quedaban sin paginar. Un remedio que solo alcanza al
 * fichero donde vive no es un remedio: es una excepción. Barrido el dominio de
 * biblioteca ese día, la mitad de las consultas de riesgo estaban fuera de
 * aquí.
 */
export async function leerTodasLasPaginas<T>(
  construir: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string; code?: string | null } | null;
  }>,
): Promise<{ filas: T[]; error: string | null; codigo?: string | null }> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TAMANO_DE_PAGINA) {
    const { data, error } = await construir(desde, desde + TAMANO_DE_PAGINA - 1);
    // EL CÓDIGO VIAJA CON EL MENSAJE. Sin él quien llama solo puede clasificar
    // el fallo por el texto, y ahí es donde se cuela el «columna que no existe»
    // (42703, que degrada en silencio a propósito) mezclado con un 57014 o una
    // conexión caída, que son fallos de verdad y hay que ENSEÑAR como fallos.
    if (error) return { filas, error: error.message, codigo: error.code ?? null };
    const pagina = data ?? [];
    filas.push(...pagina);
    if (pagina.length < TAMANO_DE_PAGINA) break;
  }
  return { filas, error: null, codigo: null };
}

export async function getWarmupOrCooldownTemplatesRaw(
  args: TemplateQueryArgs,
  cookieList?: Array<{ name: string; value: string }>
): Promise<{ byDiscipline: TemplatesByDiscipline[]; total: number }> {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();

  // Filtro disciplina (códigos → ids).
  let disciplineIdsFilter: number[] | null = null;
  // Cuando se pide bici/carrera, además de sus piezas propias hay que incluir las
  // piezas MULTIDISCIPLINA (discipline_id IS NULL). Sin filtro de disciplina
  // (biblioteca completa) también se incluyen para que sean visibles.
  const includeNullDiscipline = shouldIncludeMultidisciplinePieces(
    args.disciplines,
  );
  if (args.disciplines.length > 0) {
    const { data: discRows } = await supabase
      .from("disciplines")
      .select("id, code")
      .in("code", args.disciplines);
    disciplineIdsFilter = (discRows ?? []).map((d) => d.id);
    if (disciplineIdsFilter.length === 0) {
      // ningún code coincide
      return { byDiscipline: [], total: 0 };
    }
  }

  // 1. Trae los segmentos del kind solicitado. PAGINADO: ver
  //    `leerTodasLasPaginas` — sin él, a partir de mil segmentos la lista
  //    escondería fichas sin decirlo.
  const qTrim = args.q.trim();
  const { filas: segRows, error: segErr } = await leerTodasLasPaginas<{
    session_id: string;
    position: number;
    segment_kind: string;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
  }>((desde, hasta) => {
    let q = supabase
      .from("session_segments")
      .select(
        "session_id, position, segment_kind, custom_description, duration_seconds, volume_meters",
      )
      .eq("segment_kind", args.segmentKind);
    // Filtro de búsqueda en custom_description del segmento.
    if (qTrim.length > 0) {
      q = q.ilike("custom_description", `%${qTrim}%`);
    }
    // `order` OBLIGATORIO al paginar: sin él PostgREST no garantiza el mismo
    // orden entre páginas y una fila puede salir dos veces o ninguna.
    return q.order("session_id").order("position").range(desde, hasta);
  });
  if (segErr) {
    console.error("[getWarmupOrCooldownTemplatesRaw] segs error:", segErr);
    return { byDiscipline: [], total: 0 };
  }
  if (segRows.length === 0) {
    return { byDiscipline: [], total: 0 };
  }

  const sessionIds = Array.from(new Set(segRows.map((s) => s.session_id)));

  // 2. Trae las sesiones referenciadas (RLS aplica). También PAGINADO: el
  //    `.in()` acota los ids, pero el corte de 1.000 filas lo hace PostgREST
  //    sobre el resultado, no sobre el filtro.
  const { filas: sessionRows, error: sessErr } = await leerTodasLasPaginas<{
    id: string;
    name: string;
    kind: string;
    owner_user_id: string | null;
    discipline_id: number | null;
    total_duration_estimate_s: number | null;
  }>((desde, hasta) => {
    let q = supabase
      .from("workout_sessions")
      .select(
        "id, name, kind, owner_user_id, discipline_id, total_duration_estimate_s",
      )
      .in("id", sessionIds);
    if (disciplineIdsFilter !== null) {
      // El `.in()` clásico EXCLUYE null. Para incluir las piezas multidisciplina
      // (discipline_id IS NULL) además de las de la disciplina pedida, usamos un
      // `.or()` PostgREST. Si esta disciplina no comparte (nado), filtro estricto.
      if (includeNullDiscipline) {
        q = q.or(
          `discipline_id.is.null,discipline_id.in.(${disciplineIdsFilter.join(",")})`,
        );
      } else {
        q = q.in("discipline_id", disciplineIdsFilter);
      }
    }
    return q.order("id").range(desde, hasta);
  });
  if (sessErr) {
    console.error("[getWarmupOrCooldownTemplatesRaw] sessions error:", sessErr);
    return { byDiscipline: [], total: 0 };
  }

  // 3. Catálogo de disciplinas para denormalizar code/name/order.
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index");
  const discById = new Map<
    number,
    { code: string; name: string; order: number }
  >();
  for (const d of discAll ?? []) {
    discById.set(d.id, {
      code: d.code,
      name: d.name,
      order: d.order_index,
    });
  }

  // 4. Join + pivot por disciplina.
  //
  // UNA PIEZA PUEDE TENER N SERIES (arreglado 2026-08-12). Antes este Map
  // guardaba UN segmento por sesión, así que de una pieza compuesta la lista
  // enseñaba solo la ÚLTIMA serie y su volumen — el calentamiento de 2.000 m
  // en cuatro series se veía como uno de 200 m. Ahora se agregan todas, en
  // orden de `position`: el texto se une con " · " (el mismo separador que ya
  // usan las piezas del catálogo y que entiende el tokenizador de
  // `warmup-cooldown-resolver.ts`) y el volumen se SUMA.
  type SegRow = (typeof segRows)[number];
  const segsBySession = new Map<string, SegRow[]>();
  for (const s of segRows) {
    const list = segsBySession.get(s.session_id);
    if (list) list.push(s);
    else segsBySession.set(s.session_id, [s]);
  }
  const segBySession = new Map<
    string,
    {
      custom_description: string | null;
      volume_meters: number | null;
      segment_count: number;
    }
  >();
  for (const [sessionId, list] of segsBySession) {
    const sorted = list.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const texts = sorted.map((s) => s.custom_description?.trim()).filter(Boolean) as string[];
    const volumes = sorted.map((s) => s.volume_meters).filter((v): v is number => v != null);
    segBySession.set(sessionId, {
      custom_description: texts.length > 0 ? texts.join(" · ") : null,
      volume_meters: volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) : null,
      segment_count: sorted.length,
    });
  }

  // Bucket sintético para las piezas MULTIDISCIPLINA (discipline_id IS NULL).
  // No es una fila de `disciplines`; se ordena al final (order muy alto).
  const MULTIDISC = {
    code: "multidisciplina",
    name: "Multidisciplina",
    order: Number.MAX_SAFE_INTEGER,
  };

  const byDiscMap = new Map<string, TemplatesByDiscipline>();
  let total = 0;
  for (const s of sessionRows) {
    const seg = segBySession.get(s.id);
    if (!seg) continue;
    // discipline_id null (pieza multidisciplina) → bucket sintético; si trae
    // disciplina, se resuelve contra el catálogo. Un id desconocido sí se salta.
    const disc =
      s.discipline_id === null ? MULTIDISC : discById.get(s.discipline_id);
    if (!disc) continue;
    const card: TemplateCardData = {
      session_id: s.id,
      name: s.name,
      source: s.owner_user_id === null ? "system" : "user",
      segment_kind: args.segmentKind,
      disc_code: disc.code,
      disc_name: disc.name,
      total_duration_estimate_s: s.total_duration_estimate_s,
      custom_description: seg.custom_description,
      volume_meters: seg.volume_meters,
      segment_count: seg.segment_count,
    };
    let bucket = byDiscMap.get(disc.code);
    if (!bucket) {
      bucket = {
        discipline: {
          code: disc.code,
          name: disc.name,
          order: disc.order,
        },
        total: 0,
        cards: [],
      };
      byDiscMap.set(disc.code, bucket);
    }
    bucket.cards.push(card);
    bucket.total += 1;
    total += 1;
  }

  const byDiscipline = Array.from(byDiscMap.values());
  // Ordenar disciplinas por order, cards por (source asc => system primero, luego user) y nombre.
  byDiscipline.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );
  for (const d of byDiscipline) {
    d.cards.sort((a, b) => {
      if (a.source !== b.source) {
        return a.source === "system" ? -1 : 1;
      }
      const aDur = a.total_duration_estimate_s ?? 0;
      const bDur = b.total_duration_estimate_s ?? 0;
      if (aDur !== bDur) return aDur - bDur;
      return a.name.localeCompare(b.name, "es");
    });
  }

  return { byDiscipline, total };
}

/* -------------------------------------------------------------------------- */
/* EL PANEL DE CALENTAMIENTOS — la pieza entera, con sus series                */
/* -------------------------------------------------------------------------- */

/**
 * `piece_kind` que cuentan como calentamiento. Los dos actos que él escribe
 * (`preparation`, `activation`) más el legacy `warmup`, igual que en
 * `lib/library/reparto-queries.ts` — la misma población, para que los dos
 * recuentos cuadren.
 */
const KINDS_DE_CALENTAMIENTO = ["warmup", "preparation", "activation"] as const;

export interface CatalogoDeCalentamientos {
  piezas: PiezaDelEstante[];
  /**
   * Lo que NO se pudo leer, con nombre y apellidos. Un fallo de consulta jamás
   * se enseña como «no hay piezas» — es el P0 con 12 instancias catalogadas.
   */
  fallosDeLectura: string[];
}

/**
 * Las piezas de calentamiento (o de vuelta a la calma) con SUS SERIES.
 *
 * Se separa de `getWarmupOrCooldownTemplatesRaw` a propósito y no se le añaden
 * campos: aquella devuelve la notación de la pieza APLANADA (las series unidas
 * por " · ") porque la tarjeta vieja pintaba una línea; el panel necesita las
 * series **una a una, con su medida y su rol**, que es justo lo que enseña en
 * vez del nombre. Aplanar y volver a partir por " · " sería adivinar dónde
 * estaba el corte.
 *
 * TODO paginado. SOLO LECTURA.
 */
export async function getPiezasDeCalentamiento(
  args: { tipo: "warmup" | "cooldown"; disciplina: string },
  cookieList?: Array<{ name: string; value: string }>,
): Promise<CatalogoDeCalentamientos> {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();
  const fallosDeLectura: string[] = [];

  const kinds: readonly string[] =
    args.tipo === "warmup" ? KINDS_DE_CALENTAMIENTO : ["cooldown"];

  /* 1. Disciplinas (catálogo pequeño, sin paginar). */
  const { data: discAll, error: discErr } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index");
  if (discErr) {
    fallosDeLectura.push(`No se han podido leer las disciplinas: ${discErr.message}`);
  }
  const discById = new Map(
    (discAll ?? []).map((d) => [d.id, { code: d.code, name: d.name }]),
  );
  const idsDeLaDisciplina = (discAll ?? [])
    .filter((d) => d.code === args.disciplina)
    .map((d) => d.id);
  const incluyeMultidisciplina = shouldIncludeMultidisciplinePieces([
    args.disciplina,
  ]);

  /* 2. Las piezas. */
  const { filas: sesiones, error: sesErr } = await leerTodasLasPaginas<{
    id: string;
    name: string;
    piece_kind: string | null;
    owner_user_id: string | null;
    discipline_id: number | null;
    total_duration_estimate_s: number | null;
  }>((desde, hasta) => {
    let q = supabase
      .from("workout_sessions")
      .select(
        "id, name, piece_kind, owner_user_id, discipline_id, total_duration_estimate_s",
      )
      .in("piece_kind", kinds as string[]);
    if (idsDeLaDisciplina.length > 0) {
      q = incluyeMultidisciplina
        ? q.or(
            `discipline_id.is.null,discipline_id.in.(${idsDeLaDisciplina.join(",")})`,
          )
        : q.in("discipline_id", idsDeLaDisciplina);
    }
    return q.order("id").range(desde, hasta);
  });
  if (sesErr) {
    fallosDeLectura.push(`No se han podido leer las piezas: ${sesErr}`);
  }

  /* 3. Sus series. Se piden por `session_id` y NO por `segment_kind`: las
        piezas del histórico no siempre llevan el kind puesto, y filtrar por ahí
        dejaría piezas sin contenido — que es una pieza escondida en silencio. */
  const ids = sesiones.map((s) => s.id);
  let segmentos: Array<{
    session_id: string;
    position: number;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    swim_role: string | null;
  }> = [];
  if (ids.length > 0) {
    const { filas, error } = await leerTodasLasPaginas<(typeof segmentos)[number]>(
      (desde, hasta) =>
        supabase
          .from("session_segments")
          .select(
            "session_id, position, custom_description, duration_seconds, volume_meters, swim_role",
          )
          .in("session_id", ids)
          .order("session_id")
          .order("position")
          .range(desde, hasta),
    );
    if (error) {
      fallosDeLectura.push(
        `No se ha podido leer el contenido de las piezas: ${error}. Sin él no se sabe qué lleva cada una ni cuánto mide.`,
      );
    }
    segmentos = filas;
  }

  /* 4. Quién las usa. Los dos punteros del bloque, en la misma pasada. */
  const { filas: bloques, error: bloquesErr } = await leerTodasLasPaginas<{
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
  }>((desde, hasta) =>
    supabase
      .from("workout_blocks")
      .select("id, default_warmup_session_id, default_cooldown_session_id")
      .order("id")
      .range(desde, hasta),
  );
  if (bloquesErr) {
    fallosDeLectura.push(
      `No se ha podido leer qué bloques usan cada pieza: ${bloquesErr}. El recuento de «sin colgar» no se puede dar.`,
    );
  }
  const usosPorPieza = new Map<string, number>();
  for (const b of bloques) {
    const id =
      args.tipo === "warmup"
        ? b.default_warmup_session_id
        : b.default_cooldown_session_id;
    if (id) usosPorPieza.set(id, (usosPorPieza.get(id) ?? 0) + 1);
  }

  const seriesPorPieza = new Map<string, typeof segmentos>();
  for (const s of segmentos) {
    const lista = seriesPorPieza.get(s.session_id);
    if (lista) lista.push(s);
    else seriesPorPieza.set(s.session_id, [s]);
  }

  const piezas: PiezaDelEstante[] = sesiones.map((s) => {
    const series = (seriesPorPieza.get(s.id) ?? [])
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const metros = series.reduce((acc, x) => acc + (x.volume_meters ?? 0), 0);
    const segundos = series.reduce((acc, x) => acc + (x.duration_seconds ?? 0), 0);
    const disc = s.discipline_id == null ? null : discById.get(s.discipline_id);
    return {
      id: s.id,
      nombreGuardado: s.name,
      tipo: args.tipo,
      discCode: disc?.code ?? "multidisciplina",
      discNombre: disc?.name ?? "Multidisciplina",
      pieceKind: s.piece_kind,
      series: series.map((x) => ({
        texto: x.custom_description ?? "",
        metros: x.volume_meters,
        segundos: x.duration_seconds,
        rol: x.swim_role,
      })),
      metros: metros > 0 ? metros : null,
      segundos: segundos > 0 ? segundos : null,
      duracionEstimadaS: s.total_duration_estimate_s,
      bloquesQueLaUsan: usosPorPieza.get(s.id) ?? 0,
      esDelSistema: s.owner_user_id === null,
    };
  });

  // Orden: primero las que más series tienen (los enteros arriba dentro de su
  // estante), y a igualdad las más grandes. Nunca por nombre — no hay nombres.
  piezas.sort(
    (a, b) =>
      b.series.length - a.series.length ||
      (b.metros ?? b.segundos ?? 0) - (a.metros ?? a.segundos ?? 0),
  );

  return { piezas, fallosDeLectura };
}


/* -------------------------------------------------------------------------- */
/* User sessions (compuestas)                                                 */
/* -------------------------------------------------------------------------- */

interface SessionQueryArgs {
  disciplines: string[];
  q: string;
}

/**
 * Fila cruda del nested select session_segments -> workouts -> workout_blocks
 * -> zones (ver el comentario dentro de `getUserSessionsRaw` sobre por qué
 * está acotado a estos campos y no al resto del bloque).
 */
export interface RawSegmentJoinRow {
  id: string;
  session_id: string;
  position: number;
  segment_kind: string;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  notes: string | null;
  workouts: {
    id: number;
    description: string;
    variation_index: number;
    workout_blocks: {
      id: number;
      target_duration_seconds: number | null;
      target_volume_meters: number | null;
      zones: { code: string } | null;
    } | null;
  } | null;
}

/**
 * Adapta la fila cruda al contrato `SessionSegmentSummary` (definido en
 * lib/periodization/queries.ts, reusado vía lib/library/types.ts) que
 * consume `SessionBlocksSummary` sin modificarlo. Los campos del bloque que
 * ese componente no pinta (objetivo/nivel/disciplina/progression_rules/
 * default_warmup|cooldown_session_id) se rellenan con placeholders inertes
 * (null/""/0): NO son datos reales, solo satisfacen el tipo compartido sin
 * pagar los 3 joins extra (disciplines/objectives/athlete_levels) que esta
 * card no necesita.
 */
export function mapSegmentSummary(row: RawSegmentJoinRow): SessionSegmentSummary {
  const workout = row.workouts;
  const block = workout?.workout_blocks ?? null;
  return {
    id: row.id,
    position: row.position,
    segment_kind:
      (row.segment_kind as SessionSegmentSummary["segment_kind"]) ?? "free",
    custom_description: row.custom_description,
    duration_seconds: row.duration_seconds,
    volume_meters: row.volume_meters,
    notes: row.notes,
    workout: workout
      ? {
          id: workout.id,
          description: workout.description,
          variation_index: workout.variation_index,
          structure: null, // no seleccionado: jsonb pesado, sin uso en esta vista
          block: block
            ? {
                id: block.id,
                target_duration_seconds: block.target_duration_seconds,
                target_volume_meters: block.target_volume_meters,
                zone_code: block.zones?.code ?? "",
                // Placeholders (no seleccionados de BD): SessionBlocksSummary
                // no los lee, solo existen para satisfacer WorkoutSummary.
                progression_rules: null,
                default_warmup_session_id: null,
                default_cooldown_session_id: null,
                disc_code: "",
                obj_code: "",
                obj_name: "",
                level_n: 0,
              }
            : null,
        }
      : null,
  };
}

/**
 * ¿Esta fila de `workout_sessions` es una PIEZA (calentamiento / vuelta a la
 * calma) y no una sesión?
 *
 * Manda `piece_kind`, que es la columna que lo declara. La comprobación por
 * segmentos queda SOLO como red para las filas anteriores a que la columna
 * existiera (`piece_kind IS NULL`), y ahí sí vale la heurística vieja de "un
 * único segmento warmup|cooldown" — porque en aquel modelo una pieza no podía
 * tener más de uno. Para todo lo demás, una pieza de 4 series es una pieza.
 */
export function esPieza(
  pieceKind: string | null | undefined,
  segments: ReadonlyArray<{ segment_kind: string }>,
): boolean {
  if (pieceKind != null) {
    return ["warmup", "cooldown", "preparation", "activation"].includes(pieceKind);
  }
  return (
    segments.length === 1 &&
    (segments[0]!.segment_kind === "warmup" || segments[0]!.segment_kind === "cooldown")
  );
}

/**
 * Lista las sesiones compuestas (`kind='session'`) del usuario actual. Excluye
 * las sesiones que el dialog crea como "calentamiento/suave personalizado"
 * (heurística: sesión con 1 único segmento warmup|cooldown) — esas aparecen en
 * sus respectivos toggles.
 *
 * RLS ya filtra por `owner_user_id = auth.uid() OR owner_user_id IS NULL`.
 * Forzamos `owner_user_id` no nulo para excluir el seed.
 */
export async function getUserSessionsRaw(
  args: SessionQueryArgs,
  cookieList?: Array<{ name: string; value: string }>
): Promise<{ byDiscipline: SessionsByDiscipline[]; total: number }> {
  const supabase = cookieList ? createStaticClient(cookieList) : await createClient();

  let disciplineIdsFilter: number[] | null = null;
  if (args.disciplines.length > 0) {
    const { data: discRows } = await supabase
      .from("disciplines")
      .select("id, code")
      .in("code", args.disciplines);
    disciplineIdsFilter = (discRows ?? []).map((d) => d.id);
    if (disciplineIdsFilter.length === 0) {
      return { byDiscipline: [], total: 0 };
    }
  }

  const qTrim = args.q.trim();
  // PAGINADA (2026-08-22). Son las sesiones del entrenador y crecen con cada una
  // que guarda; sin `.range()` la lista dejaría de enseñar las suyas a partir de
  // la mil, en silencio y sin que nada lo delate. Ver `leerTodasLasPaginas`.
  const { filas: sessionRows, error: sessErr } = await leerTodasLasPaginas<{
    id: string;
    name: string;
    notes: string | null;
    discipline_id: number;
    total_duration_estimate_s: number | null;
    owner_user_id: string | null;
    piece_kind: string | null;
  }>((desde, hasta) => {
    let q = supabase
      .from("workout_sessions")
      .select(
        "id, name, notes, discipline_id, total_duration_estimate_s, owner_user_id, piece_kind",
      )
      .eq("kind", "session")
      .not("owner_user_id", "is", null);
    if (disciplineIdsFilter !== null) q = q.in("discipline_id", disciplineIdsFilter);
    if (qTrim.length > 0) q = q.ilike("name", `%${qTrim}%`);
    return q.order("id").range(desde, hasta);
  });
  if (sessErr) {
    console.error("[getUserSessions] error:", sessErr);
    return { byDiscipline: [], total: 0 };
  }
  if (sessionRows.length === 0) {
    return { byDiscipline: [], total: 0 };
  }

  const sessionIds = sessionRows.map((s) => s.id);

  // Segmentos de cada sesión: alimentan el conteo, la detección de
  // "calentamiento/suave personalizado" Y el resumen de bloques de la card
  // (`SessionBlocksSummary`). Una sola query batched por `.in(session_id)`
  // para TODAS las sesiones de la página — nunca N+1 (no se itera sesión a
  // sesión; ver `mapSegmentSummary` arriba para el porqué del select acotado).
  // PAGINADA (2026-08-22). El `.in()` acota el FILTRO, no el TOPE: N sesiones
  // traen muchos más de N segmentos, así que ésta cruza las mil antes que la de
  // arriba. Un segmento que no llega es una serie que desaparece de la ficha sin
  // que nada lo diga.
  const { filas: segRows, error: segErr } = await leerTodasLasPaginas<unknown>((desde, hasta) =>
    supabase
      .from("session_segments")
      .select(
        `id, session_id, position, segment_kind, custom_description,
       duration_seconds, volume_meters, notes,
       workouts (
         id, description, variation_index,
         workout_blocks (
           id, target_duration_seconds, target_volume_meters,
           zones ( code )
         )
       )`,
      )
      .in("session_id", sessionIds)
      .order("session_id")
      .order("position")
      .range(desde, hasta),
  );

  if (segErr) {
    console.error("[getUserSessions] segments error:", segErr);
  }

  const segmentsBySession = new Map<string, SessionSegmentSummary[]>();
  for (const raw of (segRows ?? []) as unknown as RawSegmentJoinRow[]) {
    const list = segmentsBySession.get(raw.session_id);
    if (list) {
      list.push(mapSegmentSummary(raw));
    } else {
      segmentsBySession.set(raw.session_id, [mapSegmentSummary(raw)]);
    }
  }
  for (const list of segmentsBySession.values()) {
    list.sort((a, b) => a.position - b.position);
  }

  // Catálogo de disciplinas.
  const { data: discAll } = await supabase
    .from("disciplines")
    .select("id, code, name, order_index");
  const discById = new Map<
    number,
    { code: string; name: string; order: number }
  >();
  for (const d of discAll ?? []) {
    discById.set(d.id, { code: d.code, name: d.name, order: d.order_index });
  }

  const byDiscMap = new Map<string, SessionsByDiscipline>();
  let total = 0;
  for (const s of sessionRows) {
    const segments = segmentsBySession.get(s.id) ?? [];
    // Excluye las PIEZAS (calentamiento / vuelta a la calma): tienen su propia
    // rejilla y no son sesiones.
    //
    // Antes esto era la heurística "1 solo segmento warmup|cooldown", del
    // modelo viejo en que una pieza era un único segmento. Sus calentamientos
    // reales tienen de 2 a 5 series (recompuestos en 20260812190000), así que
    // la heurística dejaba de reconocerlos justo cuando dejaban de ser
    // triviales: 46 piezas compuestas se colaban en el listado de sesiones
    // haciéndose pasar por sesiones completas. Ahora manda `piece_kind`, que es
    // la columna que declara qué es cada fila.
    if (esPieza(s.piece_kind, segments)) continue;
    const disc = discById.get(s.discipline_id);
    if (!disc) continue;
    const card: SessionCardData = {
      session_id: s.id,
      name: s.name,
      disc_code: disc.code,
      disc_name: disc.name,
      total_duration_estimate_s: s.total_duration_estimate_s,
      segment_count: segments.length,
      notes: s.notes,
      segments,
    };
    let bucket = byDiscMap.get(disc.code);
    if (!bucket) {
      bucket = {
        discipline: {
          code: disc.code,
          name: disc.name,
          order: disc.order,
        },
        total: 0,
        cards: [],
      };
      byDiscMap.set(disc.code, bucket);
    }
    bucket.cards.push(card);
    bucket.total += 1;
    total += 1;
  }

  const byDiscipline = Array.from(byDiscMap.values());
  byDiscipline.sort(
    (a, b) =>
      a.discipline.order - b.discipline.order ||
      a.discipline.name.localeCompare(b.discipline.name, "es"),
  );
  for (const d of byDiscipline) {
    d.cards.sort((a, b) => a.name.localeCompare(b.name, "es"));
  }
  return { byDiscipline, total };
}

export async function getUserSessions(
  args: SessionQueryArgs,
  userId?: string,
  cookieList?: Array<{ name: string; value: string }>
) {
  if (userId && cookieList) {
    return getUserSessionsCached(userId, args, cookieList);
  }
  return getUserSessionsRaw(args);
}

async function getUserSessionsCached(
  userId: string,
  args: SessionQueryArgs,
  cookieList: Array<{ name: string; value: string }>
) {
  "use cache";
  cacheTag(`library:sessions:${userId}`);
  cacheLife("minutes");
  return getUserSessionsRaw(args, cookieList);
}

/* -------------------------------------------------------------------------- */
/* Catalog sheet (hoja del catálogo)                                          */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño de una celda, con las métricas de dureza YA medidas y
 * persistidas (migración 20260802121122). Todas nullable: una estructura no
 * medible deja las columnas en NULL a propósito — información honesta, no un
 * cero falso. Las consume la curva de la celda (`LadderCurve`), que necesita
 * `density`/`continuity`/`pieces`/`recovery_amount` para reconstruir si la
 * densidad entró de verdad en la dureza (ver `densityIsReliable`).
 */
export interface CatalogPeldano {
  /** workouts.id — necesario para `togglePeldanoLock`. */
  id: number;
  /** variation_index. */
  idx: number;
  text: string;
  /**
   * PROCEDENCIA cruda de `workouts.source`. Se normaliza con
   * `asWorkoutSource` en el punto de pintado — aquí viaja tal cual porque en BD
   * conviven todavía los valores heredados y los NULL de antes del backfill.
   */
  source: string | null;
  peldano_locked: boolean;
  hardness: number | null;
  density: number | null;
  continuity: number | null;
  pieces: number | null;
  recovery_amount: number | null;
  /**
   * Volumen EN ZONA medido de ESTE peldaño (columna derivada `zone_amount`), en
   * `measure_unit`. Lo consume la barrita del Boceto B cuando la celda es
   * `dureza_ciega`/`creciente` y la dureza no representa el esfuerzo: entonces
   * la barra mide volumen en vez de dureza (ver `lib/library/ladder-bars.ts`).
   * Opcionales para no romper fixtures previos a esta lectura.
   */
  zone_amount?: number | null;
  measure_unit?: "s" | "m" | null;
}

/**
 * Alternativa COLGADA de una celda (migración 20260804193000): un workout con
 * `variation_index NULL` que cuelga de su peldaño semilla
 * (`parent_workout_id`). No es un peldaño — la espina sigue siendo de 10 — y
 * por eso NO viaja en `peldanos`: el popover la pinta indentada bajo su
 * semilla con [Promocionar]/[Descartar].
 */
export interface CatalogColgada {
  /** workouts.id de la colgada. */
  id: number;
  /** workouts.id del peldaño semilla del que cuelga. */
  parent_workout_id: number;
  text: string;
  /** Dureza medida y persistida (0–1) — la barrita del popover. */
  hardness: number | null;
  /** Volumen en zona medido (columna derivada `zone_amount`), en `measure_unit`. */
  zone_amount: number | null;
  measure_unit: "s" | "m" | null;
  /** `workouts.source` — 'llm_variation' pinta el tag "generada". */
  source: string | null;
}

/**
 * One row of data per workout_block for the catalog sheet view.
 * Columns of the sheet are pivoted from (zone × parent_code × obj_code).
 */
export interface CatalogSheetRow {
  id: number;                  // workout_blocks.id
  zone_code: string;           // e.g. "Z4"
  zone_order: number;
  parent_code: string;         // "desarrollo" | "mantenimiento"
  obj_code: string;            // sub-objetivo code
  obj_name: string;            // sub-objetivo display name
  obj_order: number;
  level_n: number;             // 1-10
  /** Block name (coach Excel title), if any. */
  name: string | null;
  /** Base variation (variation_index=1) notation text — for inline editing. */
  description: string | null;
  /** La ESPINA de la celda: peldaños con variation_index, ordenados por índice.
   *  Each entry carries peldano_locked so the editor can show per-step lock state.
   *  id is the workouts.id — required to call togglePeldanoLock server action. */
  peldanos: CatalogPeldano[];
  /**
   * Alternativas COLGADAS de la celda (variation_index NULL — no son
   * peldaños ni cuentan en `ladder_count`). Opcional para no romper fixtures
   * previos al modelo; ausente ≡ vacío.
   */
  colgadas?: CatalogColgada[];
  target_volume_meters: number | null;
  target_duration_seconds: number | null;
  /** Canonical zone volume from coach Excel — minutes-in-zone (time disciplines). */
  zone_volume_seconds: number | null;
  /** Canonical zone volume from coach Excel — meters-in-zone (distance disciplines). */
  zone_volume_meters: number | null;
  /** Count of workouts (ladder steps) attached to this block. */
  ladder_count: number;
  // ── F4: familia / override state ─────────────────────────────────────────
  /** UUID of the workout_family this block belongs to, or null if standalone. */
  family_id: string | null;
  /** True when this level was manually overridden and is no longer auto-derived. */
  level_locked: boolean;
  // ── D4.3: dureza de la escalera, ya medida en BD ─────────────────────────
  /** Mecánica dominante de la escalera. null con < 2 peldaños medibles. */
  progression_mechanic: ProgressionMechanic | null;
  /** Dureza del último peldaño medible − la del primero (con signo).
   *  null con < 2 peldaños medibles. Es lo que colorea el mapa de calor. */
  hardness_span: number | null;
  /**
   * QUÉ ES esta progresión, según la semántica sembrada en el jsonb
   * `workout_blocks.progression_semantics` (322 de 462 celdas): esqueleto (lo
   * que NO cambia), perilla (lo que sí), dirección, y los flags de honestidad
   * que dicen cuándo la dureza medida miente.
   *
   * Ya PARSEADA con `parseProgressionSemantics` ("ante la duda, null"): el
   * cliente nunca ve el jsonb crudo. `null` en las 140 celdas sin semántica —
   * y ahí la rejilla no pinta ningún aviso: cero ruido.
   *
   * Opcional para no romper fixtures previos al campo; ausente ≡ null.
   */
  progression_semantics?: ProgressionSemantics | null;
}

/**
 * `progression_mechanic` llega de PostgREST como `string | null` (la columna
 * es `text` con un CHECK). Se estrecha contra la lista canónica en vez de
 * castear a ciegas: si alguien añadiera un valor nuevo en BD sin tocar el
 * tipo, la vista lo trataría como «sin mecánica» en vez de mentir.
 */
function toProgressionMechanic(value: unknown): ProgressionMechanic | null {
  return typeof value === "string" &&
    (PROGRESSION_MECHANICS as readonly string[]).includes(value)
    ? (value as ProgressionMechanic)
    : null;
}

/** Columnas de la hoja SIN la semántica (fallback si la columna no está). */
const SHEET_SELECT_BASE =
  "id, name, target_volume_meters, target_duration_seconds, zone_volume_seconds, zone_volume_meters, family_id, level_locked, progression_mechanic, hardness_span, disciplines!inner(code), zones!inner(code, order_index), objectives!inner(code, name, order_index, parent_code), athlete_levels!inner(n), workouts(id, description, variation_index, parent_workout_id, source, zone_amount, measure_unit, peldano_locked, hardness, density, continuity, pieces, recovery_amount)";

/**
 * Lo mismo + `progression_semantics`, que es lo que el Boceto B necesita para
 * enseñar la progresión como el coach la piensa (esqueleto + perilla) y para
 * saber cuándo la barrita de dureza NO puede pintarse como si midiera esfuerzo.
 *
 * DEFENSIVO, mismo patrón que `loadCatalogIndex`: un despliegue sin esa columna
 * responde 42703, y sin este fallback la hoja ENTERA del catálogo se serviría
 * vacía por una columna que solo alimenta una decoración honesta. Se reintenta
 * sin ella y la rejilla cae al comportamiento de siempre.
 *
 * **NO es un andamio pendiente de retirar.** La columna está desplegada desde
 * el 2026-08-05 (`20260805152440_progression_semantics.sql`, y figura en
 * `lib/database.types.ts`, que se genera contra la base real), así que en
 * producción la primera pasada gana SIEMPRE y esta rama no cuesta nada. Lo que
 * cubre es el otro caso: un entorno reconstruido o adelantado en el que la
 * columna todavía no esté. Revisado el 2026-08-24.
 */
const SHEET_SELECT_SEMANTICS = SHEET_SELECT_BASE.replace(
  "hardness_span,",
  "hardness_span, progression_semantics,",
);

const SHEET_SELECTS = [SHEET_SELECT_SEMANTICS, SHEET_SELECT_BASE] as const;

/**
 * Resultado de `getCatalogSheet`/`getCatalogSheetRaw`. Regla 2
 * (audit/errores-tragados-como-vacio, engram proyecto entrenos-online): la
 * hoja del catálogo DECORA una pantalla que ya existe (`/library?type=block`)
 * — un fallo de lectura no debe tirar la página, pero tampoco puede
 * indistinguirse de "esta disciplina no tiene contenido todavía".
 */
export interface CatalogSheetResult {
  rows: CatalogSheetRow[];
  /**
   * `true` = la lectura falló por un motivo REAL (57014, conexión…), no por
   * "columna `progression_semantics` ausente" (`isMissingColumnError`, que
   * sigue degradando en silencio como hasta ahora — eso NO es un fallo).
   * `rows` queda `[]` en ese caso, pero un `[]` con `readError: true` NO
   * significa "sin bloques": significa "no se pudo leer". La interfaz debe
   * pintar el aviso en vez de dejar que se lea como catálogo vacío.
   */
  readError: boolean;
}

export async function getCatalogSheetRaw(
  userId: string,
  disc: LadderDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetResult> {
  const client = createStaticClient(cookieList);

  /* ── PAGINADA (2026-08-22) ────────────────────────────────────────────────
     Aquí no había `.range()`, y ésta es LA hoja del catálogo: alimenta
     `/library?type=block`, la rejilla de la celda y los dos caminos del
     copiloto. Con 502 bloques hoy no cortaba, pero PostgREST corta en 1.000 sin
     avisar —devuelve 200 con menos filas— y encima esto vive detrás de un
     `"use cache"`, así que una lectura truncada se quedaría cacheada minutos.

     Es exactamente el fallo que esta misma semana produjo dos cifras falsas,
     una medida sobre el 29% del catálogo. Que la disciplina mayor tenga hoy 226
     bloques no es una defensa: es el margen que queda hasta que mienta.

     El `.order("id")` NO es decorativo. Sin un orden total, PostgREST no
     garantiza el mismo reparto entre páginas y una fila puede salir dos veces o
     ninguna — que es la forma silenciosa de romper esto mismo. */
  const run = (sel: string, desde: number, hasta: number) =>
    client
      .from("workout_blocks")
      .select(sel)
      .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`)
      .eq("disciplines.code", disc)
      .order("id")
      .range(desde, hasta);

  /* El fallback defensivo sobrevive a la paginación, y con UN matiz que no es
     menor: se repagina ENTERO con el select de siempre en vez de continuar
     donde se quedó. Mezclar páginas de los dos selects dejaría una hoja mitad
     con esqueleto y mitad sin — un dato parcial servido como si fuera el dato,
     que es justo lo que esto viene a impedir. Un despliegue sin la columna es
     raro y una relectura completa ahí es barata. */
  let error: string | null = null;
  let data: unknown[] = [];
  for (const select of SHEET_SELECTS) {
    const paginado = await leerTodasLasPaginas<unknown>((desde, hasta) =>
      run(select, desde, hasta),
    );
    if (paginado.error === null) {
      data = paginado.filas;
      error = null;
      break;
    }
    error = paginado.error;
    // `isMissingColumnError` mira el CÓDIGO (42703), no el texto: si la columna
    // no está desplegada se degrada en silencio como siempre; cualquier otro
    // fallo (57014, conexión) es un fallo de verdad y no se reintenta.
    if (!isMissingColumnError({ code: paginado.codigo ?? "", message: paginado.error })) break;
    console.warn(
      "[getCatalogSheet] progression_semantics no desplegada todavía — la hoja se sirve sin esqueleto/perilla",
    );
  }

  // UN FALLO SE VE COMO FALLO. Un `[]` con `readError: true` NO significa «sin
  // bloques»: significa «no se pudo leer», y la pantalla pinta el aviso en vez
  // de dejarlo pasar por catálogo vacío. Es la regla 2 de la casa y sobrevive
  // intacta a la paginación — con el matiz de que ahora un fallo en la SEGUNDA
  // página también llega aquí, en vez de devolver media hoja como si fuera toda.
  if (error) {
    console.error("[getCatalogSheet] error:", error);
    return { rows: [], readError: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data ?? []).map((row: any) => {
    // PostgREST returns joins as single objects or arrays — handle both shapes.
    const zone = Array.isArray(row.zones) ? row.zones[0] : row.zones;
    const obj = Array.isArray(row.objectives) ? row.objectives[0] : row.objectives;
    const level = Array.isArray(row.athlete_levels) ? row.athlete_levels[0] : row.athlete_levels;
    const workouts = Array.isArray(row.workouts) ? row.workouts : [];

    // ESPINA vs COLGADAS (migración 20260804193000): la rejilla y la escalera
    // solo ven la espina; sin este corte una colgada (variation_index NULL)
    // ordenaría primera con `?? 0` y se colaría como peldaño base de la celda.
    const { spine, hanging } = splitSpineAndHanging(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      workouts as any as Array<{
        id: number;
        variation_index: number | null;
        parent_workout_id: number | null;
      }>,
    );

    // Base variation (variation_index=1, else lowest index) holds the notation
    // text the coach typed — used to pre-fill the inline cell editor.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sortedWorkouts = spine as any[];
    const baseWorkout = sortedWorkouts[0];
    const peldanos: CatalogPeldano[] = sortedWorkouts
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((w: any) => ({
        id: w.id as number,
        idx: w.variation_index as number,
        text: ((w.description as string | null) ?? "").trim(),
        source: (w.source as string | null) ?? null,
        peldano_locked: (w.peldano_locked as boolean | null) ?? false,
        hardness: (w.hardness as number | null) ?? null,
        density: (w.density as number | null) ?? null,
        continuity: (w.continuity as number | null) ?? null,
        pieces: (w.pieces as number | null) ?? null,
        recovery_amount: (w.recovery_amount as number | null) ?? null,
        zone_amount:
          w.zone_amount === null || w.zone_amount === undefined
            ? null
            : Number(w.zone_amount),
        measure_unit:
          w.measure_unit === "s" || w.measure_unit === "m"
            ? (w.measure_unit as "s" | "m")
            : null,
      }))
      .filter((p: CatalogPeldano) => p.text.length > 0);

    const colgadas: CatalogColgada[] = (hanging as any[]) // eslint-disable-line @typescript-eslint/no-explicit-any
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((w: any) => ({
        id: w.id as number,
        parent_workout_id: w.parent_workout_id as number,
        text: ((w.description as string | null) ?? "").trim(),
        hardness: (w.hardness as number | null) ?? null,
        zone_amount:
          w.zone_amount === null || w.zone_amount === undefined
            ? null
            : Number(w.zone_amount),
        measure_unit:
          w.measure_unit === "s" || w.measure_unit === "m"
            ? (w.measure_unit as "s" | "m")
            : null,
        source: (w.source as string | null) ?? null,
      }))
      .filter((c: CatalogColgada) => c.text.length > 0);

    return {
      id: row.id as number,
      zone_code: (zone?.code as string) ?? "",
      zone_order: (zone?.order_index as number) ?? 0,
      parent_code: (obj?.parent_code as string) ?? "",
      obj_code: (obj?.code as string) ?? "",
      obj_name: (obj?.name as string) ?? "",
      obj_order: (obj?.order_index as number) ?? 0,
      level_n: (level?.n as number) ?? 0,
      name: (row.name as string | null) ?? null,
      description: (baseWorkout?.description as string | null) ?? null,
      peldanos,
      colgadas,
      target_volume_meters: (row.target_volume_meters as number | null) ?? null,
      target_duration_seconds: (row.target_duration_seconds as number | null) ?? null,
      zone_volume_seconds: (row.zone_volume_seconds as number | null) ?? null,
      zone_volume_meters: (row.zone_volume_meters as number | null) ?? null,
      // Solo la ESPINA cuenta como escalera — las colgadas no son peldaños.
      ladder_count: spine.length,
      // F4: familia / override state
      family_id: (row.family_id as string | null) ?? null,
      level_locked: (row.level_locked as boolean | null) ?? false,
      // D4.3: dureza de la escalera (columnas derivadas, ya al día en BD).
      progression_mechanic: toProgressionMechanic(row.progression_mechanic),
      hardness_span:
        row.hardness_span === null || row.hardness_span === undefined
          ? null
          : Number(row.hardness_span),
      // Jsonb: llega como `unknown`. Se lee con el MISMO parser que usa el motor
      // (`ante la duda, null`) para que la rejilla y el generador no puedan
      // discrepar sobre qué es una celda. Ver progression-semantics.ts.
      progression_semantics: parseProgressionSemantics(row.progression_semantics),
    };
  });
  return { rows, readError: false };
}

async function getCatalogSheetCached(
  userId: string,
  disc: LadderDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetResult> {
  "use cache";
  // Busted by any block mutation (same broad tag as coverage matrix).
  cacheTag(`library:blocks:${userId}`);
  // Narrow tag for per-disc invalidation if needed.
  cacheTag(`library:sheet:${userId}:${disc}`);
  cacheLife("minutes");
  return getCatalogSheetRaw(userId, disc, cookieList);
}

/**
 * Returns all blocks for a discipline, shaped for the catalog sheet (hoja).
 * Cached with `library:blocks:{userId}` — busted by any block mutation.
 * Always requires cookieList for RLS-safe cookie injection.
 *
 * `result.readError` distingue "sin bloques" de "no se pudo leer" — ver
 * `CatalogSheetResult`. NOTA: al ir detrás de "use cache", un `readError`
 * también queda cacheado unos minutos (`cacheLife("minutes")`) — mismo
 * comportamiento que ya tenía el `[]` silencioso de antes, ahora honesto.
 */
export async function getCatalogSheet(
  userId: string,
  disc: LadderDisc,
  cookieList: Array<{ name: string; value: string }>
): Promise<CatalogSheetResult> {
  return getCatalogSheetCached(userId, disc, cookieList);
}
