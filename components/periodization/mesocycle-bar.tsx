"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { TrainingPhaseRow } from "@/lib/periodization/queries";
import type { BlockMode } from "@/lib/periodization/block-modes";
import {
  phaseBorderFromHex,
  phaseSurfaceFromHex,
} from "@/components/domain/zone-tokens";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { MesocycleModePanel } from "./mesocycle-mode-panel";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { updateMesocycle } from "@/app/(app)/periodization/actions";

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
   * Objetivo/notas corto del mesociclo (mesocycles.notes). Obj1 (backlog
   * Review 2.0 #1, docs/specs/autoria-directa-entrenador/review-2-backlog.md):
   * editable inline en este mismo sitio, junto a las horas. Opcional/nullable
   * como el resto de campos de MesocycleRow (lib/periodization/queries.ts).
   */
  notes?: string | null;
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
   * plan. También habilita la edición inline de horas/objetivo (Obj1): sin
   * este prop no hay id al que llamar `updateMesocycle`, así que esos campos
   * caen a su fallback de solo lectura (o no se muestran, en el caso del
   * objetivo, que antes de Obj1 no se mostraba en absoluto).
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

/** Etiqueta + acento de color por modo, para el badge de esta barra. Copia
 * local intencional: ni BLOCK_MODE_LABELS (periodization-timeline.tsx) ni
 * MODE_META (mesocycle-mode-panel.tsx) se exportan hoy, así que no hay una
 * fuente única reutilizable sin tocar esos ficheros (fuera de alcance aquí;
 * candidato a extraer a block-modes.ts en un futuro pase). */
const MODE_BADGE_META: Record<BlockMode, { label: string; className: string }> = {
  base: {
    label: "Base",
    className: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  calidad: {
    label: "Calidad",
    className: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  descarga: {
    label: "Descarga",
    className: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  },
  afinamiento: {
    label: "Afinamiento",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
};

const MODE_BADGE_BASE =
  "shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-medium leading-none transition-colors";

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

function validateNotesDraft(raw: string): ValidateResult {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };
  if (trimmed.length > 2000) {
    return { ok: false, message: "El objetivo no puede superar los 2000 caracteres." };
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
          "inline-block shrink-0 rounded px-1 py-0.5 text-left text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
          triggerClassName,
        )}
      >
        {display}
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
        "h-5 shrink-0 border-none bg-muted/40 px-1 text-[10px] shadow-none focus-visible:bg-background focus-visible:ring-1",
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
  notes,
  coachBlockMode,
  periodizationId,
  mesocycleId,
  structureMenu,
}: MesocycleBarProps) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();

  // Último estado local (optimista mientras se guarda, confirmado si el
  // guardado tiene éxito) para los dos campos que este componente puede
  // escribir (weekly_hours_target, notes). `null` = "sin escritura local
  // todavía, confiar en las props del servidor". SOLO lo tocan los handlers
  // de `persist` (al empezar a guardar y, si falla, al deshacer) — nunca un
  // efecto que resincronice con props; ver el comentario de MesoInlineField
  // sobre por qué se evita el patrón set-state-in-effect de TargetTssInput.
  //
  // Ambos campos viven en un ÚNICO estado (en vez de uno por editor) a
  // propósito: `updateMesocycle` persiste las dos columnas JUNTAS en cada
  // llamada (no hay merge parcial en servidor — ver actions.ts:347-383). Si
  // cada editor llevara su propio estado local y leyera el OTRO campo de la
  // prop (potencialmente desactualizada mientras el `router.refresh()` del
  // primer guardado todavía no resuelve), editar horas y luego objetivo en
  // rápida sucesión podría revertir en silencio el primer guardado. Un único
  // `confirmed` compartido, con `persist` siempre leyendo de ahí para el
  // campo "no tocado", elimina esa carrera.
  const [confirmed, setConfirmed] = React.useState<{
    hours: number | null;
    notes: string | null;
  } | null>(null);

  const currentHoursOverride = confirmed ? confirmed.hours : (weeklyHoursTarget ?? null);
  const currentNotes = confirmed ? confirmed.notes : (notes ?? null);

  // Valor efectivo: override del mesociclo o herencia del atleta.
  const effectiveHours = currentHoursOverride ?? athleteWeeklyHoursTarget ?? null;
  const isInherited = currentHoursOverride == null && athleteWeeklyHoursTarget != null;

  function persist(patch: { hours?: number | null; notes?: string | null }) {
    if (!mesocycleId) return;
    const nextHours = patch.hours !== undefined ? patch.hours : currentHoursOverride;
    const nextNotes = patch.notes !== undefined ? patch.notes : currentNotes;
    if (nextHours === currentHoursOverride && nextNotes === currentNotes) return; // sin cambios reales

    // Snapshot para deshacer si falla el guardado.
    const rollbackTo = confirmed;
    // Optimista: refleja el valor nuevo YA, sin esperar el round-trip. El
    // editor ya se cerró (MesoInlineField.commit hace setEditing(false)
    // antes de llamar a onCommit/persist) — si esperásemos a que
    // updateMesocycle resuelva para actualizar `confirmed`, la barra
    // parpadearía de vuelta al valor ANTIGUO (props todavía sin refrescar)
    // durante ese hueco y luego saltaría al nuevo. Actualizar aquí, fuera de
    // `startTransition`, hace que ese cambio se pinte con prioridad normal
    // (inmediata), mientras que `pending` (dentro de la transition) solo
    // gobierna el disabled de los disparadores durante el guardado real.
    setConfirmed({ hours: nextHours, notes: nextNotes });

    startTransition(async () => {
      const res = await updateMesocycle(mesocycleId, {
        phase_id: phase.id,
        start_date: start,
        end_date: end,
        notes: nextNotes,
        weekly_hours_target: nextHours,
      });
      if (!res.ok) {
        toast.error(res.error);
        setConfirmed(rollbackTo); // deshace el optimismo
        return;
      }
      if (patch.hours !== undefined) {
        toast.success(
          nextHours === null
            ? "Ahora hereda las horas/semana del atleta."
            : `${nextHours} h/semana guardadas para este bloque.`,
        );
      } else {
        toast.success(nextNotes === null ? "Objetivo del bloque borrado." : "Objetivo del bloque guardado.");
      }
      router.refresh();
    });
  }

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
        "relative flex flex-wrap items-center gap-2 rounded-md border px-2 py-1 text-xs sm:flex-nowrap",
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
            pending={pending}
            validate={validateHoursDraft}
            onCommit={(value) => persist({ hours: value === null ? null : Number(value) })}
            triggerClassName="font-mono tabular-nums"
            inputClassName="w-14 font-mono tabular-nums"
          />
          {currentHoursOverride != null ? (
            <button
              type="button"
              onClick={() => persist({ hours: null })}
              disabled={pending}
              title="Quitar el override de horas — volver a heredar del atleta"
              className="inline-flex shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              <X className="size-2.5" aria-hidden="true" />
            </button>
          ) : null}
          <MesoInlineField
            title={
              currentNotes
                ? `Objetivo del bloque: ${truncateForTitle(currentNotes)} — clic para editar`
                : "Sin objetivo — clic para escribir uno"
            }
            display={currentNotes ?? "Sin objetivo"}
            initialDraft={currentNotes ?? ""}
            placeholder="Objetivo del bloque"
            pending={pending}
            validate={validateNotesDraft}
            onCommit={(value) => persist({ notes: value })}
            triggerClassName="max-w-[120px] truncate"
            inputClassName="w-32"
          />
          {pending ? (
            <Loader2 className="inline-block size-3 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : null}
        </>
      ) : effectiveHours != null ? (
        <span
          className="font-mono text-[10px] tabular-nums text-muted-foreground"
          title={
            isInherited
              ? "Heredado del atleta"
              : "Sobrescrito en el mesociclo"
          }
        >
          {effectiveHours}h{isInherited ? " (herencia)" : ""}
        </span>
      ) : null}
      <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
        {formatShortDate(start)} — {formatShortDate(end)}
      </span>
      {structureMenu}
    </div>
  );
}
