"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Loader2,
  Minus,
  PenLine,
  Plus,
  Snowflake,
  Sparkles,
  Table2,
  Target,
  type LucideIcon,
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
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";

import { createPiece } from "@/app/(app)/library/new-piece-actions";
import {
  inferPieceTags,
  type WorkoutStructure,
} from "@/lib/library/piece-detection";
import { ProgressionEditor } from "@/components/library/progression-editor";
import type { ProgressionRules } from "@/lib/library/block-resolver";
import {
  NotationInput,
  type NotationDisciplineCode,
} from "@/components/library/notation-input";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface NewPieceCatalog {
  disciplines: Array<{ id: number; code: string; name: string }>;
}

export type PieceTab = "warmup" | "main_block" | "cooldown";

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}

const NOTATION_DISCIPLINE_CODES = new Set<NotationDisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
function isNotationDisciplineCode(
  value: string,
): value is NotationDisciplineCode {
  return NOTATION_DISCIPLINE_CODES.has(value as NotationDisciplineCode);
}

type MainBlockInputMode = "table" | "text";

/* -------------------------------------------------------------------------- */
/* Tab metadata                                                                */
/* -------------------------------------------------------------------------- */

interface TabMeta {
  label: string;
  icon: LucideIcon;
  description: string;
  placeholder: string;
}

const TAB_META: Record<PieceTab, TabMeta> = {
  warmup: {
    label: "Calentamiento",
    icon: Flame,
    description:
      "Pieza de calentamiento reutilizable. Aparece en el selector de plantillas al construir sesiones.",
    placeholder: "Ej: 10' suave + 4×30\" progresivos r:30\"",
  },
  main_block: {
    label: "Bloque principal",
    icon: Target,
    description:
      "Conjunto de intervalos o esfuerzo continuo. El coach lo combina con un calentamiento y vuelta a la calma.",
    placeholder: "Ej: 4×8' Z4 umbral r:2' — cadencia 90rpm",
  },
  cooldown: {
    label: "Vuelta a la calma",
    icon: Snowflake,
    description:
      "Pieza de recuperación reutilizable. Aparece en el selector de plantillas al construir sesiones.",
    placeholder: "Ej: 10' suave + estiramientos",
  },
};

/* -------------------------------------------------------------------------- */
/* IntervalBlockRow                                                            */
/* -------------------------------------------------------------------------- */

interface IntervalBlockState {
  id: string;
  reps: string;
  zone: string;
  duration_min: string; // minutes as string
  volume_m: string;
}

