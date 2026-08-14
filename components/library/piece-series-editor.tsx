"use client";

/**
 * EDITOR DE LAS N SERIES DE UNA PIEZA.
 *
 * Una pieza (`workout_sessions`) es un conjunto ORDENADO de series
 * (`session_segments.position`). Este componente es el único sitio de la
 * aplicación donde ese conjunto se puede ver entero y tocar: añadir, quitar,
 * reordenar y reescribir cada serie.
 *
 * EL ORDEN ES DOCTRINA MEDIDA, Y SE AVISA SIN IMPEDIR. `checkSeriesOrder`
 * (lib/library/piece-series-order.ts) marca cuando la activación no va la
 * última o cuando hay tres. Es un aviso amarillo, nunca un bloqueo: el
 * entrenador puede guardar igualmente porque es su decisión.
 *
 * SOLO LECTURA: cuando la pieza es canónica (`owner_user_id IS NULL`) la BD no
 * deja escribirla — se pinta la misma lista sin controles y la ficha ofrece
 * duplicar. No se finge un formulario que la política de RLS va a rechazar.
 *
 * REORDENAR CON BOTONES, NO ARRASTRANDO: subir/bajar funciona con teclado y sin
 * dnd-kit. Con 2-5 series (el caso real: sus 46 recompuestas) el arrastre no
 * aporta nada y sí quita accesibilidad.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  Loader2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDuration, formatVolume } from "@/lib/format";
import {
  NotationInput,
  type NotationDisciplineCode,
} from "@/components/library/notation-input";
import {
  checkSeriesOrder,
  SWIM_ROLES,
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import {
  duplicatePiece,
  savePieceSeries,
} from "@/app/(app)/library/piece-actions";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/** Valores del CHECK `session_segments_segment_kind_check`. */
type SegmentKind = "warmup" | "main" | "cooldown" | "transition" | "free";

export interface EditableSeries {
  /** Clave estable de React. No es el id de BD: el guardado reinserta todo. */
  key: string;
  text: string;
  segmentKind: SegmentKind;
  /** Metros, como texto para no pelearse con el input vacío. */
  volume: string;
  /** Minutos, como texto. */
  durationMin: string;
  swimRole: SwimRole | null;
  /** Serie que referencia un entreno del catálogo — su texto no es suyo. */
  workoutId: number | null;
}

export interface PieceSeriesEditorProps {
  sessionId: string;
  initialName: string;
  initialNotes: string | null;
  initialSeries: EditableSeries[];
  /** `false` para las piezas canónicas: la BD no deja escribirlas. */
  editable: boolean;
  /** Se muestra el botón de duplicar cuando NO es editable. */
  canonical: boolean;
  disciplineCode: string | null;
  /** Cuántos bloques la usan como calentamiento/vuelta por defecto. */
  usedByCount: number;
}

const NOTATION_DISCS = new Set<NotationDisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
function isNotationDisc(v: string | null): v is NotationDisciplineCode {
  return v != null && NOTATION_DISCS.has(v as NotationDisciplineCode);
}

