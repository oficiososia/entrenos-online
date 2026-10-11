"use client";

/**
 * mesocycle-mode-panel.tsx - Increment 2 de los MODOS DE BLOQUE
 * (lib/periodization/block-modes.ts): selector de modo
 * (base/calidad/descarga/afinamiento) + selector del LIMITADOR del bloque
 * ("punto débil a reforzar", mesocycles.coach_limiter_discipline), DENTRO del
 * panel de individualización (coach-dials-panel.tsx, que renderiza este
 * componente) y también dentro del paso "Objetivos de los bloques"
 * (block-objective-editor.tsx).
 *
 * EL LIMITADOR ES UN <Select>, NO BOTONES: convive con los chips de intención
 * por disciplina, y dos filas de píldoras con los mismos nombres se leían como
 * "elegir disciplina dos veces" (él, 2026-07-23). Son ejes distintos: el
 * limitador es el punto débil del atleta (UNO, sesga hacia Z2 vía
 * computeLimiterZoneBias); los chips, qué disciplinas trabajan (VARIAS).
 *
 * CONVIVE con los 3 diales, no los reemplaza: sin modo declarado el mesociclo
 * hereda los diales del plan; con modo, `applyBlockMode` sustituye a
 * `applyZoneEmphasis` solo en SUS semanas. Granularidades distintas (mesociclo
 * vs plan entero) — de ahí el picker de mesociclo aquí dentro.
 *
 * Mismo contrato Modo B que los diales (plan-implementacion.md §1.3, Fase 5
 * punto 5): elegir un modo/prioridad dispara un PREVIEW
 * (previewMesocycleBlockMode, sin escribir); el coach confirma con "Aplicar
 * cambios" (saveMesocycleBlockMode, respeta is_manual_override) o descarta.
 *
 * Split en 2 componentes a proposito: <MesocycleModePanel> solo posee la
 * LISTA + la seleccion; <MesocycleModeEditor> posee el BORRADOR (modo,
 * limitador, preview) de UN mesociclo y se remonta via `key={mesocycle.id}`
 * cada vez que cambia la seleccion -- asi el borrador arranca limpio SIN un
 * efecto que sincronice estado (react-hooks/set-state-in-effect), que es el
 * patron que React recomienda para "resetear estado cuando cambia el item
 * seleccionado" (ver https://react.dev/learn/you-might-not-need-an-effect).
 */

import * as React from "react";
import { fraseSemanasDelEntrenador } from "@/lib/periodization/aviso-semanas-del-entrenador";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  fetchMesocyclesForModePicker,
  previewMesocycleBlockMode,
  saveMesocycleBlockMode,
  type MesocycleModeOption,
  type MesocycleModePreviewResult,
  type LimiterDisciplineOption,
} from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { BLOCK_MODE_LABELS, type BlockMode } from "@/lib/periodization/block-modes";
import { NOTE_BY_PHASE, type MacroPhaseCode } from "@/lib/periodization/build-default-macro";
import { ComposeMesocycleTrigger } from "@/components/periodization/compose-mesocycle-trigger";
import { isZoneCode } from "@/lib/workouts/codigos";

/**
 * Etiqueta (label) + descripción corta (hint) de cada modo, para el selector
 * de Individualización. El label SIEMPRE viene de BLOCK_MODE_LABELS
 * (lib/periodization/block-modes.ts, fuente única — ver el docblock de ese
 * fichero) para que no pueda volver a divergir entre componentes; el hint es
 * copy propio de ESTE panel (más largo, explica el efecto en horas/calidad) y
 * no tiene equivalente en los otros dos consumidores del label
 * (mesocycle-bar.tsx, periodization-timeline.tsx).
 *
 * hint de "descarga" corregido 2026-08-11 (doctrina/vocabulario-de-fases):
 * decía "distribución fácil (baja también la calidad)", que CONTRADECÍA
 * P8 (metodologia-destilada.md, 1112 sesiones reales) y el propio motor
 * (blockModeToEngineParams — descarga ya aplica qualityBias +1 desde el fix
 * af65479). La descarga recorta SOLO volumen aeróbico; la calidad se
 * conserva (sesiones de calidad ×0,94-1,04 en su histórico real). El
 * recorte TOTAL (bajar también la calidad) existe pero es la EXCEPCIÓN
 * contextual de una semana marcada RECU dentro de un bloque en descarga, no
 * lo que este modo hace por defecto.
 */
