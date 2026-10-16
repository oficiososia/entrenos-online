"use client";

import { fraseSemanasDelEntrenador } from "@/lib/periodization/aviso-semanas-del-entrenador";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { toastConDeshacer } from "./toast-con-deshacer";
import { Sparkles, Trophy, CalendarClock, AlertTriangle } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { formatHorasMinutos, formatNumber } from "@/lib/format";
import type { Horizonte } from "@/lib/periodization/doctrina-horizonte";
import type { EstadoDeSemana } from "@/lib/periodization/plan-temporal-state";
import { EstadoSemanaBadge } from "./estado-semana";
import { describirHorizonte } from "@/lib/periodization/vocabulario-semanas";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  ZONE_ROW_TINT,
  isZoneCode,
  phaseTokenFromCode,
} from "@/components/domain/zone-tokens";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import type { PeriodizationFoto, FotoDataIssue } from "@/lib/periodization/fetch-foto-core";
import { PLAN_PUESTO_VACIO } from "@/lib/periodization/foto-plan-puesto";
import {
  upsertMicrocycleType,
  upsertPlanVolume,
  upsertZoneDistribution,
  upsertMicrocycleTest,
  deleteMicrocycleTest,
  upsertMicrocycleNote,
  fillFotoGrid,
  fetchOpcionesRellenarDesde,
  fetchCalendarDrift,
  resyncCalendarWithFoto,
  type CalendarDriftSummary,
} from "@/app/(app)/periodization/[id]/foto-actions";
import type { OpcionesRellenarDesde } from "@/lib/periodization/semanas-del-entrenador";
import { saveMesocycleBlockObjective } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import { CicloRecuperacionField, cicloOrigenLabel, cicloValueLabel } from "@/components/periodization/ciclo-recuperacion-field";
import { PlanTuningToolbar } from "@/components/periodization/plan-tuning-toolbar";
import { microcycleTypeLabel } from "@/lib/periodization/microcycle-type-label";
import { estimateLongSessionHours } from "@/lib/periodization/coach-metrics";
import {
  BLOCK_START_CLS,
  CELL_CLS,
  CLASE_TIPO_DE_SEMANA,
  EMPTY_CELL_CLS,
  ROW_LABEL_CLS,
  ZEBRA_ROW_CLS,
} from "./estilo-tabla-de-semanas";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";
import { describirNiveles } from "@/lib/athletes/niveles-por-disciplina";
import { esEstimada } from "@/lib/periodization/carga-del-plan";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Tipos de microciclo, en el orden en que los propone el picker: primero los
 * dos de trabajo (carga → pico), luego los tres de bajada (afinamiento →
 * descarga → recuperación). Es la lista exacta de `MicrocycleType`
 * (lib/planning/peak-weeks.ts), que es lo que se guarda en
 * `microcycles.microcycle_type`.
 */
const MICROCYCLE_TYPES = ["CARGA", "IMPACTO", "AJUSTE", "REC", "RECU"] as const;
type MicrocycleType = (typeof MICROCYCLE_TYPES)[number];

/**
 * La palabra del entrenador para un tipo de semana, de la fuente única. El
 * `?? t` no llega a ejecutarse (los cinco códigos están en la tabla) pero
 * mantiene el tipo en `string` sin una aserción.
 */
function etiquetaDeTipo(t: MicrocycleType): string {
  return microcycleTypeLabel(t) ?? t;
}

/**
 * Estilo + descripción de cada tipo de semana. La ETIQUETA ya no vive aquí:
 * sale de `microcycleTypeLabel` (lib/periodization/microcycle-type-label.ts),
 * la fuente única de la palabra del entrenador. Esta era su segunda copia, y
 * era la que hacía que la Foto llamara «DESCARGA» a la semana que el
 * calendario por día llamaba «REC».
 *
 * Paleta: la MISMA que ya usaba la fila (IMPACTO morado, CARGA rojo, AJUSTE
 * ámbar, REC verde, RECU azul) — no se inventa ninguna. Lo único que cambia es
 * el PESO: las semanas de bajada (REC/RECU) llevan aro + negrita para que la
 * descarga cante de un vistazo, que es lo que el entrenador busca al barrer la
 * fila; CARGA (la más frecuente, la línea base) se queda como el fondo tranquilo
 * sobre el que destacan las otras.
 */
const MICROCYCLE_TYPE_META: Record<
  MicrocycleType,
  { label: string; description: string; cls: string }
> = {
  CARGA: {
    label: etiquetaDeTipo("CARGA"),
    description: "Semana de carga: el trabajo de acumulación del bloque.",
    cls: CLASE_TIPO_DE_SEMANA.CARGA,
  },
  IMPACTO: {
    label: etiquetaDeTipo("IMPACTO"),
    description: "Semana pico: la de más carga del bloque.",
    cls: CLASE_TIPO_DE_SEMANA.IMPACTO,
  },
  AJUSTE: {
    label: etiquetaDeTipo("AJUSTE"),
    description: "Puesta a punto (taper): el volumen baja hacia la competición.",
    cls: CLASE_TIPO_DE_SEMANA.AJUSTE,
  },
  REC: {
    label: etiquetaDeTipo("REC"),
    description:
      "Descarga (REC): el volumen cae para asimilar el bloque. Cierra el ciclo de carga.",
    cls: CLASE_TIPO_DE_SEMANA.REC,
  },
  RECU: {
    label: etiquetaDeTipo("RECU"),
    description: "Recuperación / transición: semana regenerativa, sin estímulo.",
    cls: CLASE_TIPO_DE_SEMANA.RECU,
  },
};

function isMicrocycleType(t: string): t is MicrocycleType {
  return Object.prototype.hasOwnProperty.call(MICROCYCLE_TYPE_META, t);
}

const DISCIPLINE_LETTER: Record<string, string> = {
  natacion: "N",
  ciclismo: "B",
  carrera: "C",
  gimnasio: "G",
};

const DISCIPLINE_LABEL_SHORT: Record<string, string> = {
  natacion: "Nat",
  ciclismo: "Cic",
  carrera: "Car",
  gimnasio: "Gym",
};

/**
 * Fase 7 (cierre): color de las filas nuevas del coach (P1.2 de
 * revision-mockup.md). TSB usa un semaforo de 4 estados (fatiga/carga/
 * neutro/forma); ACWR usa el semaforo de 3 estados definido en
 * coach-metrics.ts (P0.4: SEPARADO de Cumplimiento, que vive en la pestaña
 * "Cumplimiento" ya existente, no en esta tabla).
 */
const TSB_STATUS_CLS: Record<string, string> = {
  fatiga: "text-red-700 dark:text-red-300 font-semibold",
  carga: "text-amber-700 dark:text-amber-300",
  neutro: "text-muted-foreground",
  forma: "text-emerald-700 dark:text-emerald-300 font-semibold",
};

const ACWR_STATUS_CLS: Record<string, string> = {
  verde: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200",
  ambar: "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200",
  gris: "bg-muted text-muted-foreground",
};

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Los km de una celda editable. Coma decimal como en el resto de la pantalla
 * (`formatNumber`, fuente única); `parseKm` ya acepta la coma al volver a
 * leerla, así que la ida y vuelta del input sigue cerrando.
 */
function formatKm(meters: number | null | undefined): string {
  if (meters == null) return "";
  const km = meters / 1000;
  return formatNumber(km, km >= 100 ? 0 : 1);
}

function parseKm(value: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000);
}

/** Las celdas h:mm de la Foto: sin valor, en blanco; un negativo, «0:00» (`formatHorasMinutos`, lib/format.ts). */
const HHMM_DE_LA_FOTO = { sinValor: "", negativoComoCero: true } as const;

function parseHHMM(value: string): number | null {
  const v = value.trim();
  if (v === "") return null;
  const m = v.match(/^(\d+):(\d{1,2})$/u);
  if (!m) {
    // Allow plain minutes
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return Math.round(n * 60);
    return null;
  }
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  if (mins >= 60) return null;
  return (hours * 3600) + (mins * 60);
}

function formatShortDateEs(iso: string): string {
  // "2025-01-13" -> "13-ene"
  const [, m, d] = iso.split("-");
  const months = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  const monthIdx = Number(m) - 1;
  return `${Number(d)}-${months[monthIdx] ?? m}`;
}

/** Mismo recorte que `mesocycle-bar.tsx` (la otra superficie que edita
 * `coach_block_objective`): un tooltip nativo con las 500 posibles no aporta,
 * así que se corta a un tamaño legible con elipsis. Copia local deliberada —
 * ese helper no está exportado y es de 2 líneas, no merece un módulo compartido. */
function truncateForTitle(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function buildZoneCellString(
  valuesByDiscipline: Record<string, number>,
  disciplines: PeriodizationFoto["disciplines"],
): string {
  // Format: count-letter-count-letter for the 3 endurance disciplines in
  // order natacion / ciclismo / carrera. Gym does not contribute to zones.
  // Reused verbatim for minutes (buildZoneMinutesCellString, toggle
  // sesión/tiempo): the join format doesn't care about the unit.
  const parts: string[] = [];
  for (const d of disciplines) {
    if (d.code === "gimnasio") continue;
    const n = valuesByDiscipline[d.code] ?? 0;
    if (n > 0) parts.push(`${n}${DISCIPLINE_LETTER[d.code] ?? "?"}`);
  }
  return parts.join("·");
}

/**
 * Mismo formato que `buildZoneCellString` pero para minutos (vista "tiempo"
 * del toggle sesión/tiempo, §DISEÑO EXACTO punto 3). Delega en la misma
 * función — el join no distingue sesiones de minutos — para que un cambio de
 * formato futuro no pueda divergir entre las dos vistas.
 */
function buildZoneMinutesCellString(
  minutesByDiscipline: Record<string, number>,
  disciplines: PeriodizationFoto["disciplines"],
): string {
  return buildZoneCellString(minutesByDiscipline, disciplines);
}

/* -------------------------------------------------------------------------- */
/* Sub-components                                                             */
/* -------------------------------------------------------------------------- */

interface AthleteContextCardProps {
  data: PeriodizationFoto;
  /** Solo lectura: el ciclo de recuperación se enseña, no se edita, y no hay enlace a editar al atleta. */
  soloLectura?: boolean;
}

function AthleteContextCard({ data, soloLectura = false }: AthleteContextCardProps) {
  const p = data.periodization;
  const a = p.athlete;
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {a.first_name} {a.last_name}
          </h3>
          <p className="text-xs text-muted-foreground">{p.name}</p>
        </div>
        {soloLectura ? null : (
          <Link
            href={`/athletes/${a.id}`}
            className="touch-target text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            Editar atleta
          </Link>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        <ContextField
          label="Horas/sem"
          value={
            a.weekly_hours_target != null
              ? `${a.weekly_hours_target.toLocaleString("es-ES")} h`
              : "—"
          }
        />
        <ContextField
          label="Rango"
          value={
            a.min_weekly_hours != null && a.max_weekly_hours != null
              ? `${a.min_weekly_hours}–${a.max_weekly_hours} h`
              : "—"
          }
        />
        {/* «Nivel» = el N1-N10 por disciplina que usa el motor
            (athlete_discipline_levels). Hasta el 12-oct pintaba aquí
            `current_fitness_level` (weak/strong), otro concepto con el mismo
            nombre, ya retirado. */}
        <ContextField label="Nivel" value={describirNiveles(a.niveles ?? []) ?? "—"} />
        {/* Ciclo de recuperación: el valor RESUELTO que usa el motor (cascada
            plan→atleta→doctrina) con su origen — y el editor del override por
            plan. Antes pintaba atleta ?? override (precedencia al revés) y el
            motor no lo miraba. */}
        {soloLectura ? (
          <ContextField
            label="Ciclo de recuperación"
            value={`${cicloValueLabel(p.ciclo_de_recuperacion ?? null)} · ${cicloOrigenLabel(p.ciclo_de_recuperacion ?? null)}`}
          />
        ) : (
          <CicloRecuperacionField
            periodizationId={p.id}
            ciclo={p.ciclo_de_recuperacion ?? null}
            overrideValue={p.recovery_cycle_weeks_override}
            athleteValue={a.recovery_cycle_weeks}
            heredado={p.ciclo_heredado}
          />
        )}
        <ContextField label="Metodología" value={p.methodology_name ?? "—"} />
      </div>
    </div>
  );
}

function ContextField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="font-mono tabular-nums text-foreground">{value}</span>
    </div>
  );
}

