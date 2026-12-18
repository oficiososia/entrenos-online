"use client";

import * as React from "react";
import {
  Waves,
  Flame,
  Snowflake,
  Target,
  Wrench,
  Footprints,
  Hand,
  ChevronDown,
  AlertTriangle,
  Ruler,
  Check,
  Loader2,
  Save,
  GitBranch,
  Replace,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  SCAFFOLD_OBJECTIVES,
  SCAFFOLD_LEVELS,
} from "@/lib/library/catalog-scaffold";
import { CopyToTrainingPeaks } from "@/components/library/copy-to-trainingpeaks";
import {
  saveSwimBlockToCatalog,
  applySwimVariation,
  saveSwimSessionToLibrary,
} from "@/app/(app)/library/swim-catalog-actions";
import { asZoneCode } from "@/lib/workouts/codigos";
import { registrarDecisionDelCopiloto } from "@/app/(app)/retroalimentacion-actions";

/**
 * Retroalimentación (fase 1): lo que guardó de la propuesta del copiloto de
 * natación. Best-effort y en segundo plano: no espera ni avisa de nada.
 */
function anotarDecision(d: {
  tarea: string;
  propuesto: unknown;
  guardado?: unknown;
  editada?: boolean;
  fuente_tabla?: string | null;
  fuente_id?: string | null;
}) {
  void registrarDecisionDelCopiloto({
    punto: "copiloto_natacion",
    disciplina: "natacion",
    desenlace: d.editada ? "editada" : "aceptada",
    tarea: d.tarea,
    propuesto: d.propuesto,
    guardado: d.guardado,
    fuente_tabla: d.fuente_tabla ?? null,
    fuente_id: d.fuente_id ?? null,
  }).catch(() => {});
}

/* -------------------------------------------------------------------------- */
/* Types (shape devuelto por generate_swim_session / vary_swim_session)        */
/* -------------------------------------------------------------------------- */

export interface SwimSegmentData {
  role: string;
  text: string;
  stroke?: string | null;
  mode?: string | null;
  equipment?: string[] | null;
  note?: string | null;
}

/**
 * Datos de una PIEZA (bloque) guardable en el catálogo: coordenada
 * (natación · zona · objetivo · nivel) + estructura ensamblada + notación.
 * Solo presente cuando la propuesta es de BLOQUE y trae coordenada completa.
 * En propuestas de SESIÓN completa es null → no se ofrece "Guardar como pieza".
 */
export interface SwimBlockSaveData {
  zone_code: string;
  objective_code: string;
  level_n: number;
  description: string;
  structure: unknown;
}

/**
 * Datos para APLICAR una variación de un entreno REFERENCIADO
 * (REFERENCIA→MODIFICACIÓN). Solo presente cuando la propuesta de `vary` partió
 * de un workout_id concreto (el coach está "mejorando" ese entreno). Permite
 * ofrecer "Guardar como variación" / "Reemplazar".
 */
export interface SwimApplyTargetData {
  targetWorkoutId: number;
  structureStatus: string | null;
  description: string;
  structure: unknown;
}

