"use client";

import * as React from "react";
import { CLASE_CAJA_DE_SELECTOR } from "@/components/ui/selector";
import { cn } from "@/lib/utils";
import { Check, Clock, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { upsertAthleteThreshold } from "@/app/(app)/athletes/actions";
import { upsertAthleteHeartRates } from "@/app/(app)/athletes/[id]/physiology-actions";
import { formatRelative } from "@/components/athletes/field-origin-badge";
import { ProposalInline } from "@/components/athletes/athlete-threshold-proposals-card";
import { avisarUmbralGuardado } from "@/components/athletes/umbral-guardado-aviso";
import {
  VigenteDesde,
  useVigenteDesde,
  vigenteDesdeParaGuardar,
} from "@/components/athletes/vigente-desde";
import type { FilaDeUmbral } from "@/lib/athletes/umbrales-con-fecha";
import {
  etiquetaDeFuente,
  type ThresholdProposalNotice,
} from "@/lib/athletes/threshold-proposals";
import {
  computeMissingPhysiology,
  deriveCyclingWkg,
  ftpAGuardar,
  type CargaDeLaDisciplina,
} from "@/lib/athletes/threshold-sync";
import type { ThresholdSource } from "@/lib/zones";
import { formatNumber, formatPace } from "@/lib/format";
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
  /** Umbral actual en W/kg (ciclismo) o null. Dato secundario: el FTP es `thresholdCyclingWatts`. */
  thresholdCyclingDecimal: number | null;
  /**
   * Ciclismo: el FTP EFECTIVO en VATIOS (`thresholdCyclingWatts` de la
   * cascada de zonas): el valor que la fila enseña y edita. Ausente = sin dato.
   */
  thresholdCyclingWatts?: number | null;
  /** `athlete_thresholds.updated_at` del umbral efectivo, o null si viene del nivel / no existe. */
  updatedAt: string | null;
  /**
   * De dónde sale el umbral de arriba (`thresholdSource` de la cascada,
   * `resolveAthleteZones`): "athlete" = SU fila de `athlete_thresholds`;
   * "level" = el Z4 de su nivel; "none" = nada.
   */
  source: ThresholdSource;
  /** Nivel del atleta en la disciplina (1..10) o null: nombra el del nivel. */
  levelN: number | null;
  /**
   * Con qué se calcula HOY la carga de la disciplina (`cargaDeLaDisciplina`,
   * calculada en la ficha): si no es su umbral, la fila lo dice.
   */
  carga: CargaDeLaDisciplina;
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
  /** `athletes.body_weight_kg` — solo para el W/kg secundario de la bici; no es requisito. */
  bodyWeightKg: number | null;
  /**
   * Propuestas de umbral del atleta (atleta→coach), ya resueltas a algo
   * pintable. Cada una se pinta DENTRO de la fila de su disciplina.
   */
  notices?: ThresholdProposalNotice[];
  /**
   * La FC del histórico (`app/(app)/athletes/[id]/fc-del-historico.tsx`), ya
   * envuelta en su `<Suspense>`: cuelga de la fila FC como la propuesta del
   * atleta cuelga de la de su disciplina.
   */
  propuestaFc?: React.ReactNode;
  /**
   * El valor anterior de cada fila y hasta cuándo valió («3:40 hasta 12 oct»),
   * del historial de umbrales (`textosDeCambiosPrevios`). Solo las filas que
   * han cambiado.
   */
  previos?: Partial<Record<FilaDeUmbral, string>>;
}

/** Unidad que acompaña al campo de ritmo, como sufijo. */
const PACE_SUFFIX: Record<"natacion" | "carrera", string> = {
  natacion: "/100m",
  carrera: "/km",
};

/** Días sin remedir el umbral a partir de los cuales avisamos que está antiguo (8 semanas). */
const STALE_THRESHOLD_DAYS = 56;

/* -------------------------------------------------------------------------- */
/* mm:ss helpers                                                               */
/* -------------------------------------------------------------------------- */

/** segundos → "m:ss" (vacío si null). Ej 90 → "1:30". */
export function secondsToMmss(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return "";
  const mm = Math.floor(seconds / 60);
  const ss = Math.round(seconds % 60);
  return `${mm}:${String(ss).padStart(2, "0")}`;
}