export function newSeriesKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Math.random().toString(36).slice(2)}`;
}

function parseIntOrNull(v: string): number | null {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function parseMinutesToSeconds(v: string): number | null {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
}

/* -------------------------------------------------------------------------- */
/* Editor                                                                      */
/* -------------------------------------------------------------------------- */

export function PieceSeriesEditor({
  sessionId,
  initialName,
  initialNotes,
  initialSeries,
  editable,
  canonical,
  disciplineCode,
  usedByCount,
}: PieceSeriesEditorProps) {
  const router = useRouter();
  const [name, setName] = React.useState(initialName);
  const [notes, setNotes] = React.useState(initialNotes ?? "");
  const [series, setSeries] = React.useState<EditableSeries[]>(initialSeries);
  const [saving, setSaving] = React.useState(false);
  const [duplicating, setDuplicating] = React.useState(false);

  const warnings = React.useMemo(
    () => checkSeriesOrder(series.map((s) => ({ swimRole: s.swimRole }))),
    [series],
  );

  const totals = React.useMemo(() => {
    let meters = 0;
    let seconds = 0;
    for (const s of series) {
      meters += parseIntOrNull(s.volume) ?? 0;
      seconds += parseMinutesToSeconds(s.durationMin) ?? 0;
    }
    return { meters: meters > 0 ? meters : null, seconds: seconds > 0 ? seconds : null };
  }, [series]);

  const dirty =
    editable &&
    (name !== initialName ||
      notes !== (initialNotes ?? "") ||
      JSON.stringify(series) !== JSON.stringify(initialSeries));

  function update(key: string, patch: Partial<EditableSeries>) {
    setSeries((prev) =>
      prev.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    );
  }

  function move(index: number, delta: number) {
    setSeries((prev) => {
      const next = prev.slice();
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  function addSeries() {
    setSeries((prev) => [
      ...prev,
      {
        key: newSeriesKey(),
        text: "",
        // Hereda el tipo de la última: una pieza de calentamiento crece con
        // más series de calentamiento, no con una de tipo "libre".
        segmentKind: prev[prev.length - 1]?.segmentKind ?? "warmup",
        volume: "",
        durationMin: "",
        swimRole: null,
        workoutId: null,
      },
    ]);
  }

  async function handleSave() {
    if (saving) return;
    if (!name.trim()) {
      toast.error("La pieza necesita un nombre.");
      return;
    }
    const empty = series.findIndex((s) => !s.text.trim());
    if (empty >= 0) {
      toast.error(`La serie ${empty + 1} está vacía.`);
      return;
    }
    setSaving(true);
    try {
      const result = await savePieceSeries({
        session_id: sessionId,
        name: name.trim(),
        notes: notes.trim() ? notes.trim() : null,
        series: series.map((s) => ({
          text: s.text.trim(),
          segment_kind: s.segmentKind,
          volume_meters: parseIntOrNull(s.volume),
          duration_seconds: parseMinutesToSeconds(s.durationMin),
          swim_role: s.swimRole,
        })),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Guardado: ${result.series_count} ${result.series_count === 1 ? "serie" : "series"}.`,
      );
      for (const w of result.warnings) {
        toast.warning(w, { duration: 8000 });
      }
      router.refresh();
    } catch (err) {
      console.error("[PieceSeriesEditor] guardar:", err);
      toast.error("Error inesperado al guardar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate() {
    if (duplicating) return;
    setDuplicating(true);
    try {
      const result = await duplicatePiece({ session_id: sessionId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Copia creada. Ya puedes editarla.");
      router.push(`/library/piezas/${result.session_id}`);
      router.refresh();
    } catch (err) {
      console.error("[PieceSeriesEditor] duplicar:", err);
      toast.error("Error inesperado al duplicar.");
    } finally {
      setDuplicating(false);
    }
  }

  const warnedPositions = new Set(warnings.flatMap((w) => w.positions));

  return (
    <div className="flex flex-col gap-4">
      {/* ── Solo lectura: por qué, y qué hacer al respecto ─────────────────── */}
      {!editable ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {canonical
              ? "Esta pieza es del catálogo del sistema: la base de datos no deja modificarla. Duplícala y edita tu copia — el original se queda intacto."
              : "Esta pieza no es tuya, así que solo se puede consultar."}
          </p>
          {canonical ? (
            <Button
              type="button"
              size="sm"
              className="w-fit"
              onClick={handleDuplicate}
              disabled={duplicating}
            >
              {duplicating ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Copy aria-hidden="true" />
              )}
              Duplicar para editar
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* ── Nombre ────────────────────────────────────────────────────────── */}
      {editable ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="piece-name">Nombre de la pieza</Label>
          <Input
            id="piece-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      ) : null}

      {/* ── Avisos de doctrina ────────────────────────────────────────────── */}
      {warnings.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3"
        >
          {warnings.map((w) => (
            <p
              key={w.code}
              className="flex items-start gap-2 text-[13px] leading-snug text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0"
              />
              <span>
                {w.message}{" "}
                <span className="text-muted-foreground">
                  (series {w.positions.join(", ")})
                </span>
              </span>
            </p>
          ))}
          <p className="pl-5 text-[11px] text-muted-foreground">
            Es un aviso, no un bloqueo: puedes guardarlo así.
          </p>
        </div>
      ) : null}

      {/* ── Las series, en orden ──────────────────────────────────────────── */}
      <ol className="flex flex-col gap-3">
        {series.map((s, i) => {
          const flagged = warnedPositions.has(i + 1);
          return (
            <li
              key={s.key}
              // Nombre accesible de la fila: un lector de pantalla anuncia
              // "Serie 3" antes de su contenido, en vez de leer la notación a
              // secas sin decir de cuál de las N se trata.
              aria-label={`Serie ${i + 1}`}
              className={cn(
                "rounded-lg border bg-card p-3",
                flagged
                  ? "border-amber-500/50"
                  : "border-border",
              )}
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] font-semibold text-muted-foreground">
                  {i + 1}
                </span>

                {/* Rol de la serie (preparación / activación / técnica…). */}
                {editable ? (
                  <select
                    aria-label={`Rol de la serie ${i + 1}`}
                    value={s.swimRole ?? ""}
                    onChange={(e) =>
                      update(s.key, {
                        swimRole: (e.target.value || null) as SwimRole | null,
                      })
                    }
                    className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Sin rol</option>
                    {SWIM_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {SWIM_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                ) : s.swimRole ? (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      s.swimRole === "preset"
                        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {SWIM_ROLE_LABELS[s.swimRole]}
                  </span>
                ) : null}

                {s.workoutId != null ? (
                  <span
                    className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent-foreground"
                    title="Esta serie apunta a un entreno del catálogo"
                  >
                    Entreno #{s.workoutId}
                  </span>
                ) : null}

                {/* Métricas: se leen aquí en lectura, se escriben en edición. */}
                {editable ? (
                  <div className="ml-auto flex items-center gap-1.5">
                    <Input
                      aria-label={`Metros de la serie ${i + 1}`}
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={s.volume}
                      onChange={(e) => update(s.key, { volume: e.target.value })}
                      placeholder="m"
                      className="h-7 w-[4.5rem] text-xs"
                    />
                    <Input
                      aria-label={`Minutos de la serie ${i + 1}`}
                      type="number"
                      min="0"
                      step="0.5"
                      inputMode="decimal"
                      value={s.durationMin}
                      onChange={(e) =>
                        update(s.key, { durationMin: e.target.value })
                      }
                      placeholder="min"
                      className="h-7 w-[4.5rem] text-xs"
                    />
                  </div>
                ) : (
                  <span className="ml-auto flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
                    {parseIntOrNull(s.volume) != null
                      ? formatVolume(parseIntOrNull(s.volume))
                      : null}
                    {parseMinutesToSeconds(s.durationMin) != null
                      ? formatDuration(parseMinutesToSeconds(s.durationMin))
                      : null}
                  </span>
                )}

                {editable ? (
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      aria-label={`Subir la serie ${i + 1}`}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp aria-hidden="true" className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === series.length - 1}
                      aria-label={`Bajar la serie ${i + 1}`}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowDown aria-hidden="true" className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSeries((prev) => prev.filter((x) => x.key !== s.key))
                      }
                      disabled={series.length <= 1}
                      aria-label={`Quitar la serie ${i + 1}`}
                      title={
                        series.length <= 1
                          ? "Una pieza necesita al menos una serie"
                          : undefined
                      }
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </button>
                  </div>
                ) : null}
              </div>

              {editable ? (
                isNotationDisc(disciplineCode) ? (
                  <NotationInput
                    value={s.text}
                    onChange={(text) => update(s.key, { text })}
                    disciplineCode={disciplineCode}
                    rows={2}
                    placeholder="Ej: 4x100/15&quot; Z1"
                    ariaLabel={`Notación de la serie ${i + 1}`}
                  />
                ) : (
                  <Textarea
                    aria-label={`Notación de la serie ${i + 1}`}
                    value={s.text}
                    onChange={(e) => update(s.key, { text: e.target.value })}
                    rows={2}
                    className="font-mono text-[13px] leading-relaxed"
                  />
                )
              ) : (
                <p className="whitespace-pre-wrap font-mono text-[13px] leading-snug text-foreground">
                  {s.text || (
                    <span className="italic text-muted-foreground">
                      Sin notación.
                    </span>
                  )}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {/* ── Total + acciones ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-3">
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {series.length} {series.length === 1 ? "serie" : "series"}
          {totals.meters != null ? ` · ${formatVolume(totals.meters)}` : ""}
          {totals.seconds != null ? ` · ${formatDuration(totals.seconds)}` : ""}
        </span>

        {editable ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addSeries}
            >
              <Plus aria-hidden="true" />
              Añadir serie
            </Button>
            <Button
              type="button"
              size="sm"
              className="ml-auto"
              onClick={handleSave}
              disabled={saving || !dirty}
            >
              {saving ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Save aria-hidden="true" />
              )}
              {dirty ? "Guardar cambios" : "Sin cambios"}
            </Button>
          </>
        ) : null}
      </div>

      {/* Reordenar o quitar series de una pieza que YA usan bloques del
          catálogo cambia lo que se sirve en esos bloques. Se dice antes, no
          después. */}
      {editable && usedByCount > 0 ? (
        <p className="text-[11px] text-muted-foreground">
          {usedByCount === 1
            ? "1 bloque del catálogo usa esta pieza"
            : `${usedByCount} bloques del catálogo usan esta pieza`}
          : lo que cambies aquí cambia lo que se sirve en{" "}
          {usedByCount === 1 ? "ese bloque" : "esos bloques"}.
        </p>
      ) : null}

      {/* ── Notas internas ───────────────────────────────────────────────── */}
      {editable ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="piece-notes" className="text-xs text-muted-foreground">
            Notas de la pieza
          </Label>
          <Textarea
            id="piece-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="text-[13px]"
          />
        </div>
      ) : null}
    </div>
  );
}
