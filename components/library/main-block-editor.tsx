"use client";

/**
 * MainBlockEditor — autoría "notación primero" del bloque principal.
 *
 * Reemplaza el viejo par de pestañas "Tabla de intervalos" / "Notación de
 * texto" (con la tabla por defecto) por UN solo campo de contenido: la
 * notación. La tabla estructurada sigue existiendo pero PLEGADA y como editor
 * ALTERNATIVO de ese mismo campo (genera notación, nunca guarda un modelo de
 * datos paralelo) — así nunca hay tres sitios con contenido distinto para el
 * mismo entreno.
 *
 * Pegar varias líneas activa la previsualización por línea (reutiliza
 * `parseWorkoutDescription` vía `lib/library/notation-lines.ts`, sin tocar el
 * parser) y, con más de una línea, exige un selector EXPLÍCITO — nunca
 * adivinado — de si esas líneas son niveles de la escalera (N1..N10, bloques
 * distintos) o variantes del mismo nivel (peldaños 1..N de un mismo bloque).
 *
 * Guarda vía `createLadderPiece` (app/(app)/library/new-piece-actions.ts),
 * que SÍ escribe peldaños reales en `workouts` (a diferencia de la vieja
 * `createPiece`), reutilizando el núcleo de la Hoja del catálogo
 * (`lib/library/catalog-cell-core.ts`). Tras crear, el padre
 * (`new-piece-form.tsx`) muestra el panel de calentamiento/vuelta +
 * propagación sobre el bloque recién creado — misma pantalla, sin navegar.
 */

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  ListOrdered,
  Loader2,
  Sparkles,
  Table2,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ZoneCode } from "@/components/domain/zone-badge";
import { ProgressionEditor } from "@/components/library/progression-editor";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import type { NotationDisciplineCode } from "@/components/library/notation-input";
import type { ParseResult } from "@/lib/workouts/parser";
import {
  previewNotationLines,
  primaryZoneFromLines,
  estimateParseSeconds,
  tableRowsToNotation,
  type LinePreview,
  type TableRowInput,
} from "@/lib/library/notation-lines";
import {
  createLadderPiece,
  getAuthorAnchorLevel,
  type CreateLadderPieceInput,
} from "@/app/(app)/library/new-piece-actions";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface MainBlockCreatedInfo {
  primaryBlockId: number;
  blockIds: number[];
  anchorLevel: number;
  disciplineCode: NotationDisciplineCode;
  zoneCode: string;
  levelN: number;
  title: string;
}

interface MainBlockEditorProps {
  disciplineCode: NotationDisciplineCode | null;
  name: string;
  onNameChange: (v: string) => void;
  onCreated: (info: MainBlockCreatedInfo) => void;
}

const ZONE_CODES: ZoneCode[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];
type LadderMode = CreateLadderPieceInput["mode"];

/** Sentinel para mantener el Select de zona SIEMPRE controlado (ver el fix más abajo). */
const NONE_ZONE = "__none__";

/* -------------------------------------------------------------------------- */
/* Estado por defecto de la tabla                                             */
/* -------------------------------------------------------------------------- */

function blankRow(): TableRowInput {
  return { reps: "1", duration_min: "", volume_m: "", zone: "Z4" };
}

/* -------------------------------------------------------------------------- */
/* MainBlockEditor                                                            */
/* -------------------------------------------------------------------------- */