function IntervalBlockRow({
  block,
  index,
  onUpdate,
  onRemove,
  canRemove,
}: {
  block: IntervalBlockState;
  index: number;
  onUpdate: (id: string, field: keyof IntervalBlockState, value: string) => void;
  onRemove: (id: string) => void;
  canRemove: boolean;
}) {
  const zones = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-background p-3">
      <span className="mt-2 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground">
        {index + 1}
      </span>

      <div className="flex flex-1 flex-wrap items-center gap-2">
        {/* Reps */}
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Reps
          </Label>
          <Input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={block.reps}
            onChange={(e) => onUpdate(block.id, "reps", e.target.value)}
            className="w-16 text-center"
            placeholder="1"
          />
        </div>

        <span className="mt-5 text-muted-foreground">×</span>

        {/* Duration */}
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Dur (min)
          </Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            value={block.duration_min}
            onChange={(e) => onUpdate(block.id, "duration_min", e.target.value)}
            className="w-20"
            placeholder="8"
          />
        </div>

        {/* Volume */}
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Vol (m)
          </Label>
          <Input
            type="number"
            inputMode="numeric"
            min="0"
            step="50"
            value={block.volume_m}
            onChange={(e) => onUpdate(block.id, "volume_m", e.target.value)}
            className="w-24"
            placeholder="—"
          />
        </div>

        {/* Zone */}
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Zona
          </Label>
          <Select
            value={block.zone}
            onValueChange={(v) => onUpdate(block.id, "zone", v ?? "")}
          >
            <SelectTrigger className="w-20">
              <SelectValue placeholder="Z?" />
            </SelectTrigger>
            <SelectContent>
              {zones.map((z) => (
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
          onClick={() => onRemove(block.id)}
          className="mt-6 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          aria-label="Eliminar bloque"
        >
          <Minus aria-hidden="true" className="size-4" />
        </button>
      ) : (
        <div className="mt-6 size-6" />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Inferred tags preview                                                        */
/* -------------------------------------------------------------------------- */

function InferredTagsPreview({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="flex items-center gap-1 text-xs text-muted-foreground">
        <Sparkles aria-hidden="true" className="size-3" />
        Tags auto-inferidos
      </Label>
      <div className="flex flex-wrap gap-1">
        {tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent-foreground"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* NewPieceForm                                                                */
/* -------------------------------------------------------------------------- */

export function NewPieceForm({
  catalog,
  initialTab,
}: {
  catalog: NewPieceCatalog;
  initialTab?: PieceTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<PieceTab>(
    initialTab ?? "warmup",
  );
  const [disciplineCode, setDisciplineCode] = React.useState<string>("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [durationMin, setDurationMin] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [notesOpen, setNotesOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  // Main block: input mode toggle ("table" = classic intervals, "text" = free notation).
  const [mainBlockInputMode, setMainBlockInputMode] =
    React.useState<MainBlockInputMode>("table");

  // Main block: free-text notation (used only in "text" mode).
  const [notationText, setNotationText] = React.useState("");

  // Main block: structured intervals.
  const [blocks, setBlocks] = React.useState<IntervalBlockState[]>([
    { id: crypto.randomUUID(), reps: "1", zone: "Z4", duration_min: "", volume_m: "" },
  ]);

  // Main block: progression rules (only applied to main_block tab).
  const [progressionRules, setProgressionRules] = React.useState<ProgressionRules | null>(null);
  const [progressionOpen, setProgressionOpen] = React.useState(false);

  // Reset form state when tab changes.
  React.useEffect(() => {
    setName("");
    setDescription("");
    setDurationMin("");
    setNotes("");
    setBlocks([
      { id: crypto.randomUUID(), reps: "1", zone: "Z4", duration_min: "", volume_m: "" },
    ]);
    setProgressionRules(null);
    setProgressionOpen(false);
    setMainBlockInputMode("table");
    setNotationText("");
  }, [activeTab]);

  // Compute inferred tags for preview.
  const structure = React.useMemo<WorkoutStructure>(() => {
    if (activeTab === "main_block") {
      if (mainBlockInputMode === "text") {
        // Text mode: the notation is the source of truth.
        // We still need at least one block with a zone for createPiece's
        // zone-lookup logic. Extract the primary zone from the parsed steps,
        // falling back to Z4 when the notation is unparsed.
        const trimmed = notationText.trim();
        let primaryZone = "Z4";
        if (trimmed && isNotationDisciplineCode(disciplineCode)) {
          const parsed = parseWorkoutDescription(trimmed, disciplineCode);
          if (parsed.structure) {
            const zoneFromStep = (steps: Step[]): string | null => {
              for (const step of steps) {
                if (step.target?.zone) return step.target.zone;
                if (step.type === "repeat" && step.children) {
                  const z = zoneFromStep(step.children);
                  if (z) return z;
                }
              }
              return null;
            };
            primaryZone = zoneFromStep(parsed.structure.steps) ?? "Z4";
          }
        }
        return {
          blocks: [{ reps: 1, zone: primaryZone, duration_s: null, volume_m: null }],
          description: trimmed || undefined,
        };
      }
      return {
        blocks: blocks
          .map((b) => {
            const reps = Math.max(1, Number.parseInt(b.reps, 10) || 1);
            const durMin = Number.parseFloat(b.duration_min);
            const volM = Number.parseInt(b.volume_m, 10);
            return {
              reps,
              zone: b.zone || "Z1",
              duration_s:
                Number.isFinite(durMin) && durMin > 0
                  ? Math.round(durMin * 60)
                  : null,
              volume_m:
                Number.isFinite(volM) && volM > 0 ? volM : null,
            };
          }),
        description,
      };
    }
    // For warmup/cooldown: just pass description.
    const durMin = Number.parseFloat(durationMin);
    return {
      blocks: durMin > 0 ? [{ reps: 1, zone: "Z1", duration_s: Math.round(durMin * 60), volume_m: null }] : [],
      description,
    };
  }, [activeTab, mainBlockInputMode, notationText, blocks, description, durationMin, disciplineCode]);

  const inferredTags = React.useMemo(() => {
    return inferPieceTags(structure, activeTab);
  }, [structure, activeTab]);

  function addBlock() {
    setBlocks((prev) => [
      ...prev,
      { id: crypto.randomUUID(), reps: "1", zone: "Z4", duration_min: "", volume_m: "" },
    ]);
  }

  function removeBlock(id: string) {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  }

  function updateBlock(
    id: string,
    field: keyof IntervalBlockState,
    value: string,
  ) {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, [field]: value } : b)),
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    if (!disciplineCode) {
      toast.error("Selecciona una disciplina.");
      return;
    }
    if (!name.trim()) {
      toast.error("Ponle un nombre a la pieza.");
      return;
    }
    if (activeTab === "warmup" || activeTab === "cooldown") {
      if (!description.trim()) {
        toast.error("La descripción no puede estar vacía.");
        return;
      }
    }
    if (activeTab === "main_block") {
      if (mainBlockInputMode === "text") {
        if (!notationText.trim()) {
          toast.error("Escribe la notación del bloque.");
          return;
        }
      } else {
        const hasZone = blocks.some((b) => b.zone);
        if (!hasZone) {
          toast.error("Añade al menos un bloque con zona.");
          return;
        }
        // Require at least one block with a real duration or volume so the
        // piece has a measurable load — a zone-only block defaults to Z4 but
        // carries no training stimulus that the plan can schedule.
        const hasMeasure = blocks.some((b) => {
          const dur = Number.parseFloat(b.duration_min);
          const vol = Number.parseInt(b.volume_m, 10);
          return (Number.isFinite(dur) && dur > 0) || (Number.isFinite(vol) && vol > 0);
        });
        if (!hasMeasure) {
          toast.error(
            "Añade duración (min) o volumen (m) a al menos un bloque.",
          );
          return;
        }
      }
    }

    const durMin = Number.parseFloat(durationMin);
    const duration_seconds =
      Number.isFinite(durMin) && durMin > 0
        ? Math.round(durMin * 60)
        : null;

    setSubmitting(true);
    try {
      const result = await createPiece({
        kind: activeTab,
        name: name.trim(),
        discipline_code: disciplineCode,
        structure,
        notes: notes.trim() || undefined,
        duration_seconds,
        progressionRules: activeTab === "main_block" ? progressionRules : undefined,
      });

      if (result.ok) {
        // Discriminated return shape: main_block lives in workout_blocks (numeric
        // id); warmup/cooldown live in workout_sessions (uuid). For now both
        // navigate back to /library — block-specific deep links arrive in 5C.
        toast.success("Pieza creada correctamente.");
        // Aviso NO fatal: el bloque se creó pero la propuesta de progresión IA
        // falló (P2). El coach puede pedirla luego a mano.
        if (result.target === "block" && result.warning) {
          toast.warning(result.warning);
        }
        router.push("/library");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } catch (err) {
      console.error("[NewPieceForm] submit error:", err);
      toast.error("Error inesperado al crear la pieza.");
    } finally {
      setSubmitting(false);
    }
  }

  const meta = TAB_META[activeTab];
  const MetaIcon = meta.icon;

  return (
    <div className="flex flex-col gap-6">
      {/* Tab bar */}
      <div
        role="tablist"
        aria-label="Tipo de pieza"
        className="grid grid-cols-3 gap-2"
      >
        {(Object.entries(TAB_META) as [PieceTab, TabMeta][]).map(
          ([tab, tabMeta]) => {
            const Icon = tabMeta.icon;
            const isActive = tab === activeTab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-lg border px-3 py-3 text-left text-sm transition-all",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-accent bg-accent/5 ring-2 ring-accent/40"
                    : "border-border hover:bg-muted/30",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-4",
                    isActive ? "text-accent" : "text-muted-foreground",
                  )}
                />
                <span className="font-medium leading-tight text-foreground">
                  {tabMeta.label}
                </span>
              </button>
            );
          },
        )}
      </div>

      {/* Description of active tab */}
      <div className="rounded-md border border-border bg-muted/30 px-4 py-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MetaIcon aria-hidden="true" className="size-4 shrink-0" />
          {meta.description}
        </p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Discipline selector */}
        <div className="flex flex-col gap-2">
          <Label className="text-xs uppercase tracking-wider text-muted-foreground">
            Disciplina
          </Label>
          <div
            role="radiogroup"
            aria-label="Disciplina"
            className="flex flex-wrap gap-2"
          >
            {catalog.disciplines.map((d) => {
              const active = disciplineCode === d.code;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setDisciplineCode(d.code)}
                  className={cn(
                    "rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                      : "opacity-75 hover:opacity-100",
                  )}
                >
                  {isDisciplineCode(d.code) ? (
                    <DisciplineBadge code={d.code} size="md" />
                  ) : (
                    <span className="rounded-full bg-muted px-3 py-1 text-xs">
                      {d.name}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Name */}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="piece-name">Nombre</Label>
          <Input
            id="piece-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              activeTab === "warmup"
                ? "Ej: Calentamiento progresivo con drills"
                : activeTab === "cooldown"
                  ? "Ej: Vuelta a la calma suave 10'"
                  : "Ej: 4×8min Z4 umbral"
            }
            required
          />
        </div>

        {/* Warmup / Cooldown: duration + description */}
        {(activeTab === "warmup" || activeTab === "cooldown") && (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="piece-duration">Duración (min)</Label>
              <Input
                id="piece-duration"
                type="number"
                inputMode="decimal"
                min="1"
                step="1"
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                placeholder="Ej: 15"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="piece-description">Descripción</Label>
              <Textarea
                id="piece-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={5}
                required
                placeholder={meta.placeholder}
                className="font-mono text-[13px] leading-relaxed"
              />
            </div>
          </>
        )}

        {/* Main block: structured intervals OR free notation */}
        {activeTab === "main_block" && (
          <div className="flex flex-col gap-3">
            {/* ── Input mode toggle ── */}
            <div
              role="group"
              aria-label="Modo de entrada del bloque principal"
              className="inline-flex self-start rounded-md border border-border bg-muted p-0.5 gap-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mainBlockInputMode === "table"}
                onClick={() => setMainBlockInputMode("table")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-medium transition-colors",
                  mainBlockInputMode === "table"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Table2 className="size-3" aria-hidden="true" />
                Tabla de intervalos
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mainBlockInputMode === "text"}
                onClick={() => setMainBlockInputMode("text")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-3 py-1 text-[11px] font-medium transition-colors",
                  mainBlockInputMode === "text"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <PenLine className="size-3" aria-hidden="true" />
                Notación de texto
              </button>
            </div>

            {/* ── Table mode ── */}
            {mainBlockInputMode === "table" && (
              <>
                <div className="flex flex-col gap-2">
                  {blocks.map((block, i) => (
                    <IntervalBlockRow
                      key={block.id}
                      block={block}
                      index={i}
                      onUpdate={updateBlock}
                      onRemove={removeBlock}
                      canRemove={blocks.length > 1}
                    />
                  ))}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addBlock}
                  className="w-fit"
                >
                  <Plus aria-hidden="true" />
                  Añadir bloque
                </Button>

                {/* Optional description for main block */}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="piece-description-main">
                    Descripción libre{" "}
                    <span className="font-normal text-muted-foreground">
                      (opcional)
                    </span>
                  </Label>
                  <Textarea
                    id="piece-description-main"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    placeholder={meta.placeholder}
                    className="font-mono text-[13px] leading-relaxed"
                  />
                </div>
              </>
            )}

            {/* ── Text / notation mode ── */}
            {mainBlockInputMode === "text" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="piece-notation">
                  Notación del coach
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Escribe la notación directamente (ej:{" "}
                  <span className="font-mono">4×8&apos; Z4 r=2&apos;</span>
                  ). La estructura se detecta al instante. Si no se reconoce,
                  el texto se guarda tal cual.
                </p>
                <NotationInput
                  value={notationText}
                  onChange={setNotationText}
                  disciplineCode={
                    isNotationDisciplineCode(disciplineCode)
                      ? disciplineCode
                      : "natacion"
                  }
                  placeholder={meta.placeholder}
                  rows={4}
                />
              </div>
            )}

            {/* Progression section (collapsible) */}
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
                  <ProgressionEditor
                    value={progressionRules}
                    onChange={setProgressionRules}
                  />
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* Inferred tags preview */}
        <InferredTagsPreview tags={inferredTags} />

        {/* Notes (collapsible) */}
        <div className="rounded-md border border-border">
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <span>Notas internas (opcional)</span>
            {notesOpen ? (
              <ChevronUp aria-hidden="true" className="size-3.5" />
            ) : (
              <ChevronDown aria-hidden="true" className="size-3.5" />
            )}
          </button>
          {notesOpen ? (
            <div className="px-3 pb-3">
              <Textarea
                id="piece-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Notas que solo ve el coach…"
              />
            </div>
          ) : null}
        </div>

        {/* Submit */}
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <MetaIcon aria-hidden="true" />
            )}
            Crear {meta.label.toLowerCase()}
          </Button>
        </div>
      </form>
    </div>
  );
}
