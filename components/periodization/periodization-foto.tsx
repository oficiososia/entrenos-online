"use client";

/**
 * periodization-foto.tsx — LA FOTO DEL PLAN, SOLO PARA MIRAR: la hoja de un
 * plan (semanas en columnas, conceptos en filas) con cada celda en texto
 * plano. Las filas PLAN y de zona salen de lo PUESTO en el calendario
 * (`weeks[].plan_puesto`, lib/periodization/foto-plan-puesto.ts); de todo lo
 * editable solo quedan la «Nota de la semana» y, si la función en reserva está
 * encendida, el «Test».
 *
 * La monta `foto-del-plan-solo-lectura.tsx` (lado «Foto» de la temporada del
 * atleta). Hasta el 16-oct-2026 tenía además un modo EDITABLE (tipo de semana,
 * horas, sesiones por zona, objetivo del bloque, ciclo de recuperación y la
 * barra del motor) que ya no montaba nadie: la estructura del plan se edita en
 * el mapa de temporada, y la barra del motor vive en `foto-fill-toolbar.tsx`
 * (reserva «motor_foto»).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trophy, AlertTriangle } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatHorasMinutos, formatNumber, formatNumberConSigno } from "@/lib/format";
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
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";

import type { PeriodizationFoto, FotoDataIssue } from "@/lib/periodization/fetch-foto-core";
import { PLAN_PUESTO_VACIO } from "@/lib/periodization/foto-plan-puesto";
import {
  upsertMicrocycleTest,
  deleteMicrocycleTest,
  upsertMicrocycleNote,
} from "@/app/(app)/periodization/[id]/foto-actions";
import { cicloOrigenLabel, cicloValueLabel } from "@/lib/periodization/vocabulario-semanas";
import { origenDeHorasTexto, textoDelRango } from "@/lib/periodization/horas-del-bloque";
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
 * Tipos de microciclo: la lista exacta de `MicrocycleType`
 * (lib/planning/peak-weeks.ts), que es lo que se guarda en
 * `microcycles.microcycle_type`.
 */
