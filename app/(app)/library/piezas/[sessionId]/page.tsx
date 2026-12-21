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
 *   · **Editar** — y desde el 2026-08-30 también las del catálogo compartido.
 *     Antes, esas (`owner_user_id IS NULL`) eran de solo lectura porque RLS no
 *     las deja escribir y la ficha no finge formularios; decisión suya de ese
 *     día, literal: *«Este de solo lectura, quítalo.»* La escritura va por la
 *     puerta `guardar_series_de_pieza_compartida` (migración 20260830183744) y
 *     el formulario aparece EXACTAMENTE donde esa puerta abre. Duplicar sigue
 *     estando, como alternativa y no como único camino.
 *   · **Cómo se sirve en cada peldaño.** La pieza no se sirve entera siempre:
 *     `ajustarCalentamiento` recorta según lo que viene detrás. Eso se veía en
 *     la ficha del BLOQUE y no aquí, así que desde la pieza no había forma de
 *     saber cómo queda en cada nivel. Se enseña agrupado en TRAMOS («del N1 al
 *     N6 así, del N7 al N10 así»), reusando la misma lista de series de la
 *     ficha del bloque (`components/library/warmup-series-list.tsx`).
 *
 * PATRÓN: copiado de `/library/blocks/[blockId]` — `connection()` antes de
 * `requireCoachPage()` (con `cacheComponents` el shell puede prerenderizarse sin
 * cookies y la lectura saldría anónima → `notFound()` falso), contenedor raíz
 * `h-full overflow-y-auto` porque el layout de la biblioteca recorta.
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

import { getCurrentProfile, requireCoachPage } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  fetchFamiliasQueUsanLaPieza,
  fetchPieceDetail,
  PIECE_KIND_LABELS,
  SEGMENT_KIND_LABELS,
} from "@/lib/library/piece-queries";
import {
  PiecePeldanos,
  type FamiliaConTramos,
} from "@/components/library/piece-peldanos";
import { tramosDeUnaPieza } from "@/lib/library/peldanos-de-una-pieza";
import { scalingConfigForDiscipline } from "@/lib/library/warmup-cooldown-resolver";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";
import {
  PieceSeriesEditor,
  type EditableSeries,
} from "@/components/library/piece-series-editor";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import { BorrarPiezaBoton } from "@/components/library/borrar-pieza-boton";

interface PieceDetailPageProps {
  params: Promise<{ sessionId: string }>;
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
  const user = await requireCoachPage();

  const { sessionId } = await params;
  if (!UUID_RE.test(sessionId)) notFound();

  // El PERFIL, no solo el usuario: desde el 2026-08-30 el entrenador puede
  // editar las piezas del catálogo compartido por una puerta `security
  // definer`, y `fetchPieceDetail` necesita saber si quien mira es él para no
  // ofrecer un formulario que la base de datos vaya a rechazar. `getCurrentProfile`
  // está memoizado por request, así que no es una consulta más.
  const profile = await getCurrentProfile();
  const piece = await fetchPieceDetail(sessionId, user.id, profile?.role === "coach");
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

  /* ── CÓMO SE SIRVE EN CADA PELDAÑO ──────────────────────────────────────
   * La pieza que cuelga de un bloque no se sirve entera siempre: `ajustar-
   * Calentamiento` recorta. Ese ajuste se veía en la ficha del BLOQUE y no en
   * la de la PIEZA, así que desde la pieza no había forma de saber cómo queda
   * en cada nivel — que es justo lo que él pidió ver.
   *
   * Se agrupa en TRAMOS de peldaños que se sirven igual, no una fila por nivel.
   * Su doctrina, literal: «no tiene que ser uno para cada nivel, sino igual
   * tres o cuatro saltos solo». Medido el 2026-08-30 sobre las 145
   * combinaciones pieza×familia con los diez peldaños completos: salen UNO o
   * DOS tramos, nunca tres y nunca diez (136 dan uno solo; las 9 que saltan son
   * todas de bici/carrera). O sea que se queda incluso por debajo de lo que él
   * esperaba, y la vista lo dice en vez de fingir diez filas distintas.
   *
   * La unidad de la pieza: metros nadando, segundos fuera del agua. Cuando la
   * pieza no declara disciplina —la rampa compartida de bici/carrera vive con
   * `discipline_id` NULL— se deduce de lo que miden sus series, que es el único
   * dato que hay. */
  const measurePieza: "meters" | "seconds" =
    piece.disciplineCode === "natacion"
      ? "meters"
      : piece.disciplineCode === "ciclismo" || piece.disciplineCode === "carrera"
        ? "seconds"
        : piece.series.some((s) => s.volumeMeters != null)
          ? "meters"
          : "seconds";