export interface SwimSessionCardData {
  kind: "generate" | "vary";
  pool_length_m?: number | null;
  total_volume_m?: number | null;
  segments: SwimSegmentData[];
  rationale?: string | null;
  warnings?: string[] | null;
  /**
   * Estructura ensamblada del entreno propuesto (jsonb crudo de
   * `proposed_structure`), para "Copiar para TrainingPeaks". Null si la tool no
   * la devolvió → el botón "Copiar bloques" queda deshabilitado.
   */
  structure?: unknown;
  /** Notación legible del entreno (`proposed_text`), para copiar la descripción. */
  proposedText?: string | null;
  /** Solo variación: serie principal preservada. */
  preserved_main?: { zone: string | null; volume_m: number } | null;
  /** Solo variación: foco trabajado. */
  focus?: string | null;
  /** Pieza de catálogo guardable (solo bloques con coordenada). */
  block?: SwimBlockSaveData | null;
  /** Aplicar sobre un entreno referenciado (solo variaciones con workout_id). */
  applyTarget?: SwimApplyTargetData | null;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const ROLE_LABEL: Record<string, string> = {
  warmup: "Calentamiento",
  drill: "Técnica",
  preset: "Pre-serie",
  main: "Serie principal",
  pull: "Pull",
  kick: "Patada",
  cooldown: "Vuelta a la calma",
};

function roleIcon(role: string): React.ReactNode {
  switch (role) {
    case "warmup":
      return <Flame aria-hidden className="size-3.5 text-muted-foreground" />;
    case "drill":
      return <Wrench aria-hidden className="size-3.5 text-muted-foreground" />;
    case "kick":
      return <Footprints aria-hidden className="size-3.5 text-muted-foreground" />;
    case "pull":
      return <Hand aria-hidden className="size-3.5 text-muted-foreground" />;
    case "cooldown":
      return <Snowflake aria-hidden className="size-3.5 text-muted-foreground" />;
    default:
      return <Target aria-hidden className="size-3.5 text-muted-foreground" />;
  }
}

const STROKE_LABEL: Record<string, string> = {
  crol: "crol",
  espalda: "espalda",
  braza: "braza",
  mariposa: "mariposa",
  estilos: "estilos",
};

const MODE_LABEL: Record<string, string> = {
  nado: "nado",
  patada: "patada",
  brazada: "brazada",
  tecnica: "técnica",
};

const EQUIP_LABEL: Record<string, string> = {
  palas: "palas",
  pull_buoy: "pull-buoy",
  aletas: "aletas",
  tabla: "tabla",
  banda: "banda",
  snorkel: "snorkel",
  paracaidas: "paracaídas",
};

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Guardar pieza en el catálogo                                                */
/* -------------------------------------------------------------------------- */

type SaveState = "idle" | "saving" | "saved" | "error";

/** Etiqueta corta del objetivo del catálogo (`desarrollo_progresion` → "Progresión"). */
function objectiveShort(code: string): string {
  return SCAFFOLD_OBJECTIVES.find((o) => o.code === code)?.short ?? code;
}

/** Coordenada de aterrizaje legible: "Z4 · Progresión · N5". */
function catalogCoordLabel(
  zoneCode: string,
  objectiveCode: string,
  levelN: number,
): string {
  return `${zoneCode} · ${objectiveShort(objectiveCode)} · N${levelN}`;
}

/**
 * Guardado de la pieza (bloque) generada como variación reutilizable del
 * catálogo, preservando la estructura ensamblada (stroke/mode/equipment). Solo
 * se renderiza para propuestas de BLOQUE con coordenada completa.
 *
 * La coordenada DESTINO es explícita ANTES de guardar: el copiloto la rellena
 * en su tool-call (`generate_swim_block`/`vary_swim_block` la exigen), pero el
 * coach no la había pedido y la pieza aterrizaba en una celda que nunca vio
 * (p.ej. "para todos los niveles" → N5 en silencio). Ahora:
 *   - la zona se muestra fija (la impone el contenido generado: una serie Z4 no
 *     se archiva en otra zona),
 *   - objetivo y nivel — que son decisiones de ARCHIVADO, no de contenido — son
 *     editables con el mismo selector que la tarjeta de dictado
 *     (`components/voice/workout-split-card.tsx`),
 *   - el botón dice a dónde va: "Guardar en Z4 · Progresión · N5".
 * Tras guardar, el toast repite la coordenada y enlaza a la pieza.
 */
function SaveBlockButton({ block }: { block: SwimBlockSaveData }) {
  const router = useRouter();
  const [state, setState] = React.useState<SaveState>("idle");
  const [savedBlockId, setSavedBlockId] = React.useState<number | null>(null);
  const [objectiveCode, setObjectiveCode] = React.useState(block.objective_code);
  const [levelN, setLevelN] = React.useState(block.level_n);

  // Re-siembra si el copiloto propone OTRA coordenada. `block` se recrea en cada
  // render (lo produce `parseSwimSession` en chat-message), así que comparamos
  // por VALOR: por identidad borraríamos la elección del coach en cada render.
  const proposedCoord = `${block.objective_code}__${block.level_n}`;
  const [syncedCoord, setSyncedCoord] = React.useState(proposedCoord);
  if (syncedCoord !== proposedCoord) {
    setSyncedCoord(proposedCoord);
    setObjectiveCode(block.objective_code);
    setLevelN(block.level_n);
  }

  const zone = asZoneCode(block.zone_code);
  const destination = catalogCoordLabel(block.zone_code, objectiveCode, levelN);

  const handleSave = async () => {
    setState("saving");
    try {
      const res = await saveSwimBlockToCatalog({
        zone_code: block.zone_code,
        objective_code: objectiveCode,
        level_n: levelN,
        description: block.description,
        structure: block.structure,
      });
      if (res.ok) {
        const blockId = res.data?.block_id ?? null;
        setState("saved");
        setSavedBlockId(blockId);
        anotarDecision({
          tarea: "guardar_pieza",
          propuesto: { description: block.description, objective_code: block.objective_code, level_n: block.level_n },
          guardado: { objective_code: objectiveCode, level_n: levelN },
          editada: objectiveCode !== block.objective_code || levelN !== block.level_n,
          fuente_tabla: blockId != null ? "blocks" : null,
          fuente_id: blockId != null ? String(blockId) : null,
        });
        toast.success(`Guardada en ${destination}`, {
          description: "Natación · catálogo",
          duration: 8000,
          action:
            blockId != null
              ? {
                  label: "Ver pieza",
                  onClick: () => router.push(`/library/blocks/${blockId}`),
                }
              : undefined,
        });
      } else {
        setState("error");
        toast.error(res.error);
      }
    } catch {
      setState("error");
      toast.error("No se ha podido guardar la pieza. Inténtalo de nuevo.");
    }
  };

  // Confirmación PERSISTENTE en la card (el toast se va; esto se queda): dice en
  // qué celda aterrizó y enlaza a la pieza, como las variaciones aplicadas.
  if (state === "saved") {
    const label = `Guardada en ${destination}`;
    return savedBlockId != null ? (
      <a
        href={`/library/blocks/${savedBlockId}`}
        className="touch-target inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion hover:underline"
      >
        <Check aria-hidden className="size-3.5" />
        {label} — ver pieza
      </a>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion">
        <Check aria-hidden className="size-3.5" />
        {label}
      </span>
    );
  }

  const busy = state === "saving";

  return (
    <div className="flex flex-col gap-2">
      {/* Coordenada DESTINO — visible y corregible ANTES de guardar. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-medium text-muted-foreground">
          Destino
        </span>
        {zone ? (
          <ZoneBadge code={zone} size="sm" />
        ) : (
          <span className="font-mono text-[11px] text-foreground">{block.zone_code}</span>
        )}

        <Select
          value={objectiveCode}
          onValueChange={(v: string | null) => {
            if (v) setObjectiveCode(v);
          }}
          disabled={busy}
        >
          <SelectTrigger size="sm" className="text-[11px]" aria-label="Objetivo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SCAFFOLD_OBJECTIVES.map((o) => (
              <SelectItem key={o.code} value={o.code}>
                {o.short}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={String(levelN)}
          onValueChange={(v: string | null) => {
            if (v) setLevelN(Number.parseInt(v, 10));
          }}
          disabled={busy}
        >
          <SelectTrigger size="sm" className="text-[11px]" aria-label="Nivel">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SCAFFOLD_LEVELS.map((n) => (
              <SelectItem key={n} value={String(n)}>
                N{n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] text-muted-foreground">
          Propuesta — revisa la celda antes de guardarla en el catálogo.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleSave}
          disabled={busy}
        >
          {busy ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : (
            <Save aria-hidden />
          )}
          {busy
            ? "Guardando…"
            : state === "error"
              ? `Reintentar · ${destination}`
              : `Guardar en ${destination}`}
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Guardar SESIÓN COMPLETA en la biblioteca (F6)                               */
/* -------------------------------------------------------------------------- */

/**
 * DESTINO de una sesión completa guardada: la pestaña "Sesiones" de la
 * biblioteca, filtrada por natación. No existe (todavía) una ficha por sesión
 * —`app/(app)/sessions/` solo tiene `new/`—, así que el enlace aterriza en la
 * rejilla y el ancla `#session-<id>` lleva a SU tarjeta (`SessionCard` de
 * `components/library/library-sessions-grid.tsx` la expone con ese id).
 */
const SESSION_DESTINATION_LABEL = "Biblioteca · Sesiones (natación)";

function savedSessionHref(sessionId: string): string {
  return `/library?type=session&disc=natacion#session-${sessionId}`;
}

/**
 * Botón "Guardar sesión en biblioteca": persiste la SESIÓN COMPLETA generada
 * (calentamiento + serie principal + vuelta a la calma) como `workout_sessions`
 * + `session_segments`. Se renderiza para propuestas de sesión sin coordenada
 * de catálogo (no son un `block`) y sin entreno referenciado (no son un
 * `applyTarget`) — el caso `generate_swim_session` que antes solo ofrecía
 * "Copiar para TrainingPeaks".
 *
 * Confirmación con DESTINO, igual que su hermano `SaveBlockButton` (que ya lo
 * arregló para las piezas): el toast decía "Sesión guardada en la biblioteca."
 * —sin nombre, sin dónde, sin cómo llegar— y la card se quedaba con un ✓ mudo.
 * Ahora el toast nombra la sesión REAL guardada (el nombre lo compone la action
 * cuando el coach no da uno, así que viene de vuelta con el id), dice a qué
 * pestaña fue, dura 8 s y ofrece "Ver sesión"; y la card conserva el enlace
 * cuando el toast ya se ha ido.
 */
function SaveSessionButton({ data }: { data: SwimSessionCardData }) {
  const router = useRouter();
  const [state, setState] = React.useState<SaveState>("idle");
  const [saved, setSaved] = React.useState<{ id: string; name: string } | null>(
    null,
  );

  const handleSave = async () => {
    setState("saving");
    try {
      const res = await saveSwimSessionToLibrary({
        pool_length_m: data.pool_length_m ?? null,
        total_volume_m: data.total_volume_m ?? null,
        rationale: data.rationale ?? null,
        segments: data.segments,
      });
      if (res.ok) {
        const sessionId = res.data?.session_id ?? null;
        const name = res.data?.name ?? "Sesión de natación";
        setState("saved");
        anotarDecision({
          tarea: "guardar_sesion",
          propuesto: { kind: data.kind, total_volume_m: data.total_volume_m ?? null, segments: data.segments },
          fuente_tabla: sessionId != null ? "sessions" : null,
          fuente_id: sessionId,
        });
        setSaved(sessionId != null ? { id: sessionId, name } : null);
        toast.success(`Guardada: ${name}`, {
          description: SESSION_DESTINATION_LABEL,
          duration: 8000,
          action:
            sessionId != null
              ? {
                  label: "Ver sesión",
                  onClick: () => router.push(savedSessionHref(sessionId)),
                }
              : undefined,
        });
      } else {
        setState("error");
        toast.error(res.error);
      }
    } catch {
      setState("error");
      toast.error("No se ha podido guardar la sesión. Inténtalo de nuevo.");
    }
  };

  // Confirmación PERSISTENTE en la card (el toast se va; esto se queda): dice
  // dónde aterrizó y enlaza a la sesión, igual que `SaveBlockButton`.
  if (state === "saved") {
    return saved ? (
      <a
        href={savedSessionHref(saved.id)}
        className="touch-target inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion hover:underline"
      >
        <Check aria-hidden className="size-3.5" />
        Guardada en {SESSION_DESTINATION_LABEL} — ver sesión
      </a>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion">
        <Check aria-hidden className="size-3.5" />
        Guardada en {SESSION_DESTINATION_LABEL}
      </span>
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={handleSave}
      disabled={state === "saving"}
    >
      {state === "saving" ? (
        <Loader2 aria-hidden className="animate-spin" />
      ) : (
        <Save aria-hidden />
      )}
      {state === "saving"
        ? "Guardando…"
        : state === "error"
          ? "Reintentar guardar"
          : `Guardar en ${SESSION_DESTINATION_LABEL}`}
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* Aplicar variación referenciada (REFERENCIA→MODIFICACIÓN)                    */
/* -------------------------------------------------------------------------- */

/**
 * Dos acciones para aplicar una variación de un entreno REFERENCIADO:
 * - "Guardar como variación" (primario): inserta una pieza NUEVA ligada al
 *   original. No destructivo.
 * - "Reemplazar" (secundario, CONFIRMADO con AlertDialog): pisa el original.
 *
 * Estados de cada acción: idle → saving → saved (✓ con link a la pieza) / error.
 */
function ApplyVariationButtons({ target }: { target: SwimApplyTargetData }) {
  const [state, setState] = React.useState<SaveState>("idle");
  const [savedBlockId, setSavedBlockId] = React.useState<number | null>(null);
  const [savedMode, setSavedMode] = React.useState<"variation" | "replace" | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const apply = async (mode: "variation" | "replace") => {
    setState("saving");
    try {
      const res = await applySwimVariation({
        targetWorkoutId: target.targetWorkoutId,
        mode,
        structure: target.structure,
        description: target.description,
      });
      if (res.ok && res.data) {
        setState("saved");
        setSavedBlockId(res.data.block_id);
        setSavedMode(mode);
        anotarDecision({
          tarea: mode === "replace" ? "reemplazar" : "variacion",
          propuesto: { target_workout_id: target.targetWorkoutId, description: target.description },
          fuente_tabla: "blocks",
          fuente_id: res.data.block_id != null ? String(res.data.block_id) : null,
        });
        toast.success(
          mode === "replace"
            ? "Entreno reemplazado."
            : "Variación guardada y ligada al original.",
        );
      } else {
        setState("error");
        toast.error(res.ok ? "No se ha podido aplicar." : res.error);
      }
    } catch {
      setState("error");
      toast.error("No se ha podido aplicar la variación. Inténtalo de nuevo.");
    }
  };

  if (state === "saved" && savedBlockId != null) {
    return (
      <a
        href={`/library/blocks/${savedBlockId}`}
        className="touch-target inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion hover:underline"
      >
        <Check aria-hidden className="size-3.5" />
        {savedMode === "replace" ? "Original reemplazado" : "Variación guardada"} — ver pieza
      </a>
    );
  }

  const busy = state === "saving";

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="sm"
        onClick={() => apply("variation")}
        disabled={busy}
      >
        {busy ? (
          <Loader2 aria-hidden className="animate-spin" />
        ) : (
          <GitBranch aria-hidden />
        )}
        {state === "error" ? "Reintentar" : "Guardar como variación"}
      </Button>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogTrigger
          disabled={busy}
          render={
            <Button type="button" size="sm" variant="outline">
              <Replace aria-hidden />
              Reemplazar
            </Button>
          }
        />
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reemplazar el entreno original?</AlertDialogTitle>
            <AlertDialogDescription>
              Esto pisará el entreno #{target.targetWorkoutId} con esta variación.
              La estructura anterior se perderá. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmOpen(false);
                void apply("replace");
              }}
            >
              Reemplazar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function SwimSessionCard({ data }: { data: SwimSessionCardData }) {
  const isVary = data.kind === "vary";

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Waves aria-hidden className="size-3.5" />
          {isVary ? "Variación de natación" : "Sesión de natación"}
        </span>
        <div className="flex items-center gap-2">
          {data.pool_length_m ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {data.pool_length_m} m
            </span>
          ) : null}
          {data.total_volume_m ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
              <Ruler aria-hidden className="size-3 text-muted-foreground" />
              {data.total_volume_m} m
            </span>
          ) : null}
        </div>
      </div>

      {/* Foco (solo variación) */}
      {isVary && data.focus ? (
        <p className="rounded bg-accent/10 px-2 py-1 text-[11px] text-accent-foreground">
          Foco: <span className="font-medium">{data.focus}</span>
        </p>
      ) : null}

      {/* Serie principal preservada (solo variación) */}
      {isVary && data.preserved_main ? (
        <div className="flex items-center gap-2 rounded border border-border bg-muted px-2 py-1.5">
          <Target aria-hidden className="size-3.5 text-foreground" />
          <span className="text-[10px] font-medium text-muted-foreground">
            Serie principal preservada
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-foreground">
            {asZoneCode(data.preserved_main.zone) ? (
              <ZoneBadge code={asZoneCode(data.preserved_main.zone)!} size="sm" />
            ) : null}
            {data.preserved_main.volume_m} m
          </span>
        </div>
      ) : null}

      {/* Segmentos */}
      <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2">
        {data.segments.map((seg, idx) => (
          <div
            key={idx}
            className="flex items-start gap-2 rounded border border-border/60 bg-muted/40 px-2 py-1.5"
          >
            <div className="mt-0.5 shrink-0">{roleIcon(seg.role)}</div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-[10px] font-medium text-muted-foreground">
                {ROLE_LABEL[seg.role] ?? seg.role}
              </span>
              <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-foreground">
                {seg.text}
              </p>
              {(seg.stroke || seg.mode || (seg.equipment && seg.equipment.length > 0) || seg.note) ? (
                <div className="flex flex-wrap items-center gap-1">
                  {seg.stroke ? <Chip>{STROKE_LABEL[seg.stroke] ?? seg.stroke}</Chip> : null}
                  {seg.mode && seg.mode !== "nado" ? (
                    <Chip>{MODE_LABEL[seg.mode] ?? seg.mode}</Chip>
                  ) : null}
                  {(seg.equipment ?? []).map((e) => (
                    <Chip key={e}>{EQUIP_LABEL[e] ?? e}</Chip>
                  ))}
                  {seg.note ? (
                    <span className="text-[10px] italic text-muted-foreground">{seg.note}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Rationale */}
      {data.rationale ? (
        <details className="group/why rounded border border-border/60 bg-muted/40 text-xs">
          <summary className="touch-target flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-muted-foreground hover:text-foreground">
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open/why:rotate-180"
            />
            Por qué
          </summary>
          <p className="px-2.5 pb-2 pt-0 italic text-muted-foreground">{data.rationale}</p>
        </details>
      ) : null}

      {/* Warnings */}
      {data.warnings && data.warnings.length > 0 ? (
        <div className="flex flex-col gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5">
          {data.warnings.map((w, i) => (
            <p key={i} className="inline-flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
              <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
              {w}
            </p>
          ))}
        </div>
      ) : null}

      {/* Copiar para TrainingPeaks: estructura (laps) + descripción (notación
          legible o rationale). TP modela mal la natación, así que el coach pega
          texto. Discreto, junto al resto de acciones. */}
      <div className="border-t border-border/60 pt-2">
        <CopyToTrainingPeaks
          structure={data.structure}
          description={data.proposedText ?? data.rationale ?? null}
          disciplineCode="natacion"
        />
      </div>

      {/* Acciones de aplicación */}
      {data.applyTarget ? (
        // Variación de un entreno REFERENCIADO: aplicar como variación nueva
        // (no destructivo) o reemplazar el original (confirmado).
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
          <p className="text-[10px] text-muted-foreground">
            Variación del entreno #{data.applyTarget.targetWorkoutId} — elige cómo aplicarla.
          </p>
          <ApplyVariationButtons target={data.applyTarget} />
        </div>
      ) : data.block ? (
        // Pieza de generación libre con coordenada: guardar como pieza nueva en
        // una celda EXPLÍCITA (el propio botón dice a dónde va y deja corregir
        // objetivo/nivel — antes aterrizaba en silencio en la celda que eligió
        // el copiloto en su tool-call).
        <div className="border-t border-border/60 pt-2">
          <SaveBlockButton block={data.block} />
        </div>
      ) : (
        // Sesión completa (generate_swim_session) sin coordenada de catálogo
        // ni entreno referenciado: guardarla en biblioteca como workout_sessions
        // + session_segments (bug F6 — antes solo ofrecía copiar a TP).
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
          <p className="text-[10px] text-muted-foreground">
            Propuesta — revísala antes de guardarla en la biblioteca.
          </p>
          <SaveSessionButton data={data} />
        </div>
      )}
    </div>
  );
}
