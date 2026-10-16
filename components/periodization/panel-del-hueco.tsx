"use client";

/**
 * panel-del-hueco.tsx — el «＋» de un día en la vista de semanas: QUÉ PONER
 * AQUÍ, de su biblioteca.
 *
 * Arriba, 2-5 sugerencias por disciplina (natación, carrera, bici, fuerza),
 * cada una con su POR QUÉ en etiquetas cortas («martes pasado», «Foto 1/2»,
 * «otra familia», «peldaño 2 de 10»), nunca en frases — salen de reglas sobre
 * su biblioteca y sus datos (lib/periodization/sugeridor-de-huecos.ts), sin
 * LLM, al instante. Cada una se despliega para ver el entreno ENTERO antes de
 * «Poner». Debajo, el buscador de toda su biblioteca a su nivel, y «Más
 * opciones…» (sesión completa, texto libre) en el sheet clásico.
 *
 * Nada se escribe sin su clic, y todo lo puesto entra en «Deshacer». Lo que
 * vio y lo que hizo se registra (si la migración del registro está aplicada)
 * para que las sugerencias aprendan de él — y se dice si no lo está.
 *
 * Las sugerencias de una disciplina (`SugerenciasDeDisciplina`) y cada una
 * con su entreno entero (`TarjetaDeSugerencia`) no saben escribir: reciben
 * `alPoner`. Así las usa también el panel del hueco del GRUPO
 * (`components/grupos/plan-del-grupo/panel-hueco-grupo.tsx`), que pone un
 * hueco en vez de una asignación.
 */

import * as React from "react";
import { ChevronDown, ChevronRight, Dumbbell, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatVolume,
  MEDIDA_MINIMA_CREIBLE_M,
  MEDIDA_MINIMA_CREIBLE_S,
} from "@/lib/format";
import { formatLongDate } from "@/lib/periodization/utils";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import {
  descartarSugerencia,
  deshacerPuesta,
  ponerSugerencia,
  sugerenciasParaElHueco,
  type RespuestaDelHueco,
} from "@/app/(app)/periodization/[id]/planificador-actions";
import { BuscadorDeBiblioteca } from "./buscador-de-biblioteca";
import { EntrenoEntero } from "./entreno-entero";

const NOMBRE: Record<string, string> = {
  natacion: "Natación",
  carrera: "Carrera",
  ciclismo: "Bici",
  fuerza: "Fuerza",
};

/**
 * La medida que manda del principal: metros en natación, tiempo en bici y
 * carrera — y nunca un valor por debajo de lo creíble (`MEDIDA_MINIMA_CREIBLE_*`,
 * lib/format.ts): un «1 m» en una bici es un dato de catálogo sin rellenar.
 */
export function medidaDelPrincipal(
  disciplina: string,
  duracionS: number | null,
  volumenM: number | null,
): string | null {
  const metros = volumenM != null && volumenM >= MEDIDA_MINIMA_CREIBLE_M ? formatVolume(volumenM) : null;
  const tiempo = duracionS != null && duracionS >= MEDIDA_MINIMA_CREIBLE_S ? formatDuration(duracionS) : null;
  return disciplina === "natacion" ? (metros ?? tiempo) : (tiempo ?? metros);
}

export interface HuecoAbierto {
  microcycleId: string;
  date: string;
  /** «Sem 3 · 13-19 oct», para la cabecera. */
  etiquetaSemana: string;
}

interface PanelDelHuecoProps {
  hueco: HuecoAbierto | null;
  onClose: () => void;
  periodizationId: string;
  athleteLevels: Record<string, number>;
  /** Abre el sheet clásico (sesión completa, texto libre). */
  onMasOpciones: (microcycleId: string, date: string) => void;
}

