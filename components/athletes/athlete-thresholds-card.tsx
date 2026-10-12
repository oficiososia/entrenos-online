"use client";

import * as React from "react";
import { Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { upsertAthleteThreshold } from "@/app/(app)/athletes/actions";
import { upsertAthleteHeartRates } from "@/app/(app)/athletes/[id]/physiology-actions";
import { formatRelative } from "@/components/athletes/field-origin-badge";
import {
  computeMissingPhysiology,
  deriveCyclingWatts,
  deriveCyclingWkg,
  mensajeUmbralGuardado,
  type TssRecalculo,
} from "@/lib/athletes/threshold-sync";
import { formatNumber } from "@/lib/format";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface ThresholdDisciplineInput {
  disciplineId: number;
  code: DisciplineCode;
  /** Umbral actual en segundos (natación seg/100m, carrera seg/km) o null. */
  thresholdPaceSeconds: number | null;
  /** Umbral actual en W/kg (ciclismo) o null. */
  thresholdCyclingDecimal: number | null;
  /** `athlete_thresholds.updated_at` del umbral efectivo, o null si viene del nivel / no existe. */
  updatedAt: string | null;
}

/**
 * Fila de `athlete_physiology` del atleta (o todo null si no existe).
 * Alimenta el TSS/PMC — el panel unificado la muestra y la mantiene en
 * sincronía con `athlete_thresholds` vía `upsertAthleteThreshold`.
 */
export interface PhysiologySnapshot {
  ftp_watts: number | null;
  threshold_hr: number | null;
  max_hr: number | null;
  threshold_pace_s_per_km: number | null;
  css_swim_s_per_100m: number | null;
  updated_at: string | null;
  /**
   * `true` = no se pudieron LEER los umbrales. Los seis campos salen a `null`
   * igual que en un atleta recién creado, y sin esta marca la tarjeta decía
   * «Sin estos valores no podemos calcular el TSS» — una frase que da por
   * hecho que el entrenador no los ha metido. Opcional para no romper a quien
   * construya el snapshot sin ella; ausente = no hubo fallo.
   */
  readError?: boolean;
}

interface AthleteThresholdsCardProps {
  athleteId: string;
  disciplines: ThresholdDisciplineInput[];
  physiology: PhysiologySnapshot;
  /** `athletes.body_weight_kg` — para convertir W/kg ⇄ W en ciclismo. */
  bodyWeightKg: number | null;
}

const PACE_UNIT_LABEL: Record<DisciplineCode, string> = {
  natacion: "min:seg / 100m",
  carrera: "min:seg / km",
  ciclismo: "W/kg",
};

/** Días sin remedir el umbral a partir de los cuales avisamos que está antiguo (8 semanas). */
const STALE_THRESHOLD_DAYS = 56;

/* -------------------------------------------------------------------------- */
/* mm:ss helpers                                                               */
/* -------------------------------------------------------------------------- */

/** segundos → "m:ss" (vacío si null). Ej 90 → "1:30". */
function secondsToMmss(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "";
  const mm = Math.floor(seconds / 60);
  const ss = Math.round(seconds % 60);
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

/**
 * "m:ss" | "mm:ss" → segundos. Devuelve null si está vacío, "invalid" si no
 * parsea. Acepta también "ss" suelto (sin minutos) por comodidad.
 */
function mmssToSeconds(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parts = trimmed.split(":");
  if (parts.length === 1) {
    const onlySec = Number(parts[0]);
    if (!Number.isFinite(onlySec) || onlySec < 0) return "invalid";
    return Math.round(onlySec);
  }
  if (parts.length !== 2) return "invalid";
  const mm = Number(parts[0]);
  const ss = Number(parts[1]);
  if (
    !Number.isFinite(mm) ||
    !Number.isFinite(ss) ||
    mm < 0 ||
    ss < 0 ||
    ss >= 60
  ) {
    return "invalid";
  }
  return Math.round(mm * 60 + ss);
}

/** "250" → 250. Vacío → null. No-entero/negativo → "invalid". */
function parsePositiveIntInput(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return "invalid";
  return n;
}

function isStaleIso(iso: string | null): boolean {
  return (
    iso != null &&
    (Date.now() - new Date(iso).getTime()) / 86_400_000 > STALE_THRESHOLD_DAYS
  );
}

/**
 * El aviso tras guardar un umbral cuenta lo que de verdad pasó con el TSS
 * (`mensajeUmbralGuardado`). Antes decía «Zonas y TSS al día» siempre, y el
 * TSS no se recalculaba hasta pulsar «Recalcular TSS».
 */
export function avisarUmbralGuardado(tss: TssRecalculo | undefined): void {
  if (!tss) {
    toast.success("Umbral guardado. Zonas al día.");
    return;
  }
  const { tono, texto } = mensajeUmbralGuardado(tss);
  if (tono === "ok") toast.success(texto);
  else toast.warning(texto);
}

/* -------------------------------------------------------------------------- */
/* Panel unificado                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Panel ÚNICO de umbrales del atleta (Hallazgo #8 Review 2.0 — antes había
 * dos paneles desincronizados del mismo concepto). Por disciplina: natación
 * CSS, ciclismo FTP en W/kg + W, carrera ritmo umbral; más un bloque general
 * de FC. Una sola escritura alimenta a los dos consumidores: zonas Z1-Z8
 * (`athlete_thresholds`) y TSS/PMC (`athlete_physiology`).
 */
export function AthleteThresholdsCard({
  athleteId,
  disciplines,
  physiology,
  bodyWeightKg,
}: AthleteThresholdsCardProps) {
  const missing = computeMissingPhysiology({
    ftpWatts: physiology.ftp_watts,
    thresholdHr: physiology.threshold_hr,
    thresholdPaceSPerKm: physiology.threshold_pace_s_per_km,
    cssSwimSPer100m: physiology.css_swim_s_per_100m,
  });

  return (
    <div className="flex flex-col divide-y divide-border">
      {disciplines.map((d) =>
        d.code === "ciclismo" ? (
          <CyclingRow
            key={d.disciplineId}
            athleteId={athleteId}
            discipline={d}
            ftpWatts={physiology.ftp_watts}
            bodyWeightKg={bodyWeightKg}
          />
        ) : (
          <PaceRow key={d.disciplineId} athleteId={athleteId} discipline={d} />
        ),
      )}

      <HeartRateRow athleteId={athleteId} physiology={physiology} />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
        {physiology.readError ? (
          /* NO se puede afirmar que falten: no se han podido leer. Decir
             «mete estos valores» sobre umbrales que quizá ya están medidos es
             mandarle a rehacer trabajo hecho. */
          <p
            data-testid="physiology-read-error"
            className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-red-700 dark:text-red-300"
          >
            <TriangleAlert
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              No se han podido leer los umbrales de este atleta.{" "}
              <strong>No significa que falten</strong> — si los ves en blanco,
              no los vuelvas a meter hasta recargar.
            </span>
          </p>
        ) : missing.length > 0 ? (
          <p
            data-testid="missing-physiology-warning"
            className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400"
          >
            <TriangleAlert
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              Sin estos valores no podemos calcular el TSS automático ni la
              curva PMC: {missing.map((m) => m.label).join(", ")}.
            </span>
          </p>
        ) : (
          <span className="text-xs text-muted-foreground">
            Umbrales completos: TSS automático y curva PMC operativos.
          </span>
        )}
        <RecomputeTssButton athleteId={athleteId} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Frescura compartida (F7)                                                    */
/* -------------------------------------------------------------------------- */

function FreshnessLabel({ iso }: { iso: string | null }) {
  if (!iso) return null;
  const stale = isStaleIso(iso);
  return (
    <span
      className={
        stale
          ? "text-[10px] text-amber-600 dark:text-amber-400"
          : "text-[10px] text-muted-foreground"
      }
    >
      Actualizado {formatRelative(iso)}
      {stale ? " · revisa si sigue vigente" : ""}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Natación / carrera — un solo ritmo                                          */
/* -------------------------------------------------------------------------- */

function PaceRow({
  athleteId,
  discipline,
}: {
  athleteId: string;
  discipline: ThresholdDisciplineInput;
}) {
  const router = useRouter();
  const initialValue = secondsToMmss(discipline.thresholdPaceSeconds);

  const [value, setValue] = React.useState(initialValue);
  const [saving, setSaving] = React.useState(false);

  // Sincroniza con props si el server revalida con un nuevo valor.
  const [lastInitial, setLastInitial] = React.useState(initialValue);
  if (lastInitial !== initialValue) {
    setLastInitial(initialValue);
    setValue(initialValue);
  }

  const dirty = value.trim() !== initialValue.trim();

  async function handleSave() {
    if (saving) return;

    const parsed = mmssToSeconds(value);
    if (parsed === "invalid") {
      toast.error('Ritmo no válido. Usa el formato "m:ss", p.ej. 4:00.');
      return;
    }
    if (parsed == null) {
      toast.error("Introduce un ritmo umbral.");
      return;
    }
    if (parsed <= 0) {
      toast.error("El ritmo debe ser mayor que cero.");
      return;
    }

    setSaving(true);
    try {
      const res = await upsertAthleteThreshold({
        athleteId,
        disciplineId: discipline.disciplineId,
        thresholdPaceSeconds: parsed,
        thresholdCyclingDecimal: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.data?.tss);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const inputId = `threshold-${discipline.code}`;

  return (
    <div className="flex flex-wrap items-end gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex w-28 shrink-0 items-center">
        <DisciplineBadge code={discipline.code} size="sm" />
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor={inputId} className="text-[11px] text-muted-foreground">
          {discipline.code === "natacion"
            ? "CSS / ritmo umbral"
            : "Ritmo umbral"}{" "}
          · {PACE_UNIT_LABEL[discipline.code]}
        </Label>
        <Input
          id={inputId}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="numeric"
          placeholder={discipline.code === "natacion" ? "1:30" : "4:00"}
          className="h-9 max-w-[140px] font-mono tabular-nums"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleSave();
            }
          }}
        />
        <FreshnessLabel iso={discipline.updatedAt} />
      </div>

      <Button
        type="button"
        size="sm"
        variant={dirty ? "default" : "outline"}
        onClick={() => void handleSave()}
        disabled={saving || !dirty}
        className="shrink-0"
      >
        {saving ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : null}
        Guardar
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Ciclismo — FTP en W/kg (ancla de zonas) + W absolutos (TSS)                 */
/* -------------------------------------------------------------------------- */

function CyclingRow({
  athleteId,
  discipline,
  ftpWatts,
  bodyWeightKg,
}: {
  athleteId: string;
  discipline: ThresholdDisciplineInput;
  ftpWatts: number | null;
  bodyWeightKg: number | null;
}) {
  const router = useRouter();
  const initialWkg =
    discipline.thresholdCyclingDecimal != null
      ? String(discipline.thresholdCyclingDecimal)
      : "";
  const initialWatts = ftpWatts != null ? String(ftpWatts) : "";

  const [wkg, setWkg] = React.useState(initialWkg);
  const [watts, setWatts] = React.useState(initialWatts);
  const [saving, setSaving] = React.useState(false);

  // Sincroniza con props si el server revalida con nuevos valores.
  const [lastInitial, setLastInitial] = React.useState(
    `${initialWkg}|${initialWatts}`,
  );
  if (lastInitial !== `${initialWkg}|${initialWatts}`) {
    setLastInitial(`${initialWkg}|${initialWatts}`);
    setWkg(initialWkg);
    setWatts(initialWatts);
  }

  const dirty =
    wkg.trim() !== initialWkg.trim() || watts.trim() !== initialWatts.trim();

  // Derivación live para el placeholder de vatios cuando el campo está vacío.
  const liveWkg = Number(wkg.trim().replace(",", "."));
  const derivedWatts =
    watts.trim() === ""
      ? deriveCyclingWatts(
          Number.isFinite(liveWkg) ? liveWkg : null,
          bodyWeightKg,
        )
      : null;

  async function handleSave() {
    if (saving) return;

    let wkgNum: number | null = null;
    const wkgTrimmed = wkg.trim();
    if (wkgTrimmed !== "") {
      const n = Number(wkgTrimmed.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) {
        // Con COMA: el parser de arriba ya hace .replace(",", "."), así que
        // la coma es lo que el entrenador puede teclear — el punto inglés en
        // este aviso le enseñaba la convención equivocada.
        toast.error("FTP en W/kg no válido. Usa un decimal, p.ej. 4,0.");
        return;
      }
      wkgNum = n;
    }

    let wattsNum: number | null = null;
    const wattsTrimmed = watts.trim();
    if (wattsTrimmed !== "") {
      const parsed = parsePositiveIntInput(wattsTrimmed);
      if (parsed === "invalid" || parsed == null) {
        toast.error("FTP en vatios no válido. Usa un entero, p.ej. 250.");
        return;
      }
      wattsNum = parsed;
    }

    // El ancla de zonas es W/kg: si no lo escribió, lo derivamos de W ÷ peso.
    if (wkgNum == null) {
      const derived = deriveCyclingWkg(wattsNum, bodyWeightKg);
      if (derived == null) {
        toast.error(
          bodyWeightKg != null
            ? "Introduce el FTP en W/kg (o en vatios)."
            : "Introduce el FTP en W/kg. Sin peso del atleta no podemos derivarlo de los vatios.",
        );
        return;
      }
      wkgNum = derived;
    }

    setSaving(true);
    try {
      const res = await upsertAthleteThreshold({
        athleteId,
        disciplineId: discipline.disciplineId,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: wkgNum,
        // Si el coach no escribió vatios, el server los deriva de W/kg × peso.
        cyclingWatts: wattsNum,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.data?.tss);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-3 py-3 first:pt-0 last:pb-0">
      <div className="flex w-28 shrink-0 items-center">
        <DisciplineBadge code={discipline.code} size="sm" />
      </div>

      <div className="flex flex-1 flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="threshold-ciclismo-wkg"
            className="text-[11px] text-muted-foreground"
          >
            FTP · W/kg (zonas)
          </Label>
          <Input
            id="threshold-ciclismo-wkg"
            value={wkg}
            onChange={(e) => setWkg(e.target.value)}
            inputMode="decimal"
            placeholder="4.0"
            className="h-9 w-[110px] font-mono tabular-nums"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
          <FreshnessLabel iso={discipline.updatedAt} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="threshold-ciclismo-watts"
            className="text-[11px] text-muted-foreground"
          >
            FTP · W (TSS)
          </Label>
          <Input
            id="threshold-ciclismo-watts"
            value={watts}
            onChange={(e) => setWatts(e.target.value)}
            inputMode="numeric"
            placeholder={derivedWatts != null ? String(derivedWatts) : "250"}
            className="h-9 w-[110px] font-mono tabular-nums"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
          <span className="text-[10px] text-muted-foreground">
            {bodyWeightKg != null
              ? derivedWatts != null
                ? `≈ ${derivedWatts} W con ${formatNumber(bodyWeightKg, "auto")} kg (si lo dejas vacío)`
                : `Convertimos W/kg ⇄ W con ${formatNumber(bodyWeightKg, "auto")} kg`
              : "Sin peso del atleta: rellena los vatios a mano para el TSS"}
          </span>
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        variant={dirty ? "default" : "outline"}
        onClick={() => void handleSave()}
        disabled={saving || !dirty}
        className="shrink-0"
      >
        {saving ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : null}
        Guardar
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* FC — bloque general (no-disciplina)                                         */
/* -------------------------------------------------------------------------- */

function HeartRateRow({
  athleteId,
  physiology,
}: {
  athleteId: string;
  physiology: PhysiologySnapshot;
}) {
  const router = useRouter();
  const initialThreshold =
    physiology.threshold_hr != null ? String(physiology.threshold_hr) : "";
  const initialMax = physiology.max_hr != null ? String(physiology.max_hr) : "";

  const [thresholdHr, setThresholdHr] = React.useState(initialThreshold);
  const [maxHr, setMaxHr] = React.useState(initialMax);
  const [saving, setSaving] = React.useState(false);

  const [lastInitial, setLastInitial] = React.useState(
    `${initialThreshold}|${initialMax}`,
  );
  if (lastInitial !== `${initialThreshold}|${initialMax}`) {
    setLastInitial(`${initialThreshold}|${initialMax}`);
    setThresholdHr(initialThreshold);
    setMaxHr(initialMax);
  }

  const dirty =
    thresholdHr.trim() !== initialThreshold.trim() ||
    maxHr.trim() !== initialMax.trim();

  async function handleSave() {
    if (saving) return;

    const parsedThreshold = parsePositiveIntInput(thresholdHr);
    if (parsedThreshold === "invalid") {
      toast.error("FC umbral no válida. Usa un entero, p.ej. 168.");
      return;
    }
    const parsedMax = parsePositiveIntInput(maxHr);
    if (parsedMax === "invalid") {
      toast.error("FC máxima no válida. Usa un entero, p.ej. 188.");
      return;
    }

    setSaving(true);
    try {
      const res = await upsertAthleteHeartRates({
        athleteId,
        thresholdHr: parsedThreshold,
        maxHr: parsedMax,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("FC guardada.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-3 py-3 last:pb-0">
      <div className="flex w-28 shrink-0 items-center">
        <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          FC · general
        </span>
      </div>

      <div className="flex flex-1 flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="physiology-threshold-hr"
            className="text-[11px] text-muted-foreground"
          >
            FC umbral (lpm)
          </Label>
          <Input
            id="physiology-threshold-hr"
            value={thresholdHr}
            onChange={(e) => setThresholdHr(e.target.value)}
            inputMode="numeric"
            placeholder="168"
            className="h-9 w-[110px] font-mono tabular-nums"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
          <FreshnessLabel iso={physiology.updated_at} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="physiology-max-hr"
            className="text-[11px] text-muted-foreground"
          >
            FC máxima (lpm)
          </Label>
          <Input
            id="physiology-max-hr"
            value={maxHr}
            onChange={(e) => setMaxHr(e.target.value)}
            inputMode="numeric"
            placeholder="188"
            className="h-9 w-[110px] font-mono tabular-nums"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSave();
              }
            }}
          />
          <span className="text-[10px] text-muted-foreground">
            LT2 sostenible ~1h · pico observado en test máximo
          </span>
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        variant={dirty ? "default" : "outline"}
        onClick={() => void handleSave()}
        disabled={saving || !dirty}
        className="shrink-0"
      >
        {saving ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : null}
        Guardar
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Recalcular TSS                                                              */
/* -------------------------------------------------------------------------- */

function RecomputeTssButton({ athleteId }: { athleteId: string }) {
  const router = useRouter();
  const [recomputing, setRecomputing] = React.useState(false);

  async function handleRecompute() {
    if (recomputing) return;
    setRecomputing(true);
    try {
      const r = await fetch(`/api/coach/recompute-tss/${athleteId}`, {
        method: "POST",
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error ?? "El servidor no ha dicho qué ha fallado.");
      toast.success(
        `TSS recalculado: ${j.updated} actualizadas, ${j.unscored} sin base de cálculo.`,
      );
      router.refresh();
    } catch (e) {
      toast.error(mensajeParaElCoach(e, "No he podido recalcular el TSS de este atleta"));
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => void handleRecompute()}
      disabled={recomputing}
      className="shrink-0"
    >
      <RefreshCw
        className={recomputing ? "size-4 animate-spin" : "size-4"}
        aria-hidden="true"
      />
      Recalcular TSS
    </Button>
  );
}
