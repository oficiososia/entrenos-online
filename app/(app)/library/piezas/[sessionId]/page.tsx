/**
 * FICHA DE UNA PIEZA — `/library/piezas/[sessionId]`.
 *
 * El destino que le faltaba a las tarjetas de Calentamientos, Vueltas a la
 * calma, Sesiones y Transiciones. Las cuatro pestañas pintan filas de la MISMA
 * tabla (`workout_sessions` + `session_segments`), así que aquí hay UNA ruta,
 * no cuatro: lo que cambia entre pestañas es el filtro de la lista, no la
 * naturaleza de la fila.
 *
 * QUÉ ENSEÑA, Y POR QUÉ ASÍ:
 *   · **Las N series en orden**, con su metraje y su rol. Hasta hoy una pieza
 *     compuesta solo se veía por su nombre; sus 46 calentamientos recompuestos
 *     tienen entre 2 y 5 series (122 en total) y el contenido no aparecía
 *     entero en ninguna pantalla.
 *   · **De dónde viene.** `workout_sessions` no tiene columna de procedencia —
 *     vive como prosa dentro de `notes` (`[recompuesto-historico-…]` frente a
 *     `[compuesto-de-sus-series-…] COMPUESTO — él NO escribió este
 *     calentamiento`). No se añade columna (decisión suya, hay trabajo en
 *     curso): se LEE la nota (`lib/library/piece-provenance.ts`) y se pinta la
 *     distinción.
 *   · **Editar**, cuando la pieza es suya. Las 51 de varias series de hoy son
 *     canónicas (`owner_user_id IS NULL`) y RLS no las deja escribir: la ficha
 *     no finge un formulario, enseña la lista y ofrece duplicar.
 *
 * PATRÓN: copiado de `/library/blocks/[blockId]` — `connection()` antes de
 * `requireUser()` (con `cacheComponents` el shell puede prerenderizarse sin
 * cookies y la lectura saldría anónima → `notFound()` falso), contenedor raíz
 * `h-full overflow-y-auto` porque el layout de la biblioteca recorta, y la
 * migaja resuelta en el `layout.tsx` hermano y no aquí.
 *
 * QUÉ NO ABRE ESTA RUTA: los bloques principales. `workout_blocks` es otra
 * tabla, con id numérico, y ya tiene su banco de trabajo en
 * `/library/blocks/[blockId]`.
 */

import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowLeft,
  Clock,
  Flame,
  Layers,
  Ruler,
  Shuffle,
  Snowflake,
  Sparkles,
} from "lucide-react";

import { requireUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  fetchPieceDetail,
  PIECE_KIND_LABELS,
  SEGMENT_KIND_LABELS,
} from "@/lib/library/piece-queries";
import {
  PieceSeriesEditor,
  type EditableSeries,
} from "@/components/library/piece-series-editor";

interface PieceDetailPageProps {
  params: Promise<{ sessionId: string }>;
}