export function PanelDelHueco({ hueco, onClose, periodizationId, athleteLevels, onMasOpciones }: PanelDelHuecoProps) {
  return (
    // Sin velo y sin modal: el entrenador sigue VIENDO la semana mientras
    // elige qué poner (el boceto aprobado pone las sugerencias al lado).
    <Sheet
      open={hueco != null}
      modal={false}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <SheetContent side="right" overlay={false} className="flex w-full flex-col gap-0 border-l shadow-2xl data-[side=right]:w-full sm:max-w-md">
        {hueco ? (
          <ContenidoDelHueco
            key={`${hueco.microcycleId}|${hueco.date}`}
            hueco={hueco}
            periodizationId={periodizationId}
            athleteLevels={athleteLevels}
            onMasOpciones={() => {
              onClose();
              onMasOpciones(hueco.microcycleId, hueco.date);
            }}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ContenidoDelHueco({
  hueco,
  periodizationId,
  athleteLevels,
  onMasOpciones,
}: {
  hueco: HuecoAbierto;
  periodizationId: string;
  athleteLevels: Record<string, number>;
  onMasOpciones: () => void;
}) {
  const [respuesta, setRespuesta] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; data: RespuestaDelHueco } | { tipo: "error"; error: string }
  >({ tipo: "cargando" });

  React.useEffect(() => {
    let vivo = true;
    sugerenciasParaElHueco({ periodizationId, microcycleId: hueco.microcycleId, fecha: hueco.date })
      .then((r) => {
        if (!vivo) return;
        setRespuesta(r.ok ? { tipo: "ok", data: r.data } : { tipo: "error", error: r.error });
      })
      .catch(() => {
        if (vivo) setRespuesta({ tipo: "error", error: "No he podido calcular las sugerencias." });
      });
    return () => {
      vivo = false;
    };
  }, [periodizationId, hueco.microcycleId, hueco.date]);

  const semana = respuesta.tipo === "ok" ? respuesta.data.semana : null;
  const router = useRouter();

  async function poner(s: SugerenciaParaPantalla, alDeshacer: () => void): Promise<boolean> {
    const r = await ponerSugerencia({
      periodizationId,
      microcycleId: hueco.microcycleId,
      fecha: hueco.date,
      workoutId: s.copiarDe ? null : s.workoutId,
      copiarDe: s.copiarDe,
      decisionId: s.decisionId,
    });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    const ids = r.data.ids;
    toast.success(`Puesto el ${formatLongDate(hueco.date)}.`, {
      duration: 15_000,
      action:
        ids.length > 0
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacerPuesta({ periodizationId, ids, decisionId: s.decisionId }).then((d) => {
                  if (!d.ok) toast.error(d.error);
                  else toast.success("Deshecho: la sesión ya no está.");
                  alDeshacer();
                  router.refresh();
                });
              },
            }
          : undefined,
    });
    router.refresh();
    return true;
  }

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle>Nueva sesión · {formatLongDate(hueco.date)}</SheetTitle>
        <SheetDescription>
          {hueco.etiquetaSemana}
          {semana
            ? ` · ${semana.fase} · ${semana.deload ? "semana de descarga" : `semana ${semana.weekInBlock} de ${semana.loadWeeksInBlock} de carga`}`
            : null}
        </SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {/* Sin subtítulo: cada disciplina dice cuántas sugerencias trae. */}
        <section aria-label="Sugerencias" className="flex flex-col gap-3">
          {respuesta.tipo === "cargando" ? (
            <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Buscando en tu biblioteca…
            </div>
          ) : respuesta.tipo === "error" ? (
            <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
              {respuesta.error}
            </p>
          ) : (
            <>
              {respuesta.data.porDisciplina.map((d) => (
                <SugerenciasDeDisciplina
                  key={d.disciplina}
                  disciplina={d.disciplina}
                  sugerencias={d.sugerencias}
                  nota={d.nota}
                  alPoner={poner}
                  alDescartar={(s) => {
                    if (s.decisionId) void descartarSugerencia(s.decisionId);
                  }}
                />
              ))}
            </>
          )}
        </section>

        <Separator />

        <section aria-labelledby="buscar-titulo" className="flex flex-col gap-2">
          <h3 id="buscar-titulo" className="text-sm font-semibold text-foreground">
            Buscar en tu biblioteca
          </h3>
          <BuscadorDeBiblioteca
            microcycleId={hueco.microcycleId}
            date={hueco.date}
            periodizationId={periodizationId}
            athleteLevels={athleteLevels}
          />
          <Button variant="outline" size="sm" className="self-start" onClick={onMasOpciones}>
            <Plus aria-hidden />
            Más opciones: sesión completa o texto libre
          </Button>
        </section>
      </div>
    </>
  );
}

/**
 * Las sugerencias de UNA disciplina: su cabecera (la disciplina, el nivel con
 * el que se sugiere si se da, cuántas) y cada sugerencia. Descartar la quita
 * de la lista; `alDescartar` decide si además se registra.
 */
