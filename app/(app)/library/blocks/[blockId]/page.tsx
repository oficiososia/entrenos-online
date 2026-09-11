/**
 * Block detail page — server component.
 *
 * Fetches the block (RLS-scoped to coach's own + canonical), tags, and the
 * cached-variations count, then renders the BANCO DE TRABAJO del bloque.
 *
 * Routes:
 *   /library/blocks/[blockId]
 *
 * LAYOUT (banco de trabajo a 2 columnas en `lg:`, apilado en móvil):
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ Cabecera a lo ancho: nombre · badges de coordenada · acciones │
 *   ├───────────────────────────────┬──────────────────────────────┤
 *   │ REJILLA DE LA CELDA (~62%)    │ Panel pegajoso (~38%)        │
 *   │ (protagonista, lo primero)    │ Calentamiento y vuelta a la  │
 *   │ ───────────────────────────   │ calma — y, sin peldaños, la  │
 *   │ TUS PELDAÑOS                  │ estructura suelta            │
 *   │ su texto, tal cual            │                              │
 *   └───────────────────────────────┴──────────────────────────────┘
 *
 * Antes eran 7 `<section className="mb-8">` apiladas: 224px solo de huecos y lo
 * que el coach compara fila a fila empujado fuera de la pantalla. Todo lo que
 * se consulta (en vez de compararse) vive en el panel lateral; cada panel
 * ENVUELVE el componente que ya existía, ninguna lógica interna cambió.
 *
 * QUIÉN MANDA EN LA COLUMNA PRINCIPAL (2026-08-20). Mandaba la ESCALERA DE
 * PROGRESIÓN y ahora manda la REJILLA, por encargo suyo: «la escalera de
 * progresión va fuera» y «subimos arriba la rejilla de la celda» — porque «la
 * escalera es la interpretación de la nueva rejilla». Debajo de la rejilla
 * quedan SUS PELDAÑOS, que no son la escalera: son su texto tal como lo tecleó,
 * que la rejilla no enseña (escribe la casilla en nuestro idioma y lo suyo solo
 * lo pone en un `title`). Ver el comentario del propio `<div>` del banco.
 *
 * SCROLL: el layout de la biblioteca (`app/(app)/library/layout.tsx` →
 * `LibraryWorkspace`) fija la altura y recorta (`overflow-hidden`), así que cada
 * página hija es dueña de su propio scroll — igual que la hoja del catálogo. Por
 * eso el contenedor raíz es `h-full overflow-y-auto`: además de hacer posible el
 * panel `sticky`, arregla que el contenido por debajo del pliegue quedara
 * recortado e inalcanzable. Y por eso el `sticky` va a `top-4` y no a
 * `top-[var(--header-height)]`: el contenedor de scroll YA empieza por debajo de
 * la cabecera de la app, así que el offset del header sería un hueco muerto.
 *
 * EDICIÓN DE LAPS (notación a mano): esta vista de detalle es de SOLO LECTURA por
 * diseño (`BlockDetailStructureView` / `BlockLadderView` solo pintan). La edición
 * a mano de la notación de un peldaño vive en la HOJA DEL CATÁLOGO
 * (`components/library/catalog-sheet.tsx` → `SingleCellEditor`, que usa
 * `NotationInput` + `upsertCatalogCell` con re-parseo server-side). El editor de
 * celda enlaza aquí vía "Detalle"; desde aquí se vuelve a la hoja para editar.
 * No se duplica el editor en el detalle. (Para piezas DICTADAS por voz, la
 * notación se edita en `WorkoutSplitCard` con re-parseo cliente vía
 * `lib/workouts/reparse-laps.ts` antes de guardar.)
 */

import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, Ruler, Sparkles } from "lucide-react";
import { connection } from "next/server";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";
import {
  formatDuration,
  formatVolume,
  MEDIDA_MINIMA_CREIBLE_M,
  MEDIDA_MINIMA_CREIBLE_S,
} from "@/lib/format";
import {
  nombreParaMostrar,
  rasgoDeLaEscalera,
  tituloDeCoordenada,
} from "@/lib/library/nombre-de-celda";
import {
  procedenciaDeCelda,
  tituloDeLosPeldanos,
} from "@/lib/library/procedencia-de-celda";

import { BlockDetailStructureView } from "@/components/library/block-detail-structure-view";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import { contextoDeEjecucion } from "@/lib/workouts/contexto-ejecucion";
import {
  pieceToTrainingPeaks,
  type DisciplineCode as CopyDisciplineCode,
  type PieceSegment,
  type TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import {
  bandaDeCalentamiento,
  resolveScaledWarmupSegments,
  scalingConfigForDiscipline,
  type WarmupMeasureUnit,
} from "@/lib/library/warmup-cooldown-resolver";
import {
  contarActivaciones,
  valorarPiezas,
  type PiezaCandidata,
} from "@/lib/library/warmup-picker";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";
import { BlockLadderView, type LadderRung } from "@/components/library/block-ladder-view";
import { EscaladoDeLaFamilia } from "@/components/library/family-scaling-rule-trigger";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import type { StructureStatus } from "@/lib/workouts/structure";
import {
  BlockWarmupCooldownPicker,
  type WarmupCooldownOption,
  type WarmupSeriesPreview,
} from "@/components/library/block-warmup-cooldown-picker";
import { ExpertReviewButton } from "@/components/library/expert-review-button";
import { WarmupAgentPanel } from "@/components/library/warmup-agent-panel";
import { CatalogReadErrorBanner } from "@/components/library/catalog-read-error-banner";
import { CellMatrixPanel } from "@/components/library/cell-matrix-panel";

interface BlockDetailPageProps {
  params: Promise<{ blockId: string }>;
}

const KNOWN_DISC = new Set<DisciplineCode>(["natacion", "ciclismo", "carrera"]);
const KNOWN_ZONES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);

function isDisciplineCode(v: string): v is DisciplineCode {
  return KNOWN_DISC.has(v as DisciplineCode);
}
function isZoneCode(v: string): v is ZoneCode {
  return KNOWN_ZONES.has(v as ZoneCode);
}

type ProposalSource = "coach" | "ai" | "imported" | null;
function asProposalSource(v: string | null): ProposalSource {
  if (v === "coach" || v === "ai" || v === "imported") return v;
  return null;
}