  const familiasCrudas = await fetchFamiliasQueUsanLaPieza(sessionId);

  // El ORDEN es el contrato: los tramos casan sus series por ÍNDICE de este
  // array, no por `position`. `piece.series` ya viene ordenado por `position`.
  const seriesParaTramos = piece.series.map((s) => ({
    text: s.workout?.description ?? s.text ?? "",
    amount: measurePieza === "meters" ? s.volumeMeters : s.durationSeconds,
    swimRole: s.swimRole as string | null,
  }));

  /* Cuántas coordenadas se pintan como mucho. Medido el 2026-08-30: la vuelta a
   * la calma de bici/carrera cuelga de 310 bloques en 35 coordenadas distintas
   * (98 de ellos sin `family_id`, agrupados por coordenada en la consulta —
   * uno por bloque habrían sido 123 tarjetas). Vienen ordenadas de más peldaños
   * a menos, así que el corte se lleva las de un solo peldaño, que son las que
   * nada pueden decir del nivel. */
  const MAX_FAMILIAS = 12;

  const familias: FamiliaConTramos[] = familiasCrudas.flatMap((f) => {
    if (!isDisciplineCode(f.disciplina)) return [];
    const { config, measure } = scalingConfigForDiscipline(f.disciplina);
    const peldanos = f.bloques
      .filter((b) => b.levelN != null)
      .map((b) => ({
        n: b.levelN!,
        blockId: b.id,
        mainAmount: mainAmountForScaling(b, measure),
        zona: b.zona,
      }));
    if (peldanos.length === 0) return [];
    return [
      {
        familyId: f.familyId,
        disciplina: f.disciplina,
        zona: f.zona,
        objetivo: f.objetivo,
        measure,
        tramos: tramosDeUnaPieza({
          series: seriesParaTramos,
          peldanos,
          measure,
          config,
          discipline: f.disciplina,
        }),
        bloquesPorN: Object.fromEntries(peldanos.map((p) => [p.n, p.blockId])),
      },
    ];
  });

  // LA BANDA PARA EL CASO HUÉRFANO sale de la doctrina y no de
  // `bandaDeCalentamiento`, que exige un principal: una pieza que no cuelga de
  // nada no lo tiene. En natación es su banda absoluta (1.300 · 1.600 · 2.100);
  // fuera del agua la banda la manda la ZONA del principal, y sin principal no
  // hay zona — así que ahí no se opina y se pasa `null`.
  const bandaHuerfana = isDisciplineCode(piece.disciplineCode)
    ? (scalingConfigForDiscipline(piece.disciplineCode).config.bandaAbsoluta ??
      null)
    : null;