/* ---------- Microcycle type editor ---------- */

function MicrocycleTypeCell({
  microcycleId,
  currentType,
  isDerived,
  isPending,
  startAction,
}: {
  microcycleId: string;
  currentType: string | null;
  /**
   * true si `currentType` lo ha recompuesto el motor en la consulta de la foto
   * (la columna de BD está a NULL). Se marca con borde punteado para no fingir
   * que hay un valor guardado: "Limpiar" sobre una celda derivada la deja igual.
   */
  isDerived: boolean;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
}) {
  const [open, setOpen] = React.useState(false);

  const handlePick = (t: MicrocycleType | null) => {
    setOpen(false);
    startAction(async () => {
      const r = await upsertMicrocycleType({ microcycleId, type: t });
      if (!r.ok) {
        toast.error(r.error || "Error al guardar el tipo");
      } else {
        toast.success("Tipo actualizado");
      }
    });
  };

  const meta =
    currentType && isMicrocycleType(currentType)
      ? MICROCYCLE_TYPE_META[currentType]
      : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={isPending}
            title={
              meta
                ? `${meta.label} (${currentType}) — ${meta.description}${
                    isDerived
                      ? " · Previsto por el motor: aún no está guardado en la semana. Elige un tipo para fijarlo."
                      : ""
                  }`
                : "Sin tipo de semana. Elige uno o usa «Rellenar foto» para que el motor lo asigne."
            }
            className={cn(
              "h-6 pointer-coarse:h-11 w-full truncate rounded border border-transparent px-0.5 text-center text-xs font-medium uppercase tracking-wide hover:opacity-80 disabled:opacity-50",
              meta ? meta.cls : "bg-muted text-muted-foreground",
              // Derivado: mismo color (es el plan del motor), borde punteado
              // para distinguir "calculado ahora" de "guardado en la semana".
              isDerived && meta && "border-dashed border-foreground/30",
            )}
          >
            {meta ? meta.label : "—"}
          </button>
        }
      />
      <PopoverContent className="w-52 p-1">
        <div className="flex flex-col">
          {MICROCYCLE_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handlePick(t)}
              title={MICROCYCLE_TYPE_META[t].description}
              className={cn(
                "flex items-baseline justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:opacity-80 pointer-coarse:min-h-11 pointer-coarse:items-center",
                MICROCYCLE_TYPE_META[t].cls,
              )}
            >
              <span>{MICROCYCLE_TYPE_META[t].label}</span>
              {MICROCYCLE_TYPE_META[t].label !== t ? (
                <span className="font-mono text-xs opacity-60">{t}</span>
              ) : null}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handlePick(null)}
            className="mt-1 rounded px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted pointer-coarse:min-h-11"
          >
            Limpiar
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Plan-volume number cell (KM / HH:MM / sessions) ---------- */

interface PlanVolumeCellProps {
  microcycleId: string;
  disciplineCode: string;
  current: {
    planned_distance_m: number | null;
    planned_duration_s: number | null;
    planned_sessions_count: number | null;
    notes: string | null;
    is_manual_override?: boolean;
  };
  field: "km" | "hhmm" | "sessions";
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
  /**
   * Fallback COMPUTADO (fetch-foto-core: `plan_volume_computed_by_discipline`)
   * para cuando `current` no trae dato propio: en "hhmm" es `hoursByDisc`
   * (misma fuente que el ECO planeado); en "sessions" es la suma de
   * `zone_distribution` por disciplina. Solo cambia lo que se MUESTRA — el
   * `commit()` de abajo sigue escribiendo sobre el `current` real, nunca sobre
   * este valor, así que nunca contamina otros campos de la fila al guardar.
   * Ignorado en field="km" (no hay distancia computada sin migración).
   */
  computedFallback?: number | null;
}

function PlanVolumeCell({
  microcycleId,
  disciplineCode,
  current,
  field,
  isPending,
  startAction,
  computedFallback = null,
}: PlanVolumeCellProps) {
  const storedValue =
    field === "km"
      ? current.planned_distance_m
      : field === "hhmm"
        ? current.planned_duration_s
        : current.planned_sessions_count;
  const displayValue = storedValue ?? (field === "km" ? null : computedFallback);
  /** true cuando lo que se ve es el "plan B" calculado, no un dato propio de la celda (manual o sembrado por "Rellenar"). */
  const isComputedFallback = storedValue == null && displayValue != null;

  const initial =
    field === "km"
      ? formatKm(displayValue)
      : field === "hhmm"
        ? formatHorasMinutos(displayValue, HHMM_DE_LA_FOTO)
        : displayValue != null
          ? String(displayValue)
          : "";
  const [value, setValue] = React.useState(initial);
  // Ajuste de estado durante el render (en vez de useEffect+setState): si
  // `initial` cambió desde el último render (p.ej. tras revalidar del
  // servidor), sincroniza `value` inmediatamente, sin el paso extra de
  // efecto. Ver https://react.dev/learn/you-might-not-need-an-effect
  const [prevInitial, setPrevInitial] = React.useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setValue(initial);
  }
  const isOverride = current.is_manual_override === true;

  const commit = () => {
    if (value === initial) return;

    let payload = { ...current };
    if (field === "km") {
      payload = { ...payload, planned_distance_m: parseKm(value) };
    } else if (field === "hhmm") {
      payload = { ...payload, planned_duration_s: parseHHMM(value) };
    } else {
      const t = value.trim();
      if (t === "") payload = { ...payload, planned_sessions_count: null };
      else {
        const n = Number(t);
        if (!Number.isFinite(n) || n < 0) {
          toast.error("Número inválido");
          setValue(initial);
          return;
        }
        payload = { ...payload, planned_sessions_count: Math.round(n) };
      }
    }

    startAction(async () => {
      const r = await upsertPlanVolume({
        microcycleId,
        disciplineCode,
        payload,
      });
      if (!r.ok) {
        toast.error(r.error || "Error al guardar");
        setValue(initial);
      }
    });
  };

  return (
    <span className="relative flex items-center">
      <input
        type="text"
        inputMode={field === "hhmm" ? "text" : "decimal"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setValue(initial);
            (e.target as HTMLInputElement).blur();
          }
        }}
        disabled={isPending}
        placeholder="—"
        title={
          isOverride
            ? "Editado a mano: el motor no recalcula esta celda."
            : isComputedFallback
              ? "Estimado. Aquí no has escrito nada todavía."
              : undefined
        }
        className={cn(
          "h-6 pointer-coarse:h-11 w-full rounded border border-transparent bg-transparent px-1 text-center font-mono text-xs tabular-nums pointer-coarse:w-44 pointer-coarse:text-base hover:border-border focus:border-primary focus:outline-none disabled:opacity-50",
          isOverride && CELL_OVERRIDE_CLS,
          isComputedFallback && "italic text-muted-foreground",
        )}
      />
      {/* El estimado NO lleva marca propia: la celda ya va en cursiva y apagada,
          y a un tamaño legible el `≈` se comía la cifra. */}
      {isOverride ? <span aria-hidden className={CELL_OVERRIDE_DOT_CLS} /> : null}
    </span>
  );
}

/* ---------- Zone distribution cell (compact + popover editor) ---------- */

function ZoneDistributionCell({
  microcycleId,
  zoneCode,
  sessionsByDiscipline,
  disciplines,
  isPending,
  startAction,
  isOverride,
}: {
  microcycleId: string;
  zoneCode: string;
  sessionsByDiscipline: Record<string, number>;
  disciplines: PeriodizationFoto["disciplines"];
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
  /**
   * true si el % objetivo de ESTA zona para este microciclo es un override
   * manual (microcycle_zone_targets.is_manual_override). Las sesiones que se
   * ven aquí se reparten desde ese %; fillFotoGridCore nunca lo reescribe.
   */
  isOverride: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Record<string, string>>({});

  // Seed draft when opening — evento (onOpenChange del Popover), no efecto:
  // `open` solo pasa a true a través de este handler, así que sembrar aquí
  // es equivalente a la sincronización previa pero sin el render extra.
  const handleOpenChange = (next: boolean) => {
    if (next) {
      const seed: Record<string, string> = {};
      for (const d of disciplines) {
        if (d.code === "gimnasio") continue;
        seed[d.code] = String(sessionsByDiscipline[d.code] ?? 0);
      }
      setDraft(seed);
    }
    setOpen(next);
  };

  const handleSave = () => {
    setOpen(false);
    startAction(async () => {
      // Issue one upsert per (zone, discipline) where the value changed.
      const tasks: Array<Promise<{ ok: boolean; error?: string }>> = [];
      for (const d of disciplines) {
        if (d.code === "gimnasio") continue;
        const prev = sessionsByDiscipline[d.code] ?? 0;
        const raw = draft[d.code] ?? "0";
        const next = Number(raw.trim() === "" ? "0" : raw);
        if (!Number.isFinite(next) || next < 0) continue;
        const rounded = Math.round(next);
        if (rounded === prev) continue;
        tasks.push(
          upsertZoneDistribution({
            microcycleId,
            zoneCode,
            disciplineCode: d.code,
            sessions: rounded,
          }).then((r) =>
            r.ok ? { ok: true } : { ok: false, error: r.error },
          ),
        );
      }
      const results = await Promise.all(tasks);
      const failedResults = results.filter((r) => !r.ok);
      const succeededCount = results.length - failedResults.length;
      if (failedResults.length === 0 && results.length > 0) {
        toast.success("Distribución actualizada");
      } else if (failedResults.length > 0 && succeededCount > 0) {
        // Partial failure: some zones saved, some didn't
        toast.warning(
          `Guardado parcial: ${succeededCount} zona${succeededCount !== 1 ? "s" : ""} aplicada${succeededCount !== 1 ? "s" : ""}, ${failedResults.length} con error. ${failedResults[0]?.error ?? ""}`.trim(),
        );
      } else if (failedResults.length > 0) {
        toast.error(failedResults[0]?.error || "Error al guardar zonas");
      }
    });
  };

  const display = buildZoneCellString(sessionsByDiscipline, disciplines);
  const hasAny = Object.values(sessionsByDiscipline).some((v) => v > 0);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={isPending}
            title={
              isOverride
                ? "El % objetivo de esta zona está editado a mano y el motor lo respeta. Las sesiones se reparten desde ese %; si además las escribes tú aquí, quedan fijadas y «Regenerar» tampoco las toca."
                : "Sesiones planeadas en esta zona. Se reparten desde el % de zona, pero si las escribes aquí quedan marcadas como manuales y «Regenerar» las respeta."
            }
            className={cn(
              "relative h-6 pointer-coarse:h-11 w-full rounded border border-transparent px-1 text-center font-mono text-xs tabular-nums hover:border-border disabled:opacity-50",
              hasAny ? "font-medium text-foreground" : EMPTY_CELL_CLS,
              isOverride && CELL_OVERRIDE_CLS,
            )}
          >
            {display || "·"}
            {isOverride ? (
              <span aria-hidden className={CELL_OVERRIDE_DOT_CLS} />
            ) : null}
          </button>
        }
      />
      <PopoverContent className="w-56 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {zoneCode} · sesiones
          {isOverride ? (
            <span className="ml-1.5 normal-case text-amber-600 dark:text-amber-400">
              · % editado a mano
            </span>
          ) : null}
        </p>
        {/*
          DEUDA SALDADA (review 03-periodizacion §3.B, issue #10, mitad
          "sesiones sin override"): `microcycle_zone_distribution` YA tiene
          columna `is_manual_override` (migración
          20260809120000_zone_distribution_manual_override.sql), igual que sus
          hermanas `microcycle_plan_volume` y `microcycle_zone_targets`.
          `upsertZoneDistribution` la marca al guardar y `fillFotoGridCore` en
          modo "overwrite" ni borra ni reescribe esas filas. (El aviso que lo
          explicaba aquí se quitó el 14-oct —pantallas sin explicaciones—; lo
          dice el `title` de la celda.)

          NOTA: el punto ámbar de la celda sigue reflejando el override del %
          (`microcycle_zone_targets`), que es el único que llega hasta aquí por
          props (fetch-foto-core). Las sesiones marcadas se preservan igual, solo
          que todavía sin distintivo propio en la rejilla.
        */}
        <div className="flex flex-col gap-2">
          {disciplines
            .filter((d) => d.code !== "gimnasio")
            .map((d) => (
              <label key={d.code} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-muted-foreground">
                  {DISCIPLINE_LABEL_SHORT[d.code] ?? d.name}
                </span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={draft[d.code] ?? ""}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [d.code]: e.target.value }))
                  }
                  className="h-7 pointer-coarse:h-11 font-mono tabular-nums"
                />
              </label>
            ))}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Zone minutes cell (solo lectura — toggle "tiempo") ---------- */

