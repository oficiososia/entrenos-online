"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { horasDelBloque } from "@/lib/periodization/horas-del-bloque";
import { formatShortDate } from "@/lib/periodization/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";
import { BLOCK_MODE_LABELS, type BlockMode } from "@/lib/periodization/block-modes";
import {
  phaseBorderFromHex,
  phaseSurfaceFromHex,
} from "@/components/domain/zone-tokens";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { TouchLabel } from "@/components/ui/touch-label";
import { MesocycleModePanel } from "./mesocycle-mode-panel";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { updateMesocycle } from "@/app/(app)/periodization/actions";
import { saveMesocycleBlockObjective } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { NOTE_BY_PHASE, type MacroPhaseCode } from "@/lib/periodization/build-default-macro";

interface MesocycleBarProps {
  phase: TrainingPhaseRow;
  start: string;
  end: string;
  /** Width percentage relative to its container. */
  widthPct: number;
  /** Horas/semana objetivo (override por mesociclo). Si null, hereda del atleta. */
  weeklyHoursTarget?: number | null;
  /** Horas/semana del atleta (para mostrar herencia). */
  athleteWeeklyHoursTarget?: number | null;
  /**
   * `mesocycles.coach_block_objective` — LA fuente única de "Objetivo del
   * bloque" (fusión docs/specs pendiente de archivar: antes esta barra
   * editaba `notes`, que competía en la misma etiqueta con el paso
   * "Objetivos de los bloques"; ahora las dos superficies escriben la MISMA
   * columna). `MesocycleRow` (lib/periodization/queries.ts) no selecciona
   * esta columna — el padre (`PeriodizationTimeline`) la resuelve con un
   * self-fetch propio (`fetchMesocyclesForModePicker`, UNA vez para todo el
   * timeline, no una por barra) y la reparte por prop. `undefined`/ausente se
   * trata igual que `null` (sin objetivo) — no hay distinción de "cargando"
   * aquí: el fetch del padre es rápido y, si aún no resolvió cuando el coach
   * pulsa para editar, `initialDraft` se siembra en el momento del click, no
   * en el render inicial.
   */
  coachBlockObjective?: string | null;
  /**
   * Modo de bloque actual del mesociclo (Increment 2,
   * mesocycles.coach_block_mode — ver lib/periodization/block-modes.ts).
   * Objetivo 3 (revision-diseno-entrenador.md): el modo deja de estar
   * enterrado en Individualización y se hace visible aquí, en la barra.
   * Opcional/nullable porque el badge es puramente informativo cuando no hay
   * modo declarado (NULL = hereda los diales del plan) — periodization-timeline.tsx
   * pasa `m.coach_block_mode as BlockMode | null` desde su `MesocycleRow`
   * (lib/periodization/queries.ts).
   */
  coachBlockMode?: BlockMode | null;
  /**
   * UUID de la periodización. Habilita el acceso DIRECTO: pulsar el badge (o
   * el control "Sin modo" cuando el mesociclo no tiene ninguno declarado)
   * abre <MesocycleModePanel> — el MISMO selector que ya vive en
   * Individualización (coach-dials-panel.tsx), sin duplicar su lógica.
   * Sin este prop, el badge queda de solo lectura.
   */
  periodizationId?: string;
  /**
   * UUID de ESTE mesociclo (mesocycles.id). Se reenvía a MesocycleModePanel
   * como `initialMesocycleId` para que el popover abra directamente en el
   * mesociclo cuyo badge pulsó el coach, en vez de siempre el primero del
   * plan. También habilita la edición inline de horas (Obj1: sin este prop no
   * hay id al que llamar `updateMesocycle`, así que ese campo cae a su
   * fallback de solo lectura). El objetivo del bloque, además, exige
   * `periodizationId` (ver ese prop) — sin los dos juntos no se muestra.
   */
  mesocycleId?: string;
  /**
   * Menú de edición ESTRUCTURAL del bloque (insertar después / subir / bajar /
   * eliminar — <MesocycleStructureMenu>, hueco #3 de review-3-en-vivo-y-mcp.md
   * §3). Lo COMPONE el padre (PeriodizationTimeline), que es quien conoce a
   * los hermanos (primero/último) y el catálogo de fases; esta barra solo lo
   * coloca en su sitio. Opcional y aditivo: sin él, la barra es idéntica a
   * antes.
   */
  structureMenu?: React.ReactNode;
}