type MicrocycleType = "CARGA" | "IMPACTO" | "AJUSTE" | "REC" | "RECU" | "ENTRADA";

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
  ENTRADA: {
    label: etiquetaDeTipo("ENTRADA"),
    description: "Entrada: la primera semana del ciclo, carga suave.",
    cls: CLASE_TIPO_DE_SEMANA.ENTRADA,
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

/** ACWR: el color va en el TEXTO de una celda llana (una píldora gris parecía un botón). */
const ACWR_TEXT_CLS: Record<string, string> = {
  verde: "text-emerald-700 dark:text-emerald-300 font-medium",
  ambar: "text-amber-700 dark:text-amber-300 font-semibold",
  gris: "text-muted-foreground",
};



/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

/** Los km de una celda, con coma decimal como en el resto de la pantalla (`formatNumber`, fuente única). */
function formatKm(meters: number | null | undefined): string {
  if (meters == null) return "";
  const km = meters / 1000;
  return formatNumber(km, km >= 100 ? 0 : 1);
}

/** Las celdas h:mm de la Foto: sin valor, en blanco; un negativo, «0:00» (`formatHorasMinutos`, lib/format.ts). */
const HHMM_DE_LA_FOTO = { sinValor: "", negativoComoCero: true } as const;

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

/** Un tooltip nativo con las 500 posibles no aporta: se corta a un tamaño legible con elipsis. */
function truncateForTitle(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Una celda de zona: «1N·2B», por disciplina de resistencia en orden natación /
 * ciclismo / carrera (el gimnasio no tiene zonas). Vale igual para sesiones y
 * para minutos (el conmutador sesión/tiempo): el formato no mira la unidad.
 */
function buildZoneCellString(
  valuesByDiscipline: Record<string, number>,
  disciplines: PeriodizationFoto["disciplines"],
): string {
  const parts: string[] = [];
  for (const d of disciplines) {
    if (d.code === "gimnasio") continue;
    const n = valuesByDiscipline[d.code] ?? 0;
    if (n > 0) parts.push(`${n}${DISCIPLINE_LETTER[d.code] ?? "?"}`);
  }
  return parts.join("·");
}

/* -------------------------------------------------------------------------- */
/* Sub-components                                                             */
/* -------------------------------------------------------------------------- */

function AthleteContextCard({ data }: { data: PeriodizationFoto }) {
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
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        {/* Horas/semana: las EFECTIVAS (excepción → grupo → ficha, los tres
            números juntos, `horasDelAtleta`) con quién las decide, como el
            ciclo. Hasta el 16-oct pintaba las de la ficha aunque mandara el
            grupo. */}
        <ContextField
          label="Horas/sem"
          value={
            a.horas?.horas != null
              ? `${a.horas.horas.toLocaleString("es-ES")} h · ${origenDeHorasTexto(a.horas)}`
              : "—"
          }
        />
        <ContextField label="Rango" value={textoDelRango(a.horas?.minimo, a.horas?.maximo)} />
        {/* «Nivel» = el N1-N10 por disciplina que usa el motor
            (athlete_discipline_levels). Hasta el 12-oct pintaba aquí
            `current_fitness_level` (weak/strong), otro concepto con el mismo
            nombre, ya retirado. */}
        <ContextField label="Nivel" value={describirNiveles(a.niveles ?? []) ?? "—"} />
        {/* Ciclo de recuperación: el valor RESUELTO que usa el motor (cascada
            plan→atleta→doctrina), siempre con su origen. */}
        <ContextField
          label="Ciclo de recuperación"
          value={`${cicloValueLabel(p.ciclo_de_recuperacion ?? null)} · ${cicloOrigenLabel(p.ciclo_de_recuperacion ?? null)}`}
        />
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
  // Ajuste de estado durante el render (en vez de useEffect+setState): si el
  // texto guardado cambió tras refrescar, el borrador lo sigue.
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
  // patrón que TestCell más arriba.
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

/* ---------- Aviso de consultas caídas (bugfix: Foto vacía por timeout silencioso) ---------- */

/**
 * Aviso cuando una o más de las consultas SECUNDARIAS de la foto fallaron
 * (`PeriodizationFoto.data_issues` — ver fetch-foto-core.ts). Solo INFORMA:
 * la causa típica es un timeout transitorio (57014) bajo carga concurrente, no
 * algo que el coach deba decidir — solo reintentar. En rojo de alerta: «una
 * parte de lo que ves puede estar mintiendo por omisión»; las filas afectadas
 * se marcan además con `UnavailableCell` en vez del punto vacío normal.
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
 * `FotoDataIssuesBanner`): un valor que no se sabe si es 0 o desconocido no
 * se pinta como cero.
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

/* ---------- Celdas de texto plano ---------- */

/**
 * Cada celda de la Foto es texto plano: sin popover, sin input y sin nada que
 * tocar. SOLO la «Nota de la semana» es editable (y la fila «Test», cuando la
 * función en reserva está encendida).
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
 * Toggle de las filas de zona (§DISEÑO EXACTO punto 3): "sesiones" cuenta las
 * sesiones puestas por disciplina en cada zona; "tiempo", sus minutos.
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
 * Ventana del debounce de cola del refresco tras guardar una nota o un test
 * (ver `scheduleFotoRefresh` en `PeriodizationFotoView`). 500ms colapsa una
 * ráfaga de guardados en un único `router.refresh()`, sin que uno suelto se
 * note lento.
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
   * La fila «Test» (semana de test, `microcycle_tests`). Es una función EN
   * RESERVA (lib/ajustes/funciones-en-reserva.ts): oculta salvo que el
   * entrenador la vuelva a encender en Ajustes › En reserva.
   */
  mostrarTest?: boolean;
}

export function PeriodizationFotoView({
  data,
  onActiveMicrocycleChange,
  horizonte,
  estadosPorMicrociclo,
  mostrarTest = false,
}: PeriodizationFotoViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  /**
   * Refresco coalescido (debounce de cola) tras guardar una nota o un test:
   * con `cacheComponents:true`, el `revalidatePath` de foto-actions.ts solo
   * marca la caché para la PRÓXIMA visita, no empuja datos frescos al árbol
   * cliente ya montado. Cada guardado (éxito o error, ver `startAction`)
   * reinicia UN temporizador compartido de `CELL_REFRESH_DEBOUNCE_MS`; solo
   * cuando pasa ese hueco sin otro guardado se dispara un único
   * `router.refresh()` — una página con muchas lecturas en paralelo no se
   * relee una vez por celda.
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
            // Se programa SIEMPRE, incluso si `fn()` acabó en error: un
            // refresh de más solo reconfirma el dato del servidor, y sigue
            // coalescido a 1 por ráfaga.
            scheduleFotoRefresh();
          });
      });
    },
    [scheduleFotoRefresh],
  );

  const dataIssues = data.data_issues ?? [];

  // Sin semanas no hay nada que mirar.
  if (data.weeks.length === 0) {
    return (
      <section className="flex flex-col gap-3">
        <AthleteContextCard data={data} />
        <FotoDataIssuesBanner issues={dataIssues} />
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          <p>Sin semanas</p>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <AthleteContextCard data={data} />
      <FotoDataIssuesBanner issues={dataIssues} />
      <FotoTable
        data={data}
        isPending={isPending}
        startAction={startAction}
        onActiveMicrocycleChange={handleActiveMicrocycleChange}
        horizonte={horizonte}
        estadosPorMicrociclo={estadosPorMicrociclo}
        mostrarTest={mostrarTest}
      />
    </section>
  );
}

/* ---------- Table ---------- */

/* Las clases de la tabla (fila, celda, vacío, inicio de bloque, zebra) viven en
   `estilo-tabla-de-semanas.ts`: las comparte la tabla del mapa de temporada. */

function FotoTable({
  data,
  isPending,
  startAction,
  onActiveMicrocycleChange,
  horizonte,
  estadosPorMicrociclo,
  mostrarTest,
}: {
  data: PeriodizationFoto;
  isPending: boolean;
  startAction: (fn: () => Promise<void>) => void;
  onActiveMicrocycleChange?: (microcycleId: string) => void;
  horizonte?: Horizonte | null;
  estadosPorMicrociclo?: Record<string, EstadoDeSemana>;
  mostrarTest: boolean;
}) {
  const [loadMetric, setLoadMetric] = React.useState<LoadMetric>("ECO");
  // Toggle sesión↔tiempo de las filas de zona (§DISEÑO EXACTO punto 3).
  const [zoneMetric, setZoneMetric] = React.useState<ZoneMetric>("sesiones");
  const weeks = data.weeks;
  const disciplines = data.disciplines;

  // Bugfix (Foto vacía por timeout silencioso): qué FILAS mostrar como "no
  // disponible" (UnavailableCell) en vez del punto vacío normal. Una consulta
  // fallida afecta a TODAS las semanas por igual (es una única query
  // `.in(microcycle_id, allMicrocycleIds)` para el plan entero), así que basta
  // con un booleano por dimensión — no hace falta rastrear el fallo celda a
  // celda. `eco_planned` depende TANTO de zone_targets (el %) COMO de
  // plan_volume (las horas por disciplina, `hoursByDisc` en fetch-foto-core) —
  // si CUALQUIERA de las dos falló, la fila ECO PLANEADO no es de fiar.
  const issueQueries = new Set((data.data_issues ?? []).map((i) => i.query));
  const realLoadUnavailable = issueQueries.has("assignments");
  const ecoPlannedUnavailable = issueQueries.has("zone_targets") || issueQueries.has("plan_volume");
  // Las filas PLAN y de zona salen de lo que hay puesto en el calendario
  // (`plan_puesto`, que lee `cargarFotoDelPlan`), no de la rejilla del motor.
  const puestoNoDisponible = issueQueries.has("plan_puesto");
  // La forma prevista (o su ancla) no se pudo leer: TSB, rampa y ACWR son
  // «no disponible», no «sin dato».
  const formaNoDisponible = issueQueries.has("forma");
  const sinFormaTitle = "No se pudo leer la forma prevista (fallo de consulta).";
  const sinPuestoTitle =
    "No se pudieron leer los entrenos puestos (fallo de consulta) — no confirmado a cero.";
  // Las filas que se derivan de las horas y sesiones puestas (Horas planeadas,
  // Tirada y Rodaje largos, Sesiones totales): sin su fuente, «no disponible».
  const derivadasNoDisponibles = puestoNoDisponible;
  const derivadasTitle = sinPuestoTitle;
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

  // Horas planeadas: la suma de lo puesto en todas las disciplinas.
  function plannedHours(idx: number): string {
    const w = weeks[idx];
    let total = 0;
    let any = false;
    for (const d of Object.values(puestoDe(w).por_disciplina)) {
      if (d.planned_duration_s != null) {
        any = true;
        total += d.planned_duration_s;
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
                <ObjetivoPlano current={block.coach_block_objective} />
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
                <TipoPlano currentType={w.microcycle_type} isDerived={w.microcycle_type_is_derived} />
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
              entonces se escribe aquí (como la nota de la semana): es su único
              sitio desde que la pantalla del plan se fue (15-oct-2026), y
              escribe `microcycle_tests`, no el tipo de semana ni el
              presupuesto. */}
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
                    {puestoNoDisponible ? (
                      <UnavailableCell title={sinPuestoTitle} />
                    ) : (
                      <ValorPlano text={textoPuesto(w, disc.code, "km")} />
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
                    {puestoNoDisponible ? (
                      <UnavailableCell title={sinPuestoTitle} />
                    ) : (
                      <ValorPlano text={textoPuesto(w, disc.code, "hhmm")} />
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
                    {puestoNoDisponible ? (
                      <UnavailableCell title={sinPuestoTitle} />
                    ) : (
                      <ValorPlano text={textoPuesto(w, disc.code, "sessions")} />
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
                    {puestoNoDisponible ? (
                      <UnavailableCell title={sinPuestoTitle} />
                    ) : (
                      <ValorPlano text={textoPuesto(w, gymDiscipline.code, "sessions")} />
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
                      <span>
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

          {/* CTL y TSB: los del mapa de temporada (la MISMA forma), cada uno en su fila */}
          <tr className={cn("border-t-2 border-t-border", ZEBRA_ROW_CLS)}>
            <td className={ROW_LABEL_CLS}>CTL</td>
            {weeks.map((w, idx) => {
              const v = w.coach_metrics.ctl_projected;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(CELL_CLS, "text-center font-mono text-xs tabular-nums", isBlockStart(idx) && BLOCK_START_CLS)}
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : v != null ? (
                    <span className="font-medium text-foreground">{formatNumber(v, 0)}</span>
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>TSB</td>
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
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : (
                    <>
                      {esEstimada(m.fuente_carga) ? "≈" : ""}
                      {m.tsb_projected != null ? formatNumberConSigno(m.tsb_projected, 1) : "·"}
                    </>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Tirada larga (carrera) */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Tirada larga (h)</td>
            {weeks.map((w, idx) => {
              const v = estimateLongSessionHours(horasPuestas(w, "carrera"));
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
            <td className={ROW_LABEL_CLS}>Rodaje largo (h)</td>
            {weeks.map((w, idx) => {
              const v = estimateLongSessionHours(horasPuestas(w, "ciclismo"));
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
            <td className={ROW_LABEL_CLS}>Ramp (ΔCTL)</td>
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
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : m.ramp_delta_ctl != null ? (
                    <>
                      {formatNumberConSigno(m.ramp_delta_ctl, 1)}
                      {/* Pasa del tope: el tope, a la vista (no solo en un `title`). */}
                      {exceeds ? ` / ${formatNumber(m.ramp_cap_ctl, 1)} ⚠` : ""}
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
            <td className={ROW_LABEL_CLS}>ACWR</td>
            {weeks.map((w, idx) => {
              const m = w.coach_metrics;
              return (
                <td
                  key={w.microcycle_id}
                  className={cn(
                    CELL_CLS,
                    "text-center font-mono text-xs tabular-nums",
                    // Celda llana, con el color del semáforo en el TEXTO: no es un botón.
                    m.acwr_status && !formaNoDisponible ? ACWR_TEXT_CLS[m.acwr_status] : EMPTY_CELL_CLS,
                    isBlockStart(idx) && BLOCK_START_CLS,
                  )}
                >
                  {formaNoDisponible ? (
                    <UnavailableCell title={sinFormaTitle} />
                  ) : m.acwr != null ? (
                    formatNumber(m.acwr, 2)
                  ) : (
                    "·"
                  )}
                </td>
              );
            })}
          </tr>

          {/* Sesiones totales: las puestas en el calendario de la semana. */}
          <tr className={ZEBRA_ROW_CLS}>
            <td className={ROW_LABEL_CLS}>Sesiones totales</td>
            {weeks.map((w, idx) => {
              const v = sesionesPuestas(w);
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
                    <span className="font-medium text-foreground">{v}</span>
                  ) : (
                    <span className={EMPTY_CELL_CLS}>·</span>
                  )}
                </td>
              );
            })}
          </tr>

          {/* Selector sesión↔tiempo de las filas de zona: la doctrina
              (Cejuela/ECO) reparte por TIEMPO, no por nº de sesión, y "tiempo"
              puede revelar zonas que "sesiones" no enseña. */}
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
                {weeks.map((w, idx) => (
                  <td
                    key={w.microcycle_id}
                    className={cn(CELL_CLS, isBlockStart(idx) && BLOCK_START_CLS)}
                  >
                    {puestoNoDisponible ? (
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
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