/**
 * "m:ss" | "mm:ss" → segundos. Devuelve null si está vacío, "invalid" si no
 * parsea. Acepta también "ss" suelto (sin minutos) por comodidad.
 */
export function mmssToSeconds(value: string): number | null | "invalid" {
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



/* -------------------------------------------------------------------------- */
/* Panel unificado                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Panel ÚNICO de umbrales del atleta (Hallazgo #8 Review 2.0 — antes había
 * dos paneles desincronizados del mismo concepto). Una FILA por disciplina:
 * natación CSS, ciclismo FTP en W (con el W/kg al lado si hay peso), carrera ritmo umbral y FC. Una sola
 * escritura por fila alimenta a los dos consumidores: zonas Z1-Z8
 * (`athlete_thresholds`) y TSS/PMC (`athlete_physiology`).
 *
 * Compacto por densidad, no por esconder: cada valor sigue editable en línea
 * (unidad como sufijo del campo), la antigüedad es un indicador pequeño y la
 * propuesta del atleta cuelga de la fila de su disciplina.
 *
 * Y dice la verdad sobre cada valor: de dónde sale («propio» o «nivel N8») y,
 * si el TSS de esa disciplina se calcula con OTRO valor del espejo (el del
 * atleta sin adoptar), una línea lo dice. El aviso de abajo nombra solo las
 * disciplinas que se quedan sin carga.
 */
export function AthleteThresholdsCard({
  athleteId,
  disciplines,
  physiology,
  bodyWeightKg,
  notices = [],
  propuestaFc = null,
  previos = {},
  conRecalcular = true,
}: AthleteThresholdsCardProps & {
  /** `false` cuando la página pone «Recalcular TSS» en la cabecera. */
  conRecalcular?: boolean;
}) {
  const missing = computeMissingPhysiology({
    ftpWatts: physiology.ftp_watts,
    thresholdHr: physiology.threshold_hr,
    thresholdPaceSPerKm: physiology.threshold_pace_s_per_km,
    cssSwimSPer100m: physiology.css_swim_s_per_100m,
  });
  const noticeOf = (disciplineId: number) =>
    notices.find((n) => n.disciplineId === disciplineId) ?? null;

  return (
    <div className="flex max-w-[960px] flex-col">
      <div className="flex flex-col divide-y divide-border">
        {disciplines.map((d) =>
          d.code === "ciclismo" ? (
            <CyclingRow
              key={d.disciplineId}
              athleteId={athleteId}
              discipline={d}
              bodyWeightKg={bodyWeightKg}
              notice={noticeOf(d.disciplineId)}
              previo={previos.ciclismo ?? null}
            />
          ) : (
            <PaceRow
              key={d.disciplineId}
              athleteId={athleteId}
              discipline={d}
              notice={noticeOf(d.disciplineId)}
              previo={
                (d.code === "natacion" ? previos.natacion : previos.carrera) ??
                null
              }
            />
          ),
        )}

        <HeartRateRow
          athleteId={athleteId}
          physiology={physiology}
          propuesta={propuestaFc}
          previo={previos.fc ?? null}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2">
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
              No se han podido leer los umbrales.{" "}
              <strong>No significa que falten</strong>: no los vuelvas a meter
              hasta recargar.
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
              Sin TSS en {missing.map((m) => m.label).join(", ")}.
            </span>
          </p>
        ) : (
          <span className="flex-1" />
        )}
        {conRecalcular ? <RecomputeTssButton athleteId={athleteId} /> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Piezas de fila                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Antigüedad del umbral (F7): un indicador pequeño, no una frase. Pasadas ocho
 * semanas sin remedir se pinta en ámbar y con el triángulo — el color solo no
 * se lee en un iPad al sol, y el hover no existe.
 */
function Antiguedad({ iso }: { iso: string | null }) {
  if (!iso) return <span />;
  const stale = isStaleIso(iso);
  const cuando = formatRelative(iso);
  return (
    <span
      data-testid="umbral-antiguedad"
      data-stale={stale ? "true" : "false"}
      title={
        stale
          ? `Actualizado ${cuando} · revisa si sigue vigente`
          : `Actualizado ${cuando}`
      }
      className={
        stale
          ? "inline-flex items-center gap-1 text-xs whitespace-nowrap text-amber-600 dark:text-amber-400"
          : "inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground"
      }
    >
      {stale ? (
        <TriangleAlert className="size-3" aria-hidden="true" />
      ) : (
        <Clock className="size-3" aria-hidden="true" />
      )}
      {cuando}
    </span>
  );
}

/**
 * Un valor editable con la unidad como SUFIJO y, a lo sumo, una palabra corta
 * delante («CSS», «FTP»). El nombre completo para lector de pantalla va en
 * `aria-label`, no en pantalla.
 */
function Campo({
  id,
  etiqueta,
  prefijo,
  sufijo,
  nota,
  value,
  onChange,
  onEnter,
  inputMode,
  placeholder,
}: {
  id: string;
  etiqueta: string;
  prefijo?: string;
  sufijo: string;
  nota?: string;
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
  inputMode: "numeric" | "decimal";
  placeholder: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {prefijo ? (
        <span className="w-9 shrink-0 text-xs text-muted-foreground">
          {prefijo}
        </span>
      ) : null}
      {/* La unidad va DENTRO de la caja, pegada al número (como en iOS). */}
      <label
        htmlFor={id}
        className={cn(
          CLASE_CAJA_DE_SELECTOR,
          // El foco se pinta en la CAJA (número + unidad), no solo en el número.
          "flex h-9 cursor-text items-center pr-2.5 pointer-coarse:h-11 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring has-[input:focus-visible]:outline-solid",
        )}
      >
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode={inputMode}
          placeholder={placeholder}
          aria-label={etiqueta}
          title={nota}
          className="h-full w-[72px] border-0 bg-transparent pr-1 pl-2.5 text-right font-mono tabular-nums shadow-none focus-visible:outline-0! focus-visible:ring-0 dark:bg-transparent"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onEnter();
            }
          }}
        />
        <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
          {sufijo}
        </span>
      </label>
    </div>
  );
}