/** Título pequeño de una pestaña del panel lateral. */
function PaneTitle({
  children,
  hint,
}: {
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="mb-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {children}
      </h3>
      {hint ? (
        <p className="mt-1 text-xs leading-snug text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export default async function BlockDetailPage({ params }: BlockDetailPageProps) {
  // connection() ensures this page is NEVER served from any prerender or dev cache.
  // With cacheComponents: true (PPR active), Next.js may attempt to prerender the
  // static shell before auth cookies are available, causing requireUser() to run
  // in an anonymous context → block fetch returns null → notFound().
  // Calling connection() first tells the runtime: wait for a real request.
  await connection();

  await requireUser();
  const { blockId: blockIdRaw } = await params;
  const blockId = Number.parseInt(blockIdRaw, 10);
  if (!Number.isFinite(blockId) || blockId <= 0) notFound();

  const supabase = await createClient();

  // 1. Fetch the block (RLS scopes to: owner_user_id = auth.uid() OR canonical).
  const { data: block, error: blockErr } = await supabase
    .from("workout_blocks")
    .select(
      [
        "id",
        "name",
        "owner_user_id",
        "discipline_id",
        "zone_id",
        "level_id",
        "objective_id",
        "notes",
        "structure",
        "progression_rules",
        "progression_proposal_source",
        "progression_rules_accepted_at",
        "target_duration_seconds",
        "target_volume_meters",
        "zone_volume_seconds",
        "zone_volume_meters",
        "default_warmup_session_id",
        "default_cooldown_session_id",
        "is_whole_workout",
        "family_id",
        "disciplines(code, name)",
        "zones(code)",
        "athlete_levels(n)",
        "objectives(code, name)",
      ].join(", "),
    )
    .eq("id", blockId)
    .maybeSingle();

  // «La consulta falló» NO es «esta página no existe». Con `notFound()` para
  // los dos casos, un timeout de RLS —la causa de fondo que sigue abierta— se
  // le servía al entrenador como un 404: buscaría el bloque perdido en vez de
  // reintentar. El bloque que de verdad no existe sigue siendo 404.
  if (blockErr) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <CatalogReadErrorBanner
          titulo={`No se ha podido leer el bloque #${blockId}`}
          queFallo={[`La consulta del bloque falló: ${blockErr.message}`]}
        />
        <p className="text-sm text-muted-foreground">
          El bloque puede existir perfectamente: lo que ha fallado es la lectura.
        </p>
      </main>
    );
  }
  if (!block) notFound();

  // Embedded relations may come back as object or array (PostgREST one-to-one).
  type Embed<T> = T | T[] | null;
  function pick<T>(e: Embed<T>): T | null {
    if (e === null || e === undefined) return null;
    if (Array.isArray(e)) return e[0] ?? null;
    return e;
  }

  const b = block as unknown as {
    id: number;
    /** Nombre propio del bloque. EXISTE desde `20260619120000` y esta pantalla
     *  no lo leía: pintaba siempre la primera línea de `notes`, así que una
     *  nota técnica de migración salía de titular a tamaño de portada. */
    name: string | null;
    owner_user_id: string | null;
    notes: string | null;
    structure: unknown;
    progression_rules: unknown;
    progression_proposal_source: string | null;
    progression_rules_accepted_at: string | null;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    /** Volumen CANÓNICO de zona (Excel del entrenador) — precede a `target_*`
     *  para escalar el calentamiento/vuelta a la calma (§2.1, mismo criterio
     *  que `lib/library/catalog-volume.ts`). */
    zone_volume_seconds: number | null;
    zone_volume_meters: number | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    /** `true` = el entrenador ha dicho que este bloque ES la sesión entera:
     *  ni calentamiento ni vuelta a la calma, y a propósito. Sin esta columna,
     *  las dos piezas en NULL significaban a la vez «no lleva» y «todavía no se
     *  las has puesto». Ver `lib/library/entreno-completo.ts`. */
    is_whole_workout: boolean | null;
    family_id: string | null;
    disciplines: Embed<{ code: string; name: string }>;
    zones: Embed<{ code: string }>;
    athlete_levels: Embed<{ n: number }>;
    objectives: Embed<{ code: string; name: string }>;
  };

  const disc = pick(b.disciplines);
  const zone = pick(b.zones);
  const level = pick(b.athlete_levels);
  const objective = pick(b.objectives);

  /* ── EL TÍTULO: LO QUE EL BLOQUE ES, NO SU NÚMERO DE FILA ─────────────────
     `Bloque #3` era el identificador interno colado en el sitio del título, y
     lo enseñaban 376 de los 502 bloques. El respaldo anterior era peor todavía:
     cuando no había nombre se pintaba la primera línea de `notes`, y ahí viven
     notas de migración —una de 1.294 caracteres— que se comían la pantalla.

     Ahora: manda su nombre si es un nombre de verdad
     (`nombreParaMostrar` descarta la coordenada disfrazada y, desde hoy,
     también la notación cruda del peldaño). Si no lo hay, se compone una frase
     con lo que el bloque ES. El número interno NO aparece: vive en el `title`,
     para soporte. `displayName` se completa más abajo, en cuanto se conocen los
     peldaños — el rasgo de la serie principal solo se dice si vale para TODA la
     escalera. */
  const { texto: nombreSuyo } = nombreParaMostrar(
    b.name,
    zone?.code ?? "",
    objective?.code ?? "",
  );
  const isCanonical = b.owner_user_id === null;

  // Ids del calentamiento/vuelta a la calma POR DEFECTO de este bloque (si los
  // hay) — se resuelven a texto pegable más abajo (§2.1), para que "Copiar
  // bloques/descripción" produzca la SESIÓN COMPLETA por defecto.
  const warmupSessionId = b.default_warmup_session_id;
  const cooldownSessionId = b.default_cooldown_session_id;

  // 2. Variations count + ALL workouts (ladder) + tags + warmup/cooldown catalog. Run in parallel.
  const [
    workoutsRes,
    tagsRes,
    warmupRes,
    cooldownRes,
    warmupPieceRes,
    cooldownPieceRes,
    candidateSegmentsRes,
  ] = await Promise.all([
    // La escalera del block = su ESPINA (variation_index 1..10). Las
    // alternativas colgadas (variation_index NULL, migración 20260804193000)
    // no son peldaños: viven en el popover de su celda en la hoja del
    // catálogo, no aquí.
    supabase
      .from("workouts")
      .select(
        "id, variation_index, description, structure, structure_status, parent_workout_id, source",
      )
      .eq("block_id", blockId)
      .not("variation_index", "is", null)
      .order("variation_index", { ascending: true }),
    supabase
      .from("workout_tag_assignments")
      .select("workout_tags(code, label, dimension)")
      .eq("block_id", blockId),
    // El calentamiento se partió en preparación + activación (20260805190000),
    // pero este selector seguía pidiendo solo `warmup` y por eso las 46 piezas
    // sembradas del histórico (20260806100000) eran invisibles. Mientras el
    // bloque tenga un ÚNICO hueco (`default_warmup_session_id`), los tres
    // sabores comparten selector y se distinguen por etiqueta.
    supabase
      .from("workout_sessions")
      .select(
        "id, name, piece_kind, total_duration_estimate_s, discipline_id, historical_uses, disciplines(code)",
      )
      .in("piece_kind", ["warmup", "preparation", "activation"])
      .order("name"),
    supabase
      .from("workout_sessions")
      .select(
        "id, name, total_duration_estimate_s, discipline_id, historical_uses, disciplines(code)",
      )
      .eq("piece_kind", "cooldown")
      .order("name"),
    // §2.1 — segmentos del calentamiento por defecto, para el texto de copiar.
    // Mismo shape de embed que `fetchPeriodizationById` (lib/periodization/queries.ts)
    // usa para session_segments→workouts, aquí reducido a structure+texto +
    // duration_seconds/volume_meters (§2.2: hacen falta como `originalAmount`
    // para escalar la pieza al tamaño de ESTE bloque).
    warmupSessionId
      ? supabase
          .from("session_segments")
          .select(
            "position, custom_description, duration_seconds, volume_meters, swim_role, workouts(structure, description)",
          )
          .eq("session_id", warmupSessionId)
          .order("position", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    cooldownSessionId
      ? supabase
          .from("session_segments")
          .select(
            "position, custom_description, duration_seconds, volume_meters, swim_role, workouts(structure, description)",
          )
          .eq("session_id", cooldownSessionId)
          .order("position", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    // Series de TODAS las piezas candidatas, para poder valorar cuáles le pegan
    // a este bloque por TAMAÑO y por ZONA (`lib/library/warmup-picker.ts`).
    // Sin esto el selector solo sabe el nombre de cada pieza — que es como se
    // llegó a que 340 bloques de bici y carrera compartan una sola.
    supabase
      .from("session_segments")
      .select(
        // `custom_description` entra para poder contar las activaciones con las
        // TRES señales de `contarActivaciones` y no con una sola — la tercera
        // lee la zona de SU notación, que es donde vive.
        "session_id, volume_meters, duration_seconds, swim_role, custom_description",
      )
      .in("segment_kind", ["warmup", "cooldown"]),
  ]);

  /**
   * LO QUE FALLÓ, DICHO. Ninguna de estas consultas miraba su `error`, así que
   * un fallo de lectura salía por pantalla como un hueco: «este bloque no tiene
   * peldaños aún», «no hay calentamientos en tu catálogo», «0 variaciones». Es
   * el patrón que este proyecto persigue (12 instancias catalogadas) y aquí
   * había seis más. No corta la página —lo que sí se pudo leer se enseña— pero
   * el aviso dice QUÉ parte no es de fiar.
   */
  const lecturasFallidas = (
    [
      [workoutsRes.error, "los peldaños de la escalera"],
      [warmupRes.error, "el catálogo de calentamientos"],
      [cooldownRes.error, "el catálogo de vueltas a la calma"],
      [warmupPieceRes.error, "las series del calentamiento asociado"],
      [cooldownPieceRes.error, "las series de la vuelta a la calma asociada"],
      [candidateSegmentsRes.error, "los tamaños de las piezas candidatas (el orden del selector será por nombre)"],
      [tagsRes.error, "las etiquetas del bloque"],
    ] as const
  )
    .filter(([err]) => err != null)
    .map(([err, que]) => `No se ha podido leer ${que}: ${err!.message}`);

  // §2.1 — calentamiento/vuelta a la calma por defecto, resueltos a texto
  // pegable (dual laps+description). `pieceToTrainingPeaks` trata el shape
  // mínimo de `session_segments`: si el segmento referencia un `workout` usa
  // su `structure`/`description`; si no, su `custom_description` suelto (el
  // caso de HOY para toda pieza sembrada — ver docstring del propio helper).
  // Disciplina de la pieza = la del BLOQUE: las piezas compartidas bici/
  // carrera (discipline_id NULL) no llevan estilo/material que formatear
  // distinto por disciplina, así que reusar `disc.code` es seguro.
  type SegRow = {
    position: number;
    custom_description: string | null;
    duration_seconds: number | null;
    volume_meters: number | null;
    workouts: { structure: unknown; description: string | null } | Array<{
      structure: unknown;
      description: string | null;
    }> | null;
  };

  const pieceDiscipline =
    disc?.code && isDisciplineCode(disc.code) ? (disc.code as CopyDisciplineCode) : null;

  // §2.2 — ESCALADO DEL CALENTAMIENTO AL TAMAÑO DE ESTE BLOQUE (peldaño).
  // `lib/library/warmup-cooldown-resolver.ts` tenía las funciones puras desde
  // 2026-08-10 sin ningún caller: `default_warmup_session_id` apunta a UNA
  // pieza fija, la MISMA en los 10 niveles de la familia (medido: un N1 de
  // natación calentaba 850m para nadar 475m, el 179%). Se escala lo que se
  // SIRVE aquí, no lo que hay en `session_segments` — la fila en BD no cambia.
  //
  // `mainAmount` = el volumen del PRINCIPAL de ESTE bloque concreto, con la
  // MISMA precedencia que `lib/library/catalog-volume.ts` (zona canónica del
  // Excel del entrenador, si no el objetivo del bloque) — instrucción
  // explícita del encargo: "usar la misma precedencia que catalog-volume.ts".
  const scaling = pieceDiscipline ? scalingConfigForDiscipline(pieceDiscipline) : null;
  const mainAmount = scaling
    ? mainAmountForScaling(
        {
          zone_volume_seconds: b.zone_volume_seconds,
          zone_volume_meters: b.zone_volume_meters,
          target_volume_meters: b.target_volume_meters,
          target_duration_seconds: b.target_duration_seconds,
        },
        scaling.measure,
      )
    : null;

  /**
   * VUELTA A LA CALMA: NO se escala aquí. El mecanismo (`resolveScaledWarmupPiece`)
   * sirve igual para cooldown, pero el autor de `warmup-cooldown-resolver.ts`
   * calibró `SWIM_WARMUP_SCALING`/`BIKE_RUN_WARMUP_SCALING` contra ratios
   * REALES de piezas de CALENTAMIENTO (44,7%/57,9% en natación, 34,9%-7,7% en
   * bici/carrera) — no hay una calibración equivalente para vuelta a la
   * calma, y "el coach ajusta estos valores" (CLAUDE.md, parámetros de
   * doctrina configurables): reutilizar el ratio de calentamiento le
   * pondría en boca del coach un número que él no ha fijado. Se sirve el
   * original tal cual, sin fingir precisión que no hay.
   *
   * Escala la pieza de calentamiento ENTERA (sus N series) UNA sola vez — el
   * resultado alimenta TANTO el texto que compone `pieceToTrainingPeaks` como
   * la nota numérica del panel "Calent./Vuelta" (más abajo), para que nunca
   * puedan mostrar cifras distintas entre sí. `totalAmount` es la cantidad
   * REALMENTE alcanzada tras reescribir la notación (redondeo a 25m/1' por
   * tramo, con suelo — `roundToUnit` en el resolutor): puede ser MAYOR que el
   * target bruto de `scaleWarmupAmountToMain` cuando los tramos de activación
   * ya están en su unidad mínima y no pueden encoger más — mostrar el target
   * bruto en vez de esto sería, precisamente, el número que no coincide con lo
   * que se sirve.
   *
   * N SERIES (2026-08-12): antes se rendía en cuanto la pieza tenía más de un
   * segmento, porque escalar cada uno contra el mismo `mainAmount` inflaba el
   * total tantas veces como series. `resolveScaledWarmupSegments` aplica el
   * ratio UNA vez al total de la pieza y lo reparte entre las series en
   * proporción — que es como el entrenador escribe de verdad sus
   * calentamientos grandes (añadir series, nunca alargar una).
   *
   * Si CUALQUIER segmento referencia un `workout` con su propia `structure`
   * (árbol de pasos), la pieza entera queda fuera de alcance: el resolutor solo
   * reescribe notación de texto.
   */
  function scaleWarmupRows(
    rows: SegRow[] | null,
  ): { original: number; result: ReturnType<typeof resolveScaledWarmupSegments> } | null {
    if (!scaling || mainAmount == null) return null;
    const sorted = (rows ?? []).slice().sort((a, b) => a.position - b.position);
    if (sorted.length === 0) return null;
    const inputs: Array<{ text: string; amount: number; swimRole: string | null }> = [];
    for (const row of sorted) {
      const w = pick(row.workouts as Embed<{ structure: unknown; description: string | null }>);
      if (w) return null;
      const amount = scaling.measure === "meters" ? row.volume_meters : row.duration_seconds;
      if (amount == null || !(amount > 0)) return null;
      inputs.push({
        text: row.custom_description ?? "",
        amount,
        swimRole: (row as SegRow & { swim_role?: string | null }).swim_role ?? null,
      });
    }
    const result = resolveScaledWarmupSegments({
      segments: inputs,
      mainAmount,
      // La ZONA del principal decide la activación (Z1 no lleva, Z2+ sí). Sin
      // pasarla, el resolutor no toca la activación — que es exactamente lo
      // que pasaba antes: la regla existía y no la ejecutaba nadie.
      mainZone: zone?.code ?? null,
      measure: scaling.measure,
      config: scaling.config,
    });
    return { original: result.totalOriginal, result };
  }
  const warmupScaled = scaleWarmupRows(warmupPieceRes.data as SegRow[] | null);

  /**
   * `servedIndexes` es el subconjunto de series que el ajuste deja servir, por
   * índice dentro del array YA ORDENADO por `position`.
   *
   * OJO al cambio de contrato (2026-08-14): el ajuste ya no reescribe el texto
   * de cada serie — elige CUÁNTAS de sus series se sirven, que es su mecanismo
   * (*"un calentamiento grande se hace añadiendo series"*). Así que aquí se
   * FILTRAN filas, no se sustituyen textos. El texto que se copia es siempre el
   * que él escribió.
   */
  function toPieceSegments(
    rows: SegRow[] | null,
    servidas?: Array<{ index: number; text: string }>,
  ): PieceSegment[] {
    const sorted = (rows ?? []).slice().sort((a, b) => a.position - b.position);
    const porIndice = servidas != null ? new Map(servidas.map((s) => [s.index, s.text])) : null;
    return sorted
      .map((row, idx) => {
        const w = pick(row.workouts as Embed<{ structure: unknown; description: string | null }>);
        // Un segmento que apunta a un `workout` queda fuera del ajuste (el
        // resolutor se rinde entero en ese caso): ni se filtra ni se sustituye.
        const servido = w == null ? porIndice?.get(idx) : undefined;
        const fuera = porIndice != null && w == null && !porIndice.has(idx);
        return {
          fuera,
          seg: {
            structure: w?.structure,
            // Con mecánica (b) el texto servido lleva los NÚMEROS cambiados; con
            // la (a) es idéntico al de BD. En ambos casos se pinta el que
            // devuelve el resolutor, nunca el crudo — si no, el texto copiado
            // diría una cosa y la cifra del panel otra.
            text: servido ?? w?.description ?? row.custom_description ?? null,
          } satisfies PieceSegment,
        };
      })
      .filter((r) => !r.fuera)
      .map((r) => r.seg);
  }
  const warmupPiece: TrainingPeaksDual | null =
    pieceDiscipline && warmupSessionId
      ? pieceToTrainingPeaks(
          toPieceSegments(
            warmupPieceRes.data as SegRow[] | null,
            warmupScaled?.result.wasScaled ? warmupScaled.result.segments : undefined,
          ),
          pieceDiscipline,
        )
      : null;
  const cooldownPiece: TrainingPeaksDual | null =
    pieceDiscipline && cooldownSessionId
      ? pieceToTrainingPeaks(
          toPieceSegments(cooldownPieceRes.data as SegRow[] | null),
          pieceDiscipline,
        )
      : null;

  // §2.2 (verificación visual) — vista previa NUMÉRICA del calentamiento
  // escalado para el panel "Calent./Vuelta": sin esto, el escalado solo se
  // nota DENTRO del texto que copian los botones — invisible hasta pegarlo
  // en algún sitio. Reusa `warmupScaled` (arriba) en vez de recalcular, así
  // que la nota SIEMPRE coincide con el texto realmente servido. `null`
  // cuando no hubo escalado con efecto real (incluye "forma no soportada").
  interface WarmupScalePreview {
    original: number;
    scaled: number;
    measure: WarmupMeasureUnit;
  }
  const warmupScalePreview: WarmupScalePreview | null =
    warmupScaled && warmupScaled.result.wasScaled && scaling
      ? {
          original: warmupScaled.original,
          scaled: warmupScaled.result.totalAmount,
          measure: scaling.measure,
        }
      : null;

  /**
   * LAS SERIES DEL CALENTAMIENTO, para que se VEAN en el panel (2026-08-12).
   * Hasta hoy este panel solo pintaba el NOMBRE de la pieza asociada — con
   * piezas de una sola serie casi bastaba, pero sus calentamientos reales son
   * de varias (el del 23-12-2025 son 2.000 m en cuatro) y el contenido no
   * aparecía en ninguna parte de esta pantalla, solo dentro del texto que
   * copian los botones.
   *
   * Se listan TODAS las series de la pieza, marcando cuáles NO se sirven en
   * este peldaño (`descartada`). Enseñar solo las servidas escondería que la
   * pieza tiene más contenido del que este bloque usa — y esa diferencia es
   * justo la señal de que a este bloque le pega otra pieza.
   */
  const warmupSeriesPreview: WarmupSeriesPreview[] = (() => {
    const rows = ((warmupPieceRes.data ?? []) as Array<SegRow & { swim_role?: string | null }>)
      .slice()
      .sort((a, b) => a.position - b.position);
    if (rows.length === 0) return [];
    // EL MOTIVO VIAJA CON EL DESCARTE. Antes solo llegaba el índice, así que la
    // parte salía tachada y el panel no podía decir por qué se caía — los tres
    // motivos estaban nombrados en el resolutor y no los decía nadie.
    const motivoPorIndice = new Map(
      (warmupScaled?.result.descartadasConMotivo ?? []).map((d) => [d.index, d.motivo]),
    );
    const servidas = new Map(
      (warmupScaled?.result.wasScaled ? warmupScaled.result.segments : []).map((s) => [
        s.index,
        s,
      ]),
    );
    return rows.map((row, i) => {
      const servida = servidas.get(i);
      return {
        position: row.position,
        // Con mecánica (b) esto es SU notación con los números bajados.
        text: servida?.text ?? row.custom_description,
        amount:
          servida?.amount ??
          (scaling?.measure === "seconds" ? row.duration_seconds : row.volume_meters),
        swimRole: row.swim_role ?? null,
        descartada: motivoPorIndice.has(i),
        motivoDescarte: motivoPorIndice.get(i) ?? null,
      };
    });
  })();

  /**
   * LA BANDA DE ESTE PELDAÑO, para que el panel de composición pueda decir si
   * lo que él está montando cabe — y de dónde sale el rango.
   *
   * `bandaDeCalentamiento` ya existía y solo la consumía el ordenador de
   * candidatas; el panel no tenía forma de enseñarla. `bandaAbsoluta` es la que
   * él fijó el 2026-08-16 (1.300 · 1.600 · 2.100 en natación): cuando manda
   * ésa, el número es SUYO y la pantalla lo dice así.
   */
  const bandaDelPeldano =
    scaling && mainAmount != null
      ? bandaDeCalentamiento(mainAmount, scaling.config)
      : null;
  const bandaEsAbsoluta = scaling?.config.bandaAbsoluta != null;

  /**
   * LAS SERIES DE LA VUELTA A LA CALMA, que hasta hoy no se veían en ninguna
   * parte de esta pantalla: el panel solo pintaba su NOMBRE. Para saber qué
   * había puesto había que abrir la pieza en otra pantalla.
   *
   * No llevan `descartada` ni cantidades escaladas porque la vuelta a la calma
   * NO se escala aquí (ver la nota larga de §2.2: no hay un ratio propio
   * calibrado y reutilizar el del calentamiento le pondría en boca un número
   * que él no ha fijado). Se sirven tal cual están en el catálogo.
   */
  const cooldownSeriesPreview: WarmupSeriesPreview[] = (
    (cooldownPieceRes.data ?? []) as Array<SegRow & { swim_role?: string | null }>
  )
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((row) => ({
      position: row.position,
      text: row.custom_description,
      amount: scaling?.measure === "seconds" ? row.duration_seconds : row.volume_meters,
      swimRole: row.swim_role ?? null,
    }));

  // Ladder rungs — all workouts ordered by variation_index.
  const ladderRungs: LadderRung[] = (workoutsRes.data ?? []).map((w) => ({
    id: w.id as number,
    variation_index: w.variation_index as number,
    description: w.description as string | null,
    structure: w.structure,
    structure_status: w.structure_status as StructureStatus | null,
    parent_workout_id: (w.parent_workout_id as number | null) ?? null,
    source: (w.source as string | null) ?? null,
  }));

  // First workout for the legacy "Estructura" section (fallback when no ladder).
  const firstWorkout = ladderRungs[0] ?? null;

  /* El rasgo sale de la ESCALERA ENTERA. En el bloque 3 el peldaño 1 es
     `22x400Z3 r=15"Z1 +200Z3` y el 10 es `9000Z3`: titularlo «continuo» —que es
     lo que dice la serie principal guardada del bloque— describiría una fila y
     lo llamaría el entreno. Si los peldaños no coinciden, no hay rasgo, y el
     título se queda en disciplina + zona + objetivo, que sí es cierto. */
  const rasgo = rasgoDeLaEscalera(
    ladderRungs.length > 0 ? ladderRungs.map((r) => r.structure) : [b.structure],
  );
  const displayName =
    nombreSuyo ??
    tituloDeCoordenada({
      disciplinaNombre: disc?.name ?? null,
      zona: zone?.code ?? null,
      objetivoNombre: objective?.name ?? null,
      rasgo,
    }) ??
    "Entreno sin nombre";

  // Entradas de linaje: alimentan el panel "Versiones" y deciden si su pestaña
  // llega a existir (en piezas de catálogo puro el panel se omite entero).

  interface TagRow {
    workout_tags:
      | { code: string; label: string; dimension: string }
      | Array<{ code: string; label: string; dimension: string }>
      | null;
  }
  const tags: Array<{ code: string; label: string; dimension: string }> = [];
  for (const row of (tagsRes.data ?? []) as TagRow[]) {
    if (!row.workout_tags) continue;
    const arr = Array.isArray(row.workout_tags)
      ? row.workout_tags
      : [row.workout_tags];
    for (const t of arr) {
      if (t?.code && t?.label) {
        tags.push({ code: t.code, label: t.label, dimension: t.dimension });
      }
    }
  }

  // Se conservan SOLO estas dos de la vieja progresión: no pintan nada, se usan
  // para saber si la regla de escalado de la familia está pendiente de revisar
  // (`familyPendingReview`, más abajo). `progression_rules` en sí ya no se lee
  // en esta pantalla desde la limpieza del 2026-08-16.
  const source = asProposalSource(b.progression_proposal_source);
  const acceptedAt = b.progression_rules_accepted_at;

  /* ── LA MEDIDA DE LA CABECERA MENTÍA (2026-08-19) ────────────────────────
     Antes se pintaban las dos columnas guardadas a pelo, sin preguntar si tenían
     sentido para esta disciplina ni si el número se sostenía. Resultado medido
     sobre los 502 bloques:

       · **29 bloques enseñaban una medida absurda** (≤10 m o ≤120 s) — el 21 y
         el 22 son de ciclismo con `target_volume_meters = 1`, y la ficha
         anunciaba «1 m» encima de una escalera de peldaños de 48 a 60 minutos.
       · **87 bloques de bici y carrera llevan un volumen guardado EN METROS**,
         que en esta app no es su unidad (van por tiempo), y 24 de ésos tienen
         un valor ≤10.

     Y una confusión de fondo, que es la que de verdad importa: lo guardado es el
     volumen DE LA ZONA, no lo que dura la sesión. Por eso el bloque 300 (carrera
     Z8) decía «1'» — es su minuto de trabajo en Z8, no el entreno. Sin decir en
     qué zona, ese número se lee como el tamaño del entreno y no lo es.

     Ahora: solo la unidad de SU disciplina, solo si el número se sostiene, y
     diciendo de qué zona es. Un hueco es mejor que una cifra que no se sostiene
     — el defecto que más caro ha salido en este repo.

     ── Y SEGUÍA MINTIENDO EN LA OTRA PUERTA (2026-08-29) ──────────────────
     Los dos suelos vivían aquí como literales sueltos y el CALENDARIO nunca
     pasó por esta puerta: `formatBlockTarget` seguía pintando los mismos 28
     bloques a pelo, y con ellos 269 asignaciones (medido el 2026-08-29). Ahora
     los suelos son los de `lib/format.ts` y las dos superficies juzgan con la
     misma vara. La regla de disciplina de ESTA ficha es más estricta a
     propósito y se queda: aquí solo natación enseña metros. */
  const esNado = disc?.code === "natacion";

  const duration =
    !esNado &&
    b.target_duration_seconds != null &&
    b.target_duration_seconds >= MEDIDA_MINIMA_CREIBLE_S
      ? formatDuration(b.target_duration_seconds)
      : "—";
  const volume =
    esNado &&
    b.target_volume_meters != null &&
    b.target_volume_meters >= MEDIDA_MINIMA_CREIBLE_M
      ? formatVolume(b.target_volume_meters)
      : "—";

  // 3. Familia (Obj4/F10): si este bloque pertenece a una familia, cargar su
  // scaling_rule + el estado "pending review" del bloque canónico (N10), para
  // alimentar el disparador "Editar escalado de la familia"
  // (components/library/family-scaling-rule-trigger.tsx → FamilyScalingRulePane).
  // Antes: FamilyScalingRulePane existía pero era 100% huérfano (0 puntos de
  // entrada en la UI) — ver docs/specs/gaps-ui-objetivos.md "Objetivo 4".
  let family: {
    id: string;
    name: string | null;
    scaling_rule: ProgressionRules | null;
    canonical_block_id: number | null;
    owner_user_id: string | null;
  } | null = null;
  let familyPendingReview = false;

  if (b.family_id) {
    const { data: familyRow } = await supabase
      .from("workout_families")
      .select("id, name, scaling_rule, canonical_block_id, owner_user_id")
      .eq("id", b.family_id)
      .maybeSingle();

    if (familyRow) {
      family = {
        id: familyRow.id,
        name: familyRow.name,
        scaling_rule:
          (familyRow.scaling_rule as ProgressionRules | null) ?? null,
        canonical_block_id: familyRow.canonical_block_id,
        owner_user_id: familyRow.owner_user_id,
      };

      // pendingReview se rastrea en el bloque CANÓNICO (N10) de la familia,
      // no en el bloque que se esté viendo (mismo criterio que
      // loadOwnedFamily en families/[familyId]/actions.ts).
      if (family.scaling_rule !== null && family.canonical_block_id) {
        if (family.canonical_block_id === b.id) {
          // Viendo el propio canónico: reusar sus columnas ya cargadas.
          familyPendingReview = source === "ai" && acceptedAt === null;
        } else {
          const { data: canonicalRow } = await supabase
            .from("workout_blocks")
            .select("progression_proposal_source, progression_rules_accepted_at")
            .eq("id", family.canonical_block_id)
            .maybeSingle();
          familyPendingReview =
            canonicalRow?.progression_proposal_source === "ai" &&
            canonicalRow?.progression_rules_accepted_at === null;
        }
      }
    }
  }

  // Editable solo si la familia tiene dueño (las familias seed/canónicas,
  // owner_user_id NULL, son de solo lectura — mismo gate que loadOwnedFamily).
  const familyIsEditable = family !== null && family.owner_user_id !== null;

  // Map warmup/cooldown catalog rows to picker options.
  type WcRaw = {
    id: string;
    name: string;
    piece_kind?: string | null;
    total_duration_estimate_s: number | null;
    historical_uses: number | null;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  function mapWcOption(row: WcRaw): WarmupCooldownOption {
    const disc = Array.isArray(row.disciplines)
      ? (row.disciplines[0] ?? null)
      : row.disciplines;
    return {
      id: row.id,
      name: row.name,
      piece_kind: row.piece_kind ?? null,
      discipline_code: disc?.code ?? "",
      total_duration_estimate_s: row.total_duration_estimate_s,
      veces_escrita: row.historical_uses,
    };
  }
  const warmupOptionsRaw: WarmupCooldownOption[] = (
    (warmupRes.data ?? []) as WcRaw[]
  ).map(mapWcOption);
  const cooldownOptions: WarmupCooldownOption[] = (
    (cooldownRes.data ?? []) as WcRaw[]
  ).map(mapWcOption);

  /* ── ORDENAR EL SELECTOR POR LO QUE LE PEGA A ESTE BLOQUE ──────────────────
     Hasta 2026-08-14 el selector listaba las piezas por NOMBRE, sin ninguna
     señal de si encajaban. Los datos enseñan a dónde lleva eso: 340 bloques de
     bici y carrera comparten UNA pieza, y los 92 de natación con calentamiento
     se reparten CUATRO — de 52 disponibles.

     `valorarPiezas` no elige (elegir es suyo: su histórico dice que el foco
     técnico no ordena, cae en cualquier casilla). Ordena por cercanía al
     tamaño que pide este peldaño y anota los avisos de doctrina — la de zona
     incluida: si el principal no es Z1 y la pieza no trae activación, lo dice. */
  /* ── LAS ACTIVACIONES SE CUENTAN CON LAS TRES SEÑALES, NO CON UNA ─────────
     Aquí vivía `if (row.swim_role === 'preset') acc.act += 1`, que es la señal
     de NATACIÓN por definición: la propia columna lo declara, y fuera del agua
     se deja a NULL a propósito. `contarActivaciones` existe justo para esto y
     mira tres —el rol, el `piece_kind === 'activation'` y la zona del texto—,
     pero esta pantalla no la usaba: la usaba el reparto y no la ficha.

     Cuánto se separaban, medido sobre las 99 piezas el 2026-08-29: **40 daban
     una cuenta distinta según qué pantalla las mirara** (27 de natación, 8 de
     14 de carrera, 4 de 6 de ciclismo), y las 40 en la misma dirección — la
     ficha decía 0 donde el reparto decía 1. Entre ellas, ocho piezas de carrera
     cuyo `piece_kind` es literalmente `activation`. El aviso «esta pieza no
     trae serie de activación» salía sobre piezas que sí la traen, y ese aviso
     es la PRIMERA clave de orden de la lista: una cuenta mal hecha no solo
     ponía un ⚠ de más, mandaba la pieza al fondo. */
  const seriesPorPieza = new Map<
    string,
    { total: number; n: number; series: Array<{ swimRole: string | null; texto: string | null }> }
  >();
  for (const row of (candidateSegmentsRes.data ?? []) as Array<{
    session_id: string;
    volume_meters: number | null;
    duration_seconds: number | null;
    swim_role: string | null;
    custom_description: string | null;
  }>) {
    const acc = seriesPorPieza.get(row.session_id) ?? { total: 0, n: 0, series: [] };
    const amount =
      scaling?.measure === "seconds" ? row.duration_seconds : row.volume_meters;
    acc.total += amount ?? 0;
    acc.n += 1;
    acc.series.push({ swimRole: row.swim_role, texto: row.custom_description });
    seriesPorPieza.set(row.session_id, acc);
  }

  const warmupOptions: WarmupCooldownOption[] = (() => {
    if (!pieceDiscipline) return warmupOptionsRaw;
    const candidatas: PiezaCandidata[] = warmupOptionsRaw.map((o) => {
      const agg = seriesPorPieza.get(o.id);
      return {
        id: o.id,
        name: o.name,
        disciplineCode: o.discipline_code || null,
        totalAmount: agg && agg.total > 0 ? agg.total : null,
        nSeries: agg?.n ?? 0,
        nActivaciones: contarActivaciones({
          pieceKind: o.piece_kind,
          series: agg?.series ?? [],
        }),
        // Su desempate declarado: a igual desvío gana la que él más repite.
        // Sin este dato el empate lo ganaba el `order("name")` de la query —
        // y con la banda absoluta de natación el empate es el caso NORMAL,
        // no el raro (ver `desempate` en `lib/library/warmup-picker.ts`).
        vecesEscrita: o.veces_escrita ?? null,
      };
    });
    const valoradas = valorarPiezas(
      candidatas,
      { disciplineCode: pieceDiscipline, mainAmount, mainZone: zone?.code ?? null },
      scaling!.config,
    );
    const porId = new Map(warmupOptionsRaw.map((o) => [o.id, o]));
    const out: WarmupCooldownOption[] = [];
    for (const v of valoradas) {
      const base = porId.get(v.pieza.id);
      if (!base) continue;
      out.push({
        ...base,
        total_amount: v.pieza.totalAmount,
        n_series: v.pieza.nSeries,
        avisos: v.avisos,
      });
    }
    return out;
  })();

  /* ── Panel lateral: pestañas ────────────────────────────────────────────
     Cada pestaña ENVUELVE el componente que ya existía en su antigua sección
     (mismos props, misma lógica). Las que dependían de una condición para
     renderizarse siguen dependiendo de ella — ahora la condición decide si la
     pestaña llega a existir, en vez de dejar un hueco de 32px en la página. */
  const panes: Array<{ value: string; label: string; content: React.ReactNode }> =
    [];

  // ESCALADO ENTRE NIVELES (familia N1→N10). Eje DISTINTO de la escalera de
  // peldaños (variantes DENTRO de este mismo nivel, vía workouts.variation_index)
  // y de la progresión semanal (DENTRO del nivel, semana a semana, vía
  // workout_blocks.progression_rules — deprecado). Este es el escalado que usa
  // EL ESCALADO ES UN BOTÓN, NO UNA PESTAÑA (su limpieza del 2026-08-16: «el
  // botón de escalado que sea botón, y luego toda la columna para calentamiento
  // y vuelta a la calma»). Es una acción que se dispara de vez en cuando —
  // calibrar cómo se derivan los diez niveles—, no algo que se consulte
  // mientras se trabaja: no merecía una pestaña permanente compitiendo con lo
  // que sí se mira a diario. Se monta en la cabecera, con el resto de acciones.

  // La pestaña «Progresión semanal» se retiró el 2026-08-16 en su limpieza de
  // interfaz. No es una decisión de estilo: `docs/bloque-motor-progresion-diseno.md`
  // ya la listaba como código muerto («progression_rules + resolveBlockFor +
  // block-detail-progression-pane → se deprecia»), y convivía con «Escalado»
  // diciendo dos cosas parecidas — la pantalla necesitaba dos párrafos de ayuda
  // solo para explicar que no eran lo mismo. Cuando hace falta un ensayo para
  // distinguir dos controles, sobra uno.

  // La pestaña «Versiones» se retiró el 2026-08-16 («las versiones yo creo que
  // no hace falta que estén»). El linaje NO se pierde: cada peldaño sigue
  // trayendo su origen en la propia escalera —la columna «Origen» dice si es
  // suyo, de máquina o derivado—, que es donde se mira mientras se trabaja. Una
  // pestaña entera para consultarlo aparte era una parada más en el camino.

  // ESTRUCTURA (peldaño 1, fallback para bloques sin workouts). Mismo gate que
  // antes: solo aparece cuando la escalera está vacía.
  if (ladderRungs.length === 0) {
    panes.push({
      value: "estructura",
      label: "Estructura",
      content: (
        <>
          <PaneTitle>Estructura</PaneTitle>
          <BlockDetailStructureView
            structure={b.structure}
            description={firstWorkout?.description ?? b.notes}
            structure_status={
              firstWorkout?.structure_status as StructureStatus | null | undefined
            }
          />
          {disc?.code && isDisciplineCode(disc.code) ? (
            <div className="mt-3">
              <CopyToTrainingPeaks
                structure={b.structure}
                description={firstWorkout?.description ?? b.notes}
                disciplineCode={disc.code as CopyDisciplineCode}
                warmup={warmupPiece}
                cooldown={cooldownPiece}
                /* El CONTEXTO DE EJECUCIÓN («subiendo puerto»), que aquí no
                   viajaba: la ficha de periodización sí se lo pasaba y esta no,
                   así que los mismos laps copiados desde aquí salían sin él.
                   Se deriva en SERVIDOR —esta página lo es— porque hacerlo
                   necesita el parser, que no debe cruzar al navegador. */
                contexto={contextoDeEjecucion({
                  description: firstWorkout?.description ?? b.notes,
                  disciplineCode: disc.code as CopyDisciplineCode,
                })}
              />
            </div>
          ) : null}
        </>
      ),
    });
  }

  panes.push({
    value: "calentamiento",
    label: "Calent./Vuelta",
    content: (
      <>
        <PaneTitle>Calentamiento y vuelta a la calma</PaneTitle>
        {/* LA CLAVE NO ES DECORATIVA. El picker guarda la selección en estado
            de cliente, y React CONSERVA el estado de un componente que se
            re-renderiza: cuando el agente asocia una pieza nueva y el servidor
            vuelve a pintar, el <Select> seguía enseñando la pieza VIEJA
            mientras la lista de series de justo debajo (props del servidor) ya
            enseñaba la nueva — el panel se contradecía consigo mismo. Atar la
            clave a los ids fuerza el remontaje justo cuando cambia lo asociado.
            Mismo problema y misma cura que en `main-block-post-create.tsx`,
            que allí se resuelve con un contador de cliente. */}
        <BlockWarmupCooldownPicker
          key={`${b.default_warmup_session_id ?? "sin-calentamiento"}:${
            b.default_cooldown_session_id ?? "sin-vuelta"
          }:${b.is_whole_workout ? "completo" : "montado"}`}
          blockId={blockId}
          warmupOptions={warmupOptions}
          cooldownOptions={cooldownOptions}
          initialWarmupId={b.default_warmup_session_id}
          initialCooldownId={b.default_cooldown_session_id}
          initialIsWholeWorkout={b.is_whole_workout === true}
          // LOS CANÓNICOS YA PUEDEN RECIBIR CALENTAMIENTO (2026-08-17). Este
          // selector se pintaba en gris —un guion y nada más— en los bloques
          // del catálogo compartido, y ahí es donde estaban los 50 bloques de
          // natación sin calentamiento: el agente proponía, la pieza se
          // guardaba, y no había forma de engancharla. El porqué de la
          // excepción —y por qué NO se toca nada más del bloque canónico—
          // está escrito en `updateBlockWarmupCooldown`, que es quien la
          // autoriza. Aquí solo se deja de esconder el selector.
          readOnly={false}
          scaledWarmupPreview={warmupScalePreview}
          warmupSegments={warmupSeriesPreview}
          cooldownSegments={cooldownSeriesPreview}
          blockDisciplineCode={disc?.code ?? null}
          bandaDelPeldano={bandaDelPeldano}
          bandaEsAbsoluta={bandaEsAbsoluta}
        />

        {/* EL AGENTE, DETRÁS DE UNA SOLA PUERTA (2026-08-18).
            Estaba desplegado permanentemente: tres pestañas (Proponer ·
            Entender · Modificar), un selector de piscina y un botón, siempre a
            la vista. Eso son cinco controles de un banco de pruebas aparcado en
            la pantalla de trabajo — y «entender» y «modificar» son verbos de
            depuración, no de entrenar. No se quita nada: se cierra. Lo que él
            usa —poner o cambiar el calentamiento y la vuelta a la calma— queda
            arriba, y esto se abre cuando hace falta.

            `<details>` y no un diálogo a propósito: el panel guarda estado de
            cliente (propuestas, lecturas, costes) y desmontarlo al cerrar lo
            perdería; así solo se pliega. */}
        <details className="group mt-4">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Pedírselo al agente
          </summary>
          <div className="mt-2">
          <WarmupAgentPanel
            blockId={blockId}
            disciplineCode={disc?.code ?? null}
            mainZone={zone?.code ?? null}
            /* La cantidad viaja EN LA UNIDAD DE SU DISCIPLINA (metros en
               natación, segundos en bici y carrera) y el panel la trata como
               tal. Antes se anulaba fuera de natación para no mentir con el
               nombre del campo, y el efecto era que bici y carrera se quedaban
               sin banda contra la que medir el tamaño. */
            mainAmount={mainAmount}
            levelN={level?.n ?? null}
            warmupSessionId={b.default_warmup_session_id}
            warmupNombre={
              warmupOptionsRaw.find((o) => o.id === b.default_warmup_session_id)?.name ?? null
            }
            // Mismo cambio que el selector de arriba: en un bloque canónico el
            // agente podía proponer pero no guardar, así que su propuesta se
            // quedaba en la pantalla y se perdía al recargar. Ahora la
            // asociación está permitida (ver `updateBlockWarmupCooldown`), y
            // dejar el botón apagado sería mentir sobre lo que se puede hacer.
            readOnly={false}
          />
          </div>
        </details>
      </>
    ),
  });

  // Las ETIQUETAS ya no son una pestaña: se pintan en la cabecera, todas a la
  // vez («las etiquetas las pondría en otra zona para que se vean todas»).
  // Escondidas detrás de una pestaña había que ir a buscarlas para saber cómo
  // está clasificado el bloque que tienes delante.

  const defaultPane = panes[0]?.value ?? "datos";

  return (
    // El layout de la biblioteca recorta: esta página es dueña de su scroll.
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-screen-2xl px-6 py-5">
        {/* Migaja del header: nombre del bloque — la registra
            app/(app)/library/blocks/[blockId]/layout.tsx. */}

        {/* Back */}
        <div className="mb-3">
          <Button
            variant="ghost"
            size="sm"
            render={<Link href="/library?content=my_blocks" />}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver a la biblioteca
          </Button>
        </div>

        {/* ── CABECERA (a lo ancho) ──────────────────────────────────────── */}
        <header className="mb-5 flex flex-col gap-2 border-b pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* El número interno NO se enseña. Sigue estando —para soporte— en
                el `title`, que es donde vive lo que hace falta una vez al año. */}
            <h1
              className="min-w-0 text-2xl font-semibold tracking-tight text-foreground"
              title={`Bloque #${b.id}`}
            >
              {displayName}
            </h1>
            {/* La migaja de arriba enseñaba «Bloque #105» aunque el titular ya
                dijera «Natación en Z6 para activar y recuperar»: el número
                interno volvía a colarse por la puerta de al lado. El mecanismo
                para evitarlo ya existía (`breadcrumb-label-provider`) y no lo
                usaba NADIE. */}
            <SetBreadcrumbLabel label={displayName} />
            {/* UN SOLO BOTÓN DE IA (su limpieza del 2026-08-16: «nada de dos
                botones de mejorar con IA y pulir experto, ¿qué diferencia hay
                entre esos dos?»).
                Se queda «Pulir con experto» porque es el que CIERRA el trabajo:
                revisa el peldaño con el rubric del juez, propone y aplica al
                aceptar. «Mejorar con IA» solo abría el copiloto con el entreno
                en el contexto — eso sigue existiendo desde el propio copiloto,
                no hace falta un botón gemelo en la cabecera.
                Los dos operaban SIEMPRE sobre el peldaño 1 sin decirlo; ahora
                se dice en el propio botón. */}
            {(disc?.code === "natacion" && firstWorkout) || !isCanonical ? (
              <div className="flex flex-wrap items-center gap-2">
                {disc?.code === "natacion" && firstWorkout ? (
                  <>
                    <ExpertReviewButton workoutId={firstWorkout.id} />
                  </>
                ) : null}
                {/* UN CONTROL, NO TRES. Aquí había, en fila: «Adaptar a todos
                    los niveles», el rótulo «Sin regla — propagación bloqueada» y
                    «Editar escalado de la familia». Es el paso 2, el estado del
                    paso 1 y el paso 1, en ese orden y sin decir que uno depende
                    del otro — con el remate de ofrecer adaptar cuando ya constaba
                    que no escribiría nada.

                    `EscaladoDeLaFamilia` enseña el estado en la propia palabra
                    del botón y ofrece la acción que toca AHORA: calibrar si falta
                    la regla, revisarla si es una propuesta sin aceptar, adaptar
                    cuando ya está lista. La propagación ancla en el nivel del
                    AUTOR, así que sigue sin ofrecerse en los canónicos. */}
                {!isCanonical ? (
                  <EscaladoDeLaFamilia
                    blockId={blockId}
                    familyId={family?.id ?? null}
                    familyName={family?.name ?? null}
                    scalingRule={family?.scaling_rule ?? null}
                    pendingReview={familyPendingReview}
                    familyIsEditable={familyIsEditable}
                  />
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Coordenada + métricas objetivo, en una sola línea. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {disc?.code && isDisciplineCode(disc.code) ? (
              <DisciplineBadge code={disc.code} size="md" />
            ) : disc?.name ? (
              <span className="text-sm font-medium text-foreground">
                {disc.name}
              </span>
            ) : null}
            {zone?.code && isZoneCode(zone.code) ? (
              <ZoneBadge code={zone.code} size="md" />
            ) : zone?.code ? (
              <span className="font-mono text-xs text-muted-foreground">
                {zone.code}
              </span>
            ) : null}
            {level?.n ? <LevelBadge n={level.n} size="md" /> : null}
            {/* La coordenada no es solo una etiqueta: es un SITIO. La página ya
                sabe disciplina, zona y objetivo, y la matriz de la celda vivía
                a un enlace de distancia que no existía — había que salir a la
                biblioteca y volver a entrar por el mapa. Misma URL que
                `cellHref` en `catalog-map.tsx`. */}
            {objective?.name ? (
              disc?.code && zone?.code && objective.code ? (
                <Link
                  href={`/library/celda/${disc.code}/${zone.code}/${objective.code}`}
                  className="text-xs font-medium uppercase tracking-wider text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  title="Abrir la coordenada entera: sus 10 niveles y la matriz de continuidad × volumen"
                >
                  {objective.name}
                </Link>
              ) : (
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {objective.name}
                </span>
              )
            ) : null}

            {/* «38'» a secas se lee como lo que dura el entreno, y no lo es: es
                el trabajo EN SU ZONA. Decirlo cuesta dos palabras y quita la
                ambigüedad — sin ellas, un bloque de Z8 anunciaba «1'». */}
            {duration !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Clock className="size-3" aria-hidden="true" />
                {duration}
                {zone?.code ? <span className="font-sans"> en {zone.code}</span> : null}
              </span>
            ) : null}
            {volume !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Ruler className="size-3" aria-hidden="true" />
                {volume}
                {zone?.code ? <span className="font-sans"> en {zone.code}</span> : null}
              </span>
            ) : null}

            {isCanonical ? (
              <span className="ml-auto inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Canónico (solo lectura)
              </span>
            ) : null}
          </div>

          {/* LAS ETIQUETAS, TODAS Y A LA VISTA. Estaban detrás de una pestaña
              del panel lateral: para saber cómo estaba clasificado el bloque
              que tienes delante había que ir a buscarlas. Aquí se leen de un
              vistazo, junto a la coordenada, que es a lo que pertenecen. */}
          {tags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((t) => (
                <span
                  key={t.code}
                  className="inline-flex items-center rounded-full border bg-muted/40 px-2 py-0.5 text-xs font-medium text-muted-foreground"
                  title={t.dimension}
                >
                  {t.label}
                </span>
              ))}
            </div>
          ) : null}
        </header>

        {/* Lo que NO se pudo leer, dicho antes de que el entrenador interprete
            un hueco como un vacío. Va aquí arriba a propósito: si falla la
            consulta de los peldaños, la escalera de abajo dirá «no tiene
            peldaños aún» y eso sería mentira. */}
        {lecturasFallidas.length > 0 ? (
          <CatalogReadErrorBanner
            titulo="Parte de esta pantalla no se ha podido leer"
            queFallo={lecturasFallidas}
          />
        ) : null}

        {/* ── BANCO DE TRABAJO: rejilla (62%) + panel (38%) ──────────────── */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] lg:items-start">
          {/* IZQUIERDA — LA REJILLA MANDA, Y ES LO PRIMERO.
              Encima de ella estaba la ESCALERA DE PROGRESIÓN, y se ha ido por
              donde él la mandó: «la escalera es la interpretación de la nueva
              rejilla… si pones la escalera y la rejilla, la escalera ya está
              dentro de la rejilla». La misma razón por la que la lista de los
              diez niveles salió de la pantalla de la celda.

              Lo que NO se va con ella, porque nunca estuvo en la rejilla, es SU
              TEXTO: la rejilla escribe cada casilla en NUESTRO idioma
              (`22x400Z3 + 1x200Z3`) y lo suyo —`22x400Z3 r=15"Z1 +200Z3`— solo
              asoma al posar el ratón sobre un enlace. Por eso sus peldaños
              siguen debajo, ya no como escalera sino como lo que son: lo que él
              escribió, tal cual, con sus botones de copiar y con las anclas
              `#peldano-N` a las que la rejilla enlaza. Se lee de arriba abajo:
              primero dónde cae cada cosa, después qué dice cada una. */}
          <section className="min-w-0">
            {firstWorkout ? (
              <section className="min-w-0">
                {/* Sin párrafo de ejes: las cabeceras de la tabla ya dicen en
                    cuántos trozos parte cada fila y cuánto volumen lleva cada
                    columna. Explicárselo además al que escribió la doctrina era
                    justificar la rejilla, no ayudarle a elegir. */}
                {/* «REJILLA DEL NIVEL», no «de la celda». Esta pantalla ES un
                    nivel (una fila de `workout_blocks`), y su modelo lo dice con
                    todas las letras: *«un NIVEL (N1…N10), y cada nivel tiene UNA
                    REJILLA»*. Llamarla «de la celda» usaba su palabra —que para
                    él es un cuadrito de esta misma rejilla— para nombrar el
                    contenedor. «Rejilla» y «nivel» son de las pocas que
                    significan lo mismo a los dos lados
                    (`docs/biblioteca/VOCABULARIO.md`). */}
                <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Rejilla del nivel
                </h2>
                <CellMatrixPanel workoutId={firstWorkout.id} />
              </section>
            ) : null}

            {/* LOS PELDAÑOS — el registro de lo que hay escrito, no la escalera.
                El titular se lo pone `tituloDeLosPeldanos`, NO una cadena fija:
                de 475 bloques del catálogo hay 122 cuyo material no lo escribió
                él, y este `<h2>` los coronaba a todos con «Tus peldaños». El
                arreglo del 2026-08-29 entró en la rejilla (`voz()`) y se quedó
                fuera de aquí, así que la misma pantalla acreditaba arriba lo que
                de lado llamaba «propuesto por la IA». Una sola decisión, un solo
                sitio. */}
            <section className={firstWorkout ? "mt-6 min-w-0" : "min-w-0"}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {tituloDeLosPeldanos(procedenciaDeCelda(ladderRungs))}
              </h2>
              <BlockLadderView
                rungs={ladderRungs}
                disciplineCode={disc?.code}
                zoneCode={zone?.code}
                warmupPiece={warmupPiece}
                cooldownPiece={cooldownPiece}
              />
            </section>
          </section>

          {/* DERECHA — todo lo que se consulta, no se compara. */}
          <aside className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100svh-var(--header-height,56px)-9rem)] lg:overflow-y-auto lg:overscroll-contain">
            {/* UNA COLUMNA, UN CONTENIDO. Aquí hubo seis pestañas; tras su
                limpieza quedan calentamiento y vuelta a la calma —«toda la
                columna para calentamiento y vuelta a la calma»— y, solo en los
                bloques sin peldaños, la estructura suelta. Con un único panel
                las pestañas son un adorno que roba una línea de alto, así que
                se pintan solo cuando de verdad hay entre qué elegir. */}
            {panes.length === 1 ? (
              <div className="min-w-0 rounded-lg border bg-card/40 p-3">{panes[0]!.content}</div>
            ) : (
              <Tabs defaultValue={defaultPane} className="w-full">
                <TabsList
                  variant="line"
                  className="group-data-horizontal/tabs:h-auto w-full flex-wrap justify-start gap-y-1.5 pb-1 [&>button]:h-7 [&>button]:flex-none"
                >
                  {panes.map((p) => (
                    <TabsTrigger key={p.value} value={p.value} className="text-xs">
                      {p.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {panes.map((p) => (
                  <TabsContent
                    key={p.value}
                    value={p.value}
                    className="min-w-0 rounded-lg border bg-card/40 p-3"
                  >
                    {p.content}
                  </TabsContent>
                ))}
              </Tabs>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
