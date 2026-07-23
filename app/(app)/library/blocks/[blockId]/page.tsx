/**
 * Block detail page — server component.
 *
 * Fetches the block (RLS-scoped to coach's own + canonical), tags, and the
 * cached-variations count, then renders the structure view and the progression
 * review pane.
 *
 * Routes:
 *   /library/blocks/[blockId]
 *
 * Auth: requireUser. Ownership is enforced by RLS on `workout_blocks` (and any
 * write done via the server actions in `./actions.ts`).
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
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import { extractDisplayName } from "@/lib/library/display-name";

import { BlockDetailStructureView } from "@/components/library/block-detail-structure-view";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import type { DisciplineCode as CopyDisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import { BlockDetailProgressionPane } from "@/components/library/block-detail-progression-pane";
import { BlockLadderView, type LadderRung } from "@/components/library/block-ladder-view";
import { BlockVersionsPanel } from "@/components/library/block-versions-panel";
import { FamilyScalingRuleTrigger } from "@/components/library/family-scaling-rule-trigger";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import type { StructureStatus } from "@/lib/workouts/structure";
import {
  BlockWarmupCooldownPicker,
  type WarmupCooldownOption,
} from "@/components/library/block-warmup-cooldown-picker";
import { ExpertReviewButton } from "@/components/library/expert-review-button";
import { AdaptToLevelsDialog } from "@/components/library/adapt-to-levels-dialog";
import { SetBreadcrumbLabel } from "@/components/layout/set-breadcrumb-label";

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
        "default_warmup_session_id",
        "default_cooldown_session_id",
        "family_id",
        "disciplines(code, name)",
        "zones(code)",
        "athlete_levels(n)",
        "objectives(name)",
      ].join(", "),
    )
    .eq("id", blockId)
    .maybeSingle();

  if (blockErr || !block) notFound();

  // Embedded relations may come back as object or array (PostgREST one-to-one).
  type Embed<T> = T | T[] | null;
  function pick<T>(e: Embed<T>): T | null {
    if (e === null || e === undefined) return null;
    if (Array.isArray(e)) return e[0] ?? null;
    return e;
  }

  const b = block as unknown as {
    id: number;
    owner_user_id: string | null;
    notes: string | null;
    structure: unknown;
    progression_rules: unknown;
    progression_proposal_source: string | null;
    progression_rules_accepted_at: string | null;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
    family_id: string | null;
    disciplines: Embed<{ code: string; name: string }>;
    zones: Embed<{ code: string }>;
    athlete_levels: Embed<{ n: number }>;
    objectives: Embed<{ name: string }>;
  };

  const disc = pick(b.disciplines);
  const zone = pick(b.zones);
  const level = pick(b.athlete_levels);
  const objective = pick(b.objectives);

  const displayName = extractDisplayName(b.notes, `Bloque #${b.id}`);
  const isCanonical = b.owner_user_id === null;

  // 2. Variations count + ALL workouts (ladder) + tags + warmup/cooldown catalog. Run in parallel.
  const [variationsRes, workoutsRes, tagsRes, warmupRes, cooldownRes] = await Promise.all([
    supabase
      .from("workout_variations")
      .select("id", { count: "exact", head: true })
      .eq("block_id", blockId),
    // Fetch ALL workouts for the block ordered by variation_index — this is the ladder.
    supabase
      .from("workouts")
      .select(
        "id, variation_index, description, structure, structure_status, parent_workout_id, source",
      )
      .eq("block_id", blockId)
      .order("variation_index", { ascending: true }),
    supabase
      .from("workout_tag_assignments")
      .select("workout_tags(code, label, dimension)")
      .eq("block_id", blockId),
    supabase
      .from("workout_sessions")
      .select("id, name, total_duration_estimate_s, discipline_id, disciplines(code)")
      .eq("piece_kind", "warmup")
      .order("name"),
    supabase
      .from("workout_sessions")
      .select("id, name, total_duration_estimate_s, discipline_id, disciplines(code)")
      .eq("piece_kind", "cooldown")
      .order("name"),
  ]);

  const variationsCount = variationsRes.count ?? 0;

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

  // Coerce progression_rules → typed.
  const rules = (b.progression_rules as ProgressionRules | null) ?? null;
  const source = asProposalSource(b.progression_proposal_source);
  const acceptedAt = b.progression_rules_accepted_at;

  const duration = formatDuration(b.target_duration_seconds);
  const volume = formatVolume(b.target_volume_meters);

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
    total_duration_estimate_s: number | null;
    disciplines: { code: string } | Array<{ code: string }> | null;
  };
  function mapWcOption(row: WcRaw): WarmupCooldownOption {
    const disc = Array.isArray(row.disciplines)
      ? (row.disciplines[0] ?? null)
      : row.disciplines;
    return {
      id: row.id,
      name: row.name,
      discipline_code: disc?.code ?? "",
      total_duration_estimate_s: row.total_duration_estimate_s,
    };
  }
  const warmupOptions: WarmupCooldownOption[] = (
    (warmupRes.data ?? []) as WcRaw[]
  ).map(mapWcOption);
  const cooldownOptions: WarmupCooldownOption[] = (
    (cooldownRes.data ?? []) as WcRaw[]
  ).map(mapWcOption);

  return (
    <div className="mx-auto w-full max-w-screen-lg px-6 py-6">
      {/* Migaja del header: nombre del bloque en vez del id numérico crudo. */}
      <SetBreadcrumbLabel label={displayName} />

      {/* Back */}
      <div className="mb-4">
        <Button
          variant="ghost"
          size="sm"
          render={<Link href="/library?content=my_blocks" />}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver a la biblioteca
        </Button>
      </div>

      {/* Header */}
      <header className="mb-6 flex flex-col gap-3 border-b pb-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {displayName}
          </h1>
          {/* Acciones sobre el entreno. "Mejorar con IA" / "Pulir con experto":
              solo natación y solo si hay un peldaño base que variar. "Adaptar a
              todos los niveles": para cualquier entreno PROPIO del coach (no
              canónico); dispara la propagación anclada en el nivel del autor y
              deja revisar los 10 niveles resultantes. */}
          {(disc?.code === "natacion" && firstWorkout) || !isCanonical ? (
            <div className="flex flex-wrap items-center gap-2">
              {disc?.code === "natacion" && firstWorkout ? (
                <>
                  <Button
                    size="sm"
                    render={
                      <Link
                        href={`/library/blocks/${blockId}?improve=${firstWorkout.id}`}
                      />
                    }
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    Mejorar con IA
                  </Button>
                  {/* "Pulir con experto" (docs/specs/entrenador-experto-pulido):
                      revisión con el rubric del juez + propuesta (Modo B, no pisa
                      nada hasta Aceptar). Mismo gate que "Mejorar con IA": solo
                      natación y solo con un peldaño base que revisar. */}
                  <ExpertReviewButton workoutId={firstWorkout.id} />
                </>
              ) : null}
              {/* La propagación ancla en el nivel del AUTOR (Miguel: nado N8,
                  carrera N6). Solo tiene sentido sobre entrenos propios: los
                  canónicos (seed, solo lectura) no se adaptan desde aquí. */}
              {!isCanonical ? <AdaptToLevelsDialog blockId={blockId} /> : null}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          {objective?.name ? (
            <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {objective.name}
            </span>
          ) : null}
          {isCanonical ? (
            <span className="ml-auto inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Canónico (solo lectura)
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          {duration !== "—" ? (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Clock className="size-3" aria-hidden="true" />
              {duration}
            </span>
          ) : null}
          {volume !== "—" ? (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Ruler className="size-3" aria-hidden="true" />
              {volume}
            </span>
          ) : null}
        </div>
      </header>

      {/* ── ESCALERA DE PROGRESIÓN (protagonista) ─────────────────────── */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Escalera de progresión
        </h2>
        <BlockLadderView
          rungs={ladderRungs}
          disciplineCode={disc?.code}
        />
      </section>

      {/* ── ESCALADO ENTRE NIVELES (familia N1→N10) ───────────────────────
          Eje DISTINTO de la escalera de arriba (peldaños/variantes DENTRO de
          este mismo nivel, vía workouts.variation_index) y de la progresión
          semanal de abajo (DENTRO del nivel, a lo largo de las semanas del
          meso, vía workout_blocks.progression_rules — deprecado). Este es el
          escalado que usa propagateFamily (lib/library/propagate-family.ts)
          para derivar N1-N9 desde el bloque canónico N10:
          workout_families.scaling_rule. Antes solo existía en BD/IA, sin
          ningún punto de entrada en la UI — FamilyScalingRulePane (F6) era
          100% huérfano (ver docs/specs/gaps-ui-objetivos.md "Objetivo 4"). ── */}
      {family ? (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Escalado entre niveles (familia N1→N10)
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Regla que usa la propagación para derivar los niveles N1–N9 a
            partir del bloque canónico (N10) de esta familia. Distinto de la
            escalera de peldaños de arriba (variantes dentro de este nivel) y
            de la progresión semanal de abajo (dentro del nivel, semana a
            semana).
          </p>
          {familyIsEditable ? (
            <FamilyScalingRuleTrigger
              familyId={family.id}
              familyName={family.name}
              scalingRule={family.scaling_rule}
              pendingReview={familyPendingReview}
            />
          ) : (
            <p className="rounded-lg border border-dashed bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
              Familia canónica (seed) — el escalado no se puede editar.
            </p>
          )}
        </section>
      ) : null}

      {/* ── VERSIONES (linaje: origen + derivado-de) ─────────────────── */}
      <BlockVersionsPanel
        rungs={ladderRungs.map((r) => ({
          id: r.id,
          variation_index: r.variation_index,
          parent_workout_id: r.parent_workout_id ?? null,
          source: r.source ?? null,
        }))}
      />

      {/* ── ESTRUCTURA (peldaño 1, fallback para bloques sin workouts) ── */}
      {ladderRungs.length === 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Estructura
          </h2>
          <BlockDetailStructureView
            structure={b.structure}
            description={firstWorkout?.description ?? b.notes}
            structure_status={firstWorkout?.structure_status as StructureStatus | null | undefined}
          />
          {disc?.code && isDisciplineCode(disc.code) ? (
            <div className="mt-3">
              <CopyToTrainingPeaks
                structure={b.structure}
                description={firstWorkout?.description ?? b.notes}
                disciplineCode={disc.code as CopyDisciplineCode}
              />
            </div>
          ) : null}
        </section>
      )}

      {/* ── PROGRESIÓN SEMANAL DENTRO DEL NIVEL (demoted, kept working) ──
          Distinto del escalado ENTRE niveles (la familia N1→N10): esa es la
          sección "Escalado entre niveles (familia N1→N10)" de más arriba
          (editable vía FamilyScalingRuleTrigger → FamilyScalingRulePane,
          Obj4/F10 — antes huérfana, ahora montada aquí). Ojo: la "Escalera
          de progresión" (más arriba aún) es un tercer eje distinto: peldaños/
          variantes DENTRO de este mismo nivel, no relacionado con niveles. ── */}
      {!isCanonical && (
        <section className="mb-8">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Progresión semanal dentro del nivel
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Cómo crece el objetivo semana a semana quedándote en este mismo
            nivel (mesociclo con descarga incluida). Es distinto del
            escalado ENTRE niveles (N1→N10, la sección de arriba) — ese paso
            no se edita desde aquí.
          </p>
          <BlockDetailProgressionPane
            blockId={blockId}
            initialRules={rules}
            source={source}
            acceptedAt={acceptedAt}
          />
        </section>
      )}

      {/* Calentamiento y vuelta a la calma */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Calentamiento y vuelta a la calma
        </h2>
        <BlockWarmupCooldownPicker
          blockId={blockId}
          warmupOptions={warmupOptions}
          cooldownOptions={cooldownOptions}
          initialWarmupId={b.default_warmup_session_id}
          initialCooldownId={b.default_cooldown_session_id}
          readOnly={isCanonical}
        />
      </section>

      {/* Variaciones cacheadas */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Variaciones cacheadas
        </h2>
        <p className="text-sm text-foreground">
          <span className="font-mono tabular-nums">
            {variationsCount.toLocaleString("es-ES")}
          </span>{" "}
          {variationsCount === 1 ? "variación" : "variaciones"} en{" "}
          <code className="font-mono">workout_variations</code>.
        </p>
        {variationsCount === 0 && rules !== null && acceptedAt !== null ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Hay reglas aceptadas pero ninguna variación cacheada. Vuelve a
            aceptarlas para regenerar la caché.
          </p>
        ) : null}
      </section>

      {/* Tags */}
      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Tags
        </h2>
        {tags.length === 0 ? (
          <p className="text-sm italic text-muted-foreground">Sin tags.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span
                key={t.code}
                className="inline-flex items-center rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground"
                title={t.dimension}
              >
                {t.label}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