export const MODE_META: Record<BlockMode, { label: string; hint: string }> = {
  base: {
    label: BLOCK_MODE_LABELS.base,
    hint: "Más volumen (horas ↑), distribución hacia Z1/Z2 (base aeróbica).",
  },
  calidad: {
    label: BLOCK_MODE_LABELS.calidad,
    hint: "Volumen normal; sube la calidad DE SU DISTANCIA (Z3-Z4 en larga, Z5+ en corta/general).",
  },
  descarga: {
    label: BLOCK_MODE_LABELS.descarga,
    hint: "Volumen bajo (horas ↓↓): recorta solo el volumen aeróbico y CONSERVA la calidad.",
  },
  afinamiento: {
    label: BLOCK_MODE_LABELS.afinamiento,
    hint: "Volumen bajo (horas ↓) pero MANTIENE la calidad de su distancia (puesta a punto clásica).",
  },
};

const NO_MODE = "__none__";

/**
 * Sentinela de "sin limitador": @base-ui NO acepta `value=""` en un <Select>
 * (mismo gotcha que NO_QUALITY_BAND en discipline-intent.ts). Y sin children
 * explícitos en <SelectValue>, el trigger pintaría el valor CRUDO ("__none__",
 * "natacion") en el estado cerrado.
 */
const NO_LIMITER = "__none__";

const LIMITER_OPTIONS: Array<{ code: LimiterDisciplineOption; label: string }> = [
  { code: "natacion", label: "Natación" },
  { code: "ciclismo", label: "Ciclismo" },
  { code: "carrera", label: "Carrera" },
];

/**
 * Derivado de LIMITER_OPTIONS para que las etiquetas no puedan divergir.
 * Exportado: block-objective-editor.tsx lo reusa para la línea-resumen de la
 * tarjeta PLEGADA ("Base · refuerza Natación · 4 disc · umbral") en vez de
 * mantener una segunda copia de las mismas etiquetas.
 */
export const LIMITER_LABELS = Object.fromEntries(
  LIMITER_OPTIONS.map((o) => [o.code, o.label]),
) as Record<LimiterDisciplineOption, string>;

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/**
 * Etiqueta humana de un mesociclo del picker (punto de color de la fase +
 * nombre + rango de fechas + modo declarado si lo hay). Compartida entre cada
 * <SelectItem> y los children explícitos del <SelectValue> del trigger: sin
 * children, @base-ui pinta el `value` CRUDO en el estado cerrado — y aquí el
 * value es el UUID del mesociclo, que llegó a verse tal cual en la UI
 * (review 3 §2.1). Mismo gotcha ya documentado en NO_LIMITER y en los otros
 * dos <Select> de este fichero.
 */
function mesocycleOptionLabel(m: MesocycleModeOption): React.ReactNode {
  return (
    <>
      <span
        className="inline-block size-2 shrink-0 rounded-full"
        style={{ backgroundColor: m.phase_color_hex }}
        aria-hidden="true"
      />
      {m.phase_name} · {formatShort(m.start_date)}–{formatShort(m.end_date)}
      {m.coach_block_mode ? ` · ${MODE_META[m.coach_block_mode].label}` : ""}
    </>
  );
}

/**
 * true si hay una frase de verdad ("" / solo espacios / null / undefined NO
 * cuentan). La usa el objetivo del bloque para decidir si su disclosure
 * "+ Añadir nota" arranca ABIERTA (ya había algo escrito) o CERRADA (mejora 3
 * de la auditoría, "plegado por defecto").
 */
function hasNoteContent(value: string | null | undefined): boolean {
  return !!value && value.trim().length > 0;
}

/** Ejemplo genérico — se usa cuando el `phase_code` del mesociclo no coincide
 * con ninguno de los 5 códigos canónicos del proyecto (catálogo de fases
 * distinto: EXTENDED_PHASES-like, ver propose-structure.ts). */
const GENERIC_OBJECTIVE_PLACEHOLDER =
  "p. ej. Construir base aeróbica y técnica; sin trabajo de intensidad todavía.";