export function SugerenciasDeDisciplina({
  disciplina,
  sugerencias,
  nota,
  nivel = null,
  alPoner,
  alDescartar,
}: {
  disciplina: string;
  sugerencias: SugerenciaParaPantalla[];
  nota: string | null;
  /** El nivel con el que se sugiere (el de referencia del grupo). */
  nivel?: number | null;
  /** Escribe la sugerencia; `true` si quedó puesta. `alDeshacer` la vuelve a dejar sin poner. */
  alPoner: (s: SugerenciaParaPantalla, alDeshacer: () => void) => Promise<boolean>;
  alDescartar?: (s: SugerenciaParaPantalla) => void;
}) {
  const [descartadas, setDescartadas] = React.useState<ReadonlySet<string>>(new Set());
  const visibles = sugerencias.filter((s) => !descartadas.has(s.clave));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        {isDisciplineCode(disciplina) ? (
          <DisciplineBadge code={disciplina} size="sm" />
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
            <Dumbbell className="size-3" aria-hidden />
            {NOMBRE[disciplina] ?? disciplina}
          </span>
        )}
        {nivel != null ? <LevelBadge n={nivel} size="sm" /> : null}
        <span className="text-xs text-muted-foreground">
          {visibles.length} {visibles.length === 1 ? "sugerencia" : "sugerencias"}
          {nota ? ` · ${nota}` : null}
        </span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {visibles.map((s) => (
          <TarjetaDeSugerencia
            key={s.clave}
            s={s}
            alPoner={(alDeshacer) => alPoner(s, alDeshacer)}
            onDescartada={() => {
              setDescartadas((prev) => new Set(prev).add(s.clave));
              alDescartar?.(s);
            }}
          />
        ))}
      </ul>
    </div>
  );
}

/**
 * Una sugerencia: se despliega para ver el entreno ENTERO antes de ponerlo
 * (`EntrenoEntero`), y «Poner» / «Descartar».
 */
export function TarjetaDeSugerencia({
  s,
  alPoner,
  onDescartada,
}: {
  s: SugerenciaParaPantalla;
  /** Escribe; `true` si quedó puesta. Recibe con qué volver a «sin poner» si se deshace. */
  alPoner: (alDeshacer: () => void) => Promise<boolean>;
  onDescartada: () => void;
}) {
  const [abierta, setAbierta] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [puesta, setPuesta] = React.useState(false);
  const idDetalle = React.useId();

  const medida = medidaDelPrincipal(s.disciplina, s.duracionS, s.volumenM);

  function poner() {
    startTransition(async () => {
      const ok = await alPoner(() => setPuesta(false));
      if (ok) setPuesta(true);
    });
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-md border border-border bg-card p-2.5",
        puesta && "border-emerald-500/50 bg-emerald-500/5",
      )}
    >
      <button
        type="button"
        onClick={() => setAbierta((v) => !v)}
        aria-expanded={abierta}
        aria-controls={idDetalle}
        className="flex items-start gap-1.5 text-left pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {abierta ? (
          <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        ) : (
          <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1">
            {isZoneCode(s.zona) ? <ZoneBadge code={s.zona} size="sm" /> : null}
            {s.nivel != null ? <LevelBadge n={s.nivel} size="sm" /> : null}
            {s.objetivo ? <span className="text-xs font-medium text-foreground">{s.objetivo}</span> : null}
            {medida ? <span className="font-mono text-xs tabular-nums text-muted-foreground">{medida}</span> : null}
          </span>
          <span className="line-clamp-2 font-mono text-xs leading-tight text-foreground">{s.descripcion || "—"}</span>
        </span>
      </button>
      {s.etiquetas.length > 0 ? (
        <ul aria-label="Por qué" className="flex flex-wrap gap-1">
          {s.etiquetas.map((e) => (
            <li
              key={e.texto}
              className={cn(
                "rounded px-1.5 py-0.5 text-[11px] leading-none",
                e.aviso
                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {e.texto}
            </li>
          ))}
        </ul>
      ) : null}
      {abierta ? (
        <div id={idDetalle}>
          <EntrenoEntero
            workoutId={s.workoutId}
            descripcion={s.descripcion}
            duracionS={s.duracionS}
            volumenM={s.volumenM}
            tss={s.tss}
          />
        </div>
      ) : null}
      <div className="flex items-center gap-1.5">
        <Button size="sm" className="h-7 pointer-coarse:h-11" onClick={poner} disabled={pending || puesta}>
          {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
          {puesta ? "Puesto" : "Poner"}
        </Button>
        {!puesta ? (
          <Button size="sm" variant="ghost" className="h-7 text-muted-foreground pointer-coarse:h-11" onClick={onDescartada} disabled={pending}>
            <X aria-hidden />
            Descartar
          </Button>
        ) : null}
      </div>
    </li>
  );
}