/** Acento de color por modo, para el badge de esta barra. El label YA NO es
 * copia local: viene de BLOCK_MODE_LABELS (lib/periodization/block-modes.ts,
 * fuente única — ver su docblock). Solo el className (específico de este
 * badge) sigue viviendo aquí. */
const MODE_BADGE_META: Record<BlockMode, { label: string; className: string }> = {
  base: {
    label: BLOCK_MODE_LABELS.base,
    className: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  calidad: {
    label: BLOCK_MODE_LABELS.calidad,
    className: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  descarga: {
    label: BLOCK_MODE_LABELS.descarga,
    className: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  },
  afinamiento: {
    label: BLOCK_MODE_LABELS.afinamiento,
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
};

const MODE_BADGE_BASE =
  "shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none transition-colors";

/**
 * Área táctil de los controles de la barra en iPad: invisible (`touch-target`),
 * para que el pill del modo y los textos de horas/objetivo conserven su tamaño.
 * La barra gana 8 px de aire arriba y abajo (`py-2`) para que el área de 44 px
 * no se solape con la de la barra de al lado, que está a 4 px.
 */
const ALTO_TACTIL = "touch-target";

/* -------------------------------------------------------------------------- */
/* Edición inline (Obj1) — primitivo compartido por horas/semana y objetivo   */
/* -------------------------------------------------------------------------- */

type ValidateResult = { ok: true; value: string | null } | { ok: false; message: string };

function validateHoursDraft(raw: string): ValidateResult {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };
  const n = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 40) {
    return { ok: false, message: "Horas/semana no válidas (0-40)." };
  }
  return { ok: true, value: String(n) };
}

/** Límite de 500 — calza con el CHECK de `coach_block_objective`
 * (mesocycles_coach_block_objective_len_check, 20260720130000) y con el
 * `objectiveTextSchema`/`maxLength` que ya validan el mismo campo en
 * mesocycle-mode-actions.ts / mesocycle-mode-panel.tsx. */
function validateObjectiveDraft(raw: string): ValidateResult {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };
  if (trimmed.length > 500) {
    return { ok: false, message: "El objetivo no puede superar los 500 caracteres." };
  }
  return { ok: true, value: trimmed };
}

function truncateForTitle(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Primitivo de edición inline compartido: click en el valor → input
 * compacto; blur o Enter confirma, Escape cancela sin guardar.
 *
 * `cancelledRef` (un ref, no un state) es lo que hace que Escape sea
 * fiable: al pulsar Escape ocultamos el input (setEditing(false)) pero el
 * input puede seguir recibiendo un evento nativo `blur` justo al perder el
 * foco (p. ej. al desmontarse) — como ese blur dispara `commit()` con el
 * cierre (closure) del render en el que el input SEGUÍA montado, un state
 * normal no serviría de guarda (su actualización está batcheada y no sería
 * visible todavía dentro de ese mismo `commit()`). Un ref sí es síncrono:
 * marcarlo en el handler de Escape garantiza que, si `commit()` llega a
 * ejecutarse de todos modos, se auto-anule de forma determinista sin
 * depender del orden/timing exacto de React.
 *
 * Deliberadamente SIN useEffect para resincronizar `draft` con las props
 * tras guardar (el antipatrón de `TargetTssInput` en microcycle-grid.tsx):
 * en reposo, `display` sale siempre de props ya resueltas por el padre
 * (MesocycleBar), nunca de un estado local que pueda desincronizarse.
 * `draft` solo existe mientras `editing` es true, y se siembra al empezar a
 * editar dentro del propio handler de click — no hay ninguna prop
 * cambiante a la que sincronizarse.
 */
function MesoInlineField({
  display,
  title,
  initialDraft,
  validate,
  pending,
  onCommit,
  type = "text",
  placeholder,
  triggerClassName,
  inputClassName,
  truncar = false,
}: {
  display: React.ReactNode;
  title: string;
  initialDraft: string;
  validate: (raw: string) => ValidateResult;
  pending: boolean;
  /** Se llama SOLO tras una validación exitosa (blur/Enter), nunca en Escape. */
  onCommit: (value: string | null) => void;
  type?: "text" | "number";
  placeholder?: string;
  triggerClassName?: string;
  inputClassName?: string;
  /** Recorta el valor con «…» (el objetivo, que puede ser largo). */
  truncar?: boolean;
}) {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const cancelledRef = React.useRef(false);

  function startEditing() {
    if (pending) return;
    setDraft(initialDraft);
    cancelledRef.current = false;
    setEditing(true);
  }

  function commit() {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const result = validate(draft);
    if (!result.ok) {
      toast.error(result.message);
      return; // se queda en modo edición para que el coach corrija
    }
    setEditing(false);
    onCommit(result.value);
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={startEditing}
        disabled={pending}
        title={title}
        className={cn(
          "inline-block shrink-0 rounded px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
          ALTO_TACTIL,
          triggerClassName,
        )}
      >
        {/* El recorte con «…» va en un span y no en el botón: `overflow: hidden`
            en el propio botón recortaba su área táctil ampliada. */}
        {truncar ? <span className="block truncate">{display}</span> : display}
      </button>
    );
  }

  return (
    <Input
      autoFocus
      type={type}
      inputMode={type === "number" ? "decimal" : undefined}
      min={type === "number" ? 0 : undefined}
      max={type === "number" ? 40 : undefined}
      step={type === "number" ? 0.5 : undefined}
      disabled={pending}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancelledRef.current = true;
          setEditing(false);
        }
      }}
      className={cn(
        "h-5 shrink-0 border-none bg-muted/40 px-1 text-xs shadow-none pointer-coarse:h-11 focus-visible:bg-background focus-visible:ring-1",
        inputClassName,
      )}
    />
  );
}