/**
 * Sugerencia de arranque por fase (fusión "Objetivo del bloque", docs/specs
 * pendiente de archivar): antes del cambio, esta MISMA frase se escribía sola
 * en `mesocycles.notes` al crear el plan — el coach nunca la escribió, era
 * texto de plantilla (NOTE_BY_PHASE, lib/periodization/build-default-macro.ts)
 * disfrazado de dato guardado. Ahora solo se SUGIERE como placeholder nativo
 * del Textarea (gris, desaparece en cuanto el coach escribe) — nunca se
 * guarda por sí sola. Cuando `phase_code` no coincide con ninguno de los 5
 * códigos canónicos del proyecto, cae al ejemplo genérico de siempre.
 */
function objectivePlaceholderFor(phaseCode: string | null | undefined): string {
  if (phaseCode && phaseCode in NOTE_BY_PHASE) {
    return NOTE_BY_PHASE[phaseCode as MacroPhaseCode];
  }
  return GENERIC_OBJECTIVE_PLACEHOLDER;
}

interface MesocycleModePanelProps {
  periodizationId: string;
  /** El panel padre ya sabe si la inversa está activa (fetchPeriodizationInverse); se reusa para deshabilitar este selector igual que los sliders de diales. */
  inverseActive: boolean;
  /**
   * Mesociclo a preseleccionar en el picker (p.ej. el badge que pulsó el
   * coach en mesocycle-bar.tsx). Solo actúa en la carga INICIAL -- `selectedId`
   * arranca en null, así que `current` gana en cualquier recarga posterior
   * (onSaved) y respeta lo que el coach ya haya elegido con el picker. Si el
   * id no aparece entre los mesociclos devueltos por
   * fetchMesocyclesForModePicker, cae al primero (mismo comportamiento que
   * sin este prop).
   */
  initialMesocycleId?: string | null;
}

