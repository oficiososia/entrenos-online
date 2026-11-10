"use client";

/**
 * panel-del-hueco.tsx — el «＋ Añadir» de un día en la vista de semanas: QUÉ
 * PONER AQUÍ, de su biblioteca, en un DIÁLOGO centrado (`DialogoDelHueco`,
 * selector-del-hueco.tsx), no en un lateral.
 *
 * Arriba del todo, «Pide un entreno» (components/library/pide-un-entreno.tsx):
 * una línea donde él escribe lo que quiere («2 h bici series Z4»), con lo que
 * haya elegido abajo, el nivel del atleta y el bloque de la semana; su «Poner»
 * es el de este diálogo, con la duración pedida en `planned_duration_s`.
 * Debajo, el selector de tres pasos —deporte (baldosas) → zona → tipo—, solo
 * con lo que existe en su biblioteca. Sin nada elegido, 2-5 sugerencias por
 * disciplina (natación, carrera, bici, fuerza), cada una con su POR QUÉ en
 * etiquetas cortas («martes pasado», «Foto 1/2», «otra familia», «peldaño 2
 * de 10»), nunca en frases — salen de reglas sobre su biblioteca y sus datos
 * (lib/periodization/sugeridor-de-huecos.ts), sin LLM, al instante; cada paso
 * las acota. Con los tres, los peldaños de esa celda en N10 y su detalle
 * (`CeldaDelHuecoVista`): «Poner» pone la versión del NIVEL DEL ATLETA. Debajo,
 * el buscador de toda su biblioteca a su nivel, acotado igual, y «Más
 * opciones…» (sesión completa, texto libre) en el sheet clásico.
 *
 * Nada se escribe sin su clic; tras «Poner» el diálogo se cierra y lo puesto
 * entra en «Deshacer». Lo que vio y lo que hizo con las sugerencias se registra
 * (si la migración del registro está aplicada) para que aprendan de él.
 *
 * Las sugerencias de una disciplina (`SugerenciasDeDisciplina`) y cada una
 * con su entreno entero (`TarjetaDeSugerencia`) no saben escribir: reciben
 * `alPoner`. Así las usa también el diálogo del hueco del GRUPO
 * (`components/grupos/plan-del-grupo/panel-hueco-grupo.tsx`), que pone un
 * hueco en vez de una asignación.
 */

import * as React from "react";
import { ChevronDown, ChevronRight, Dumbbell, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import { cn } from "@/lib/utils";
import { formatLongDate } from "@/lib/periodization/utils";
import { PideUnEntreno } from "@/components/library/pide-un-entreno";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import type { SugerenciaParaPantalla } from "@/lib/periodization/sugeridor-de-huecos-datos";
import {
  SIN_SELECCION,
  bloqueDelHueco,
  celdaElegida,
  deporteConCatalogo,
  disciplinaDelPedido,
  textoInicialDelDia,
  sugerenciasDeLaSeleccion,
  tiposDeLaZona,
  type SeleccionDelHueco,
} from "@/lib/periodization/selector-del-hueco";
import {
  descartarSugerencia,
  deshacerPuesta,
  ponerSugerencia,
  sugerenciasParaElHueco,
  type RespuestaDelHueco,
} from "@/app/(app)/periodization/[id]/planificador-actions";
import { BuscadorDeBiblioteca } from "./buscador-de-biblioteca";
import { EntrenoEntero } from "./entreno-entero";
import {
  CabeceraDelHueco,
  CeldaDelHuecoVista,
  CuerpoDelHueco,
  DialogoDelHueco,
  NOMBRE_DEL_DEPORTE,
  SelectorDelHueco,
  medidaDelPrincipal,
  useCeldasDelHueco,
} from "./selector-del-hueco";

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
    <DialogoDelHueco abierto={hueco != null} onClose={onClose}>
      {hueco ? (
        <ContenidoDelHueco
          key={`${hueco.microcycleId}|${hueco.date}`}
          hueco={hueco}
          periodizationId={periodizationId}
          athleteLevels={athleteLevels}
          onClose={onClose}
          onMasOpciones={() => {
            onClose();
            onMasOpciones(hueco.microcycleId, hueco.date);
          }}
        />
      ) : null}
    </DialogoDelHueco>
  );
}