export function MainBlockEditor({
  disciplineCode,
  name,
  onNameChange,
  onCreated,
}: MainBlockEditorProps) {
  const [notationText, setNotationText] = React.useState("");
  const [tableOpen, setTableOpen] = React.useState(false);
  const [tableRows, setTableRows] = React.useState<TableRowInput[]>([blankRow()]);

  const [zoneOverride, setZoneOverride] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<LadderMode | null>(null);
  const [levelOverride, setLevelOverride] = React.useState<number | null>(null);
  const [perLineLevelOverrides, setPerLineLevelOverrides] = React.useState<
    Record<number, number>
  >({});

  const [anchorLevel, setAnchorLevel] = React.useState<number | null>(null);
  const [anchorLoading, setAnchorLoading] = React.useState(false);

  const [progressionRules, setProgressionRules] =
    React.useState<ProgressionRules | null>(null);
  const [progressionOpen, setProgressionOpen] = React.useState(false);

  const [submitting, setSubmitting] = React.useState(false);

  // Reset al cambiar de disciplina: la notación de una disciplina no tiene
  // por qué seguir siendo válida en otra (ambigüedad metros/segundos distinta),
  // y el nivel-ancla hay que volver a pedirlo. Ajuste de estado DURANTE el
  // render (no en un efecto) — patrón recomendado por React para "resetear
  // estado cuando cambia una prop": evita el parpadeo de un render con datos
  // viejos antes de que el efecto corra, y no dispara el lint de cascading
  // renders (react-hooks/set-state-in-effect) que sí salta si el `setState`
  // vive síncrono dentro del cuerpo de un `useEffect`.
  const [resetForDiscipline, setResetForDiscipline] = React.useState(disciplineCode);
  if (disciplineCode !== resetForDiscipline) {
    setResetForDiscipline(disciplineCode);
    setNotationText("");
    setTableOpen(false);
    setTableRows([blankRow()]);
    setZoneOverride(null);
    setMode(null);
    setLevelOverride(null);
    setPerLineLevelOverrides({});
    setAnchorLoading(disciplineCode != null);
  }

  // Nivel-ancla del autor: se relee cada vez que cambia la disciplina, para
  // que el default de nivel sea siempre "tu nivel real en ESTA disciplina"
  // (nado N8, carrera N6…), no un N10 fijo. `anchorLoading` se enciende arriba
  // (ajuste de render, en cuanto se sabe que hay una disciplina nueva) — este
  // efecto solo hace lo que un efecto debe hacer: sincronizar con el
  // servidor y apagar `anchorLoading` en la respuesta (async, no síncrono).
  React.useEffect(() => {
    if (!disciplineCode) return;
    let cancelled = false;
    getAuthorAnchorLevel({ discipline_code: disciplineCode })
      .then((res) => {
        if (cancelled) return;
        setAnchorLevel(res.ok ? res.level_n : 10);
      })
      .finally(() => {
        if (!cancelled) setAnchorLoading(false);
      })
      .catch(() => {
        if (!cancelled) setAnchorLevel(10);
      });
    return () => {
      cancelled = true;
    };
  }, [disciplineCode]);

  const previews = React.useMemo<LinePreview[]>(() => {
    if (!disciplineCode) return [];
    return previewNotationLines(notationText, disciplineCode);
  }, [notationText, disciplineCode]);

  const detectedZone = React.useMemo(
    () => primaryZoneFromLines(previews),
    [previews],
  );
  const effectiveZone = zoneOverride ?? detectedZone;
  const isMultiLine = previews.length > 1;
  const effectiveLevel = levelOverride ?? anchorLevel ?? 10;

  // La tabla es un EDITOR ALTERNATIVO del mismo campo: cada cambio de fila
  // reescribe `notationText` directamente (nunca hay dos modelos a la vez).
  function updateTableRows(next: TableRowInput[]) {
    setTableRows(next);
    setNotationText(tableRowsToNotation(next));
  }
  function addTableRow() {
    updateTableRows([...tableRows, blankRow()]);
  }
  function removeTableRow(i: number) {
    if (tableRows.length <= 1) return;
    updateTableRows(tableRows.filter((_, idx) => idx !== i));
  }
  function updateTableRow(i: number, field: keyof TableRowInput, value: string) {
    updateTableRows(
      tableRows.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)),
    );
  }

  function levelForLine(i: number): number {
    return perLineLevelOverrides[i] ?? Math.min(10, i + 1);
  }

  async function handleSubmit() {
    if (!disciplineCode) {
      toast.error("Elige una disciplina arriba.");
      return;
    }
    if (previews.length === 0) {
      toast.error("Escribe la notación del entreno.");
      return;
    }
    if (isMultiLine && mode === null) {
      toast.error(
        "Elige si estas líneas son niveles de la escalera o variantes del mismo nivel.",
      );
      return;
    }
    if (!effectiveZone) {
      toast.error(
        "No se detectó la zona. Escríbela en la notación (p.ej. Z4) o selecciónala abajo.",
      );
      return;
    }

    const effectiveMode: LadderMode = mode ?? "variants";
    const input: CreateLadderPieceInput = {
      discipline_code: disciplineCode,
      zone_code: effectiveZone,
      mode: effectiveMode,
      name: name.trim() || undefined,
      lines:
        effectiveMode === "levels"
          ? previews.map((p, i) => ({ text: p.text, level_n: levelForLine(i) }))
          : previews.map((p) => ({ text: p.text })),
      level_n: effectiveMode === "variants" ? effectiveLevel : undefined,
      progressionRules: progressionRules ?? undefined,
    };

    setSubmitting(true);
    try {
      const result = await createLadderPiece(input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.block_ids.length > 1
          ? `${result.block_ids.length} niveles creados.`
          : "Bloque creado correctamente.",
      );
      if (result.warning) toast.warning(result.warning);
      onCreated({
        primaryBlockId: result.primary_block_id,
        blockIds: result.block_ids,
        anchorLevel: result.anchor_level,
        disciplineCode,
        zoneCode: effectiveZone,
        levelN:
          effectiveMode === "variants"
            ? effectiveLevel
            : (previews.findIndex((_, i) => levelForLine(i) === result.anchor_level) >= 0
                ? result.anchor_level
                : levelForLine(0)),
        title: name.trim() || previews[0]?.text.slice(0, 60) || "Bloque",
      });
    } catch (err) {
      console.error("[MainBlockEditor] submit error:", err);
      toast.error("Error inesperado al crear el bloque.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!disciplineCode) {
    return (
      <p className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
        Elige una disciplina arriba para empezar a escribir.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Nombre (opcional — si se deja vacío, se usa la primera línea) */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="piece-name">
          Nombre{" "}
          <span className="font-normal text-muted-foreground">(opcional)</span>
        </Label>
        <Input
          id="piece-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="Ej: 4×8min Z4 umbral — si lo dejas vacío, se usa lo que escribas abajo"
        />
      </div>

      {/* ── Notación: el campo de contenido, el único ── */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="piece-notation" className="text-sm font-medium">
            Qué se hace
          </Label>
          <span className="text-[11px] text-muted-foreground">
            Una línea por peldaño o nivel — pega varias de golpe
          </span>
        </div>
        <Textarea
          id="piece-notation"
          value={notationText}
          onChange={(e) => setNotationText(e.target.value)}
          rows={Math.max(4, Math.min(10, previews.length + 2))}
          placeholder={"Ej: 4x8' Z4 r=2'\no pega varias líneas:\n4x100Z4\n8x50Z6 r=15\"\n2000Z1"}
          className="font-mono text-[13px] leading-relaxed"
        />
      </div>

      {/* ── Previsualización ── */}
      {previews.length > 0 ? (
        <LinePreviewList
          previews={previews}
          isMultiLine={isMultiLine}
          mode={mode}
          onModeChange={setMode}
          effectiveLevel={effectiveLevel}
          levelForLine={levelForLine}
          onLineLevelChange={(i, n) =>
            setPerLineLevelOverrides((prev) => ({ ...prev, [i]: n }))
          }
        />
      ) : null}

      {/* ── Zona + nivel (single/variants) ── */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            Zona
          </Label>
          <div className="flex items-center gap-2">
            <Select
              value={effectiveZone ?? NONE_ZONE}
              onValueChange={(v) => setZoneOverride(v === NONE_ZONE ? null : v)}
            >
              {/* Sin children explícitos, <SelectValue> pinta el value CRUDO en el
                  estado cerrado (mismo gotcha que block-warmup-cooldown-picker.tsx).
                  El Select debe estar CONTROLADO desde el primer render (nunca
                  `undefined`) — si no, Base UI se queda pillado en "no controlado"
                  cuando la zona se detecta después de escribir. */}
              <SelectTrigger className="w-24">
                <SelectValue placeholder="Z?">
                  {effectiveZone ?? <span className="text-muted-foreground">Z?</span>}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_ZONE}>
                  <span className="italic text-muted-foreground">Sin zona</span>
                </SelectItem>
                {ZONE_CODES.map((z) => (
                  <SelectItem key={z} value={z}>
                    <span className="font-mono text-sm">{z}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!zoneOverride && detectedZone ? (
              <span className="text-[11px] text-muted-foreground">detectada</span>
            ) : null}
          </div>
        </div>

        {!(isMultiLine && mode === "levels") ? (
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Nivel
            </Label>
            <div className="flex items-center gap-2">
              <Select
                value={String(effectiveLevel)}
                onValueChange={(v) => setLevelOverride(v ? Number(v) : null)}
              >
                <SelectTrigger className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      N{n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!levelOverride && anchorLevel != null ? (
                <span className="text-[11px] text-muted-foreground">
                  {anchorLoading ? "…" : "tu nivel"}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* ── Tabla de intervalos (plegada, editor alternativo) ── */}
      <div className="rounded-md border border-border">
        <button
          type="button"
          onClick={() => setTableOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <span className="inline-flex items-center gap-1.5">
            <Table2 className="size-3.5" aria-hidden="true" />
            Prefiero una tabla de intervalos
          </span>
          {tableOpen ? (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          )}
        </button>
        {tableOpen ? (
          <div className="flex flex-col gap-2 border-t border-border px-3 pb-3 pt-2.5">
            <p className="text-[11px] text-muted-foreground">
              Cada fila escribe una línea de notación arriba — es el mismo
              campo, solo otra forma de rellenarlo.
            </p>
            {tableRows.map((row, i) => (
              <TableRow
                key={i}
                row={row}
                index={i}
                onUpdate={updateTableRow}
                onRemove={removeTableRow}
                canRemove={tableRows.length > 1}
              />
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addTableRow}
              className="w-fit"
            >
              Añadir fila
            </Button>
          </div>
        ) : null}
      </div>

      {/* ── Progresión semanal (opcional, dentro del nivel) ── */}
      <div className="rounded-md border border-border">
        <button
          type="button"
          onClick={() => setProgressionOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <span>Progresión semanal (opcional)</span>
          {progressionOpen ? (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          )}
        </button>
        {progressionOpen ? (
          <div className="px-3 pb-3 pt-1">
            <ProgressionEditor value={progressionRules} onChange={setProgressionRules} />
          </div>
        ) : null}
      </div>

      <div className="flex justify-end pt-1">
        <Button type="button" onClick={() => void handleSubmit()} disabled={submitting}>
          {submitting ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {submitting ? "Creando…" : "Crear bloque"}
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Previsualización por línea + selector de modo                              */
/* -------------------------------------------------------------------------- */

function LineStatusBadge({ status }: { status: ParseResult["status"] }) {
  if (status === "parsed") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
        <Check className="size-3" aria-hidden="true" />
        reconocida
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
        <AlertTriangle className="size-3" aria-hidden="true" />
        parcial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-destructive">
      <AlertCircle className="size-3" aria-hidden="true" />
      no reconocida
    </span>
  );
}

function formatEstimate(seconds: number): string | null {
  if (seconds <= 0) return null;
  const min = Math.round(seconds / 60);
  return min > 0 ? `~${min} min` : null;
}

function LinePreviewList({
  previews,
  isMultiLine,
  mode,
  onModeChange,
  effectiveLevel,
  levelForLine,
  onLineLevelChange,
}: {
  previews: LinePreview[];
  isMultiLine: boolean;
  mode: LadderMode | null;
  onModeChange: (m: LadderMode) => void;
  effectiveLevel: number;
  levelForLine: (i: number) => number;
  onLineLevelChange: (i: number, n: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-border bg-muted/20 p-3">
      {isMultiLine ? (
        <div className="flex flex-col gap-1.5 border-b border-border/60 pb-2.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Estas {previews.length} líneas son…
          </span>
          <div role="radiogroup" aria-label="Qué representan las líneas" className="flex gap-2">
            <button
              type="button"
              role="radio"
              aria-checked={mode === "levels"}
              onClick={() => onModeChange("levels")}
              className={cn(
                "flex flex-1 items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors",
                mode === "levels"
                  ? "border-accent bg-accent/5 ring-1 ring-accent/40"
                  : "border-border hover:bg-muted/40",
              )}
            >
              <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                <span className="block font-medium text-foreground">Niveles de la escalera</span>
                <span className="block text-[10px] text-muted-foreground">
                  cada línea es un N distinto (bloques separados)
                </span>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === "variants"}
              onClick={() => onModeChange("variants")}
              className={cn(
                "flex flex-1 items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors",
                mode === "variants"
                  ? "border-accent bg-accent/5 ring-1 ring-accent/40"
                  : "border-border hover:bg-muted/40",
              )}
            >
              <ListOrdered className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                <span className="block font-medium text-foreground">Variantes del mismo nivel</span>
                <span className="block text-[10px] text-muted-foreground">
                  peldaños 1..{previews.length} de un solo N{effectiveLevel}
                </span>
              </span>
            </button>
          </div>
        </div>
      ) : null}

      <ol className="flex flex-col gap-1.5">
        {previews.map((p, i) => {
          const estimate = formatEstimate(estimateParseSeconds(p.parse));
          return (
            <li key={p.index} className="flex items-start gap-2">
              {isMultiLine && mode === "levels" ? (
                <Select
                  value={String(levelForLine(i))}
                  onValueChange={(v) => v && onLineLevelChange(i, Number(v))}
                >
                  <SelectTrigger className="h-6 w-14 shrink-0 px-1.5 text-[11px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        N{n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : isMultiLine ? (
                <span className="mt-0.5 min-w-[1.75rem] shrink-0 text-right font-mono text-[10px] font-medium text-muted-foreground/70">
                  P{i + 1}
                </span>
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="break-all font-mono text-xs text-foreground">{p.text}</span>
                  <LineStatusBadge status={p.parse.status} />
                  {estimate ? (
                    <span className="font-mono text-[10px] text-muted-foreground">{estimate}</span>
                  ) : null}
                </span>
                {p.parse.status === "unparsed" ? (
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    Se guardará como texto libre.
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Fila de la tabla estructurada (colapsada, editor alternativo)              */
/* -------------------------------------------------------------------------- */

function TableRow({
  row,
  index,
  onUpdate,
  onRemove,
  canRemove,
}: {
  row: TableRowInput;
  index: number;
  onUpdate: (i: number, field: keyof TableRowInput, value: string) => void;
  onRemove: (i: number) => void;
  canRemove: boolean;
}) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-background p-2.5">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Reps</Label>
          <Input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={row.reps}
            onChange={(e) => onUpdate(index, "reps", e.target.value)}
            className="w-14 text-center"
          />
        </div>
        <span className="mt-5 text-muted-foreground">×</span>
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Dur (min)
          </Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            value={row.duration_min}
            onChange={(e) => onUpdate(index, "duration_min", e.target.value)}
            className="w-20"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Vol (m)
          </Label>
          <Input
            type="number"
            inputMode="numeric"
            min="0"
            step="50"
            value={row.volume_m}
            onChange={(e) => onUpdate(index, "volume_m", e.target.value)}
            className="w-20"
            placeholder="—"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Zona</Label>
          <Select value={row.zone} onValueChange={(v) => onUpdate(index, "zone", v ?? "")}>
            <SelectTrigger className="w-20">
              <SelectValue placeholder="Z?" />
            </SelectTrigger>
            <SelectContent>
              {ZONE_CODES.map((z) => (
                <SelectItem key={z} value={z}>
                  <span className="font-mono text-sm">{z}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {canRemove ? (
        <button
          type="button"
          onClick={() => onRemove(index)}
          className="mt-5 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="Eliminar fila"
        >
          ×
        </button>
      ) : (
        <div className="mt-5 size-5" />
      )}
    </div>
  );
}