const KNOWN_DISC = new Set<DisciplineCode>(["natacion", "ciclismo", "carrera"]);
function isDisciplineCode(v: string | null): v is DisciplineCode {
  return v != null && KNOWN_DISC.has(v as DisciplineCode);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** De vuelta a la pestaña de la que vino la tarjeta. */
function backHref(
  pieceKind: string | null,
  segmentKinds: readonly string[],
  disciplineCode: string | null,
): { href: string; label: string } {
  const disc = isDisciplineCode(disciplineCode) ? disciplineCode : "natacion";
  if (segmentKinds.includes("transition")) {
    return { href: "/library?type=transition", label: "Volver a Transiciones" };
  }
  if (pieceKind === "cooldown") {
    return {
      href: `/library?type=cooldown&disc=${disc}`,
      label: "Volver a Vueltas a la calma",
    };
  }
  if (pieceKind === "full_session") {
    return {
      href: `/library?type=session&disc=${disc}`,
      label: "Volver a Sesiones",
    };
  }
  return {
    href: `/library?type=warmup&disc=${disc}`,
    label: "Volver a Calentamientos",
  };
}

const PROVENANCE_TONE: Record<string, string> = {
  compuesto:
    "border-violet-500/40 bg-violet-500/5 text-violet-700 dark:text-violet-300",
  historico:
    "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300",
  escrito:
    "border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300",
  copia: "border-sky-500/40 bg-sky-500/5 text-sky-700 dark:text-sky-300",
  app: "border-border bg-muted/30 text-muted-foreground",
};

export default async function PieceDetailPage({ params }: PieceDetailPageProps) {
  await connection();
  const user = await requireUser();

  const { sessionId } = await params;
  if (!UUID_RE.test(sessionId)) notFound();

  const piece = await fetchPieceDetail(sessionId, user.id);
  if (!piece) notFound();

  const back = backHref(
    piece.pieceKind,
    piece.series.map((s) => s.segmentKind),
    piece.disciplineCode,
  );

  const kindLabel = piece.pieceKind
    ? PIECE_KIND_LABELS[piece.pieceKind]
    : "Pieza";
  const KindIcon =
    piece.pieceKind === "cooldown"
      ? Snowflake
      : piece.pieceKind === "transition"
        ? Shuffle
        : piece.pieceKind === "full_session"
          ? Layers
          : Flame;

  const duration = formatDuration(
    piece.totalDurationSeconds ?? piece.totalDurationEstimateS,
  );
  const volume = formatVolume(piece.totalVolumeMeters);

  const initialSeries: EditableSeries[] = piece.series.map((s) => ({
    key: s.id,
    text: s.workout?.description ?? s.text ?? "",
    segmentKind: s.segmentKind,
    volume: s.volumeMeters != null ? String(s.volumeMeters) : "",
    durationMin:
      s.durationSeconds != null ? String(s.durationSeconds / 60) : "",
    swimRole: s.swimRole,
    workoutId: s.workout?.id ?? null,
  }));

  const prov = piece.provenance;
  const tone = PROVENANCE_TONE[prov.kind] ?? PROVENANCE_TONE.app!;

  return (
    // El layout de la biblioteca fija la altura y recorta: esta página es dueña
    // de su propio scroll (mismo motivo que en /library/blocks/[blockId]).
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-6 py-5">
        <div className="mb-3">
          <Button variant="ghost" size="sm" render={<Link href={back.href} />}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Button>
        </div>

        {/* ── Cabecera ────────────────────────────────────────────────────── */}
        <header className="mb-5 flex flex-col gap-2 border-b pb-4">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {piece.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              <KindIcon aria-hidden="true" className="size-3" />
              {kindLabel}
            </span>
            {isDisciplineCode(piece.disciplineCode) ? (
              <DisciplineBadge code={piece.disciplineCode} size="md" />
            ) : piece.disciplineName ? (
              <span className="text-sm text-muted-foreground">
                {piece.disciplineName}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                Multidisciplina
              </span>
            )}

            <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
              <Layers className="size-3" aria-hidden="true" />
              {piece.series.length}{" "}
              {piece.series.length === 1 ? "serie" : "series"}
            </span>
            {volume !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Ruler className="size-3" aria-hidden="true" />
                {volume}
              </span>
            ) : null}
            {duration !== "—" ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-muted-foreground">
                <Clock className="size-3" aria-hidden="true" />
                {duration}
              </span>
            ) : null}

            {piece.isCanonical ? (
              <span className="ml-auto inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Del sistema (solo lectura)
              </span>
            ) : null}
          </div>
        </header>

        {/* ── DE DÓNDE VIENE ──────────────────────────────────────────────
            Leído de `notes`, no de una columna: ver la cabecera del fichero y
            `lib/library/piece-provenance.ts`. */}
        <section
          aria-label="Procedencia"
          className={`mb-5 rounded-lg border px-4 py-3 ${tone}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles aria-hidden="true" className="size-3.5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              {prov.label}
            </span>
            {prov.timesWritten != null ? (
              <span className="font-mono text-[11px] tabular-nums opacity-80">
                escrito {prov.timesWritten}{" "}
                {prov.timesWritten === 1 ? "vez" : "veces"}
              </span>
            ) : null}
            {prov.synthesized ? (
              <span className="rounded-full bg-current/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                No lo escribió él
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-snug">{prov.summary}</p>
          {prov.detail ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] uppercase tracking-wide opacity-70">
                Nota completa
              </summary>
              <p className="mt-1 whitespace-pre-wrap text-[12px] leading-snug opacity-90">
                {prov.detail}
              </p>
            </details>
          ) : null}
        </section>

        {/* ── Dónde se usa ───────────────────────────────────────────────── */}
        {piece.usedByBlocks.length > 0 ? (
          <section aria-label="Dónde se usa" className="mb-5">
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              La usan {piece.usedByBlocks.length}{" "}
              {piece.usedByBlocks.length === 1 ? "bloque" : "bloques"}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {piece.usedByBlocks.slice(0, 24).map((b) => (
                <Link
                  key={`${b.role}-${b.id}`}
                  href={`/library/blocks/${b.id}`}
                  className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
                >
                  #{b.id}
                  <span className="ml-1 not-italic opacity-70">
                    {b.role === "warmup" ? "calent." : "vuelta"}
                  </span>
                </Link>
              ))}
              {piece.usedByBlocks.length > 24 ? (
                <span className="px-1 text-[11px] text-muted-foreground">
                  +{piece.usedByBlocks.length - 24} más
                </span>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* ── LAS SERIES ─────────────────────────────────────────────────── */}
        <section aria-label="Series">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {piece.series.length === 1
              ? "La serie"
              : `Las ${piece.series.length} series, en orden`}
          </h2>

          {piece.series.length === 0 ? (
            <p className="rounded-lg border border-dashed bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Esta pieza no tiene ninguna serie guardada.
            </p>
          ) : (
            <PieceSeriesEditor
              // `key` por pieza: el editor guarda las series en estado local, y
              // sin esto React reutilizaría la instancia al navegar de una
              // pieza a otra dentro de la MISMA ruta (justo lo que hace
              // "Duplicar para editar": /piezas/A → /piezas/B). El coach
              // acabaría editando la copia con las series de la original en
              // pantalla. Un `router.refresh()` sí conserva la instancia —y con
              // ella los cambios a medio escribir—, que es lo que se quiere.
              key={piece.id}
              sessionId={piece.id}
              initialName={piece.name}
              initialNotes={piece.notes}
              initialSeries={initialSeries}
              editable={piece.isEditable}
              canonical={piece.isCanonical}
              disciplineCode={piece.disciplineCode}
              usedByCount={piece.usedByBlocks.length}
            />
          )}
        </section>

        {/* Tipos de segmento presentes — dato de modelo, útil cuando una
            sesión mezcla calentamiento + principal + vuelta. */}
        {new Set(piece.series.map((s) => s.segmentKind)).size > 1 ? (
          <p className="mt-4 text-[11px] text-muted-foreground">
            Tramos:{" "}
            {piece.series
              .map((s) => SEGMENT_KIND_LABELS[s.segmentKind])
              .join(" › ")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