/** Guardar por fila: icono de 44 px, relleno solo cuando hay algo que guardar. */
function BotonGuardar({
  nombre,
  dirty,
  saving,
  onSave,
}: {
  nombre: string;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="default"
      onClick={onSave}
      disabled={saving || !dirty}
      aria-label={`Guardar ${nombre}`}
      // Solo aparece cuando el valor cambia: una columna de ✓ apagados era
      // ruido. Sigue en su sitio (no mueve la fila) y deshabilitado.
      className={cn(
        "size-9 shrink-0 justify-self-end rounded-full transition-[opacity,transform] duration-150 pointer-coarse:size-11",
        dirty || saving ? "opacity-100" : "pointer-events-none scale-90 opacity-0 disabled:opacity-0 motion-reduce:scale-100",
      )}
    >
      {saving ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <Check className="size-4" aria-hidden="true" />
      )}
    </Button>
  );
}

/**
 * De dónde sale el valor de la fila, en una etiqueta: «propio» (su fila de
 * `athlete_thresholds`) o «nivel N8» (el Z4 de su nivel). La palabra es
 * `etiquetaDeFuente`, la misma que usa la propuesta del atleta.
 */
function Fuente({
  source,
  levelN,
}: {
  source: ThresholdSource;
  levelN: number | null;
}) {
  const texto = etiquetaDeFuente(source, levelN);
  if (texto == null) return null;
  return (
    <span
      data-testid="umbral-fuente"
      data-fuente={source}
      className={
        source === "athlete"
          ? "inline-flex h-5 items-center rounded-full bg-primary/10 px-2 text-[11px] font-medium whitespace-nowrap text-primary"
          : "inline-flex h-5 items-center rounded-full bg-muted px-2 text-[11px] font-medium whitespace-nowrap text-muted-foreground"
      }
    >
      {texto}
    </span>
  );
}

/**
 * «La carga usa 3:40 /km (propuesto por el atleta, sin adoptar)»: solo cuando
 * el TSS de la disciplina se calcula con un valor que NO es su umbral.
 */
function textoDeLaCarga(
  code: DisciplineCode,
  carga: CargaDeLaDisciplina,
): string | null {
  if (carga.valor == null) return null;
  if (carga.de !== "propuesta" && carga.de !== "otro") return null;
  const valor =
    code === "ciclismo"
      ? `${formatNumber(carga.valor)} W`
      : formatPace(carga.valor, code === "natacion" ? "100m" : "km");
  const de =
    carga.de === "propuesta"
      ? "propuesto por el atleta, sin adoptar"
      : "no es tu umbral";
  return `La carga usa ${valor} (${de})`;
}

