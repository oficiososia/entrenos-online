"use client";

import * as React from "react";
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
  deriveCyclingWatts,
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
  /** Umbral actual en W/kg (ciclismo) o null. */
  thresholdCyclingDecimal: number | null;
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
  /** `athletes.body_weight_kg` — para convertir W/kg ⇄ W en ciclismo. */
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
 * natación CSS, ciclismo FTP en W/kg + W, carrera ritmo umbral y FC. Una sola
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
}: AthleteThresholdsCardProps) {
  const missing = computeMissingPhysiology({
    ftpWatts: physiology.ftp_watts,
    thresholdHr: physiology.threshold_hr,
    thresholdPaceSPerKm: physiology.threshold_pace_s_per_km,
    cssSwimSPer100m: physiology.css_swim_s_per_100m,
  });
  const noticeOf = (disciplineId: number) =>
    notices.find((n) => n.disciplineId === disciplineId) ?? null;

  return (
    <div className="flex flex-col">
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
        <RecomputeTssButton athleteId={athleteId} />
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
      <span className="w-11 shrink-0 text-xs text-muted-foreground">
        {prefijo}
      </span>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-label={etiqueta}
        title={nota}
        className="h-11 w-[5.25rem] font-mono tabular-nums"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onEnter();
          }
        }}
      />
      <span className="w-12 shrink-0 text-xs text-muted-foreground">
        {sufijo}
      </span>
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
      variant={dirty ? "default" : "outline"}
      onClick={onSave}
      disabled={saving || !dirty}
      aria-label={`Guardar ${nombre}`}
      className="size-11 shrink-0 justify-self-end"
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
          ? "inline-flex h-5 items-center rounded border border-border bg-secondary px-1.5 text-[10px] font-medium whitespace-nowrap text-secondary-foreground"
          : "inline-flex h-5 items-center rounded border border-border bg-muted px-1.5 text-[10px] font-medium whitespace-nowrap text-muted-foreground"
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
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-1.5 first:pt-0 md:grid md:grid-cols-[6rem_13.5rem_13.5rem_minmax(0,1fr)_auto]"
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
/* Ciclismo — FTP en W/kg (ancla de zonas) + W absolutos (TSS)                 */
/* -------------------------------------------------------------------------- */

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
  const initialWkg =
    discipline.thresholdCyclingDecimal != null
      ? String(discipline.thresholdCyclingDecimal)
      : "";
  // UNA fuente para el par W/kg ↔ W. Los vatios del espejo solo se ponen al
  // lado de SU W/kg; si el TSS usa otros (los del atleta sin adoptar, o un
  // dato viejo), la caja va vacía —sugiere los del W/kg de la fila— y esos
  // otros los dice la línea de la carga.
  const wkgSuyo =
    discipline.source === "athlete" ? discipline.thresholdCyclingDecimal : null;
  const vatiosSuyos =
    discipline.carga.de === "propio" ? discipline.carga.valor : null;
  const initialWatts = vatiosSuyos != null ? String(vatiosSuyos) : "";

  const [wkg, setWkg] = React.useState(initialWkg);
  const [watts, setWatts] = React.useState(initialWatts);
  const [saving, setSaving] = React.useState(false);
  const { desde, setDesde, volverAHoy } = useVigenteDesde();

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

  // La conversión W/kg ⇄ W no es una frase: es la ayuda del campo de vatios
  // (su `title`) y, sin peso, un aviso corto al lado — porque ahí el entrenador
  // tiene que rellenar los vatios a mano y en un iPad no hay hover que se lo diga.
  const notaVatios =
    bodyWeightKg != null
      ? derivedWatts != null
        ? `≈ ${derivedWatts} W con ${formatNumber(bodyWeightKg, "auto")} kg (si lo dejas vacío)`
        : `W/kg ⇄ W con ${formatNumber(bodyWeightKg, "auto")} kg`
      : "Sin peso del atleta: rellena los vatios a mano para el TSS";

  async function handleSave() {
    if (saving) return;

    // Solo cuenta lo que TOCÓ (`undefined` = no lo tocó, `null` = lo vació):
    // la fila llega rellena con el W/kg efectivo, que puede ser el de su
    // nivel, y ese no se guarda como suyo sin que lo escriba (`ftpAGuardar`).
    let wkgEditado: number | null | undefined;
    const wkgTrimmed = wkg.trim();
    if (wkgTrimmed !== initialWkg.trim()) {
      wkgEditado = null;
      if (wkgTrimmed !== "") {
        const n = Number(wkgTrimmed.replace(",", "."));
        if (!Number.isFinite(n) || n <= 0) {
          // Con COMA: el parser de arriba ya hace .replace(",", "."), así que
          // la coma es lo que el entrenador puede teclear — el punto inglés en
          // este aviso le enseñaba la convención equivocada.
          toast.error("FTP en W/kg no válido. Usa un decimal, p.ej. 4,0.");
          return;
        }
        wkgEditado = n;
      }
    }

    let vatiosEditados: number | null | undefined;
    const wattsTrimmed = watts.trim();
    if (wattsTrimmed !== initialWatts.trim()) {
      vatiosEditados = null;
      if (wattsTrimmed !== "") {
        const parsed = parsePositiveIntInput(wattsTrimmed);
        if (parsed === "invalid" || parsed == null) {
          toast.error("FTP en vatios no válido. Usa un entero, p.ej. 250.");
          return;
        }
        vatiosEditados = parsed;
      }
    }

    const ftp = ftpAGuardar({
      wkgEditado,
      vatiosEditados,
      wkgSuyo,
      vatiosSuyos,
      bodyWeightKg,
    });
    if (!ftp.ok) {
      toast.error(
        ftp.falta === "peso" || bodyWeightKg == null
          ? "Introduce el FTP en W/kg. Sin peso del atleta no podemos derivarlo de los vatios."
          : "Introduce el FTP en W/kg (o en vatios).",
      );
      return;
    }

    setSaving(true);
    try {
      const res = await upsertAthleteThreshold({
        athleteId,
        disciplineId: discipline.disciplineId,
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: ftp.wkg,
        // `null` = el server los deriva de W/kg × peso.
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
          id="threshold-ciclismo-wkg"
          etiqueta="FTP en W/kg (ancla de las zonas)"
          prefijo="FTP"
          sufijo="W/kg"
          value={wkg}
          onChange={setWkg}
          onEnter={() => void handleSave()}
          inputMode="decimal"
          placeholder="4.0"
        />
      }
      campoB={
        <div className="flex items-center gap-1.5">
          <Campo
            id="threshold-ciclismo-watts"
            etiqueta="FTP en vatios (base del TSS)"
            sufijo="W"
            nota={notaVatios}
            value={watts}
            onChange={setWatts}
            onEnter={() => void handleSave()}
            inputMode="numeric"
            placeholder={derivedWatts != null ? String(derivedWatts) : "250"}
          />
          {bodyWeightKg == null ? (
            <span
              data-testid="ftp-sin-peso"
              className="text-[10px] leading-tight text-amber-600 dark:text-amber-400"
            >
              sin peso
            </span>
          ) : null}
        </div>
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
      className="h-11 shrink-0 px-3"
    >
      <RefreshCw
        className={recomputing ? "size-4 animate-spin" : "size-4"}
        aria-hidden="true"
      />
      Recalcular TSS
    </Button>
  );
}
