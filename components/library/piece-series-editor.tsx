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
 * LAS PIEZAS COMPARTIDAS YA SE EDITAN (2026-08-30). Hasta hoy, una pieza del
 * catálogo compartido (`owner_user_id IS NULL`) se pintaba sin controles: RLS no
 * la dejaba escribir y fingir el formulario habría producido un editor que falla
 * en silencio. Decisión suya, literal: *«Este de solo lectura, quítalo.»* La
 * escritura va ahora por `guardar_series_de_pieza_compartida` (migración
 * 20260830183744) y este componente ofrece el formulario — pero **con la cuenta
 * de bloques delante y una confirmación**, porque las dos cosas no son iguales:
 *
 *   · 84 de las 112 piezas no cuelgan de ningún bloque — editarlas no cambia
 *     nada en ninguna parte;
 *   · la mediana de las que sí es 7;
 *   · y DOS piezas de bici/carrera cuelgan de 309 y 310 bloques.
 *
 * O sea que el mismo botón puede cambiar cero bloques o 310. Por eso guardar una
 * pieza que usa algún bloque pide un segundo clic que dice a cuántos afecta, y
 * el número viaja hasta la base de datos, que rechaza el guardado si ha cambiado
 * mientras la pantalla estaba abierta. Duplicar sigue estando: es el camino
 * cuando quiere probar algo sin tocar la que se sirve.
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
  /**
   * `true` si hay camino de escritura: la pieza es suya, o es del catálogo
   * compartido y la puerta la abre. Lo decide `fetchPieceDetail` con las mismas
   * condiciones que comprueba la función, no esta capa.
   */
  editable: boolean;
  /** La pieza es del catálogo compartido (`owner_user_id IS NULL`). */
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
  /**
   * Confirmación de dos pasos para las piezas que ya usa algún bloque: el primer
   * clic dice a cuántos afecta, el segundo guarda. No es un modal a propósito —
   * el aviso tiene que quedarse leído en la página, no taparla y desaparecer.
   *
   * Se guarda la FIRMA del contenido que se confirmó, no un booleano: así, tocar
   * cualquier cosa después de armar lo desarma solo, sin un efecto que reponga
   * el estado (lo que se confirmó era el contenido de ese momento, no el de
   * después). El booleano se DERIVA, que es lo que React quiere.
   */
  const [firmaConfirmada, setFirmaConfirmada] = React.useState<string | null>(
    null,
  );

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

  /** Qué hay escrito ahora mismo, para poder atar la confirmación a ESO. */
  const firmaActual = React.useMemo(
    () => JSON.stringify({ name, notes, series }),
    [name, notes, series],
  );
  const confirmando = firmaConfirmada != null && firmaConfirmada === firmaActual;

  /**
   * LA PROCEDENCIA VIVE EN `notes`, NO EN UNA COLUMNA (decisión suya: hay
   * trabajo en curso y no se añade columna). La ficha lee la marca `[...]` de
   * ahí — `[recompuesto-historico-…]` frente a `[compuesto-de-sus-series-…]` —
   * para poder decir si el calentamiento lo escribió él. El editor pone esas
   * notas en un campo de texto normal, así que borrar la marca es un clic; y
   * cuando se borra, la ficha deja de saber de dónde viene la pieza. Se avisa,
   * no se impide: la nota es suya.
   */
  const procedenciaPerdida =
    editable &&
    /\[[a-z0-9-]+\]/i.test(initialNotes ?? "") &&
    !/\[[a-z0-9-]+\]/i.test(notes);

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
    if (name.trim().length < 3) {
      toast.error("El nombre tiene que medir al menos 3 caracteres.");
      return;
    }
    const empty = series.findIndex((s) => !s.text.trim());
    if (empty >= 0) {
      toast.error(`La serie ${empty + 1} está vacía.`);
      return;
    }
    // Primer clic sobre una pieza que ya usan bloques: se arma la confirmación
    // y no se escribe nada todavía.
    if (usedByCount > 0 && !confirmando) {
      setFirmaConfirmada(firmaActual);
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
        used_by_count: usedByCount,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      // La cuenta de bloques va en el mensaje: guardar una pieza que sirven 310
      // bloques y una que no sirve ninguno no son la misma acción, y el aviso
      // posterior es la última oportunidad de darse cuenta.
      toast.success(
        `Guardado: ${result.series_count} ${result.series_count === 1 ? "serie" : "series"}.` +
          (usedByCount > 0
            ? ` Cambiado en ${usedByCount} ${usedByCount === 1 ? "bloque" : "bloques"}.`
            : ""),
      );
      for (const w of result.warnings) {
        toast.warning(w, { duration: 8000 });
      }
      setFirmaConfirmada(null);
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
              ? "Esta pieza es del catálogo compartido y no es de las que se editan desde aquí (solo calentamientos, preparaciones, activaciones y vueltas a la calma). Duplícala y edita tu copia — el original se queda intacto."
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

      {/* ── Editable Y compartida: qué significa eso, y la salida ──────────── */}
      {editable && canonical ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Esta pieza es del catálogo compartido: al guardarla la cambias para
            todo el que la use.{" "}
            {usedByCount === 0
              ? "Ahora mismo no la usa ningún bloque, así que hoy no cambia nada servido."
              : usedByCount === 1
                ? "La usa 1 bloque."
                : `La usan ${usedByCount} bloques.`}{" "}
            Si prefieres probar sin tocarla, duplícala.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={handleDuplicate}
            disabled={duplicating}
          >
            {duplicating ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Copy aria-hidden="true" />
            )}
            Duplicar en vez de editar
          </Button>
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
              className="flex items-start gap-2 text-sm leading-snug text-amber-700 dark:text-amber-400"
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
          <p className="pl-5 text-xs text-muted-foreground">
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
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-xs font-semibold text-muted-foreground">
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
                    className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                      "rounded-full px-2 py-0.5 text-xs font-medium",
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
                    className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent-foreground"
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
                      className="h-7 w-[4.5rem] text-xs pointer-coarse:h-11 pointer-coarse:w-24"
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
                      className="h-7 w-[4.5rem] text-xs pointer-coarse:h-11 pointer-coarse:w-24"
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
                      className="inline-flex items-center justify-center rounded p-1 text-muted-foreground pointer-coarse:size-11 hover:bg-muted hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp aria-hidden="true" className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === series.length - 1}
                      aria-label={`Bajar la serie ${i + 1}`}
                      className="inline-flex items-center justify-center rounded p-1 text-muted-foreground pointer-coarse:size-11 hover:bg-muted hover:text-foreground disabled:opacity-30"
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
                      className="inline-flex items-center justify-center rounded p-1 text-muted-foreground pointer-coarse:size-11 hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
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
                    className="font-mono text-sm leading-relaxed"
                  />
                )
              ) : (
                <p className="whitespace-pre-wrap font-mono text-sm leading-snug text-foreground">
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
            {confirmando ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setFirmaConfirmada(null)}
                disabled={saving}
              >
                Cancelar
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={confirmando ? "destructive" : "default"}
              className="ml-auto"
              onClick={handleSave}
              disabled={saving || !dirty}
            >
              {saving ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Save aria-hidden="true" />
              )}
              {!dirty
                ? "Sin cambios"
                : confirmando
                  ? `Sí, cambiar ${usedByCount} ${usedByCount === 1 ? "bloque" : "bloques"}`
                  : "Guardar cambios"}
            </Button>
          </>
        ) : null}
      </div>

      {/* Reordenar o quitar series de una pieza que YA usan bloques del
          catálogo cambia lo que se sirve en esos bloques. Se dice antes, no
          después — y con el segundo clic armado se dice más fuerte. */}
      {editable && usedByCount > 0 ? (
        <p
          role={confirmando ? "alert" : undefined}
          className={
            confirmando
              ? "flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm leading-snug text-amber-700 dark:text-amber-400"
              : "text-xs text-muted-foreground"
          }
        >
          {confirmando ? (
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          ) : null}
          <span>
            {usedByCount === 1
              ? "1 bloque del catálogo usa esta pieza"
              : `${usedByCount} bloques del catálogo usan esta pieza`}
            : lo que cambies aquí cambia lo que se sirve en{" "}
            {usedByCount === 1 ? "ese bloque" : "esos bloques"}.
            {confirmando
              ? " Pulsa otra vez para confirmar, o cancela y duplícala."
              : ""}
          </span>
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
            className="text-sm"
          />
          {procedenciaPerdida ? (
            <p
              role="status"
              className="flex items-start gap-2 text-xs leading-snug text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
              <span>
                Estas notas llevaban la marca de procedencia entre corchetes, y
                ya no la llevan: si guardas así, la ficha dejará de saber de
                dónde sale esta pieza. Es un aviso, no un bloqueo.
              </span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