export function MesocycleBar({
  phase,
  start,
  end,
  widthPct,
  weeklyHoursTarget,
  athleteWeeklyHoursTarget,
  coachBlockObjective,
  coachBlockMode,
  periodizationId,
  mesocycleId,
  structureMenu,
}: MesocycleBarProps) {
  const router = useRouter();

  // Horas/semana (mesocycles.weekly_hours_target, via updateMesocycle) y
  // objetivo (mesocycles.coach_block_objective, via
  // saveMesocycleBlockObjective) son HOY dos columnas independientes que se
  // guardan con DOS acciones distintas — a diferencia de antes (Obj1), cuando
  // horas y "notes" viajaban JUNTAS en la misma llamada a `updateMesocycle` y
  // por eso necesitaban compartir un único estado `confirmed` (evitar que
  // guardar una campo con una prop desactualizada pisara el otro). Esa razón
  // ya no aplica: cada campo lleva su propio estado local + su propia
  // transition, y pueden guardarse en paralelo sin pisarse.
  const [pendingHours, startHoursTransition] = React.useTransition();
  const [pendingObjective, startObjectiveTransition] = React.useTransition();
  const pending = pendingHours || pendingObjective;

  // `{ value } | null`: el `null` EXTERIOR distingue "sin escritura local
  // todavía, confiar en la prop del servidor" de `{ value: null }` ("edición
  // local que borró el campo" — un `null` A SECAS aquí sería ambiguo con ese
  // caso). Optimista mientras se guarda; solo lo tocan los handlers de
  // persist (al empezar a guardar y, si falla, al deshacer) — nunca un efecto
  // que resincronice con props (ver el comentario de MesoInlineField sobre
  // por qué se evita el patrón set-state-in-effect de TargetTssInput).
  const [confirmedHours, setConfirmedHours] = React.useState<{ value: number | null } | null>(null);
  const [confirmedObjective, setConfirmedObjective] = React.useState<{ value: string | null } | null>(null);

  const currentHoursOverride = confirmedHours ? confirmedHours.value : (weeklyHoursTarget ?? null);
  const currentObjective = confirmedObjective ? confirmedObjective.value : (coachBlockObjective ?? null);

  // Valor efectivo: override del mesociclo o herencia del atleta — la MISMA
  // regla (`horasDelBloque`) con la que el motor siembra el volumen del bloque.
  const horasEfectivas = horasDelBloque(currentHoursOverride, athleteWeeklyHoursTarget);
  const effectiveHours = horasEfectivas.horas;
  const isInherited = horasEfectivas.origen === "atleta";

  function persistHours(nextHours: number | null) {
    if (!mesocycleId) return;
    if (nextHours === currentHoursOverride) return; // sin cambios reales

    const rollbackTo = confirmedHours;
    // Optimista: ver el comentario de más arriba (mismo motivo que antes).
    setConfirmedHours({ value: nextHours });

    startHoursTransition(async () => {
      const res = await updateMesocycle(mesocycleId, {
        phase_id: phase.id,
        start_date: start,
        end_date: end,
        weekly_hours_target: nextHours,
      });
      if (!res.ok) {
        toast.error(res.error);
        setConfirmedHours(rollbackTo); // deshace el optimismo
        return;
      }
      toast.success(
        nextHours === null
          ? "Ahora hereda las horas/semana del atleta."
          : `${nextHours} h/semana guardadas para este bloque.`,
      );
      router.refresh();
    });
  }

  function persistObjective(nextObjective: string | null) {
    if (!mesocycleId || !periodizationId) return;
    if (nextObjective === currentObjective) return; // sin cambios reales

    const rollbackTo = confirmedObjective;
    setConfirmedObjective({ value: nextObjective });

    startObjectiveTransition(async () => {
      const res = await saveMesocycleBlockObjective({
        periodizationId,
        mesocycleId,
        objectiveText: nextObjective,
      });
      if (!res.ok) {
        toast.error(res.error);
        setConfirmedObjective(rollbackTo); // deshace el optimismo
        return;
      }
      toast.success(
        nextObjective === null ? "Objetivo del bloque borrado." : "Objetivo del bloque guardado.",
      );
      router.refresh();
    });
  }

  // Sugerencia de arranque por fase (fusión "Objetivo del bloque"): SOLO
  // decorativa mientras no hay objetivo real — nunca se guarda por sí sola
  // (ni aquí ni en mesocycle-mode-panel.tsx, que usa el MISMO mapa como
  // placeholder del Textarea del paso "Objetivos de los bloques").
  const objectiveSuggestion =
    phase.code in NOTE_BY_PHASE ? NOTE_BY_PHASE[phase.code as MacroPhaseCode] : null;
  const hasRealObjective = !!currentObjective && currentObjective.trim().length > 0;

  const [modeOpen, setModeOpen] = React.useState(false);
  const [inverseActive, setInverseActive] = React.useState(false);

  // Self-fetch al abrir el popover (mismo patrón que CoachDialsPanel.loadInverse
  // en coach-dials-panel.tsx): evita exigir un prop `inverseActive` aparte solo
  // para este acceso directo.
  React.useEffect(() => {
    if (!modeOpen || !periodizationId) return;
    void fetchPeriodizationInverse(periodizationId).then(setInverseActive);
  }, [modeOpen, periodizationId]);

  const modeMeta = coachBlockMode ? MODE_BADGE_META[coachBlockMode] : null;

  let modeControl: React.ReactNode = null;
  if (periodizationId) {
    // Acceso directo: con periodizationId disponible, CUALQUIER mesociclo
    // (tenga modo declarado o no) puede abrir el selector desde aquí.
    modeControl = (
      <Popover open={modeOpen} onOpenChange={setModeOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              className={cn(
                MODE_BADGE_BASE,
                "hover:opacity-80",
                ALTO_TACTIL,
                modeMeta ? modeMeta.className : "border-dashed border-border text-muted-foreground",
              )}
              title="Modo de bloque — pulsa para verlo o cambiarlo"
            >
              {modeMeta ? modeMeta.label : "Sin modo"}
            </button>
          }
        />
        <PopoverContent className="w-80 max-h-[70vh] overflow-y-auto p-3" align="start">
          <MesocycleModePanel
            periodizationId={periodizationId}
            inverseActive={inverseActive}
            initialMesocycleId={mesocycleId}
          />
        </PopoverContent>
      </Popover>
    );
  } else if (modeMeta) {
    // Sin periodizationId no se puede montar MesocycleModePanel (necesita el
    // id para su propio fetch) — el badge queda visible pero solo-lectura.
    modeControl = (
      <span
        className={cn(MODE_BADGE_BASE, modeMeta.className)}
        title="Modo de bloque (edítalo en Individualización)"
      >
        {modeMeta.label}
      </span>
    );
  }

  return (
    <div
      className={cn(
        // En móvil los editores inline (horas/objetivo) ya no se ocultan, así
        // que la barra puede necesitar más ancho del que da la fila del gantt:
        // `flex-wrap` deja que esos controles caigan a una segunda línea DENTRO
        // de la barra en vez de desbordar fuera de pantalla. A partir de `sm`
        // vuelve a ser una sola fila (`flex-nowrap`) como el gantt de desktop.
        "relative flex flex-wrap items-center gap-2 rounded-md border px-2 py-1 text-xs sm:flex-nowrap pointer-coarse:gap-x-3 pointer-coarse:py-2",
      )}
      style={{
        // `color-mix` en vez de concatenar alpha al hex (`${hex}1a`): aquello
        // solo funcionaba si BD devolvía exactamente `#rrggbb` y se rompía en
        // silencio con cualquier otra notación.
        backgroundColor: phaseSurfaceFromHex(phase.color_hex),
        borderColor: phaseBorderFromHex(phase.color_hex),
        width: `${Math.max(8, widthPct)}%`,
        minWidth: "fit-content",
        maxWidth: "100%",
      }}
    >
      <span
        className="inline-block size-2 shrink-0 rounded-full"
        style={{ backgroundColor: phase.color_hex }}
        aria-hidden="true"
      />
      {/* El nombre va en `foreground`, no en el hex de la fase: el punto de al
          lado ya identifica el color y el hex crudo (p. ej. #94A3B8 sobre su
          propio tinte) no llegaba al contraste de texto. */}
      <span className="truncate font-medium text-foreground">{phase.name}</span>
      {modeControl}
      {mesocycleId ? (
        <>
          <MesoInlineField
            title={
              isInherited
                ? "Heredado del atleta — clic para fijar horas propias de este bloque"
                : "Horas/semana de este bloque — clic para editar (vacío = volver a heredar)"
            }
            display={effectiveHours != null ? `${effectiveHours}h${isInherited ? " (herencia)" : ""}` : "Fijar h/sem"}
            initialDraft={currentHoursOverride != null ? String(currentHoursOverride) : ""}
            type="number"
            placeholder="h/sem"
            pending={pendingHours}
            validate={validateHoursDraft}
            onCommit={(value) => persistHours(value === null ? null : Number(value))}
            triggerClassName="font-mono tabular-nums"
            inputClassName="w-14 font-mono tabular-nums"
          />
          {currentHoursOverride != null ? (
            <button
              type="button"
              onClick={() => persistHours(null)}
              disabled={pendingHours}
              title="Quitar las horas propias — volver a las del atleta"
              aria-label="Quitar las horas propias y volver a las del atleta"
              className="touch-target inline-flex shrink-0 items-center gap-0.5 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-2.5" aria-hidden="true" />
              <TouchLabel className="text-[10px]">Quitar</TouchLabel>
            </button>
          ) : null}
          {periodizationId ? (
            // Objetivo del bloque (fusión: mesocycles.coach_block_objective,
            // MISMA columna que el editor de "Objetivos de los bloques").
            // Requiere periodizationId (a diferencia de las horas): lo exige
            // saveMesocycleBlockObjective como defensa en profundidad, igual
            // que el resto de acciones de mesocycle-mode-actions.ts. En
            // producción periodizationId SIEMPRE llega junto a mesocycleId
            // (periodization-timeline.tsx los pasa juntos); esta guarda solo
            // importa para llamantes parciales (tests, futuros usos sueltos).
            <MesoInlineField
              title={
                currentObjective && currentObjective.trim().length > 0
                  ? `Objetivo del bloque: ${truncateForTitle(currentObjective)} — clic para editar`
                  : objectiveSuggestion
                    ? `Sugerencia por fase (sin guardar): "${objectiveSuggestion}" — clic para escribir el objetivo real`
                    : "Sin objetivo — clic para escribir uno"
              }
              display={
                hasRealObjective ? (
                  currentObjective
                ) : (
                  // Visiblemente distinto de lo que escribe el coach (en gris,
                  // en cursiva): es una SUGERENCIA de NOTE_BY_PHASE, no un dato
                  // guardado — nunca se guarda sola con solo abrir/cerrar el
                  // editor (initialDraft de abajo solo siembra el valor REAL).
                  <span className="italic text-muted-foreground">
                    {objectiveSuggestion ?? "Sin objetivo"}
                  </span>
                )
              }
              initialDraft={currentObjective ?? ""}
              placeholder={objectiveSuggestion ?? "Objetivo del bloque"}
              pending={pendingObjective}
              validate={validateObjectiveDraft}
              onCommit={(value) => persistObjective(value)}
              triggerClassName="max-w-[120px]"
              truncar
              inputClassName="w-32"
            />
          ) : null}
          {pending ? (
            <Loader2 className="inline-block size-3 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : null}
        </>
      ) : effectiveHours != null ? (
        <span
          className="font-mono text-xs tabular-nums text-muted-foreground"
          title={
            isInherited
              ? "Heredado del atleta"
              : "Sobrescrito en el mesociclo"
          }
        >
          {effectiveHours}h{isInherited ? " (herencia)" : ""}
        </span>
      ) : null}
      <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
        {formatShortDate(start)} — {formatShortDate(end)}
      </span>
      {structureMenu}
    </div>
  );
}
