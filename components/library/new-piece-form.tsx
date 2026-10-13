"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Flame,
  Loader2,
  Minus,
  Plus,
  Snowflake,
  Sparkles,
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
import { DisciplineBadge } from "@/components/domain/discipline-badge";

import { createPiece } from "@/app/(app)/library/new-piece-actions";
import {
  inferPieceTags,
  type WorkoutStructure,
} from "@/lib/library/piece-detection";
import {
  MainBlockEditor,
  type MainBlockCreatedInfo,
} from "@/components/library/main-block-editor";
import { MainBlockPostCreate } from "@/components/library/main-block-post-create";
import { ImportTpGrid } from "@/components/library/import-tp-grid";
import { NotationInput, type NotationDisciplineCode } from "@/components/library/notation-input";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";
import {
  checkSeriesOrder,
  SWIM_ROLES,
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import { isDisciplineCode } from "@/lib/workouts/codigos";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface NewPieceCatalog {
  disciplines: Array<{ id: number; code: string; name: string }>;
}

export type PieceTab = "warmup" | "main_block" | "cooldown" | "import_tp";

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

/* -------------------------------------------------------------------------- */
/* Tab metadata                                                                */
/* -------------------------------------------------------------------------- */

interface TabMeta {
  label: string;
  icon: LucideIcon;
  description: string;
}

// Orden: PEGAR PRIMERO.
//
// Antes esta pantalla preguntaba «¿qué tipo de pieza estás escribiendo?» y
// dejaba «Importar de TrainingPeaks» como una cuarta opción, al final. Eran dos
// preguntas distintas metidas en la misma fila: las tres primeras contestan QUÉ
// pieza es, y la cuarta contestaba DE DÓNDE viene — y te obligaba a clasificar
// la pieza ANTES de pegar, cuando es el propio pegado el que declara sus
// partes.
//
// Ahora pegar es el camino normal y va primero: acepta por definición una
// descripción de TrainingPeaks, la abre en sus partes y de ahí salen las dos
// cosas que hacen falta —la descripción tal cual la escribió él, y la
// estructura por bloques—. Las otras tres fichas siguen ahí para escribir una
// pieza suelta, que es el atajo corto y se conserva a propósito.
const TAB_META: Record<PieceTab, TabMeta> = {
  import_tp: {
    label: "Pegar un entreno",
    icon: Download,
    description:
      "Pega lo que traigas —tu notación, una descripción de TrainingPeaks o un CSV de «Export Data»—. Se abre en sus partes: calentamiento, serie principal y vuelta a la calma, cada una con su papel. Nada se guarda hasta que lo apruebas.",
  },
  main_block: {
    label: "Bloque principal",
    icon: Target,
    description:
      "El entreno en sí. Aquí mismo enlazas su calentamiento y vuelta a la calma, y generas los 10 niveles de la escalera.",
  },
  warmup: {
    label: "Calentamiento",
    icon: Flame,
    description:
      "Pieza de calentamiento reutilizable, para elegir desde cualquier bloque principal.",
  },
  cooldown: {
    label: "Vuelta a la calma",
    icon: Snowflake,
    description:
      "Pieza de recuperación reutilizable, para elegir desde cualquier bloque principal.",
  },
};

/* -------------------------------------------------------------------------- */
/* NewPieceForm                                                                */
/* -------------------------------------------------------------------------- */

export function NewPieceForm({
  catalog,
  initialTab,
  warmupOptions,
  cooldownOptions,
}: {
  catalog: NewPieceCatalog;
  initialTab?: PieceTab;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<PieceTab>(
    initialTab ?? "import_tp",
  );
  const [disciplineCode, setDisciplineCode] = React.useState<string>("");
  const [name, setName] = React.useState("");

  // Bloque principal recién creado — cuando no es null, la pestaña
  // "Bloque principal" muestra el panel de después (calent./vuelta +
  // propagación) EN VEZ del editor, sin navegar a otra ruta.
  const [createdInfo, setCreatedInfo] = React.useState<MainBlockCreatedInfo | null>(null);

  // Reset al cambiar de pestaña (mantiene la disciplina — es lo único que
  // suele repetirse entre calentamiento/bloque/vuelta del mismo entreno).
  // Ajuste de estado DURANTE el render, no en un efecto — patrón recomendado
  // por React para "resetear estado cuando cambia una prop/valor" (evita el
  // parpadeo de un render con datos viejos y el lint de cascading renders).
  const [resetForTab, setResetForTab] = React.useState(activeTab);
  if (activeTab !== resetForTab) {
    setResetForTab(activeTab);
    setName("");
    setCreatedInfo(null);
  }

  const meta = TAB_META[activeTab];
  const MetaIcon = meta.icon;

  return (
    <div className="flex flex-col gap-6">
      {/* Tab bar */}
      <div
        role="tablist"
        aria-label="Cómo quieres meter el entreno"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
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
                    isActive ? "text-primary" : "text-muted-foreground",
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

      {/* Discipline selector — compartido por las 3 pestañas */}
      <div className="flex flex-col gap-2">
        <Label className="text-xs uppercase tracking-wider text-muted-foreground">
          Disciplina
        </Label>
        <div role="radiogroup" aria-label="Disciplina" className="flex flex-wrap gap-2">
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
                  "rounded-full transition-all pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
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

      {/* ── Bloque principal ── */}
      {activeTab === "main_block" ? (
        createdInfo ? (
          <MainBlockPostCreate
            info={createdInfo}
            warmupOptions={warmupOptions}
            cooldownOptions={cooldownOptions}
            onCreateAnother={() => {
              setCreatedInfo(null);
              setName("");
            }}
          />
        ) : disciplineCode === "" ? (
          <p className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
            Elige una disciplina arriba para empezar a escribir.
          </p>
        ) : isNotationDisciplineCode(disciplineCode) ? (
          <MainBlockEditor
            disciplineCode={disciplineCode}
            name={name}
            onNameChange={setName}
            onCreated={setCreatedInfo}
          />
        ) : (
          <LegacyMainBlockFallback disciplineCode={disciplineCode} name={name} onNameChange={setName} />
        )
      ) : null}

      {/* ── Calentamiento / Vuelta a la calma ── */}
      {activeTab === "warmup" || activeTab === "cooldown" ? (
        <SimplePieceForm
          key={activeTab}
          kind={activeTab}
          disciplineCode={disciplineCode}
          name={name}
          onNameChange={setName}
          onDone={() => {
            toast.success(
              activeTab === "warmup" ? "Calentamiento creado." : "Vuelta a la calma creada.",
            );
            router.push("/library");
            router.refresh();
          }}
        />
      ) : null}

      {/* ── Importar de TrainingPeaks + autocompletar la cuadrícula ── */}
      {activeTab === "import_tp" ? <ImportTpGrid disciplineCode={disciplineCode} /> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SimplePieceForm — calentamiento / vuelta a la calma                        */
/* -------------------------------------------------------------------------- */

/**
 * UNA SERIE EXTRA. La primera serie sigue siendo el campo "Qué se hace" de
 * siempre: quien escribe una vuelta a la calma de una línea no ve nada nuevo.
 * Las series 2..N solo aparecen cuando se pulsa "Añadir serie" — que es como
 * él construye un calentamiento grande (r(nSeries, volumen)=0,53: AÑADE series,
 * no alarga la que hay).
 */
interface ExtraSeries {
  key: string;
  text: string;
  volume: string;
  durationMin: string;
  swimRole: SwimRole | null;
}

function SimplePieceForm({
  kind,
  disciplineCode,
  name,
  onNameChange,
  onDone,
}: {
  kind: "warmup" | "cooldown";
  disciplineCode: string;
  name: string;
  onNameChange: (v: string) => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [description, setDescription] = React.useState("");
  const [durationMin, setDurationMin] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [notesOpen, setNotesOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  /** Rol de la PRIMERA serie. Solo cuenta cuando hay más de una. */
  const [firstRole, setFirstRole] = React.useState<SwimRole | null>(null);
  const [extra, setExtra] = React.useState<ExtraSeries[]>([]);

  const meta = TAB_META[kind];
  const MetaIcon = meta.icon;

  const multi = extra.length > 0;

  const structure = React.useMemo<WorkoutStructure>(() => {
    const durMin = Number.parseFloat(durationMin);
    return {
      blocks:
        durMin > 0
          ? [{ reps: 1, zone: "Z1", duration_s: Math.round(durMin * 60), volume_m: null }]
          : [],
      description,
    };
  }, [description, durationMin]);

  const inferredTags = React.useMemo(
    () => inferPieceTags(structure, kind),
    [structure, kind],
  );

  // Aviso de orden (activación la última). Solo tiene sentido con varias
  // series; con una no hay orden que romper.
  const orderWarnings = React.useMemo(
    () =>
      multi
        ? checkSeriesOrder([
            { swimRole: firstRole },
            ...extra.map((s) => ({ swimRole: s.swimRole })),
          ])
        : [],
    [multi, firstRole, extra],
  );

  function toInt(v: string): number | null {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function toSeconds(v: string): number | null {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 60) : null;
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
    if (!description.trim()) {
      toast.error("La descripción no puede estar vacía.");
      return;
    }
    const emptyExtra = extra.findIndex((s) => !s.text.trim());
    if (emptyExtra >= 0) {
      toast.error(`La serie ${emptyExtra + 2} está vacía.`);
      return;
    }

    const durMin = Number.parseFloat(durationMin);
    const duration_seconds = Number.isFinite(durMin) && durMin > 0 ? Math.round(durMin * 60) : null;

    setSubmitting(true);
    try {
      const result = await createPiece({
        kind,
        name: name.trim(),
        discipline_code: disciplineCode,
        structure,
        notes: notes.trim() || undefined,
        duration_seconds,
        // Con UNA sola serie no se manda `series`: la acción conserva el
        // camino de siempre y la pieza sale idéntica a como salía antes.
        ...(multi
          ? {
              series: [
                {
                  text: description.trim(),
                  duration_seconds,
                  swim_role: firstRole,
                },
                ...extra.map((s) => ({
                  text: s.text.trim(),
                  volume_meters: toInt(s.volume),
                  duration_seconds: toSeconds(s.durationMin),
                  swim_role: s.swimRole,
                })),
              ],
            }
          : {}),
      });
      if (result.ok) {
        onDone();
      } else {
        toast.error(result.error);
      }
    } catch (err) {
      console.error("[SimplePieceForm] submit error:", err);
      toast.error("Error inesperado al crear la pieza.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="piece-name">Nombre</Label>
        <Input
          id="piece-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={
            kind === "warmup"
              ? "Ej: Calentamiento progresivo con drills"
              : "Ej: Vuelta a la calma suave 10'"
          }
          required
        />
      </div>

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
          className="w-32"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="piece-description">
            {multi ? "Serie 1" : "Qué se hace"}
          </Label>
          {multi ? (
            <select
              aria-label="Rol de la serie 1"
              value={firstRole ?? ""}
              onChange={(e) => setFirstRole((e.target.value || null) as SwimRole | null)}
              className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
            >
              <option value="">Sin rol</option>
              {SWIM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {SWIM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        {isNotationDisciplineCode(disciplineCode) ? (
          <NotationInput
            value={description}
            onChange={setDescription}
            disciplineCode={disciplineCode}
            rows={5}
            placeholder={
              kind === "warmup"
                ? "Ej: 10' suave + 4×30\" progresivos r:30\""
                : "Ej: 10' suave + estiramientos"
            }
          />
        ) : (
          <Textarea
            id="piece-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            required
            className="font-mono text-sm leading-relaxed"
          />
        )}
      </div>

      {/* ── Series 2..N ─────────────────────────────────────────────────── */}
      {extra.map((s, i) => (
        <div key={s.key} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Label className="text-sm">Serie {i + 2}</Label>
            <select
              aria-label={`Rol de la serie ${i + 2}`}
              value={s.swimRole ?? ""}
              onChange={(e) =>
                setExtra((prev) =>
                  prev.map((x) =>
                    x.key === s.key
                      ? { ...x, swimRole: (e.target.value || null) as SwimRole | null }
                      : x,
                  ),
                )
              }
              className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
            >
              <option value="">Sin rol</option>
              {SWIM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {SWIM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <div className="ml-auto flex items-center gap-1.5">
              <Input
                aria-label={`Metros de la serie ${i + 2}`}
                type="number"
                min="0"
                inputMode="numeric"
                value={s.volume}
                onChange={(e) =>
                  setExtra((prev) =>
                    prev.map((x) => (x.key === s.key ? { ...x, volume: e.target.value } : x)),
                  )
                }
                placeholder="m"
                className="h-7 w-[4.5rem] text-xs pointer-coarse:h-11 pointer-coarse:w-24"
              />
              <Input
                aria-label={`Minutos de la serie ${i + 2}`}
                type="number"
                min="0"
                step="0.5"
                inputMode="decimal"
                value={s.durationMin}
                onChange={(e) =>
                  setExtra((prev) =>
                    prev.map((x) => (x.key === s.key ? { ...x, durationMin: e.target.value } : x)),
                  )
                }
                placeholder="min"
                className="h-7 w-[4.5rem] text-xs pointer-coarse:h-11 pointer-coarse:w-24"
              />
              <button
                type="button"
                onClick={() => setExtra((prev) => prev.filter((x) => x.key !== s.key))}
                aria-label={`Quitar la serie ${i + 2}`}
                className="inline-flex items-center justify-center rounded p-1 text-muted-foreground pointer-coarse:size-11 hover:bg-destructive/10 hover:text-destructive"
              >
                <Minus aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>
          {isNotationDisciplineCode(disciplineCode) ? (
            <NotationInput
              value={s.text}
              onChange={(text) =>
                setExtra((prev) => prev.map((x) => (x.key === s.key ? { ...x, text } : x)))
              }
              disciplineCode={disciplineCode}
              rows={2}
              ariaLabel={`Notación de la serie ${i + 2}`}
            />
          ) : (
            <Textarea
              aria-label={`Notación de la serie ${i + 2}`}
              value={s.text}
              onChange={(e) =>
                setExtra((prev) =>
                  prev.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)),
                )
              }
              rows={2}
              className="font-mono text-sm leading-relaxed"
            />
          )}
        </div>
      ))}

      {/* Su forma de hacer un calentamiento grande es AÑADIR SERIES, nunca
          alargar una sola (r(nSeries, volumen)=0,53 en dos temporadas). */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() =>
          setExtra((prev) => [
            ...prev,
            {
              key: crypto.randomUUID(),
              text: "",
              volume: "",
              durationMin: "",
              swimRole: null,
            },
          ])
        }
      >
        <Plus aria-hidden="true" />
        Añadir serie
      </Button>

      {orderWarnings.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2"
        >
          {orderWarnings.map((w) => (
            <p
              key={w.code}
              className="text-xs leading-snug text-amber-700 dark:text-amber-400"
            >
              {w.message}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            Es un aviso, no un bloqueo: puedes crearla así.
          </p>
        </div>
      ) : null}

      {inferredTags.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <Label className="flex items-center gap-1 text-xs text-muted-foreground">
            <Sparkles aria-hidden="true" className="size-3" />
            Tags auto-inferidos
          </Label>
          <div className="flex flex-wrap gap-1">
            {inferredTags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-accent-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-md border border-border">
        <button
          type="button"
          onClick={() => setNotesOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground pointer-coarse:min-h-11 hover:text-foreground"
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
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Notas que solo ve el coach…"
            />
          </div>
        ) : null}
      </div>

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
  );
}

/* -------------------------------------------------------------------------- */
/* LegacyMainBlockFallback — disciplinas sin notación (p.ej. Gimnasio)        */
/* -------------------------------------------------------------------------- */

/**
 * El parser (`lib/workouts/parser.ts`) solo entiende natación/ciclismo/
 * carrera — la escalera "notación primero" no aplica a disciplinas fuera de
 * esas 3 (p.ej. Gimnasio: ejercicios, no zonas). Para esas, se conserva la
 * tabla estructurada + la `createPiece` de siempre (sin cambios), en vez de
 * fingir que la propagación por niveles también aplica ahí.
 */
interface FallbackRow {
  id: string;
  reps: string;
  zone: string;
  duration_min: string;
  volume_m: string;
}

function LegacyMainBlockFallback({
  disciplineCode,
  name,
  onNameChange,
}: {
  disciplineCode: string;
  name: string;
  onNameChange: (v: string) => void;
}) {
  const router = useRouter();
  const zones = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];
  const [rows, setRows] = React.useState<FallbackRow[]>([
    { id: crypto.randomUUID(), reps: "1", zone: "Z4", duration_min: "", volume_m: "" },
  ]);
  const [description, setDescription] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const structure = React.useMemo<WorkoutStructure>(
    () => ({
      blocks: rows.map((r) => {
        const reps = Math.max(1, Number.parseInt(r.reps, 10) || 1);
        const durMin = Number.parseFloat(r.duration_min);
        const volM = Number.parseInt(r.volume_m, 10);
        return {
          reps,
          zone: r.zone || "Z1",
          duration_s: Number.isFinite(durMin) && durMin > 0 ? Math.round(durMin * 60) : null,
          volume_m: Number.isFinite(volM) && volM > 0 ? volM : null,
        };
      }),
      description,
    }),
    [rows, description],
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      toast.error("Ponle un nombre a la pieza.");
      return;
    }
    const hasMeasure = rows.some((r) => {
      const dur = Number.parseFloat(r.duration_min);
      const vol = Number.parseInt(r.volume_m, 10);
      return (Number.isFinite(dur) && dur > 0) || (Number.isFinite(vol) && vol > 0);
    });
    if (!hasMeasure) {
      toast.error("Añade duración (min) o volumen a al menos una fila.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await createPiece({
        kind: "main_block",
        name: name.trim(),
        discipline_code: disciplineCode,
        structure,
      });
      if (result.ok) {
        toast.success("Pieza creada correctamente.");
        router.push("/library");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Esta disciplina todavía no tiene notación ni escalera por niveles —
        usa la tabla de intervalos.
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fallback-name">Nombre</Label>
        <Input
          id="fallback-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <div key={row.id} className="flex items-start gap-2 rounded-md border border-border bg-background p-3">
            <span className="mt-2 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
              {i + 1}
            </span>
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <Input
                type="number"
                min="1"
                value={row.reps}
                onChange={(e) =>
                  setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, reps: e.target.value } : r)))
                }
                className="w-16 text-center"
                aria-label="Reps"
              />
              <Input
                type="number"
                min="0"
                step="0.5"
                value={row.duration_min}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, duration_min: e.target.value } : r)),
                  )
                }
                placeholder="min"
                className="w-20"
                aria-label="Duración en minutos"
              />
              <Input
                type="number"
                min="0"
                value={row.volume_m}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, volume_m: e.target.value } : r)),
                  )
                }
                placeholder="m"
                className="w-20"
                aria-label="Volumen en metros"
              />
              <Select
                value={row.zone}
                onValueChange={(v) =>
                  setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, zone: v ?? "" } : r)))
                }
              >
                <SelectTrigger className="w-20">
                  <SelectValue placeholder="Z?" />
                </SelectTrigger>
                <SelectContent>
                  {zones.map((z) => (
                    <SelectItem key={z} value={z}>
                      {z}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {rows.length > 1 ? (
              <button
                type="button"
                onClick={() => setRows((prev) => prev.filter((r) => r.id !== row.id))}
                className="mt-2 inline-flex items-center justify-center rounded p-1 text-muted-foreground pointer-coarse:size-11 hover:bg-destructive/10 hover:text-destructive"
                aria-label="Eliminar fila"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setRows((prev) => [
              ...prev,
              { id: crypto.randomUUID(), reps: "1", zone: "Z4", duration_min: "", volume_m: "" },
            ])
          }
          className="w-fit"
        >
          <Plus aria-hidden="true" />
          Añadir fila
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="fallback-description">
          Descripción <span className="font-normal text-muted-foreground">(opcional)</span>
        </Label>
        <Textarea
          id="fallback-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          Crear bloque
        </Button>
      </div>
    </form>
  );
}