/**
 * Vista "tiempo" del toggle sesión/tiempo (§DISEÑO EXACTO punto 3): minutos
 * por disciplina en esta zona, calculados en fetch-foto-core
 * (`minutes_by_discipline`, misma fuente que el ECO planeado). A diferencia
 * de `ZoneDistributionCell` NO es un popover editable — no hay columna de BD
 * que guardar (por diseño, sin migración): el número sale de horas × % de
 * zona, así que "editarlo" pasa por cambiar esos dos insumos, no esta celda.
 */
function ZoneMinutesCell({
  minutesByDiscipline,
  disciplines,
}: {
  minutesByDiscipline: Record<string, number>;
  disciplines: PeriodizationFoto["disciplines"];
}) {
  const display = buildZoneMinutesCellString(minutesByDiscipline, disciplines);
  return (
    <span
      title="Minutos en esta zona. Para cambiarlo, edita las horas del plan o el % de zona."
      className={cn(
        "flex h-6 pointer-coarse:h-11 w-full items-center justify-center rounded px-1 text-center font-mono text-xs tabular-nums",
        display ? "text-foreground/80" : EMPTY_CELL_CLS,
      )}
    >
      {display || "·"}
    </span>
  );
}

/* ---------- Test cell ---------- */

function TestCell({
  microcycleId,
  current,
  isPending,
  startAction,
}: {
  microcycleId: string;
  current: string | null;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const initialText = current ?? "";
  const [text, setText] = React.useState(initialText);
  // Ajuste de estado durante el render (en vez de useEffect+setState): ver
  // el mismo patrón en PlanVolumeCell más arriba.
  const [prevText, setPrevText] = React.useState(initialText);
  if (initialText !== prevText) {
    setPrevText(initialText);
    setText(initialText);
  }

  const handleSave = () => {
    setOpen(false);
    const trimmed = text.trim();
    startAction(async () => {
      if (trimmed === "") {
        if (current != null) {
          const r = await deleteMicrocycleTest({ microcycleId });
          if (!r.ok)
            toast.error(
              mensajeParaElCoach(r.error, "No he podido quitar el test de la semana"),
            );
        }
      } else {
        const r = await upsertMicrocycleTest({
          microcycleId,
          description: trimmed,
        });
        if (!r.ok)
          toast.error(
            mensajeParaElCoach(r.error, "No he podido guardar el test de la semana"),
          );
      }
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={isPending}
            className={cn(
              "h-6 pointer-coarse:h-11 w-full truncate rounded border border-transparent px-1 text-left text-xs hover:border-border disabled:opacity-50",
              current ? "font-medium text-foreground" : EMPTY_CELL_CLS,
            )}
          >
            {current ?? "·"}
          </button>
        }
      />
      <PopoverContent className="w-64 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Test
        </p>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="p.ej. FTP 20 min"
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Notes cell (nota de la semana) ---------- */

/**
 * Fila "Nota de la semana" — texto libre del coach en `microcycles.notes`.
 * Mismo patrón de edición/guardado/feedback que `TestCell` (popover +
 * Textarea + estado local sincronizado en render + `startAction`). La única
 * diferencia es del lado del servidor: `notes` es una columna simple de
 * `microcycles` (como `microcycle_type`), así que un único `upsertMicrocycleNote`
 * con `note: null` cubre el "borrar" — no hace falta una acción de delete
 * aparte como con `microcycle_tests` (tabla hija).
 */
function NotesCell({
  microcycleId,
  current,
  isPending,
  startAction,
}: {
  microcycleId: string;
  current: string | null;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const initialText = current ?? "";
  const [text, setText] = React.useState(initialText);
  // Ajuste de estado durante el render (en vez de useEffect+setState): mismo
  // patrón que TestCell/PlanVolumeCell más arriba.
  const [prevText, setPrevText] = React.useState(initialText);
  if (initialText !== prevText) {
    setPrevText(initialText);
    setText(initialText);
  }

  const handleSave = () => {
    setOpen(false);
    const trimmed = text.trim();
    startAction(async () => {
      const r = await upsertMicrocycleNote({
        microcycleId,
        note: trimmed === "" ? null : trimmed,
      });
      if (!r.ok)
        toast.error(mensajeParaElCoach(r.error, "No he podido guardar la nota de la semana"));
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={isPending}
            className={cn(
              "h-6 pointer-coarse:h-11 w-full truncate rounded border border-transparent px-1 text-left text-xs hover:border-border disabled:opacity-50",
              current ? "font-medium text-foreground" : EMPTY_CELL_CLS,
            )}
          >
            {current ?? "·"}
          </button>
        }
      />
      <PopoverContent className="w-64 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Nota de la semana
        </p>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="p.ej. Semana de exámenes, baja disponibilidad"
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Objetivo del bloque (mesocycles.coach_block_objective) ---------- */

/**
 * Fila "Objetivo del bloque" (§ tarea "llevar el objetivo de cada bloque a
 * la Foto"): UNA celda por MESOCICLO, no por semana — se renderiza con
 * `colSpan` sobre el tramo de semanas de ese bloque (ver `mesocycleBlocks` en
 * `FotoTable`). El objetivo es propiedad del bloque; repetirlo en cada
 * columna de semana (o peor, truncarlo a un glifo por columna de 68px) lo
 * habría hecho ilegible. El idioma "celda fusionada" es el mismo que ya usa
 * cualquier hoja de cálculo para "este dato pertenece a este rango de
 * columnas" — coherente con que el propio coach ya lee esta tabla como una
 * hoja tipo Excel (ver `mapPhaseCodeToLabel`), así que resuelve la relación
 * bloque↔semanas sin inventar un widget nuevo.
 *
 * Popover+Textarea: MISMO patrón que `NotesCell`/`TestCell` de más arriba —
 * la Foto ya tiene su propio idioma de edición inline por celda, así que esta
 * fila lo reutiliza en vez de importar el patrón `MesoInlineField` de
 * `mesocycle-bar.tsx` (la OTRA superficie que edita esta misma columna, con
 * un idioma de edición propio del timeline). Guarda con
 * `saveMesocycleBlockObjective` (mesocycle-mode-actions.ts), deliberadamente
 * ligera (sin recompute de zonas/foto — "solo anotación"): por eso puede
 * colgarse del mismo `startAction`/refresco coalescido que el resto de la
 * tabla sin que cada objetivo ajustado mientras el coach revisa dispare un
 * recálculo caro.
 *
 * Vacío = SIN objetivo, a propósito SIN la sugerencia de plantilla
 * (`NOTE_BY_PHASE`) que sí se ve como affordance de arranque en
 * `mesocycle-bar.tsx`/`mesocycle-mode-panel.tsx`: aquellas son superficies de
 * EDICIÓN (el cursor ya está en el campo, el placeholder desaparece al
 * escribir); la Foto es una vista de LECTURA/revisión — pintar ahí un texto
 * que el coach no escribió se leería como su texto. El vacío se resuelve con
 * una invitación tenue y genérica ("Objetivo del bloque", cursiva/atenuada,
 * MISMO idioma visual que la sugerencia de mesocycle-bar.tsx pero con un
 * texto que nunca puede confundirse con una frase real del coach).
 */
function MesocycleObjectiveCell({
  periodizationId,
  mesocycleId,
  current,
  isPending,
  startAction,
}: {
  periodizationId: string;
  mesocycleId: string;
  current: string | null;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const initialText = current ?? "";
  const [text, setText] = React.useState(initialText);
  // Ajuste de estado durante el render — mismo patrón que TestCell/NotesCell
  // más arriba (evita el antipatrón useEffect+setState para resincronizar
  // con props tras un refresh del servidor).
  const [prevText, setPrevText] = React.useState(initialText);
  if (initialText !== prevText) {
    setPrevText(initialText);
    setText(initialText);
  }

  const hasObjective = current != null && current.trim().length > 0;

  const handleSave = () => {
    setOpen(false);
    const trimmed = text.trim();
    startAction(async () => {
      const r = await saveMesocycleBlockObjective({
        periodizationId,
        mesocycleId,
        objectiveText: trimmed === "" ? null : trimmed,
      });
      if (!r.ok) toast.error(r.error || "Error al guardar el objetivo");
      else toast.success(trimmed === "" ? "Objetivo borrado" : "Objetivo guardado");
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={isPending}
            title={
              hasObjective
                ? `Objetivo del bloque: ${truncateForTitle(current ?? "")} — clic para editar`
                : "Sin objetivo — clic para escribir uno"
            }
            className={cn(
              "block w-full rounded border border-transparent px-1.5 py-1 text-left leading-snug hover:border-border pointer-coarse:min-h-11 disabled:opacity-50",
              hasObjective
                ? "font-medium text-foreground"
                : "italic text-muted-foreground",
            )}
          >
            <span className="line-clamp-2">
              {hasObjective ? current : "Objetivo del bloque"}
            </span>
          </button>
        }
      />
      <PopoverContent className="w-72 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Objetivo del bloque
        </p>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={500}
          placeholder="p.ej. Construir base aeróbica mientras se introduce técnica de pedaleo"
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleSave}>
            Guardar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------- Aviso de consultas caídas (bugfix: Foto vacía por timeout silencioso) ---------- */

/**
 * Aviso cuando una o más de las consultas SECUNDARIAS de la foto fallaron
 * (`PeriodizationFoto.data_issues` — ver fetch-foto-core.ts). A diferencia de
 * `CalendarDriftBanner` (que PROPONE una acción sobre un desfase real) este
 * banner solo INFORMA: la causa típica es un timeout transitorio (57014) bajo
 * carga concurrente, no algo que el coach deba decidir — solo reintentar.
 *
 * Deliberadamente en rojo/ámbar de alerta (no el ámbar informativo de
 * `CalendarDriftBanner`): esto NO es "hay una propuesta pendiente", es "una
 * parte de lo que ves puede estar mintiendo por omisión" — las filas
 * concretas afectadas se marcan además con `UnavailableCell` más abajo en la
 * tabla, en vez de con el punto vacío normal.
 */
/**
 * Qué se quedó sin leer de LA FOTO, dicho para el coach. Mismo criterio que
 * `ETIQUETA_CONSULTA` en periodization-data-issues-banner.tsx: nada de nombres
 * de consulta, sino qué parte de la rejilla puede estar mintiendo por omisión.
 */
const ETIQUETA_CONSULTA_FOTO: Record<FotoDataIssue["query"], string> = {
  phases: "las fases de los bloques",
  disciplines: "las disciplinas",
  zones: "las zonas",
  events: "las competiciones del calendario",
  plan_volume: "las horas y los km planificados",
  zone_dist: "el nº de sesiones por zona",
  tests: "los tests de las semanas",
  zone_targets: "el % objetivo por zona",
  assignments: "los entrenos ya puestos",
  plan_puesto: "los entrenos puestos de cada semana",
  forma: "la forma prevista (TSB, CTL, rampa y ACWR)",
  forma_parcial: "parte de la carga de la forma prevista",
};

/**
 * Aviso de lectura fallida DE LA FOTO. Nombra su ámbito y lo que falta.
 *
 * Antes decía, palabra por palabra, lo mismo que el banner de página
 * (`PeriodizationDataIssuesBanner`): "No se han podido cargar todos los datos.
 * Vuelve a intentarlo." Con las dos lecturas caídas salían dos rectángulos
 * rojos idénticos apilados y parecían el mismo aviso repetido por un fallo de
 * render. Son dos lecturas distintas y ahora cada una dice cuál es.
 */
function FotoDataIssuesBanner({ issues }: { issues: FotoDataIssue[] }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  if (issues.length === 0) return null;

  // Una consulta puede fallar más de una vez; el coach no necesita saberlo.
  const faltan = [...new Set(issues.map((i) => ETIQUETA_CONSULTA_FOTO[i.query]))];

  return (
    <div className="w-full rounded-xl border border-red-300/60 bg-red-50 p-3 dark:border-red-700/50 dark:bg-red-950/30">
      <div className="flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        No hemos podido leer la foto de este plan entera.
      </div>
      <p className="mt-1 text-xs text-red-800/90 dark:text-red-300/90">
        Falta por cargar {faltan.join(" y ")}. Las celdas de eso están en blanco
        porque no se han podido leer — no porque estén vacías.
      </p>
      <div className="mt-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => startTransition(() => router.refresh())}
          disabled={isPending}
        >
          {isPending ? "Reintentando…" : "Reintentar"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Celda "no disponible" — DISTINTA del punto vacío (`EMPTY_CELL_CLS`, "no hay
 * dato") para las filas cuya consulta de origen falló (ver
 * `FotoDataIssuesBanner`). Deliberadamente NO renderiza el editor interactivo
 * de la celda (p.ej. `ZoneDistributionCell`/`PlanVolumeCell`): no tiene
 * sentido dejar que el coach "edite" un valor que no se sabe si es 0 o
 * desconocido — primero tiene que reintentar y ver el dato real.
 */
function UnavailableCell({ title }: { title: string }) {
  return (
    <span
      title={title}
      className="flex h-6 pointer-coarse:h-11 w-full items-center justify-center text-amber-600/90 dark:text-amber-400/90"
    >
      <AlertTriangle className="size-3" aria-hidden="true" />
    </span>
  );
}

/* ---------- Celdas de SOLO LECTURA ---------- */

/**
 * La Foto de solo lectura (`soloLectura`) pinta cada celda como texto plano:
 * mismas alturas y mismos colores que las editables, sin popover, sin input y
 * sin nada que tocar. SOLO la «Nota de la semana» sigue siendo editable (y la
 * fila «Test», cuando la función en reserva está encendida).
 */


function ValorPlano({ text, title }: { text: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "flex h-6 pointer-coarse:h-11 w-full items-center justify-center truncate px-1 text-center font-mono text-xs tabular-nums",
        text ? "font-medium text-foreground" : EMPTY_CELL_CLS,
      )}
    >
      {text || "·"}
    </span>
  );
}

function TipoPlano({ currentType, isDerived }: { currentType: string | null; isDerived: boolean }) {
  const meta = currentType && isMicrocycleType(currentType) ? MICROCYCLE_TYPE_META[currentType] : null;
  return (
    <span
      title={meta ? `${meta.label} (${currentType}) — ${meta.description}` : undefined}
      className={cn(
        "flex h-6 pointer-coarse:h-11 w-full items-center justify-center truncate rounded border border-transparent px-0.5 text-center text-xs font-medium uppercase tracking-wide",
        meta ? meta.cls : "bg-muted text-muted-foreground",
        isDerived && meta && "border-dashed border-foreground/30",
      )}
    >
      {meta ? meta.label : "—"}
    </span>
  );
}


function ObjetivoPlano({ current }: { current: string | null }) {
  const hasObjective = current != null && current.trim().length > 0;
  return (
    <span
      title={hasObjective ? `Objetivo del bloque: ${truncateForTitle(current ?? "")}` : undefined}
      className={cn(
        "block w-full px-1.5 py-1 text-left leading-snug pointer-coarse:min-h-11",
        hasObjective ? "font-medium text-foreground" : EMPTY_CELL_CLS,
      )}
    >
      <span className="line-clamp-2">{hasObjective ? current : "·"}</span>
    </span>
  );
}

/* ---------- Desfase foto ↔ calendario (PROPONE, no pisa) ---------- */

/**
 * Cuando la foto se mueve DESPUÉS de derivarse el calendario —el coach edita una
 * celda de zona (`upsertZoneDistribution` no toca las asignaciones), o la Capa 3
 * de `fillFotoGridCore` se cae dentro de su `try/catch` mudo— el calendario se
 * queda con el reparto anterior y hoy NADIE lo dice: el toast de "Regenerar"
 * habla de semanas y celdas, nunca de sesiones.
 *
 * Este banner es la superficie de ese hueco, y solo eso: AVISA y OFRECE. No
 * rehace nada hasta que el coach pulsa. Al aceptar, el servidor vuelve a
 * detectar el alcance por su cuenta (nunca se fía de estos ids) y re-deriva SOLO
 * las asignaciones que el motor puede demostrar que sembró él
 * (`isEngineSeededAssignment`): lo manual, lo validado y las propuestas de IA
 * aceptadas quedan intactas, como en cualquier otra pasada del motor.
 *
 * La detección vive en lib/periodization/calendar-drift.ts (sello de tiempo de
 * la rejilla contra el de las asignaciones del motor; el porqué de NO comparar
 * zonas está ahí). `refreshKey` lo sube el toolbar tras cada rellenado para que
 * el veredicto se re-lea en el mismo gesto, sin recargar la página.
 */
function CalendarDriftBanner({
  periodizationId,
  refreshKey,
}: {
  periodizationId: string;
  refreshKey: number;
}) {
  const router = useRouter();
  const [drift, setDrift] = React.useState<CalendarDriftSummary | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    let cancelled = false;
    fetchCalendarDrift(periodizationId)
      .then((d) => {
        if (!cancelled) setDrift(d);
      })
      .catch(() => {
        // Sin veredicto no se avisa de nada: el silencio es el fallback seguro.
        if (!cancelled) setDrift(null);
      });
    return () => {
      cancelled = true;
    };
  }, [periodizationId, refreshKey]);

  if (!drift || drift.staleWeeks === 0) return null;

  const accept = () => {
    startTransition(async () => {
      try {
        const r = await resyncCalendarWithFoto({ periodizationId });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        setDrift({ staleWeeks: 0, replaceable: 0, weekStarts: [] });
        router.refresh();
        toast.success(
          `Calendario actualizado: ${r.weeks} ${r.weeks === 1 ? "semana" : "semanas"} · ${r.created} sesiones.`,
        );
      } catch (e) {
        toast.error(mensajeParaElCoach(e, "No he podido actualizar el calendario"));
      }
    });
  };

  const weeksLabel =
    drift.weekStarts.length > 0 && drift.weekStarts.length <= 4
      ? ` (${drift.weekStarts.map(formatShortDateEs).join(", ")})`
      : "";

  return (
    <div className="w-full rounded-xl border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-700/50 dark:bg-amber-950/30">
      <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
        <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
        El calendario va por detrás de la foto
      </div>
      <p className="text-sm leading-snug text-amber-800/90 dark:text-amber-200/90">
        {drift.staleWeeks === 1 ? "1 semana tiene" : `${drift.staleWeeks} semanas tienen`}{" "}
        sesiones del reparto anterior{weeksLabel} · {drift.replaceable}{" "}
        {drift.replaceable === 1 ? "sesión automática" : "sesiones automáticas"} a rehacer
      </p>
      <div className="mt-2">
        <Button size="sm" onClick={accept} disabled={isPending}>
          {isPending ? "Actualizando…" : "Actualizar las sesiones del calendario"}
        </Button>
      </div>
    </div>
  );
}

/* ---------- Fill toolbar (deterministic zone-grid auto-fill) ---------- */

/**
 * La barra de «Rellenar foto» / «Regenerar» — el paso DETERMINISTA que
 * convierte el esqueleto de semanas en un plan con reparto por zona y horas.
 *
 * Se exporta a propósito: hasta ahora vivía solo dentro de
 * `PeriodizationFotoView`, y como la vista no se monta cuando el plan aún no
 * tiene foto, el botón era inalcanzable justo en el único estado en el que
 * hace falta — mientras seis sitios distintos de la app le decían al coach
 * «usa Rellenar foto». Los estados vacíos lo montan ahora directamente, para
 * OFRECER la acción en vez de nombrarla.
 */
export function FotoFillToolbar({ periodizationId }: { periodizationId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [confirmOverwrite, setConfirmOverwrite] = React.useState(false);
  /**
   * Sube tras CADA rellenado (con éxito o no): es lo que hace que el veredicto
   * de desfase se vuelva a leer justo después de "Regenerar", que es el momento
   * en el que el coach necesita saber si el calendario le siguió el paso.
   */
  const [driftKey, setDriftKey] = React.useState(0);
  /**
   * «RELLENAR DESDE LA SEMANA X». Las semanas del plan y la propuesta por
   * defecto (la primera sin entrenos tuyos) llegan del servidor; `""` = todo el
   * plan. Si la lectura falla, no hay selector y la barra se comporta como
   * siempre (la guarda del motor sigue protegiendo tus semanas igual).
   * `desdeElegido` recuerda si el coach ya tocó el selector, para que una
   * relectura tras rellenar no le cambie la elección por la propuesta nueva.
   */
  const [opciones, setOpciones] = React.useState<OpcionesRellenarDesde | null>(null);
  const [desde, setDesde] = React.useState("");
  const desdeElegido = React.useRef(false);

  React.useEffect(() => {
    let cancelado = false;
    fetchOpcionesRellenarDesde(periodizationId)
      .then((o) => {
        if (cancelado) return;
        setOpciones(o);
        if (o && !desdeElegido.current) setDesde(o.porDefecto ?? "");
      })
      .catch(() => {
        if (!cancelado) setOpciones(null);
      });
    return () => {
      cancelado = true;
    };
  }, [periodizationId, driftKey]);

  const semanasElegibles = (opciones?.semanas ?? []).filter((s) => !s.vivida);

  const run = (mode: "fill-empty" | "overwrite") => {
    setConfirmOverwrite(false);
    startTransition(async () => {
      try {
        const r = await fillFotoGrid({ periodizationId, mode, desdeSemana: desde || null });
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        // El server action ya hace `revalidatePath` (foto-actions.ts), pero
        // eso solo marca la cache para la PRÓXIMA visita: no basta para que
        // ESTA página, ya montada, reciba los props frescos (mismo patrón
        // que el resto de mutaciones de periodización — ver p.ej. el
        // comentario en periodization-voice-drawer.tsx sobre
        // ProposalActionWrapper). router.refresh() es lo que fuerza a Next a
        // re-renderizar la página actual con datos frescos, sin esperar a
        // un F5 manual.
        router.refresh();
        // Lo que el motor NO tocó porque era del entrenador se dice SIEMPRE
        // (semanas-del-entrenador.ts): automático sin rastro sería una sorpresa.
        const suyas = fraseSemanasDelEntrenador(
          r.semanasDelEntrenadorExcluidas,
          r.semanasDelEntrenadorWeekStarts,
        );
        if (r.filledMicrocycles === 0) {
          toast.info(
            "Todas las semanas ya tenían rejilla." + suyas,
          );
        } else {
          // El recuento de celdas es el de las REALMENTE escritas; las que el
          // coach marcó a mano se nombran aparte en vez de esconderse en el
          // total (foto-fill-core: `zoneOverridesPreserved`).
          const preserved = r.zoneOverridesPreserved ?? 0;
          toastConDeshacer(
            `Foto rellenada: ${r.filledMicrocycles} semanas · ${r.cells} celdas.` +
              (preserved > 0
                ? ` ${preserved} celda${preserved === 1 ? "" : "s"} editada${preserved === 1 ? "" : "s"} a mano intacta${preserved === 1 ? "" : "s"}.`
                : "") +
              suyas,
            r.loteId,
            () => {
              router.refresh();
              setDriftKey((k) => k + 1);
            },
          );
        }
      } catch (e) {
        toast.error(mensajeParaElCoach(e, "No he podido rellenar la foto"));
      } finally {
        // Siempre, también tras un fallo: si la Capa 3 se quedó a medias, el
        // desfase que deja es justo lo que hay que enseñar.
        setDriftKey((k) => k + 1);
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <CalendarDriftBanner periodizationId={periodizationId} refreshKey={driftKey} />
      <Button
        size="sm"
        onClick={() => run("fill-empty")}
        disabled={isPending}
        className="gap-1.5"
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        {isPending ? "Rellenando…" : "Rellenar foto"}
      </Button>
      {semanasElegibles.length > 1 ? (
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          desde
          <select
            value={desde}
            onChange={(e) => {
              desdeElegido.current = true;
              setDesde(e.target.value);
            }}
            disabled={isPending}
            aria-label="Rellenar desde la semana"
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground pointer-coarse:h-11 pointer-coarse:text-base"
          >
            <option value="">todo el plan</option>
            {semanasElegibles.map((s) => (
              <option key={s.weekStart} value={s.weekStart}>
                {`la semana ${s.numero} · ${formatShortDateEs(s.weekStart)}${s.delEntrenador ? " (tuya)" : ""}`}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        onClick={() => setConfirmOverwrite(true)}
        disabled={isPending}
      >
        Regenerar
      </Button>

      {/* Los tres ajustes del plan (volumen, % por zona y periodización
          inversa) que hasta hoy solo se podían pedir escribiéndole al
          copiloto. Van en su propia fila, debajo de «Rellenar/Regenerar»:
          aquello RELLENA la rejilla, esto la REFORMA. Ver el docblock de
          plan-tuning-toolbar.tsx para por qué la inversa vive aquí. */}
      <div className="w-full">
        <PlanTuningToolbar periodizationId={periodizationId} />
      </div>

      <AlertDialog open={confirmOverwrite} onOpenChange={setConfirmOverwrite}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerar toda la rejilla de zonas</AlertDialogTitle>
            <AlertDialogDescription>
              Se recalcula{" "}
              <strong>
                {desde ? `desde el ${formatShortDateEs(desde)}` : "todo el plan"}
              </strong>
              . Se conservan: semanas con entrenos tuyos, celdas editadas a mano
              (ámbar) y sesiones por zona escritas a mano. ¿Continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => run("overwrite")}>
              Sí, regenerar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented toggle (patrón compartido: TSS/ECO y, ahora, sesión/tiempo)      */
/* -------------------------------------------------------------------------- */

/**
 * Toggle de 2 (o más) opciones en pastilla, con la opción activa resaltada.
 * Extraído del toggle TSS/ECO original para que el nuevo toggle sesión/tiempo
 * de las filas de zona (§DISEÑO EXACTO punto 3) reuse el MISMO patrón visual
 * en vez de duplicar el JSX — un solo sitio si cambia el estilo del grupo.
 */
function SegmentedToggle<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded border border-border bg-muted/40 p-0.5 text-xs font-medium uppercase tracking-wider"
    >
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={cn(
            "rounded px-2 py-0.5 transition-colors pointer-coarse:min-h-11 pointer-coarse:px-3",
            value === opt
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

type LoadMetric = "ECO" | "TSS";

function LoadMetricToggle({
  value,
  onChange,
}: {
  value: LoadMetric;
  onChange: (v: LoadMetric) => void;
}) {
  return (
    <SegmentedToggle
      value={value}
      options={["ECO", "TSS"] as const}
      onChange={onChange}
      ariaLabel="Moneda de carga"
    />
  );
}

/**
 * Toggle de las filas de zona (§DISEÑO EXACTO punto 3): "sesión" es la vista
 * de siempre (conteo editable vía ZoneDistributionCell); "tiempo" es de solo
 * lectura — minutos por disciplina calculados a partir de horas planeadas ×
 * % de zona (fetch-foto-core: `minutes_by_discipline`), la MISMA fuente que
 * el ECO planeado. No hay dato que editar en "tiempo": no hay columna de BD
 * para minutos por zona (por diseño, sin migración) — cambiarlo pasa por
 * editar horas totales o % de zona, no esta celda derivada.
 */
type ZoneMetric = "sesiones" | "tiempo";

function ZoneMetricToggle({
  value,
  onChange,
}: {
  value: ZoneMetric;
  onChange: (v: ZoneMetric) => void;
}) {
  return (
    <SegmentedToggle
      value={value}
      options={["sesiones", "tiempo"] as const}
      onChange={onChange}
      ariaLabel="Vista de las filas de zona"
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Main component                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Ventana del debounce de cola del refresco tras editar una celda (ver
 * `scheduleFotoRefresh` en `PeriodizationFotoView`). 500ms colapsa una ráfaga
 * de commits (tabular por una fila, guardar varias celdas seguidas) en un
 * único `router.refresh()`, sin que una edición suelta se note lenta.
 */
const CELL_REFRESH_DEBOUNCE_MS = 500;

export interface PeriodizationFotoViewProps {
  data: PeriodizationFoto;
  /**
   * Llamado con el `microcycle_id` de la semana actualmente más visible en
   * el scroll horizontal de la tabla (Fase 4, §3.2 diseno.md:
   * IntersectionObserver en las columnas de microciclo). Opcional. Antes la
   * vista emitía además el microciclo visible por un bus de eventos para el
   * copiloto de planificación, que salió de esta pantalla el 11-oct.
   */
  onActiveMicrocycleChange?: (microcycleId: string) => void;
  /**
   * EL HORIZONTE DE MATERIALIZACIÓN con su origen. Solo llega cuando
   * `MOTOR_HORIZONTE_MATERIALIZACION` esta ENCENDIDO: con el apagado (y en
   * cualquier llamante antiguo) es `undefined`, la fila "Estado" no se monta y
   * la Foto es exactamente la de hoy.
   */
  horizonte?: Horizonte | null;
  /** `estadoDeSemana(...)` por `microcycle_id`, derivado en la pagina. */
  estadosPorMicrociclo?: Record<string, EstadoDeSemana>;
  /**
   * SESIONES QUE HAY DE VERDAD en el calendario de cada semana
   * (`workout_assignments`), por `microcycle_id`. Viene de la MISMA variable
   * que alimenta al "Calendario por día" un palmo más abajo en esta pantalla
   * (`assignmentsByMicrocycle` en la página), y por eso los dos números no
   * pueden separarse.
   *
   * POR QUÉ HACE FALTA. La foto es el PRESUPUESTO del entrenador: `sesiones
   * totales` sale de `microcycle_plan_volume.planned_sessions_count`, que él
   * escribe y que nada recalcula cuando se añade, se mueve, se borra o se
   * DUPLICA un entreno — ningún escritor del calendario toca las tablas de la
   * foto. Resultado medido: duplicar 9 sesiones sobre una semana de descarga
   * dejaba la foto diciendo «6» mientras el calendario de la MISMA pantalla
   * decía «Real 9 sesiones». Dos cifras contradictorias de la misma semana, sin
   * una marca.
   *
   * Lo que se hace con esto es ENSEÑAR el desacuerdo, no taparlo y no
   * recalcular nada: el presupuesto es suyo y no se pisa. Ver la nota al pie de
   * la tabla.
   */
  sesionesRealesPorMicrociclo?: Record<string, number>;
  /**
   * La fila «Test» (semana de test, `microcycle_tests`). Es una función EN
   * RESERVA (lib/ajustes/funciones-en-reserva.ts): oculta salvo que el
   * entrenador la vuelva a encender en Ajustes › En reserva.
   */
  mostrarTest?: boolean;
  /**
   * LA FOTO DE SOLO LECTURA: lo que el entrenador quiere de cada atleta, para
   * mirar. Cada celda es texto plano; no hay barra de relleno (Rellenar foto,
   * «desde», Regenerar, ajustes del plan) ni aviso de desfase; y las filas PLAN
   * y de zona salen de lo que hay PUESTO en el calendario
   * (`weeks[].plan_puesto`, ver `lib/periodization/foto-plan-puesto.ts`), no de
   * la rejilla del motor. Solo la «Nota de la semana» sigue editable.
   */
  soloLectura?: boolean;
}

export function PeriodizationFotoView({
  data,
  onActiveMicrocycleChange,
  horizonte,
  estadosPorMicrociclo,
  sesionesRealesPorMicrociclo,
  mostrarTest = false,
  soloLectura = false,
}: PeriodizationFotoViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  /**
   * Refresco coalescido (debounce de cola) tras guardar una celda inline
   * (Tipo, Test, PLAN km/h:mm/nº sesiones, Zona). Mismo problema que ya
   * resolvió `router.refresh()` en `FotoFillToolbar` más abajo — con
   * `cacheComponents:true`, el `revalidatePath` de foto-actions.ts solo marca
   * la caché para la PRÓXIMA visita, no empuja datos frescos al árbol
   * cliente ya montado — pero aquí hay muchas más celdas que un solo botón, y
   * cada una dispara su propio guardado por separado.
   *
   * Por qué NO se llama a `router.refresh()` a ciegas en cada guardado (P0
   * perf): la página de periodización arma su RSC payload con ~12 queries en
   * paralelo (`Promise.all` en app/(app)/periodization/[id]/page.tsx), con
   * historial de `statement_timeout` (57014) bajo carga — ver el comentario
   * sobre por qué el cambio de pestaña usa `history.replaceState` en vez de
   * `router.replace()` en periodization-detail-tabs.tsx. Un refresh INMEDIATO
   * por celda dispararía esas 12 queries una vez POR CELDA: si el coach
   * tabula por una fila de 10 semanas, son 10 ráfagas de 12 queries en
   * paralelo casi simultáneas — el mismo patrón que ya disparó el 57014 una
   * vez, y la razón por la que el fix del botón "Rellenar foto" no se
   * extendió aquí a ciegas.
   *
   * En su lugar: cada guardado (éxito o error, ver `startAction`) reinicia UN
   * temporizador compartido de `CELL_REFRESH_DEBOUNCE_MS`; solo cuando pasa
   * ese hueco sin una nueva edición se dispara un único `router.refresh()`
   * (trailing edge). El temporizador vive aquí, a nivel de vista — no por
   * celda — así que coalesce ediciones aunque toquen filas o celdas
   * distintas: 1 edición → se ve sola (sin recarga manual, ~500ms después);
   * 10 ediciones seguidas → 1 refresh, no 10.
   */
  const refreshTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleFotoRefresh = React.useCallback(() => {
    if (refreshTimerRef.current != null) {
      clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      router.refresh();
    }, CELL_REFRESH_DEBOUNCE_MS);
  }, [router]);

  // Si la vista se desmonta (el coach navega fuera) con un refresh pendiente,
  // se cancela: no tiene sentido refrescar una ruta que ya no está montada.
  React.useEffect(() => {
    return () => {
      if (refreshTimerRef.current != null) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const handleActiveMicrocycleChange = React.useCallback(
    (microcycleId: string) => {
      onActiveMicrocycleChange?.(microcycleId);
    },
    [onActiveMicrocycleChange],
  );

  const startAction = React.useCallback(
    (fn: () => Promise<void>) => {
      startTransition(() => {
        fn()
          .catch((e: unknown) => {
            console.error("[foto action]", e);
            toast.error("Error inesperado");
          })
          .finally(() => {
            // Se programa SIEMPRE, incluso si `fn()` acabó en error: en ese
            // camino la propia celda ya revierte su estado local (p.ej.
            // `PlanVolumeCell.commit` hace `setValue(initial)`), así que un
            // refresh de más solo reconfirma el mismo dato del servidor — no
            // hay nada que corromper, y sigue coalescido a 1 por ráfaga.
            scheduleFotoRefresh();
          });
      });
    },
    [scheduleFotoRefresh],
  );

  const dataIssues = data.data_issues ?? [];

  // Sin semanas no hay nada que repartir. El texto ya NO manda al «wizard Plan
  // IA — fases»: esa pantalla se demolió (D4, 2026-08-21) y el enlace mandaba a
  // ninguna parte. La barra de relleno se monta igualmente: si el plan sí tiene
  // bloques, es la acción que toca; si no los tiene, la propia acción lo dice
  // con su mensaje ("La periodización no tiene mesociclos…") en vez de dejar al
  // coach sin nada que pulsar.
  if (data.weeks.length === 0) {
    return (
      <section className="flex flex-col gap-3">
        <AthleteContextCard data={data} soloLectura={soloLectura} />
        <FotoDataIssuesBanner issues={dataIssues} />
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          <p>Sin semanas</p>
          {soloLectura ? null : <FotoFillToolbar periodizationId={data.periodization.id} />}
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <AthleteContextCard data={data} soloLectura={soloLectura} />
      <FotoDataIssuesBanner issues={dataIssues} />
      {soloLectura ? null : <FotoFillToolbar periodizationId={data.periodization.id} />}
      <FotoTable
        soloLectura={soloLectura}
        data={data}
        isPending={isPending}
        startAction={startAction}
        onActiveMicrocycleChange={handleActiveMicrocycleChange}
        horizonte={horizonte}
        estadosPorMicrociclo={estadosPorMicrociclo}
        sesionesRealesPorMicrociclo={sesionesRealesPorMicrociclo}
        mostrarTest={mostrarTest}
      />
    </section>
  );
}

/* ---------- Table ---------- */

/* Las clases de la tabla (fila, celda, vacío, inicio de bloque, zebra) viven en
   `estilo-tabla-de-semanas.ts`: las comparte la tabla del mapa de temporada. */

/**
 * Fase 4: contrato de "tres estados de celda" (P0.1/P0.2 de revision-mockup.md).
 *   1. Motor: sin marca (valor por defecto sembrado por fillFotoGridCore).
 *   2. Editado a mano: `is_manual_override=true` en microcycle_zone_targets,
 *      microcycle_plan_volume o microcycle_zone_distribution (esta última desde
 *      la migración 20260809120000). El motor NUNCA recalcula estas celdas, ni
 *      en modo "Regenerar" (overwrite). Marcadas con fondo ambar + punto —
 *      salvo las de zone_distribution, cuya marca todavía no viaja hasta este
 *      componente (fetch-foto-core no la expone): se preservan igual, pero sin
 *      distintivo propio.
 *   3. Real registrado: filas "... REAL" de la tabla (ya en gris/mono, sin
 *      cambios aquí, no forman parte de esta migración).
 */
const CELL_OVERRIDE_CLS =
  "bg-amber-100/70 text-amber-900 dark:bg-amber-900/25 dark:text-amber-200";
const CELL_OVERRIDE_DOT_CLS =
  "pointer-events-none absolute right-0.5 top-0.5 size-1.5 rounded-full bg-amber-500 dark:bg-amber-400";
/**
 * CUARTO ESTADO: la foto y el calendario NO dicen lo mismo de esa semana.
 *
 * No es un error ni una celda editada a mano — es que el calendario ha
 * adelantado a la foto y nada los reconcilia: la foto la escribe el entrenador
 * (`microcycle_plan_volume`, con su `is_manual_override`) y NINGÚN escritor del
 * calendario la toca (duplicar, mover, borrar, aceptar: todos escriben
 * `workout_assignments` y ninguno vuelve). Por eso se MARCA y no se corrige: el
 * presupuesto es suyo y quién manda lo decide él.
 *
 * Deliberadamente distinto del ámbar de "editado a mano" y del rojo de error.
 */
const CELL_DESACUERDO_CLS =
  "bg-sky-100/70 text-sky-900 dark:bg-sky-900/25 dark:text-sky-200";
function FotoTable({
  data,
  isPending,
  startAction,
  onActiveMicrocycleChange,
  horizonte,
  estadosPorMicrociclo,
  sesionesRealesPorMicrociclo,
  mostrarTest,
  soloLectura,
}: {
  /** Todo en texto plano salvo la nota de la semana; el plan sale de lo puesto. */
  soloLectura: boolean;
  data: PeriodizationFoto;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
  onActiveMicrocycleChange?: (microcycleId: string) => void;
  horizonte?: Horizonte | null;
  estadosPorMicrociclo?: Record<string, EstadoDeSemana>;
  sesionesRealesPorMicrociclo?: Record<string, number>;
  mostrarTest: boolean;
}) {
  const [loadMetric, setLoadMetric] = React.useState<LoadMetric>("ECO");
  // Toggle sesión↔tiempo de las filas de zona (§DISEÑO EXACTO punto 3).
  // Default "sesiones": la vista de siempre no cambia para quien no toca el
  // toggle.
  const [zoneMetric, setZoneMetric] = React.useState<ZoneMetric>("sesiones");
  const weeks = data.weeks;
  const disciplines = data.disciplines;
  /** Semanas donde la foto y el calendario no dicen lo mismo (ver la nota al pie). */
  const semanasEnDesacuerdo = sesionesRealesPorMicrociclo && !soloLectura
    ? weeks.filter((w) => {
        const v = w.coach_metrics.sessions_total;
        const real = sesionesRealesPorMicrociclo[w.microcycle_id];
        return v != null && real != null && real !== v;
      }).length
    : 0;

  // Bugfix (Foto vacía por timeout silencioso): qué FILAS mostrar como "no
  // disponible" (UnavailableCell) en vez del punto vacío normal. Una consulta
  // fallida afecta a TODAS las semanas por igual (es una única query
  // `.in(microcycle_id, allMicrocycleIds)` para el plan entero), así que basta
  // con un booleano por dimensión — no hace falta rastrear el fallo celda a
  // celda. `eco_planned` depende TANTO de zone_targets (el %) COMO de
  // plan_volume (las horas por disciplina, `hoursByDisc` en fetch-foto-core) —
  // si CUALQUIERA de las dos falló, la fila ECO PLANEADO no es de fiar.
  const issueQueries = new Set((data.data_issues ?? []).map((i) => i.query));
  const zoneRowsUnavailable = issueQueries.has("zone_dist") || issueQueries.has("zone_targets");
  const realLoadUnavailable = issueQueries.has("assignments");
  const ecoPlannedUnavailable = issueQueries.has("zone_targets") || issueQueries.has("plan_volume");
  const planVolumeUnavailable = issueQueries.has("plan_volume");
  // SOLO LECTURA: las filas PLAN y de zona salen de lo que hay puesto en el
  // calendario (`plan_puesto`, que lee `cargarFotoDelPlan`), no de la rejilla
  // del motor.
  const puestoNoDisponible = issueQueries.has("plan_puesto");
  // La forma prevista (o su ancla) no se pudo leer: TSB, rampa y ACWR son
  // «no disponible», no «sin dato».
  const formaNoDisponible = issueQueries.has("forma");
  const sinFormaTitle = "No se pudo leer la forma prevista (fallo de consulta).";
  const sinPuestoTitle =
    "No se pudieron leer los entrenos puestos (fallo de consulta) — no confirmado a cero.";
  // Las filas que se derivan de las horas y sesiones del plan (Horas planeadas,
  // Tirada y Rodaje largos, Sesiones totales): sin su fuente, «no disponible».
  const derivadasNoDisponibles = soloLectura ? puestoNoDisponible : planVolumeUnavailable;
  const derivadasTitle = soloLectura
    ? sinPuestoTitle
    : "No se pudo leer el volumen planeado (fallo de consulta) — no confirmado a cero.";
  type Semana = PeriodizationFoto["weeks"][number];
  const puestoDe = (w: Semana) => w.plan_puesto ?? PLAN_PUESTO_VACIO;
  const textoPuesto = (w: Semana, code: string, campo: "km" | "hhmm" | "sessions"): string => {
    const d = puestoDe(w).por_disciplina[code];
    if (!d) return "";
    if (campo === "km") return formatKm(d.planned_distance_m);
    if (campo === "hhmm") return formatHorasMinutos(d.planned_duration_s, HHMM_DE_LA_FOTO);
    return d.planned_sessions_count > 0 ? String(d.planned_sessions_count) : "";
  };
  const sesionesPuestas = (w: Semana): number | null => {
    const v = Object.values(puestoDe(w).por_disciplina).reduce((n, d) => n + d.planned_sessions_count, 0);
    return v > 0 ? v : null;
  };
  const horasPuestas = (w: Semana, code: string): number | null => {
    const sec = puestoDe(w).por_disciplina[code]?.planned_duration_s;
    return sec != null && sec > 0 ? sec / 3600 : null;
  };
  // For the foto we use the 3 endurance disciplines for KM/HHMM/sessions rows
  // and "gimnasio" separately for # sessions.
  const enduranceDisciplines = disciplines.filter((d) => d.code !== "gimnasio");
  const gymDiscipline = disciplines.find((d) => d.code === "gimnasio") ?? null;

  // Zones top→bottom in DESCENDING order so Excel matches: Z8..Z1
  const zonesDesc = [...data.zones].sort((a, b) => b.order_index - a.order_index);

  // P1.1: primera semana de cada bloque de mesociclo (== cambio de fase,
  // porque un mesociclo nunca cruza dos fases) → regla vertical más marcada
  // para que el ojo agrupe columnas por bloque en vez de leer un muro plano.
  const isBlockStart = React.useCallback(
    (idx: number) => idx === 0 || weeks[idx]?.mesocycle_id !== weeks[idx - 1]?.mesocycle_id,
    [weeks],
  );

  /**
   * Agrupa las semanas consecutivas del MISMO mesociclo en un solo tramo
   * (mismo criterio que `isBlockStart`: un mesociclo nunca cruza fases ni
   * deja huecos entre semanas, así que agrupar en orden ya alcanza — no hace
   * falta comparar fechas). Alimenta la fila "Objetivo del bloque": un
   * `colSpan` por tramo en vez de una celda por semana.
   */
  const mesocycleBlocks = React.useMemo(() => {
    const blocks: Array<{
      mesocycle_id: string;
      span: number;
      coach_block_objective: string | null;
    }> = [];
    for (const w of weeks) {
      const last = blocks[blocks.length - 1];
      if (last && last.mesocycle_id === w.mesocycle_id) {
        last.span += 1;
      } else {
        blocks.push({
          mesocycle_id: w.mesocycle_id,
          span: 1,
          coach_block_objective: w.coach_block_objective ?? null,
        });
      }
    }
    return blocks;
  }, [weeks]);

  /* ---------------- IntersectionObserver → microciclo visible ---------------- */
  // La tabla es transpuesta (semanas = columnas, no filas) y navega con scroll
  // HORIZONTAL, así que observamos los <th> de cabecera (uno por semana) con
  // `root` = el propio contenedor de scroll, no el viewport. El "más visible"
  // es el que tiene mayor intersectionRatio entre los candidatos visibles.
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const thRefs = React.useRef<Map<string, HTMLTableCellElement>>(new Map());
  const visibilityRef = React.useRef<Map<string, number>>(new Map());

  const setThRef = React.useCallback(
    (microcycleId: string) => (el: HTMLTableCellElement | null) => {
      if (el) thRefs.current.set(microcycleId, el);
      else thRefs.current.delete(microcycleId);
    },
    [],
  );

  React.useEffect(() => {
    if (!onActiveMicrocycleChange) return;
    const root = scrollRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute("data-microcycle-id");
          if (!id) continue;
          visibilityRef.current.set(id, entry.intersectionRatio);
        }
        let bestId: string | null = null;
        let bestRatio = 0;
        for (const [id, ratio] of visibilityRef.current) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = id;
          }
        }
        if (bestId && bestRatio > 0) {
          onActiveMicrocycleChange(bestId);
        }
      },
      { root, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );

    for (const el of thRefs.current.values()) observer.observe(el);
    return () => observer.disconnect();
    // Re-observa si cambia el set de semanas (nueva periodización cargada).
  }, [onActiveMicrocycleChange, weeks.length]);

  // Compute planned hours (sum of duration_s across disciplines).
  function plannedHours(idx: number): string {
    const w = weeks[idx];
    let total = 0;
    let any = false;
    if (soloLectura) {
      for (const d of Object.values(puestoDe(w).por_disciplina)) {
        if (d.planned_duration_s != null) {
          any = true;
          total += d.planned_duration_s;
        }
      }
      return any ? formatHorasMinutos(total, HHMM_DE_LA_FOTO) : "";
    }
    for (const d of disciplines) {
      const v = w.plan_volume_by_discipline[d.code];
      if (v?.planned_duration_s != null) {
        any = true;
        total += v.planned_duration_s;
      }
    }
    return any ? formatHorasMinutos(total, HHMM_DE_LA_FOTO) : "";
  }

  return (
    <div ref={scrollRef} className="overflow-x-auto rounded-md border border-border">
      <table className="w-max min-w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-background/95 backdrop-blur">
          <tr>
            <th className={cn(ROW_LABEL_CLS, "z-30")}>Semana</th>
            {weeks.map((w, idx) => (
              <th
                key={w.microcycle_id}
                ref={setThRef(w.microcycle_id)}
                data-microcycle-id={w.microcycle_id}
                className={cn(
                  CELL_CLS,
                  "min-w-[68px] text-center font-mono text-xs tabular-nums text-foreground",
                  // El conmutador «Vista semanas / Hoja completa» resalta la
                  // semana a la que llega (conmutador-de-vista.tsx).
                  "transition-colors data-[resaltada=true]:bg-primary/20",
                  isBlockStart(idx) && BLOCK_START_CLS,
                )}
              >
                {w.week_number}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {/* Objetivo del bloque (mesocycles.coach_block_objective) — UNA
              celda por mesociclo (colSpan), primera fila del cuerpo: es lo
              primero que lee el coach al entrar en la Foto, justo bajo la
              cabecera de semanas. Sin zebra (ZEBRA_ROW_CLS) y sin fondo
              nuevo — se distingue por posición, tipografía (prosa, no
              font-mono) y un borde inferior reforzado que cierra el grupo
              antes de que empiece la rejilla numérica (mismo recurso que ya
              usa la fila "TSB proyectado" más abajo para abrir su propia
              sección, `border-t-2 border-t-border`). No roba sitio a la
              rejilla: como mucho 2 líneas (line-clamp-2 en la celda). */}
          <tr className="border-b-2 border-b-border">
            <td className={ROW_LABEL_CLS}>Objetivo del bloque</td>
            {mesocycleBlocks.map((block, blockIdx) => (
              <td
                key={block.mesocycle_id}
                colSpan={block.span}
                className={cn(CELL_CLS, blockIdx !== 0 && BLOCK_START_CLS)}
              >
                {soloLectura ? (
                  <ObjetivoPlano current={block.coach_block_objective} />
                ) : (
                  <MesocycleObjectiveCell
                    periodizationId={data.periodization.id}
                    mesocycleId={block.mesocycle_id}
                    current={block.coach_block_objective}
                    isPending={isPending}
                    startAction={startAction}
                  />
                )}
              </td>
            ))}
          </tr>

          {/* ESTADO DE LA SEMANA (R2) — solo con el horizonte ENCENDIDO.
              Va aqui, justo bajo el objetivo del bloque y sobre la rejilla
              numerica: la primera pregunta ante una columna sin entrenos es
              "esto esta previsto o esto esta roto", y la respuesta tiene que
              leerse antes que los numeros que la explican. Sin horizonte la
              fila no existe y la tabla es la de hoy, fila por fila. */}
          {horizonte && estadosPorMicrociclo ? (
            <tr className={ZEBRA_ROW_CLS}>
              <td className={ROW_LABEL_CLS} title={describirHorizonte(horizonte)}>
                Estado
              </td>
              {weeks.map((w, idx) => {
                const e = estadosPorMicrociclo[w.microcycle_id];
                return (
                  <td
                    key={w.microcycle_id}
                    className={cn(
                      CELL_CLS,
                      "text-center",
                      isBlockStart(idx) && BLOCK_START_CLS,
                    )}
                  >
                    {e ? (
                      <span className="flex justify-center">
                        <EstadoSemanaBadge estado={e.estado} className="px-1.5" />
                      </span>
                    ) : (
                      <span className={EMPTY_CELL_CLS}>·</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ) : null}

          {/* Periodo */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Periodo</td>
            {weeks.map((w, idx) => {
              const lbl = w.phase_label ?? "";
              // El tinte sale del `phase_code` (canónico), NO de la etiqueta:
              // el mapa anterior estaba indexado por la etiqueta en castellano
              // y solo acertaba con PREPARATORIO y TRANSICION — para
              // `especifico`, `pico`, `descarga` y `mantenimiento`
              // `mapPhaseCodeToLabel` devuelve el código en mayúsculas, que no
              // coincidía con ninguna clave, así que esas fases salían SIN
              // color. La etiqueta se sigue usando para el texto.
              const bg = w.phase_code ? phaseTokenFromCode(w.phase_code).tint : "";
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    bg,
                    "text-center text-xs font-medium uppercase",
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {lbl || <span className={EMPTY_CELL_CLS}>·</span>}
                </td>
              );
            })}
          </tr>

          {/* Mesociclo */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Mesociclo</td>
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(
                  CELL_CLS,
                  "text-center font-mono text-xs tabular-nums",
                  isBlockStart(idx) && BLOCK_START_CLS,
                )}
              >
                {w.mesocycle_label}
              </td>
            ))}
          </tr>

          {/* Microciclo nº */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Microciclo Nº</td>
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(
                  CELL_CLS,
                  "text-center font-mono text-xs tabular-nums",
                  isBlockStart(idx) && BLOCK_START_CLS,
                )}
              >
                {w.week_number}
              </td>
            ))}
          </tr>

          {/* Microciclo tipo */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Tipo</td>
            {weeks.map((w, idx) => (
              <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                {soloLectura ? (
                  <TipoPlano currentType={w.microcycle_type} isDerived={w.microcycle_type_is_derived} />
                ) : (
                  <MicrocycleTypeCell
                    microcycleId={w.microcycle_id}
                    currentType={w.microcycle_type}
                    isDerived={w.microcycle_type_is_derived}
                    isPending={isPending}
                    startAction={startAction}
                  />
                )}
              </td>
            ))}
          </tr>

          {/* Fechas */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Fechas</td>
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(
                  CELL_CLS,
                  "text-center font-mono text-xs tabular-nums text-muted-foreground",
                  isBlockStart(idx) && BLOCK_START_CLS,
                )}
              >
                {formatShortDateEs(w.week_start)}
              </td>
            ))}
          </tr>

          {/* Competición */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Competición</td>
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(CELL_CLS, "text-center", isBlockStart(idx) && BLOCK_START_CLS)}
              >
                {w.competition ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <Trophy
                      className="size-3 text-amber-600"
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-medium">
                      {w.competition.name}
                    </span>
                    <Badge
                      variant="secondary"
                      className="h-4 px-1 text-xs"
                    >
                      {w.competition.priority}
                    </Badge>
                  </div>
                ) : (
                  <span className={cn("text-xs", EMPTY_CELL_CLS)}>·</span>
                )}
              </td>
            ))}
          </tr>

          {/* Test — función en reserva: solo si él la volvió a encender, y
              entonces se escribe aquí también en la Foto de solo lectura (como
              la nota de la semana): es su único sitio desde que la pantalla
              del plan se fue (15-oct-2026), y escribe `microcycle_tests`, no
              el tipo de semana ni el presupuesto. */}
          {mostrarTest ? (
            <tr className={ZEBRA_ROW_CLS}>
              <td className={ROW_LABEL_CLS}>Test</td>
              {weeks.map((w, idx) => (
                <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                  <TestCell
                    microcycleId={w.microcycle_id}
                    current={w.test}
                    isPending={isPending}
                    startAction={startAction}
                  />
                </td>
              ))}
            </tr>
          ) : null}

          {/* Nota de la semana (microcycles.notes) — editable, mismo patrón que Test */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Nota de la semana</td>
            {weeks.map((w, idx) => (
              <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                <NotesCell
                  microcycleId={w.microcycle_id}
                  current={w.notes}
                  isPending={isPending}
                  startAction={startAction}
                />
              </td>
            ))}
          </tr>

          {/* Per-discipline plan rows */}
          {enduranceDisciplines.map((disc) => (
            <React.Fragment key={disc.code}>
              <tr className="bg-muted/30">
                <td className={cn(ROW_LABEL_CLS, "bg-muted/30")}>
                  PLAN {DISCIPLINE_LABEL_SHORT[disc.code] ?? disc.name} (km)
                </td>
                {weeks.map((w, idx) => (
                  <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                    {soloLectura ? (
                      puestoNoDisponible ? (
                        <UnavailableCell title={sinPuestoTitle} />
                      ) : (
                        <ValorPlano text={textoPuesto(w, disc.code, "km")} />
                      )
                    ) : planVolumeUnavailable ? (
                      <UnavailableCell title="No se pudo leer el volumen planeado (fallo de consulta) — no confirmado a cero." />
                    ) : (
                      <PlanVolumeCell
                        microcycleId={w.microcycle_id}
                        disciplineCode={disc.code}
                        current={
                          w.plan_volume_by_discipline[disc.code] ?? {
                            planned_distance_m: null,
                            planned_duration_s: null,
                            planned_sessions_count: null,
                            notes: null,
                          }
                        }
                        field="km"
                        isPending={isPending}
                        startAction={startAction}
                      />
                    )}
                  </td>
                ))}
              </tr>
              <tr className="bg-muted/30">
                <td className={cn(ROW_LABEL_CLS, "bg-muted/30")}>
                  PLAN {DISCIPLINE_LABEL_SHORT[disc.code] ?? disc.name} (h:mm)
                </td>
                {weeks.map((w, idx) => (
                  <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                    {soloLectura ? (
                      puestoNoDisponible ? (
                        <UnavailableCell title={sinPuestoTitle} />
                      ) : (
                        <ValorPlano text={textoPuesto(w, disc.code, "hhmm")} />
                      )
                    ) : planVolumeUnavailable ? (
                      <UnavailableCell title="No se pudo leer el volumen planeado (fallo de consulta) — no confirmado a cero." />
                    ) : (
                      <PlanVolumeCell
                        microcycleId={w.microcycle_id}
                        disciplineCode={disc.code}
                        current={
                          w.plan_volume_by_discipline[disc.code] ?? {
                            planned_distance_m: null,
                            planned_duration_s: null,
                            planned_sessions_count: null,
                            notes: null,
                          }
                        }
                        field="hhmm"
                        isPending={isPending}
                        startAction={startAction}
                        computedFallback={w.plan_volume_computed_by_discipline?.[disc.code]?.duration_s ?? null}
                      />
                    )}
                  </td>
                ))}
              </tr>
              <tr className="bg-muted/30">
                <td className={cn(ROW_LABEL_CLS, "bg-muted/30")}>
                  Nº ses {DISCIPLINE_LABEL_SHORT[disc.code] ?? disc.name}
                </td>
                {weeks.map((w, idx) => (
                  <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                    {soloLectura ? (
                      puestoNoDisponible ? (
                        <UnavailableCell title={sinPuestoTitle} />
                      ) : (
                        <ValorPlano text={textoPuesto(w, disc.code, "sessions")} />
                      )
                    ) : planVolumeUnavailable || zoneRowsUnavailable ? (
                      <UnavailableCell title="No se pudo leer el nº de sesiones planeadas (fallo de consulta) — no confirmado a cero." />
                    ) : (
                      <PlanVolumeCell
                        microcycleId={w.microcycle_id}
                        disciplineCode={disc.code}
                        current={
                          w.plan_volume_by_discipline[disc.code] ?? {
                            planned_distance_m: null,
                            planned_duration_s: null,
                            planned_sessions_count: null,
                            notes: null,
                          }
                        }
                        field="sessions"
                        isPending={isPending}
                        startAction={startAction}
                        computedFallback={w.plan_volume_computed_by_discipline?.[disc.code]?.sessions_count ?? null}
                      />
                    )}
                  </td>
                ))}
              </tr>
            </React.Fragment>
          ))}

          {/* Gym */}
          {gymDiscipline ? (
            <>
              <tr className="bg-stone-50 dark:bg-stone-900/30">
                <td
                  className={cn(
                    ROW_LABEL_CLS,
                    "bg-stone-50 dark:bg-stone-900/30",
                  )}
                >
                  GYM Nº ses
                </td>
                {weeks.map((w, idx) => (
                  <td key={w.microcycle_id} className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}>
                    {soloLectura ? (
                      puestoNoDisponible ? (
                        <UnavailableCell title={sinPuestoTitle} />
                      ) : (
                        <ValorPlano text={textoPuesto(w, gymDiscipline.code, "sessions")} />
                      )
                    ) : planVolumeUnavailable ? (
                      <UnavailableCell title="No se pudo leer el nº de sesiones planeadas (fallo de consulta) — no confirmado a cero." />
                    ) : (
                      <PlanVolumeCell
                        microcycleId={w.microcycle_id}
                        disciplineCode={gymDiscipline.code}
                        current={
                          w.plan_volume_by_discipline[gymDiscipline.code] ?? {
                            planned_distance_m: null,
                            planned_duration_s: null,
                            planned_sessions_count: null,
                            notes: null,
                          }
                        }
                        field="sessions"
                        isPending={isPending}
                        startAction={startAction}
                      />
                    )}
                  </td>
                ))}
              </tr>
            </>
          ) : null}

          {/* Horas planeadas (computed) */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Horas planeadas</td>
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(
                  CELL_CLS,
                  "text-center font-mono text-xs tabular-nums",
                  isBlockStart(idx) && BLOCK_START_CLS,
                )}
              >
                {derivadasNoDisponibles ? (
                  <UnavailableCell title={derivadasTitle} />
                ) : (
                  plannedHours(idx) || <span className={EMPTY_CELL_CLS}>·</span>
                )}
              </td>
            ))}
          </tr>

          {/* Selector de moneda de carga */}
          <tr>
            <td
              className={cn(
                ROW_LABEL_CLS,
                "py-1",
              )}
            >
              <LoadMetricToggle value={loadMetric} onChange={setLoadMetric} />
            </td>
            {/* fila vacía — solo sirve como separador visual */}
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(CELL_CLS, "bg-muted/20", isBlockStart(idx) && BLOCK_START_CLS)}
              />
            ))}
          </tr>

          {/* Carga planeada */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>
              {loadMetric} PLANEADO
            </td>
            {weeks.map((w, idx) => {
              const val =
                loadMetric === "ECO"
                  ? w.eco_planned != null
                    ? Math.round(w.eco_planned)
                    : null
                  : w.target_tss != null
                    ? Math.round(w.target_tss)
                    : null;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {val != null ? (
                    w.planned_load_is_estimate ? (
                      <span title="Estimación del modelo (horas × zona). Aún no hay entrenos asociados a esta semana.">
                        <span className="text-muted-foreground">≈</span> {val}
                      </span>
                    ) : (
                      <span className="font-medium text-foreground">{val}</span>
                    )
                  ) : loadMetric === "ECO" && ecoPlannedUnavailable ? (
                    <UnavailableCell title="No se pudo leer el % de zona o las horas planeadas (fallo de consulta) — el ECO planeado no está confirmado a cero." />
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Carga real */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={cn(ROW_LABEL_CLS, "text-muted-foreground")}>
              {loadMetric} REAL
            </td>
            {weeks.map((w, idx) => {
              const val =
                loadMetric === "ECO"
                  ? w.eco_real != null
                    ? Math.round(w.eco_real)
                    : null
                  : w.tss_real != null
                    ? Math.round(w.tss_real)
                    : null;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums text-muted-foreground",
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {val != null ? (
                    val
                  ) : realLoadUnavailable ? (
                    <UnavailableCell title="No se pudo leer la carga real (entrenos completados, fallo de consulta) — no confirmado a cero." />
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* ------------------------------------------------------------ */}
          {/* Fase 7 (cierre): filas nuevas del coach (P1.2 revision-mockup.md) */}
          {/* Heurísticas documentadas en lib/periodization/coach-metrics.ts   */}
          {/* ------------------------------------------------------------ */}

          {/* TSB / forma proyectada */}
          <tr className={cn("border-t-2 border-t-border", ZEBRA_ROW_CLS)}>
            <td
              className={ROW_LABEL_CLS}
              title="Proyectado desde su forma de hoy y la carga que has planeado. No es el PMC real."
            >
              TSB proyectado
            </td>
            {weeks.map((w, idx) => {
              const m = w.coach_metrics;
              const cls = m.tsb_status ? TSB_STATUS_CLS[m.tsb_status] : EMPTY_CELL_CLS;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    cls,
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                  title={
                    m.ctl_projected != null
                      ? `CTL ${m.ctl_projected} · ${m.tsb_status ?? "sin dato"}${m.fuente_carga ? ` · ${m.fuente_carga}` : ""}`
                      : undefined
                  }
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : (
                    <>
                      {esEstimada(m.fuente_carga) ? "≈" : ""}
                      {m.tsb_projected != null ? (m.tsb_projected > 0 ? `+${m.tsb_projected}` : m.tsb_projected) : "·"}
                    </>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Tirada larga (carrera) */}
          <tr className={ZEBRA_ROW_CLS}>
            <td
              className={ROW_LABEL_CLS}
              title="Estimado: un 30% de las horas de carrera de esa semana."
            >
              Tirada larga (h)
            </td>
            {weeks.map((w, idx) => {
              const v = soloLectura ? estimateLongSessionHours(horasPuestas(w, "carrera")) : w.coach_metrics.long_run_hours;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {derivadasNoDisponibles ? (
                    <UnavailableCell title={derivadasTitle} />
                  ) : v != null ? (
                    <span className="font-medium text-foreground">{formatNumber(v, 1)}</span>
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Rodaje largo (ciclismo) */}
          <tr className={ZEBRA_ROW_CLS}>
            <td
              className={ROW_LABEL_CLS}
              title="Estimado: un 30% de las horas de bici de esa semana."
            >
              Rodaje largo (h)
            </td>
            {weeks.map((w, idx) => {
              const v = soloLectura ? estimateLongSessionHours(horasPuestas(w, "ciclismo")) : w.coach_metrics.long_ride_hours;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {derivadasNoDisponibles ? (
                    <UnavailableCell title={derivadasTitle} />
                  ) : v != null ? (
                    <span className="font-medium text-foreground">{formatNumber(v, 1)}</span>
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Ramp (delta CTL) */}
          <tr className={ZEBRA_ROW_CLS}>
            <td
              className={ROW_LABEL_CLS}
              title="Cuánto sube la forma respecto a la semana anterior. En ámbar si sube demasiado rápido."
            >
              Ramp (ΔCTL)
            </td>
            {weeks.map((w, idx) => {
              const m = w.coach_metrics;
              const exceeds = m.ramp_exceeds_cap;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums font-medium text-foreground",
                    isBlockStart(idx) && BLOCK_START_CLS,
                    exceeds && "bg-amber-100/70 text-amber-900 dark:bg-amber-900/25 dark:text-amber-200 font-semibold",
                  )}
                  title={
                    m.ramp_delta_ctl != null
                      ? `cap ${m.ramp_cap_ctl}/sem${exceeds ? " · supera el cap" : ""}`
                      : undefined
                  }
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : m.ramp_delta_ctl != null ? (
                    <>
                      {m.ramp_delta_ctl > 0 ? `+${m.ramp_delta_ctl}` : m.ramp_delta_ctl}
                      {exceeds ? " ⚠" : ""}
                    </>
                  ) : (
                    <span className={cn("font-normal", EMPTY_CELL_CLS)}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* ACWR: SEPARADO de Cumplimiento (P0.4), esto es agudo/crónico sobre
              la carga PLANEADA, no real/plan (eso vive en la pestaña Cumplimiento). */}
          <tr className={ZEBRA_ROW_CLS}>
            <td
              className={ROW_LABEL_CLS}
              title="La carga de esta semana frente a la media de las 4 anteriores. Sano entre 0,8 y 1,3."
            >
              ACWR
            </td>
            {weeks.map((w, idx) => {
              const m = w.coach_metrics;
              const cls = m.acwr_status ? ACWR_STATUS_CLS[m.acwr_status] : "bg-muted text-muted-foreground";
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : (
                    <span
                      className={cn(
                        "flex h-6 pointer-coarse:h-11 w-full items-center justify-center rounded font-mono text-xs tabular-nums",
                        cls,
                      )}
                    >
                      {m.acwr != null ? formatNumber(m.acwr, 2) : "·"}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Sesiones totales — PRESUPUESTADAS, y lo que hay de verdad cuando
              no coinciden. La foto no se recalcula sola: ningún escritor del
              calendario (duplicar, mover, borrar, aceptar) toca
              `microcycle_plan_volume`. Antes esto se pintaba como un dato
              cerrado y la MISMA pantalla decía otra cosa un palmo más abajo. */}
          <tr className={ZEBRA_ROW_CLS}>
            <td
              className={ROW_LABEL_CLS}
              title={
                soloLectura
                  ? undefined
                  : "Las que presupuestaste en la foto. Si el calendario de esa semana tiene otro número, se enseña al lado."
              }
            >
              Sesiones totales
            </td>
            {weeks.map((w, idx) => {
              const v = soloLectura ? sesionesPuestas(w) : w.coach_metrics.sessions_total;
              const real = soloLectura ? undefined : sesionesRealesPorMicrociclo?.[w.microcycle_id];
              const desacuerdo = v != null && real != null && real !== v;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    isBlockStart(idx) && BLOCK_START_CLS,
                    desacuerdo && CELL_DESACUERDO_CLS,
                  )}
                  title={
                    desacuerdo
                      ? `Presupuestaste ${v} sesión${v === 1 ? "" : "es"} y el calendario de esa semana tiene ${real}. La foto es tu presupuesto y no se recalcula al duplicar, mover o borrar entrenos: decide tú cuál de los dos números cambias.`
                      : undefined
                  }
                >
                  {derivadasNoDisponibles ? (
                    <UnavailableCell title={derivadasTitle} />
                  ) : v != null ? (
                    desacuerdo ? (
                      <span className="font-medium">
                        {v}
                        <span aria-hidden> · </span>
                        <span className="font-semibold">{real}</span>
                        <span className="sr-only">
                          {` presupuestadas, ${real} en el calendario`}
                        </span>
                      </span>
                    ) : (
                      <span className="font-medium text-foreground">{v}</span>
                    )
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Selector sesión↔tiempo de las filas de zona: la doctrina
              (Cejuela/ECO) reparte por TIEMPO, no por nº de sesión — "tiempo"
              usa la MISMA fuente que el ECO planeado (hoursByDisc × % zona) y
              puede revelar zonas que "sesiones" esconde por redondeo (p.ej.
              una Z5 al 3% del tiempo que redondea a 0 sesiones). Eso es el
              objetivo de la vista, no un bug: no se fuerza a cuadrar. */}
          <tr>
            <td className={cn(ROW_LABEL_CLS, "py-1")}>
              <ZoneMetricToggle value={zoneMetric} onChange={setZoneMetric} />
            </td>
            {/* fila vacía — solo sirve como separador visual, mismo patrón que el selector ECO/TSS */}
            {weeks.map((w, idx) => (
              <td
                key={w.microcycle_id}
                className={cn(CELL_CLS, "bg-muted/20", isBlockStart(idx) && BLOCK_START_CLS)}
              />
            ))}
          </tr>

          {/* Zones — Z8 .. Z1 (desc). Mismo idioma de color que el catálogo
              (P1.4): ZoneBadge ancla el color en la etiqueta sticky y el
              tinte --zone-* marca la fila, en vez del ámbar genérico que
              igualaba todas las zonas. */}
          {zonesDesc.map((z) => {
            const zoneCode = isZoneCode(z.code) ? z.code : null;
            return (
              <tr
                key={z.code}
                className={
                  zoneCode
                    ? ZONE_ROW_TINT[zoneCode]
                    : "bg-amber-50/30 dark:bg-amber-900/10"
                }
              >
                <td className={ROW_LABEL_CLS}>
                  {zoneCode ? (
                    <ZoneBadge code={zoneCode} size="sm" />
                  ) : (
                    z.code
                  )}
                </td>
                {weeks.map((w, idx) => {
                  const zd = w.zone_distribution.find(
                    (x) => x.zone_code === z.code,
                  );
                  const zt = w.zone_targets.find(
                    (x) => x.zone_code === z.code,
                  );
                  return (
                    <td
                      key={w.microcycle_id}
                      className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}
                    >
                      {soloLectura ? (
                        puestoNoDisponible ? (
                          <UnavailableCell title={sinPuestoTitle} />
                        ) : (
                          <ValorPlano
                            text={buildZoneCellString(
                              zoneMetric === "sesiones"
                                ? (puestoDe(w).por_zona[z.code]?.sessions_by_discipline ?? {})
                                : (puestoDe(w).por_zona[z.code]?.minutes_by_discipline ?? {}),
                              disciplines,
                            )}
                          />
                        )
                      ) : zoneRowsUnavailable ? (
                        <UnavailableCell title="No se pudo leer la distribución por zona (fallo de consulta) — no confirmado a cero/sin planear." />
                      ) : zoneMetric === "sesiones" ? (
                        <ZoneDistributionCell
                          microcycleId={w.microcycle_id}
                          zoneCode={z.code}
                          sessionsByDiscipline={zd?.sessions_by_discipline ?? {}}
                          disciplines={disciplines}
                          isPending={isPending}
                          startAction={startAction}
                          isOverride={zt?.is_manual_override === true}
                        />
                      ) : (
                        <ZoneMinutesCell
                          minutesByDiscipline={zd?.minutes_by_discipline ?? {}}
                          disciplines={disciplines}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {semanasEnDesacuerdo > 0 ? (
        /**
         * LA NOTA QUE CIERRA LA CONTRADICCIÓN. Sin ella, la foto decía «6» y el
         * «Calendario por día» de la MISMA pantalla decía «Real 9 sesiones»,
         * las dos como hechos y sin una marca. No se recalcula nada a
         * propósito: la foto es el presupuesto que escribió el entrenador
         * (`is_manual_override`), y el tipo de semana lo fijó él — recalcularlo
         * porque el calendario cambió sería pisarle el plan para cuadrar una
         * cuenta. Lo que sí se puede hacer sin inventar nada es DECIRLO.
         *
         * Y no se levanta el banner de desfase que ya existe: ese compara
         * `max(zone_distribution.updated_at)` contra `max(created_at)` de las
         * filas del MOTOR (`calendar-drift.ts`), o sea "la foto se movió y el
         * calendario no" — justo al revés que esto. Además las filas duplicadas
         * nacen con `is_manual_override: true` y quedan fuera de ese conjunto,
         * y su botón de arreglo (`resyncCalendarWithFoto`) RE-DERIVA el
         * calendario DESDE la foto: ofrecerlo aquí sería ofrecerle un botón que
         * borra la semana que acaba de duplicar.
         */
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          {semanasEnDesacuerdo} semana{semanasEnDesacuerdo === 1 ? "" : "s"} con sesiones
          presupuestadas ≠ reales (la foto no se recalcula)
        </p>
      ) : null}
    </div>
  );
}