function ContenidoDelHueco({
  hueco,
  periodizationId,
  athleteLevels,
  onClose,
  onMasOpciones,
}: {
  hueco: HuecoAbierto;
  periodizationId: string;
  athleteLevels: Record<string, number>;
  onClose: () => void;
  onMasOpciones: () => void;
}) {
  const [respuesta, setRespuesta] = React.useState<
    { tipo: "cargando" } | { tipo: "ok"; data: RespuestaDelHueco } | { tipo: "error"; error: string }
  >({ tipo: "cargando" });
  const [seleccion, setSeleccion] = React.useState<SeleccionDelHueco>(SIN_SELECCION);
  const cargarCelda = useCeldasDelHueco();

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
  // `undefined` mientras llega; `null` si no se pudo leer.
  const menu = respuesta.tipo === "ok" ? respuesta.data.menu : respuesta.tipo === "error" ? null : undefined;
  const celda = celdaElegida(seleccion);
  const nombreDelTipo =
    tiposDeLaZona(menu ?? null, seleccion.deporte, seleccion.zona).find((t) => t.objetivo === seleccion.objetivo)?.nombre ??
    seleccion.objetivo ??
    "";
  const router = useRouter();
  const paraElAtleta = React.useCallback(
    (d: string) => ({ tipo: "atleta" as const, nivel: athleteLevels[d] ?? null }),
    [athleteLevels],
  );

  /** Pone en el día lo de la semana pasada (copiar) o un entreno del catálogo, y cierra. */
  async function poner(
    que: {
      workoutId: number | null;
      copiarDe: string | null;
      decisionId: string | null;
      duracionS?: number | null;
      marcoEditado?: MarcoEditado | null;
      porLesion?: SugerenciaParaPantalla["porLesion"];
    },
    alDeshacer?: () => void,
  ): Promise<boolean> {
    const r = await ponerSugerencia({
      periodizationId,
      microcycleId: hueco.microcycleId,
      fecha: hueco.date,
      workoutId: que.copiarDe ? null : que.workoutId,
      copiarDe: que.copiarDe,
      decisionId: que.decisionId,
      duracionS: que.duracionS ?? null,
      marcoEditado: que.marcoEditado ?? null,
      porLesion: que.porLesion?.registro ? { ...que.porLesion.registro, porque: que.porLesion.porque } : null,
    });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    // Lo que su lesión cambia se puede poner igual (él manda): se avisa, no se bloquea.
    if (que.porLesion?.prohibida) toast.warning(que.porLesion.porque, { duration: 15_000 });
    if (r.data.aviso) toast.warning(r.data.aviso, { duration: 15_000 });
    const ids = r.data.ids;
    toast.success(`Puesto el ${formatLongDate(hueco.date)}.`, {
      duration: 15_000,
      action:
        ids.length > 0
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacerPuesta({ periodizationId, ids, decisionId: que.decisionId }).then((d) => {
                  if (!d.ok) toast.error(d.error);
                  else toast.success("Deshecho: la sesión ya no está.");
                  alDeshacer?.();
                  router.refresh();
                });
              },
            }
          : undefined,
    });
    router.refresh();
    onClose();
    return true;
  }

  return (
    <>
      <CabeceraDelHueco
        titulo={`Nueva sesión · ${formatLongDate(hueco.date)}`}
        subtitulo={
          <>
            {hueco.etiquetaSemana}
            {semana
              ? ` · ${semana.fase} · ${semana.deload ? "semana de descarga" : `semana ${semana.weekInBlock} de ${semana.loadWeeksInBlock} de carga`}`
              : null}
          </>
        }
      />
      <CuerpoDelHueco>
        <PideUnEntreno
          textoInicial={textoInicialDelDia(respuesta.tipo === "ok" ? respuesta.data.pedidosDelDia : null, seleccion.deporte)}
          disciplina={disciplinaDelPedido(seleccion.deporte)}
          zona={seleccion.zona}
          objetivo={seleccion.objetivo}
          paraQuien={paraElAtleta}
          para={{ tipo: "plan", id: periodizationId }}
          fecha={hueco.date}
          bloque={bloqueDelHueco(semana)}
          onPoner={async (e) => {
            await poner({ workoutId: e.workout_id, copiarDe: null, decisionId: null, duracionS: e.duracion_s, marcoEditado: e.marco });
          }}
        />

        <SelectorDelHueco menu={menu} seleccion={seleccion} onCambio={setSeleccion} />

        {celda ? (
          <CeldaDelHuecoVista
            key={`${celda.disciplina}|${celda.zona}|${celda.objetivo}`}
            coord={celda}
            nombre={nombreDelTipo}
            modo={{ tipo: "atleta", nivel: athleteLevels[celda.disciplina] ?? null }}
            cargar={cargarCelda}
            alPoner={(workoutId) => poner({ workoutId, copiarDe: null, decisionId: null })}
          />
        ) : (
          // Sin subtítulo: cada disciplina dice cuántas sugerencias trae.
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
              sugerenciasDeLaSeleccion(respuesta.data.porDisciplina, seleccion).map((d) => (
                <SugerenciasDeDisciplina
                  key={d.disciplina}
                  disciplina={d.disciplina}
                  sugerencias={d.sugerencias}
                  nota={d.nota}
                  alPoner={(s, alDeshacer) =>
                    poner({ workoutId: s.workoutId, copiarDe: s.copiarDe, decisionId: s.decisionId, porLesion: s.porLesion }, alDeshacer)
                  }
                  alDescartar={(s) => {
                    if (s.decisionId) void descartarSugerencia(s.decisionId);
                  }}
                />
              ))
            )}
          </section>
        )}

        <Separator />

        <section aria-label="Tu biblioteca" className="flex flex-col gap-2">
          {deporteConCatalogo(seleccion.deporte) ? (
            // Plegado: con «Pide un entreno» arriba, dos buscadores abiertos
            // competían (QA 9-nov, flujo 3). Este busca por NOMBRE.
            <details className="group/buscar">
              <summary className="foco touch-target flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 transition-transform group-open/buscar:rotate-90" aria-hidden />
                Buscar por nombre en tu biblioteca
              </summary>
              <div className="pt-2">
                <BuscadorDeBiblioteca
                  microcycleId={hueco.microcycleId}
                  date={hueco.date}
                  periodizationId={periodizationId}
                  athleteLevels={athleteLevels}
                  filtro={{ disciplina: seleccion.deporte, zona: seleccion.zona, objetivo: seleccion.objetivo }}
                  onPuesto={onClose}
                />
              </div>
            </details>
          ) : null}
          <Button variant="outline" size="sm" className="min-h-11 self-start" onClick={onMasOpciones}>
            <Plus aria-hidden />
            Más opciones: sesión completa o texto libre
          </Button>
        </section>
      </CuerpoDelHueco>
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
            {NOMBRE_DEL_DEPORTE[disciplina as keyof typeof NOMBRE_DEL_DEPORTE] ?? disciplina}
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
        className="flex items-start gap-1.5 text-left pointer-coarse:min-h-11 foco"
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
      {s.porLesion ? (
        <p className="text-[11px] leading-snug text-muted-foreground" data-porque>
          {s.porLesion.porque}
        </p>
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
        <Button size="sm" className="h-7 pointer-coarse:h-11" onClick={poner} disabled={pending || puesta} data-ayuda="hueco-poner">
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