  return (
    // El layout de la biblioteca fija la altura y recorta: esta página es dueña
    // de su propio scroll (mismo motivo que en /library/blocks/[blockId]).
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-6 py-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" render={<Link href={back.href} />}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Button>
          {/* Borrar solo lo PROPIO: la lectura ya filtra por dueño, así que una
              pieza que no es del catálogo compartido es suya. */}
          {!piece.isCanonical ? (
            <BorrarPiezaBoton
              sessionId={piece.id}
              nombre={piece.name}
              volverA={back.href}
              usedByCount={piece.usedByCount}
            />
          ) : null}
        </div>

        {/* ── Cabecera ────────────────────────────────────────────────────── */}
        <header className="mb-4 flex flex-col gap-2.5 rounded-2xl bg-card px-5 py-4 shadow-tarjeta">
          <h1 className="font-titulo text-[30px] leading-none font-bold tracking-[-0.3px] text-foreground">
            {piece.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-xs font-semibold text-primary">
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

            <span className="inline-flex items-center gap-1 font-titulo text-[15px] font-semibold tabular-nums text-foreground">
              <Layers className="size-3" aria-hidden="true" />
              {piece.series.length}{" "}
              {piece.series.length === 1 ? "serie" : "series"}
            </span>
            {volume !== "—" ? (
              <span className="inline-flex items-center gap-1 font-titulo text-[15px] font-semibold tabular-nums text-foreground">
                <Ruler className="size-3" aria-hidden="true" />
                {volume}
              </span>
            ) : null}
            {duration !== "—" ? (
              <span className="inline-flex items-center gap-1 font-titulo text-[15px] font-semibold tabular-nums text-foreground">
                <Clock className="size-3" aria-hidden="true" />
                {duration}
              </span>
            ) : null}

            {/* «DEL SISTEMA (SOLO LECTURA)» decía la verdad hasta el
                2026-08-30: las piezas compartidas no se podían escribir. Ya se
                pueden (migración 20260830183744), así que la etiqueta dice lo
                que sigue siendo cierto —de quién es la pieza— y no una
                limitación que ya no existe. Cuando la pieza NO es de las que
                esta ficha abre, se sigue diciendo, porque entonces sí lo es. */}
            {piece.isCanonical ? (
              <span className="ml-auto inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {piece.isEditable
                  ? "Del catálogo compartido"
                  : "Del catálogo compartido (solo lectura)"}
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
            <span className="text-xs font-semibold">
              {prov.label}
            </span>
            {prov.timesWritten != null ? (
              <span className="font-mono text-[11px] tabular-nums opacity-80">
                escrito {prov.timesWritten}{" "}
                {prov.timesWritten === 1 ? "vez" : "veces"}
              </span>
            ) : null}
            {prov.synthesized ? (
              <span className="rounded-full bg-current/10 px-2 py-0.5 text-[11px] font-semibold">
                No lo escribió él
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[13px] leading-snug">{prov.summary}</p>
          {prov.detail ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] opacity-70 pointer-coarse:py-3.5">
                Nota completa
              </summary>
              <p className="mt-1 whitespace-pre-wrap text-[12px] leading-snug opacity-90">
                {prov.detail}
              </p>
            </details>
          ) : null}
        </section>

        {/* ── Dónde se usa ───────────────────────────────────────────────── */}
        {piece.usedByCount > 0 ? (
          <section aria-label="Dónde se usa" className="mb-5">
            <h2 className="mb-1.5 text-[11px] font-semibold text-muted-foreground">
              La usan {piece.usedByCount}{" "}
              {piece.usedByCount === 1 ? "bloque" : "bloques"}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {piece.usedByBlocks.slice(0, 24).map((b) => (
                <Link
                  key={`${b.role}-${b.id}`}
                  href={`/library/blocks/${b.id}`}
                  className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground transition-colors pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-3 hover:border-accent hover:text-foreground"
                >
                  #{b.id}
                  <span className="ml-1 not-italic opacity-70">
                    {b.role === "warmup" ? "calent." : "vuelta"}
                  </span>
                </Link>
              ))}
              {piece.usedByCount > piece.usedByBlocks.length ? (
                <span className="px-1 text-[11px] text-muted-foreground">
                  +{piece.usedByCount - piece.usedByBlocks.length} más
                </span>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* ── LAS SERIES ─────────────────────────────────────────────────── */}
        <section aria-label="Series">
          <h2 className="mb-2 text-sm font-semibold text-foreground">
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
              usedByCount={piece.usedByCount}
            />
          )}
        </section>

        {/* ── CÓMO SE SIRVE EN CADA PELDAÑO ─────────────────────────────── */}
        <PiecePeldanos
          familias={familias.slice(0, MAX_FAMILIAS)}
          familiasNoMostradas={Math.max(0, familias.length - MAX_FAMILIAS)}
          seriesDeLaPieza={piece.series.map((s) => ({
            position: s.position,
            text: s.workout?.description ?? s.text,
            amount: measurePieza === "meters" ? s.volumeMeters : s.durationSeconds,
            swimRole: s.swimRole,
          }))}
          banda={bandaHuerfana}
          measurePieza={measurePieza}
          totalPieza={
            measurePieza === "meters"
              ? piece.totalVolumeMeters
              : piece.totalDurationSeconds
          }
        />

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