export function MesocycleModePanel({
  periodizationId,
  inverseActive,
  initialMesocycleId,
}: MesocycleModePanelProps) {
  const [mesocycles, setMesocycles] = React.useState<MesocycleModeOption[]>([]);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const loadMesocycles = React.useCallback(() => {
    void fetchMesocyclesForModePicker(periodizationId).then((rows) => {
      setMesocycles(rows);
      setSelectedId((current) => {
        if (current) return current;
        if (initialMesocycleId && rows.some((r) => r.id === initialMesocycleId)) {
          return initialMesocycleId;
        }
        return rows[0]?.id ?? null;
      });
    });
  }, [periodizationId, initialMesocycleId]);

  React.useEffect(() => {
    loadMesocycles();
  }, [loadMesocycles]);

  if (mesocycles.length === 0) return null;
  const selected = mesocycles.find((m) => m.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Modo de bloque
      </span>

      {inverseActive ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs leading-snug text-amber-700 dark:text-amber-300">
          Periodización inversa activa: desactívala para poder fijar el modo de un bloque.
        </p>
      ) : null}

      <Select value={selectedId} onValueChange={(v) => setSelectedId(v as string)} disabled={inverseActive}>
        <SelectTrigger size="sm" className="w-full">
          {/* Children explícitos: sin ellos el trigger cerrado pintaba el
              value CRUDO — el UUID del mesociclo (review 3 §2.1). El value
              sigue siendo el id; solo cambia lo que se PINTA. */}
          <SelectValue placeholder="Elige un mesociclo">
            {selected ? (
              mesocycleOptionLabel(selected)
            ) : (
              <span className="text-muted-foreground">Elige un mesociclo</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {mesocycles.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {mesocycleOptionLabel(m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {selected ? (
        <MesocycleModeEditor
          // Remonta el editor al cambiar de mesociclo -- el borrador arranca
          // siempre desde `selected` sin necesitar un efecto de reset.
          key={selected.id}
          periodizationId={periodizationId}
          mesocycle={selected}
          inverseActive={inverseActive}
          onSaved={loadMesocycles}
        />
      ) : null}

      {/* Componer un bloque ENTERO (ondulación de carga + zonas por semana)
          desde un brief. Vive aquí, en el editor de bloques, porque es donde
          el coach está pensando en el carácter de un bloque; hasta hoy el
          motor solo se alcanzaba pidiéndoselo al copiloto. AÑADE un bloque al
          final del plan — el diálogo lo dice con esas palabras. Toma la fase y
          el modo del bloque seleccionado como punto de partida, y el arranque
          del final del ÚLTIMO bloque del plan (no del seleccionado). */}
      {selected ? (
        <ComposeMesocycleTrigger
          periodizationId={periodizationId}
          phaseCode={selected.phase_code ?? null}
          phaseName={selected.phase_name}
          modoDeReferencia={selected.coach_block_mode}
          finDelPlan={
            mesocycles.reduce<string | null>(
              (max, m) => (max == null || m.end_date > max ? m.end_date : max),
              null,
            )
          }
          onCompuesto={loadMesocycles}
        />
      ) : null}
    </div>
  );
}

/**
 * Borrador de UN bloque tal como lo ve el editor. Fase 2a: cuando el padre
 * gestiona el guardado (`deferApply`), recibe este objeto en cada cambio y lo
 * acumula para persistir TODOS los bloques de una vez con `saveBlockIntents`.
 */
export interface MesocycleModeDraft {
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
  /** Ya normalizado: "" / solo espacios viajan como `null`. */
  objectiveText: string | null;
}

interface MesocycleModeEditorProps {
  periodizationId: string;
  mesocycle: MesocycleModeOption;
  inverseActive: boolean;
  /** Refresca la lista del padre tras un apply exitoso (para que el picker muestre el modo nuevo). */
  onSaved: () => void;
  /**
   * G7 Fase 1 (paso "Objetivos de los bloques", block-objective-editor.tsx):
   * cuando es true, el editor muestra además el Textarea "Objetivo del bloque"
   * y persiste coach_block_objective JUNTO al modo/limitador en el MISMO
   * "Aplicar cambios" (saveMesocycleBlockMode con objectiveText). Sin el flag,
   * el editor se comporta EXACTAMENTE igual que antes (coach-dials-panel): no
   * pinta el Textarea ni toca coach_block_objective (objectiveText undefined).
   */
  withObjective?: boolean;
  /**
   * Fase 2a (fase2-disciplinas-y-fuerza.md §5, "Coste O(N)"): cuando es true, el
   * editor NO pinta su barra "Aplicar cambios" ni llama a
   * `saveMesocycleBlockMode` — el PADRE acumula los borradores de todos los
   * bloques y los persiste de una sola vez con `saveBlockIntents` (un solo
   * recompute + un solo fill para el plan entero, en vez de uno POR BLOQUE).
   * El preview sigue funcionando igual: solo cambia quién guarda.
   *
   * Por defecto `false` — coach-dials-panel.tsx sigue guardando bloque a bloque
   * sin cambio alguno.
   */
  deferApply?: boolean;
  /**
   * Notifica al padre el borrador COMPLETO tras cada cambio (modo, limitador,
   * objetivo). Se llama desde los manejadores de eventos, nunca en render ni en
   * un efecto, para no caer en `react-hooks/set-state-in-effect`. El padre
   * arranca su estado desde los MISMOS props (`mesocycle`), así que ambos
   * empiezan sincronizados sin necesidad de un efecto de arranque.
   */
  onDraftChange?: (draft: MesocycleModeDraft) => void;
}

export function MesocycleModeEditor({
  periodizationId,
  mesocycle,
  inverseActive,
  onSaved,
  withObjective = false,
  deferApply = false,
  onDraftChange,
}: MesocycleModeEditorProps) {
  const router = useRouter();
  const [draftMode, setDraftMode] = React.useState<BlockMode | null>(mesocycle.coach_block_mode);
  const [draftLimiter, setDraftLimiter] = React.useState<LimiterDisciplineOption | null>(
    mesocycle.coach_limiter_discipline,
  );
  const [draftObjective, setDraftObjective] = React.useState<string>(
    mesocycle.coach_block_objective ?? "",
  );
  /**
   * Mejora 3 (jerarquía por importancia, auditoría de usabilidad): el
   * Textarea "Objetivo del bloque" es una FRASE INERTE -- ver el docblock de
   * propose-block-objectives.ts, "hoy NADIE la lee en el motor" -- así que
   * vive plegada bajo "+ Añadir nota", separada de Modo/Limitador (que sí
   * mueven la foto). Arranca abierta SOLO si ya había una frase (para no
   * esconder algo que el coach ya escribió); estado propio en vez de derivarlo
   * de `mesocycle` en cada render para no pelear con `open` si algún día este
   * editor deja de remontarse por `key` al cambiar de bloque.
   */
  const [objectiveNoteOpen, setObjectiveNoteOpen] = React.useState(() =>
    hasNoteContent(mesocycle.coach_block_objective),
  );
  const [preview, setPreview] = React.useState<MesocycleModePreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // "" (Textarea vacío) y null (sin objetivo en BD) son el MISMO estado: se
  // comparan normalizados para que abrir la tarjeta sin escribir nada NO cuente
  // como cambio pendiente.
  const objectiveDirty =
    withObjective && draftObjective.trim() !== (mesocycle.coach_block_objective ?? "").trim();
  const isDirty =
    draftMode !== mesocycle.coach_block_mode ||
    draftLimiter !== mesocycle.coach_limiter_discipline ||
    objectiveDirty;

  const runPreview = React.useCallback(
    (mode: BlockMode | null, limiterDiscipline: LimiterDisciplineOption | null) => {
      setPreviewLoading(true);
      void previewMesocycleBlockMode({
        periodizationId,
        mesocycleId: mesocycle.id,
        mode,
        limiterDiscipline,
      }).then((result) => {
        setPreviewLoading(false);
        if (result.ok) {
          setPreview(result);
        } else {
          toast.error(result.error);
        }
      });
    },
    [periodizationId, mesocycle.id],
  );

  const emitDraft = React.useCallback(
    (draft: MesocycleModeDraft) => {
      onDraftChange?.(draft);
    },
    [onDraftChange],
  );

  const onModeChange = React.useCallback(
    (value: string) => {
      const mode = value === NO_MODE ? null : (value as BlockMode);
      setDraftMode(mode);
      runPreview(mode, draftLimiter);
      emitDraft({
        mode,
        limiterDiscipline: draftLimiter,
        objectiveText: draftObjective.trim() ? draftObjective.trim() : null,
      });
    },
    [draftLimiter, draftObjective, runPreview, emitDraft],
  );

  const onLimiterChange = React.useCallback(
    (value: string) => {
      const next = value === NO_LIMITER ? null : (value as LimiterDisciplineOption);
      setDraftLimiter(next);
      runPreview(draftMode, next);
      emitDraft({
        mode: draftMode,
        limiterDiscipline: next,
        objectiveText: draftObjective.trim() ? draftObjective.trim() : null,
      });
    },
    // `draftLimiter` ya no se lee aquí: el <Select> manda el valor absoluto (no
    // hay toggle "vuelve a pulsar para quitar"), así que sale de las deps.
    [draftMode, draftObjective, runPreview, emitDraft],
  );

  const onObjectiveChange = React.useCallback(
    (value: string) => {
      setDraftObjective(value);
      emitDraft({
        mode: draftMode,
        limiterDiscipline: draftLimiter,
        objectiveText: value.trim() ? value.trim() : null,
      });
    },
    [draftMode, draftLimiter, emitDraft],
  );

  const onApply = React.useCallback(() => {
    setSaving(true);
    void saveMesocycleBlockMode({
      periodizationId,
      mesocycleId: mesocycle.id,
      mode: draftMode,
      limiterDiscipline: draftLimiter,
      // Solo mandamos objectiveText cuando ESTE editor gestiona el objetivo
      // (paso Objetivos). Si no, `undefined` deja coach_block_objective intacto.
      objectiveText: withObjective ? (draftObjective.trim() ? draftObjective.trim() : null) : undefined,
    }).then((result) => {
      setSaving(false);
      if (result.ok) {
        toast.success(
          (withObjective
            ? "Bloque guardado. La foto se ha recalculado."
            : "Modo de bloque aplicado. La foto se ha recalculado.") +
            fraseSemanasDelEntrenador(result.semanasDelEntrenadorExcluidas, result.semanasDelEntrenadorWeekStarts),
        );
        setPreview(null);
        onSaved();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }, [periodizationId, mesocycle.id, draftMode, draftLimiter, draftObjective, withObjective, onSaved, router]);

  const onDiscardDraft = React.useCallback(() => {
    setDraftMode(mesocycle.coach_block_mode);
    setDraftLimiter(mesocycle.coach_limiter_discipline);
    setDraftObjective(mesocycle.coach_block_objective ?? "");
    setPreview(null);
    emitDraft({
      mode: mesocycle.coach_block_mode,
      limiterDiscipline: mesocycle.coach_limiter_discipline,
      objectiveText: mesocycle.coach_block_objective ?? null,
    });
  }, [
    mesocycle.coach_block_mode,
    mesocycle.coach_limiter_discipline,
    mesocycle.coach_block_objective,
    emitDraft,
  ]);

  return (
    <>
      <div className="flex flex-col gap-1">
        {/* Mueve la foto (mejora 3): más peso que la frase de abajo -- text-xs
            semibold en vez de [11px] medium -- para que la jerarquía visual
            hable antes que el copy. */}
        {/* <Label htmlFor> + <SelectTrigger id>: el rótulo era un <span> suelto,
            así que el desplegable llegaba SIN nombre accesible (mismo patrón de
            asociación que new-periodization-dialog.tsx). El id lleva el id del
            mesociclo porque este editor se remonta por mesociclo. */}
        <Label
          htmlFor={`meso-mode-${mesocycle.id}`}
          className="text-xs font-semibold text-foreground"
        >
          Modo
        </Label>
        <Select value={draftMode ?? NO_MODE} onValueChange={(v) => onModeChange(v as string)} disabled={inverseActive}>
          <SelectTrigger id={`meso-mode-${mesocycle.id}`} size="sm" className="w-full">
            {/* Sin children explícitos, <SelectValue> pinta el `value` CRUDO
                (la sentinela "__none__" o el código del modo) en el estado
                cerrado. Mismo gotcha que en athlete-levels-editor.tsx. */}
            <SelectValue placeholder="Sin modo (usa los diales)">
              {draftMode ? (
                MODE_META[draftMode].label
              ) : (
                <span className="text-muted-foreground">Sin modo (usa los diales)</span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_MODE}>Sin modo (usa los diales)</SelectItem>
            {(Object.keys(MODE_META) as BlockMode[]).map((mode) => (
              <SelectItem key={mode} value={mode}>
                {MODE_META[mode].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs leading-snug text-muted-foreground">
          {draftMode
            ? MODE_META[draftMode].hint
            : "Este bloque hereda los 3 diales del plan (abajo, en «Ajuste avanzado»)."}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <Label
          htmlFor={`meso-limiter-${mesocycle.id}`}
          className="text-xs font-semibold text-foreground"
        >
          Punto débil a reforzar (limitador)
        </Label>
        <Select
          value={draftLimiter ?? NO_LIMITER}
          onValueChange={(v) => onLimiterChange(v as string)}
          disabled={inverseActive}
        >
          <SelectTrigger
            id={`meso-limiter-${mesocycle.id}`}
            size="sm"
            className="w-full"
          >
            {/* Children explícitos: sin ellos el trigger pinta el value CRUDO. */}
            <SelectValue placeholder="El del perfil del atleta">
              {draftLimiter ? (
                LIMITER_LABELS[draftLimiter]
              ) : (
                <span className="text-muted-foreground">El del perfil del atleta</span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_LIMITER}>El del perfil del atleta</SelectItem>
            {LIMITER_OPTIONS.map((opt) => (
              <SelectItem key={opt.code} value={opt.code}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs leading-snug text-muted-foreground">
          {draftLimiter
            ? "Mueve parte del reparto hacia Z2 (más base aeróbica) SOLO en este bloque. No decide qué disciplinas se entrenan."
            : "Hereda el limitador declarado en el perfil del atleta. No decide qué disciplinas se entrenan."}
        </span>
      </div>

      {withObjective ? (
        <details
          className="group/objective rounded-md border border-border/50 bg-muted/20 px-2.5 py-1.5"
          open={objectiveNoteOpen}
          onToggle={(e) => setObjectiveNoteOpen(e.currentTarget.open)}
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-xs font-medium text-muted-foreground outline-none transition-colors [&::-webkit-details-marker]:hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            <span
              aria-hidden="true"
              className="inline-block w-3 text-center transition-transform duration-150 group-open/objective:rotate-45"
            >
              +
            </span>
            Añadir nota
            <span className="ml-auto rounded-full bg-muted px-1.5 py-px text-xs font-medium normal-case tracking-normal text-muted-foreground">
              solo anotación
            </span>
          </summary>
          <div className="flex flex-col gap-1 pt-2">
            <label
              htmlFor={`block-objective-${mesocycle.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              Objetivo del bloque
            </label>
            <Textarea
              id={`block-objective-${mesocycle.id}`}
              value={draftObjective}
              onChange={(e) => onObjectiveChange(e.target.value)}
              disabled={inverseActive}
              maxLength={500}
              rows={3}
              placeholder={objectivePlaceholderFor(mesocycle.phase_code)}
              className="min-h-16 text-sm"
            />
            <span className="text-xs leading-snug text-muted-foreground">
              La intención de todo el bloque, en tus palabras. Queda anotada
              para quien lea el plan.
            </span>
          </div>
        </details>
      ) : null}

      {isDirty && deferApply ? (
        // El padre guarda: aquí solo se enseña el impacto del modo, sin barra de
        // acciones propia (habría dos botones "Aplicar" en la misma tarjeta).
        <div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-2">
          {previewLoading ? (
            <>
              <span className="text-xs font-medium text-foreground">
                Previsualización del impacto
              </span>
              <span className="text-xs text-muted-foreground">Calculando…</span>
            </>
          ) : preview ? (
            <>
              <span className="text-xs font-medium text-foreground">
                Previsualización del impacto
              </span>
              <div className="flex flex-col gap-1">
                {preview.deltas.map((d) => (
                  <div key={d.zone_code} className="flex items-center gap-2 text-xs">
                    {isZoneCode(d.zone_code) ? (
                      <ZoneBadge code={d.zone_code} size="sm" />
                    ) : (
                      <span className="font-mono text-xs">{d.zone_code}</span>
                    )}
                    <span className="text-muted-foreground">{d.before}%</span>
                    <span aria-hidden>→</span>
                    <span
                      className={cn(
                        "font-semibold",
                        d.after > d.before
                          ? "text-emerald-600 dark:text-emerald-400"
                          : d.after < d.before
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-foreground",
                      )}
                    >
                      {d.after}%
                    </span>
                  </div>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                {preview.microcyclesRecomputed} semana(s) recalculadas
                {preview.microcyclesLocked > 0
                  ? ` · ${preview.microcyclesLocked} con edición manual (sin tocar)`
                  : ""}
                {preview.microcyclesWithObjective > 0
                  ? ` · ${preview.microcyclesWithObjective} con objetivo activo (sin tocar)`
                  : ""}
              </span>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              Cambios pendientes en este bloque.
            </span>
          )}
        </div>
      ) : null}

      {isDirty && !deferApply ? (
        <div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-2">
          {previewLoading || preview ? (
            <span className="text-xs font-medium text-foreground">Previsualización del impacto</span>
          ) : null}
          {previewLoading ? (
            <span className="text-xs text-muted-foreground">Calculando…</span>
          ) : preview ? (
            <>
              <div className="flex flex-col gap-1">
                {preview.deltas.map((d) => (
                  <div key={d.zone_code} className="flex items-center gap-2 text-xs">
                    {isZoneCode(d.zone_code) ? (
                      <ZoneBadge code={d.zone_code} size="sm" />
                    ) : (
                      <span className="font-mono text-xs">{d.zone_code}</span>
                    )}
                    <span className="text-muted-foreground">{d.before}%</span>
                    <span aria-hidden>→</span>
                    <span
                      className={cn(
                        "font-semibold",
                        d.after > d.before
                          ? "text-emerald-600 dark:text-emerald-400"
                          : d.after < d.before
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-foreground",
                      )}
                    >
                      {d.after}%
                    </span>
                  </div>
                ))}
              </div>
              <span className="text-xs text-muted-foreground">
                {preview.microcyclesRecomputed} semana(s) recalculadas
                {preview.microcyclesLocked > 0 ? ` · ${preview.microcyclesLocked} con edición manual (sin tocar)` : ""}
                {preview.microcyclesWithObjective > 0
                  ? ` · ${preview.microcyclesWithObjective} con objetivo activo (sin tocar)`
                  : ""}
              </span>
            </>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={onDiscardDraft} disabled={saving}>
              Descartar
            </Button>
            <Button size="sm" className="h-6 text-xs" onClick={onApply} disabled={saving || previewLoading}>
              Aplicar cambios
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