function LineaDeCarga({
  code,
  carga,
}: {
  code: DisciplineCode;
  carga: CargaDeLaDisciplina;
}) {
  const texto = textoDeLaCarga(code, carga);
  if (texto == null) return null;
  return (
    <p
      data-testid="umbral-carga"
      className="flex basis-full items-center gap-1 text-xs text-amber-700 md:col-span-4 md:col-start-2 dark:text-amber-300"
    >
      <TriangleAlert className="size-3 shrink-0" aria-hidden="true" />
      {texto}
    </p>
  );
}

/** El valor anterior y hasta cuándo valió: «3:40 hasta 12 oct». */
function Previo({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <span
      data-testid="umbral-previo"
      className="text-xs whitespace-nowrap text-muted-foreground"
    >
      {texto}
    </span>
  );
}

/**
 * Esqueleto común de las cuatro filas: disciplina · valor · valor · «desde»
 * (solo mientras se edita), fuente, antigüedad, valor anterior (y propuesta
 * del atleta, si hay) · guardar; y, si la carga no se calcula con su umbral,
 * una línea debajo que lo dice. En pantalla ancha son columnas fijas (las
 * filas se alinean); en estrecha, se parten en líneas.
 */
function FilaUmbral({
  testId,
  nombre,
  campoA,
  campoB,
  desde,
  fuente,
  antiguedad,
  previo,
  guardar,
  propuesta,
  carga,
}: {
  testId: string;
  nombre: React.ReactNode;
  campoA: React.ReactNode;
  campoB?: React.ReactNode;
  desde?: React.ReactNode;
  fuente?: React.ReactNode;
  antiguedad: React.ReactNode;
  previo?: string | null;
  guardar: React.ReactNode;
  propuesta?: React.ReactNode;
  carga?: React.ReactNode;
}) {
  return (
    <div
      data-testid={testId}
      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1.5 py-1 md:grid md:min-h-12 md:grid-cols-[5.5rem_minmax(0,11.5rem)_minmax(0,11.5rem)_minmax(0,1fr)_2.75rem]"
    >
      <div className="flex w-24 shrink-0 items-center md:w-auto">{nombre}</div>
      {campoA}
      {campoB ?? <span className="hidden md:block" />}
      {/* Fuente, antigüedad y propuesta del atleta comparten la columna
          elástica: si caben van en la misma línea y, si no, bajan debajo. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {desde}
        {fuente}
        {antiguedad}
        <Previo texto={previo ?? null} />
        {propuesta}
      </div>
      {guardar}
      {carga}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Natación / carrera — un solo ritmo                                          */
/* -------------------------------------------------------------------------- */

function PaceRow({
  athleteId,
  discipline,
  notice,
  previo,
}: {
  athleteId: string;
  discipline: ThresholdDisciplineInput;
  notice: ThresholdProposalNotice | null;
  previo: string | null;
}) {
  const router = useRouter();
  const initialValue = secondsToMmss(discipline.thresholdPaceSeconds);

  const [value, setValue] = React.useState(initialValue);
  const [saving, setSaving] = React.useState(false);
  const { desde, setDesde, volverAHoy } = useVigenteDesde();

  // Sincroniza con props si el server revalida con un nuevo valor.
  const [lastInitial, setLastInitial] = React.useState(initialValue);
  if (lastInitial !== initialValue) {
    setLastInitial(initialValue);
    setValue(initialValue);
  }

  const dirty = value.trim() !== initialValue.trim();
  const esNatacion = discipline.code === "natacion";
  const suffix = PACE_SUFFIX[esNatacion ? "natacion" : "carrera"];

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
        vigenteDesde: vigenteDesdeParaGuardar(desde),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.data?.tss);
      volverAHoy();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <FilaUmbral
      testId={`umbral-fila-${discipline.code}`}
      nombre={<DisciplineBadge code={discipline.code} size="sm" />}
      campoA={
        <Campo
          id={`threshold-${discipline.code}`}
          etiqueta={
            esNatacion
              ? "CSS, ritmo umbral de natación (min:seg por 100 m)"
              : "Ritmo umbral de carrera (min:seg por km)"
          }
          prefijo={esNatacion ? "CSS" : "Ritmo"}
          sufijo={suffix}
          value={value}
          onChange={setValue}
          onEnter={() => void handleSave()}
          inputMode="numeric"
          placeholder={esNatacion ? "1:30" : "4:00"}
        />
      }
      desde={
        dirty ? (
          <VigenteDesde
            id={`threshold-${discipline.code}-desde`}
            value={desde}
            onChange={setDesde}
          />
        ) : null
      }
      fuente={<Fuente source={discipline.source} levelN={discipline.levelN} />}
      antiguedad={<Antiguedad iso={discipline.updatedAt} />}
      previo={previo}
      guardar={
        <BotonGuardar
          nombre={esNatacion ? "natación" : "carrera"}
          dirty={dirty}
          saving={saving}
          onSave={() => void handleSave()}
        />
      }
      propuesta={
        notice ? <ProposalInline athleteId={athleteId} notice={notice} /> : null
      }
      carga={<LineaDeCarga code={discipline.code} carga={discipline.carga} />}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Ciclismo — el FTP es UN valor en vatios                                     */
/* -------------------------------------------------------------------------- */

/**
 * El FTP de bici es UN valor en VATIOS (decisión del entrenador, 21-oct): el
 * mismo que usan las zonas (salen en W) y el TSS (`athlete_physiology.ftp_watts`).
 * El W/kg es un dato SECUNDARIO calculado al lado, solo si hay peso: sin peso
 * no hay W/kg y no pasa nada — no es un aviso ni bloquea el guardado.
 */
function CyclingRow({
  athleteId,
  discipline,
  bodyWeightKg,
  notice,
  previo,
}: {
  athleteId: string;
  discipline: ThresholdDisciplineInput;
  bodyWeightKg: number | null;
  notice: ThresholdProposalNotice | null;
  previo: string | null;
}) {
  const router = useRouter();
  // El FTP en W de la cascada. Solo es SUYO si la fuente es el atleta; el que
  // sale del nivel (W/kg × peso) es una sugerencia (placeholder), no un valor.
  const vatiosEfectivos = discipline.thresholdCyclingWatts ?? null;
  const initialWatts =
    discipline.source === "athlete" && vatiosEfectivos != null
      ? String(vatiosEfectivos)
      : "";

  const [watts, setWatts] = React.useState(initialWatts);
  const [saving, setSaving] = React.useState(false);
  const { desde, setDesde, volverAHoy } = useVigenteDesde();

  // Sincroniza con props si el server revalida con nuevos valores.
  const [lastInitial, setLastInitial] = React.useState(initialWatts);
  if (lastInitial !== initialWatts) {
    setLastInitial(initialWatts);
    setWatts(initialWatts);
  }

  const dirty = watts.trim() !== initialWatts.trim();

  // El W/kg secundario, en vivo sobre lo que haya en la caja (o el efectivo).
  const vatiosVivos = Number(watts.trim().replace(",", "."));
  const vatiosParaWkg =
    watts.trim() !== "" && Number.isFinite(vatiosVivos)
      ? vatiosVivos
      : vatiosEfectivos;
  const wkg = deriveCyclingWkg(vatiosParaWkg, bodyWeightKg);
  const notaWkg =
    bodyWeightKg == null
      ? "sin peso: sin W/kg"
      : wkg != null
        ? `≈ ${formatNumber(wkg, 2)} W/kg con ${formatNumber(bodyWeightKg, "auto")} kg`
        : null;

  async function handleSave() {
    if (saving) return;

    const parsed = parsePositiveIntInput(watts.trim());
    if (parsed === "invalid" || parsed == null) {
      toast.error("Introduce el FTP en vatios, un entero, p.ej. 250.");
      return;
    }
    const ftp = ftpAGuardar({ vatios: parsed, bodyWeightKg });

    setSaving(true);
    try {
      const res = await upsertAthleteThreshold({
        athleteId,
        disciplineId: discipline.disciplineId,
        thresholdPaceSeconds: null,
        // Derivado de los vatios; sin peso va `null` y se guardan solo los vatios.
        thresholdCyclingDecimal: ftp.wkg,
        cyclingWatts: ftp.vatios,
        vigenteDesde: vigenteDesdeParaGuardar(desde),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      avisarUmbralGuardado(res.data?.tss);
      volverAHoy();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <FilaUmbral
      testId="umbral-fila-ciclismo"
      nombre={<DisciplineBadge code={discipline.code} size="sm" />}
      campoA={
        <Campo
          id="threshold-ciclismo-watts"
          etiqueta="FTP en vatios (zonas y TSS)"
          prefijo="FTP"
          sufijo="W"
          nota={notaWkg ?? undefined}
          value={watts}
          onChange={setWatts}
          onEnter={() => void handleSave()}
          inputMode="numeric"
          placeholder={vatiosEfectivos != null ? String(vatiosEfectivos) : "250"}
        />
      }
      campoB={
        notaWkg ? (
          <span
            data-testid="ftp-wkg-secundario"
            className="text-xs whitespace-nowrap text-muted-foreground"
          >
            {notaWkg}
          </span>
        ) : null
      }
      desde={
        dirty ? (
          <VigenteDesde
            id="threshold-ciclismo-desde"
            value={desde}
            onChange={setDesde}
          />
        ) : null
      }
      fuente={<Fuente source={discipline.source} levelN={discipline.levelN} />}
      antiguedad={<Antiguedad iso={discipline.updatedAt} />}
      previo={previo}
      guardar={
        <BotonGuardar
          nombre="ciclismo"
          dirty={dirty}
          saving={saving}
          onSave={() => void handleSave()}
        />
      }
      propuesta={
        notice ? <ProposalInline athleteId={athleteId} notice={notice} /> : null
      }
      carga={<LineaDeCarga code={discipline.code} carga={discipline.carga} />}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* FC — bloque general (no-disciplina)                                         */
/* -------------------------------------------------------------------------- */

function HeartRateRow({
  athleteId,
  physiology,
  propuesta,
  previo,
}: {
  athleteId: string;
  physiology: PhysiologySnapshot;
  propuesta: React.ReactNode;
  previo: string | null;
}) {
  const router = useRouter();
  const initialThreshold =
    physiology.threshold_hr != null ? String(physiology.threshold_hr) : "";
  const initialMax = physiology.max_hr != null ? String(physiology.max_hr) : "";

  const [thresholdHr, setThresholdHr] = React.useState(initialThreshold);
  const [maxHr, setMaxHr] = React.useState(initialMax);
  const [saving, setSaving] = React.useState(false);
  const { desde, setDesde, volverAHoy } = useVigenteDesde();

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
        vigenteDesde: vigenteDesdeParaGuardar(desde),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      // Si cambió la FC umbral, el guardado ya recalculó el TSS: se cuenta.
      avisarUmbralGuardado(res.tss, "fc");
      if (res.historialAnotado === false) {
        toast.warning("No se ha podido anotar en el historial de la ficha.");
      }
      volverAHoy();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <FilaUmbral
      testId="umbral-fila-fc"
      nombre={
        <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
          FC
        </span>
      }
      campoA={
        <Campo
          id="physiology-threshold-hr"
          etiqueta="FC umbral en lpm (LT2 sostenible, ~1 h)"
          prefijo="Umbral"
          sufijo="lpm"
          value={thresholdHr}
          onChange={setThresholdHr}
          onEnter={() => void handleSave()}
          inputMode="numeric"
          placeholder="168"
        />
      }
      campoB={
        <Campo
          id="physiology-max-hr"
          etiqueta="FC máxima en lpm (pico observado en test máximo)"
          prefijo="Máx"
          sufijo="lpm"
          value={maxHr}
          onChange={setMaxHr}
          onEnter={() => void handleSave()}
          inputMode="numeric"
          placeholder="188"
        />
      }
      desde={
        dirty ? (
          <VigenteDesde
            id="physiology-fc-desde"
            value={desde}
            onChange={setDesde}
          />
        ) : null
      }
      antiguedad={<Antiguedad iso={physiology.updated_at} />}
      previo={previo}
      propuesta={propuesta}
      guardar={
        <BotonGuardar
          nombre="FC"
          dirty={dirty}
          saving={saving}
          onSave={() => void handleSave()}
        />
      }
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Recalcular TSS                                                              */
/* -------------------------------------------------------------------------- */

export function RecomputeTssButton({ athleteId }: { athleteId: string }) {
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
      className="h-8 shrink-0 rounded-full px-3 pointer-coarse:h-11"
    >
      <RefreshCw
        className={recomputing ? "size-4 animate-spin" : "size-4"}
        aria-hidden="true"
      />
      Recalcular TSS
    </Button>
  );
}
