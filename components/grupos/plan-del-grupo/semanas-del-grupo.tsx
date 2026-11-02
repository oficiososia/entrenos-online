"use client";

/**
 * semanas-del-grupo.tsx — LAS SEMANAS DEL MES abierto debajo del mapa de
 * temporada del grupo, apiladas como el calendario de TP (16-oct). Cada una es
 * la MISMA fila que la semana de un atleta (`microcycle-grid.tsx`): el marco
 * con la cabecera de días (`SemanasConCabecera`, una vez para el mes), la
 * cabecera de la semana a la izquierda (número, fechas, tipo, huecos y
 * «Duplicar», y debajo el total de la semana: `ResumenDeLaSemana`, con la
 * cuenta de sus huecos y las horas que el mapa prevé para ella) y los siete
 * días (`MarcoDelDia`, varias sesiones por día en su `orden` y el «＋» siempre
 * visible; los del mes de al lado, apagados). Una semana del mes que el plan
 * no tiene sale apagada (`SemanaFueraDelPlan`); la tocada en el mapa, con su
 * anillo (`useFilaResaltada`). El plan del grupo ya está leído entero: cambiar
 * de mes no lee nada.
 *
 * Lo que hay en cada día son HUECOS del grupo (escalera + peldaño), pintados
 * con el cuerpo de la tarjeta de una sesión (`WorkoutCardBody`) a través de
 * `tarjetaDeHueco` (lib/grupos/semana-del-grupo.ts), y con lo suyo a la vista:
 * el peldaño, «fijado», «solo los que van a X» y su menú (pasar a otro día,
 * fijar o soltar, para quién, quitar con «Deshacer»). Tocar la tarjeta abre el
 * entreno en su modal, editable entero y con lo que le toca a cada nivel
 * (`modal-del-hueco.tsx`). Con «Ver como Luis», lo que Luis recibe a su nivel. Nada de
 * esto llega a los atletas hasta «Aplicar». Lo monta `plan-del-grupo.tsx`.
 *
 * El mes que CRUZA de temporada (noviembre abre con la semana del 26-oct, del
 * contenedor anterior): las semanas de los planes vecinos (`vecinos`) salen
 * con SU plan —sus huecos, su «Ver como», su «Duplicar», y el hueco que se
 * abre lleva su `planId`—. Ninguna semana que existe sale como «sin semana».
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dumbbell, Loader2, MoreHorizontal, Pin, PinOff, Repeat, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatShortDate, parseDate, shiftIso } from "@/lib/periodization/utils";
import { huecosPorDia, tarjetaDeHueco, totalesComoAtleta, totalesDeHuecos } from "@/lib/grupos/semana-del-grupo";
import { repeticionesDelPlan, type RepeticionDelNado } from "@/lib/grupos/variedad-del-nado";
import {
  CLASE_CABECERA_DE_SEMANA,
  CLASE_FILA_DE_SEMANA,
  COLUMNAS_SEMANA,
  EtiquetaDeTipoDeSemana,
  fueraDelMes,
  SemanaFueraDelPlan,
  SemanasConCabecera,
  useFilaResaltada,
} from "@/components/periodization/microcycle-grid";
import { CLASE_COPIAR_DIA, MarcoDelDia } from "@/components/periodization/day-cell";
import { BotonCopiar, textoDeHuecos } from "@/components/publish/copiar-para-tp";
import type { HuecoParaPegar } from "@/lib/publish/sesion-para-pegar";
import { CLASE_TARJETA_DE_SESION, WorkoutCardBody } from "@/components/periodization/assignment-card";
import { ResumenDeLaSemana } from "@/components/periodization/resumen-de-la-semana";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  CambioVisible,
  CarreraDelPlanDelGrupo,
  HuecoVista,
  PlanDelGrupoLeido,
  RecibeElAtleta,
} from "@/lib/grupos/plan-del-grupo-queries";
import { cambiarHuecoAction, quitarHuecoAction } from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { useCrearSemana } from "@/components/periodization/use-crear-semana";
import { DuplicarSemanaDelGrupo } from "./duplicar-semana-del-grupo";
import { ModalDelHueco } from "./modal-del-hueco";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

const DIA_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** «mar 20 oct». */
function diaYFecha(iso: string): string {
  return `${DIA_CORTO[parseDate(iso).getUTCDay()]} ${formatShortDate(iso)}`;
}

const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

export interface HuecoAbiertoDelGrupo {
  /** El plan de la semana, si no es el abierto (una semana de la temporada vecina). */
  planId?: string;
  microcycleId: string;
  dia: number;
  fecha: string;
  etiquetaSemana: string;
}

/** El hueco abierto en el modal: su id y el de su plan (el abierto o uno vecino). */
interface HuecoEnModal {
  huecoId: string;
  planId: string;
}

export function SemanasDelGrupo({
  grupoId,
  plan,
  vecinos = SIN_VECINOS,
  lunes,
  mes = null,
  resaltada = null,
  salto = 0,
  verComo,
  onAbrirHueco,
  huecoAbierto,
  horasDe,
}: {
  grupoId: string;
  plan: Activo;
  /** Los planes de las temporadas vecinas: sus semanas salen con su plan. */
  vecinos?: readonly Activo[];
  /** Los lunes de las semanas que se pintan, en orden (las del mes abierto). */
  lunes: readonly string[];
  /** El mes que se ve (`YYYY-MM`): los días de los meses de al lado, apagados. */
  mes?: string | null;
  /** El lunes de la semana tocada en el mapa (con su anillo), o null. */
  resaltada?: string | null;
  /** Ver `useFilaResaltada`. */
  salto?: number;
  /** athleteId a cuyo nivel se pinta (en TODAS las semanas), o null = el grupo. */
  verComo: string | null;
  onAbrirHueco: (h: HuecoAbiertoDelGrupo) => void;
  huecoAbierto: HuecoAbiertoDelGrupo | null;
  /** Las horas que el mapa prevé para la semana de ese lunes, si las conoce. */
  horasDe?: (lunes: string) => number | null;
}) {
  // Cada semana del mes, con SU plan: el abierto manda; si no la tiene, la de un vecino.
  const porLunes = React.useMemo(() => semanasPorLunes([plan, ...vecinos]), [plan, vecinos]);
  // «Ver como Luis» enseña lo que recibe y lo que cambiaste a mano en Luis, plan a plan.
  const vistaDe = React.useMemo(() => {
    const m = new Map<string, { recibe: Record<string, RecibeElAtleta> | null; cambiosDe: ReadonlyMap<string, CambioVisible> }>();
    for (const p of [plan, ...vecinos]) {
      m.set(p.plan.id, {
        recibe: verComo ? (p.recibe[verComo] ?? {}) : null,
        cambiosDe: new Map(p.cambios.filter((c) => c.athleteId === verComo).map((c) => [c.slotId, c] as const)),
      });
    }
    return m;
  }, [plan, vecinos, verComo]);
  const [enModal, setEnModal] = React.useState<HuecoEnModal | null>(null);
  // El hueco del modal, FRESCO del plan (tras «Guardar» la página se vuelve a leer).
  const planDelModal = enModal ? ([plan, ...vecinos].find((p) => p.plan.id === enModal.planId) ?? null) : null;
  const huecoDelModal = planDelModal?.huecos.find((h) => h.id === enModal?.huecoId) ?? null;
  const semanasDelModal = React.useMemo(
    () => (planDelModal ? planDelModal.semanas.map((s) => ({ id: s.id, weekStart: s.weekStart })) : []),
    [planDelModal],
  );
  const { crear } = useCrearSemana({ tipo: "grupo", id: grupoId });

  return (
    <>
      <SemanasConCabecera>
        {lunes.map((l) => {
          const enPlan = porLunes.get(l);
          if (!enPlan) {
            return (
              <SemanaFueraDelPlan
                key={l}
                lunes={l}
                mes={mes}
                // Sin semana: el «＋» la crea y abre el hueco (si nace en otro
                // contenedor —la temporada siguiente—, el mapa se pasa a él).
                onCrear={
                  crear
                    ? (dia) =>
                        crear(dia, (s) => {
                          // Si nace en otro contenedor (la temporada vecina), se queda en
                          // este mes: la página la vuelve a leer con su plan.
                          onAbrirHueco({
                            ...(s.planId !== plan.plan.id ? { planId: s.planId } : {}),
                            microcycleId: s.microcycleId,
                            dia: diaDeLaSemana(s.lunes, dia),
                            fecha: dia,
                            etiquetaSemana: `Semana del ${formatShortDate(s.lunes)}`,
                          });
                        })
                    : undefined
                }
              />
            );
          }
          const vista = vistaDe.get(enPlan.plan.plan.id)!;
          const esElAbierto = enPlan.plan === plan;
          return (
            <SemanaDelGrupoFila
              key={enPlan.s.id}
              grupoId={grupoId}
              plan={enPlan.plan}
              semana={enPlan.s}
              mes={mes}
              resaltada={l === resaltada}
              salto={salto}
              recibe={vista.recibe}
              cambiosDe={vista.cambiosDe}
              onAbrirHueco={esElAbierto ? onAbrirHueco : (h) => onAbrirHueco({ ...h, planId: enPlan.plan.plan.id })}
              huecoAbierto={huecoAbierto}
              horasObjetivo={esElAbierto && horasDe ? horasDe(l) : null}
              onVer={(h) => setEnModal({ huecoId: h.id, planId: enPlan.plan.plan.id })}
            />
          );
        })}
      </SemanasConCabecera>
      <ModalDelHueco
        grupoId={grupoId}
        hueco={huecoDelModal}
        semanas={semanasDelModal}
        carreras={planDelModal?.carrerasDelPlan ?? SIN_CARRERAS}
        verComo={verComo}
        onCerrar={() => setEnModal(null)}
      />
    </>
  );
}

/**
 * Los huecos de un día tal y como se ven (el del grupo, o lo que recibe el
 * atleta con «Ver como»), listos para copiar a TrainingPeaks. Los que no le
 * llegan a ese atleta no se copian.
 */
function huecosParaPegar(
  huecos: readonly HuecoVista[],
  fecha: string,
  recibe: Record<string, RecibeElAtleta> | null,
): HuecoParaPegar[] {
  return huecos.flatMap((h) => {
    const suyo = recibe ? (recibe[h.id] ?? null) : null;
    if (suyo?.noLeLlega) return [];
    const t = tarjetaDeHueco(h, suyo, recibe != null);
    return [
      {
        clave: h.id,
        fecha,
        disciplina: h.disciplina,
        titulo: h.escalera,
        principal: t.texto,
        workoutId: suyo ? suyo.workoutId : h.workoutId,
        duracionPedidaS: h.duracionPedidaS ?? null,
        marcoEditado: h.marcoEditado ?? null,
      },
    ];
  });
}

const SIN_VECINOS: readonly Activo[] = [];
const SIN_CARRERAS: readonly CarreraDelPlanDelGrupo[] = [];

/** Por lunes, la semana y su plan; si dos planes la tuvieran, manda el primero (el abierto). */
export function semanasPorLunes(planes: readonly Activo[]): Map<string, { s: Activo["semanas"][number]; plan: Activo }> {
  const out = new Map<string, { s: Activo["semanas"][number]; plan: Activo }>();
  for (const p of planes) for (const s of p.semanas) if (!out.has(s.weekStart)) out.set(s.weekStart, { s, plan: p });
  return out;
}

/** El día (1 = lunes … 7 = domingo) de `fecha` en la semana del lunes `lunes`. */
function diaDeLaSemana(lunes: string, fecha: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${lunes}T00:00:00Z`)) / 86_400_000) + 1;
}

/** UNA semana del grupo: su cabecera (con el total de lo que se ve debajo) y sus siete días. */
function SemanaDelGrupoFila({
  grupoId,
  plan,
  semana: s,
  mes,
  resaltada,
  salto,
  recibe,
  cambiosDe,
  onAbrirHueco,
  huecoAbierto,
  horasObjetivo,
  onVer,
}: {
  grupoId: string;
  plan: Activo;
  semana: Activo["semanas"][number];
  mes: string | null;
  resaltada: boolean;
  salto: number;
  recibe: Record<string, RecibeElAtleta> | null;
  cambiosDe: ReadonlyMap<string, CambioVisible>;
  onAbrirHueco: (h: HuecoAbiertoDelGrupo) => void;
  huecoAbierto: HuecoAbiertoDelGrupo | null;
  horasObjetivo: number | null;
  onVer: (h: HuecoVista) => void;
}) {
  const fila = useFilaResaltada(resaltada, salto);
  const deLaSemana = React.useMemo(() => plan.huecos.filter((h) => h.microcycleId === s.id), [plan.huecos, s.id]);
  const dias = React.useMemo(() => huecosPorDia(deLaSemana, s.id), [deLaSemana, s.id]);
  // El mismo nado el mismo día N semanas seguidas (lib/grupos/variedad-del-nado.ts).
  const repeticiones = React.useMemo(() => repeticionesDelPlan(plan.huecos), [plan.huecos]);
  // El TOTAL es el de lo que se ve: el del grupo, o lo que recibe Luis.
  const totales = React.useMemo(
    () => (recibe ? totalesComoAtleta(deLaSemana, recibe, cambiosDe) : totalesDeHuecos(deLaSemana)),
    [deLaSemana, recibe, cambiosDe],
  );
  const domingo = shiftIso(s.weekStart, 6);

  return (
    <div ref={fila} data-lunes={s.weekStart} data-resaltada={resaltada} className={CLASE_FILA_DE_SEMANA}>
      <div data-semana-del-grupo={s.id} className={COLUMNAS_SEMANA}>
        <div className={cn(CLASE_CABECERA_DE_SEMANA, s.descarga && "border-dashed")}>
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-sm font-semibold text-foreground">Sem {s.numero}</span>
            <span className="font-mono tabular-nums text-muted-foreground">
              {formatShortDate(s.weekStart)}–{formatShortDate(domingo)}
            </span>
          </div>
          {s.tipo ? (
            <div className="flex flex-wrap items-center gap-1">
              <EtiquetaDeTipoDeSemana etiqueta={s.tipo} descarga={s.descarga} />
            </div>
          ) : null}
          <p className="text-muted-foreground">
            <span className="font-mono tabular-nums text-foreground">{deLaSemana.length}</span>{" "}
            {deLaSemana.length === 1 ? "hueco" : "huecos"}
          </p>
          {deLaSemana.length > 0 ? (
            <BotonCopiar
              etiqueta="Copiar semana"
              texto={() => textoDeHuecos(dias.flatMap((huecos, d) => huecosParaPegar(huecos, shiftIso(s.weekStart, d), recibe)))}
              className="h-6 w-fit px-1.5 text-xs pointer-coarse:h-9"
            />
          ) : null}
          <DuplicarSemanaDelGrupo
            grupoId={grupoId}
            planId={plan.plan.id}
            semana={{ id: s.id, numero: s.numero, weekStart: s.weekStart }}
            huecos={deLaSemana.length}
            huecosDeOrigen={deLaSemana}
          />
          <ResumenDeLaSemana totales={totales} horasObjetivo={horasObjetivo} />
        </div>
        {dias.map((huecos, d) => {
          const dia = d + 1;
          const fecha = shiftIso(s.weekStart, d);
          return (
            <MarcoDelDia
              key={dia}
              date={fecha}
              fueraDelMes={fueraDelMes(fecha, mes)}
              abierto={huecoAbierto?.microcycleId === s.id && huecoAbierto.dia === dia}
              accion={
                huecos.length > 0 ? (
                  <BotonCopiar
                    soloIcono
                    etiqueta="Copiar día"
                    texto={() => textoDeHuecos(huecosParaPegar(huecos, fecha, recibe))}
                    className={CLASE_COPIAR_DIA}
                  />
                ) : null
              }
              onAnadir={() =>
                onAbrirHueco({
                  microcycleId: s.id,
                  dia,
                  fecha,
                  etiquetaSemana: `Sem ${s.numero} · semana del ${formatShortDate(s.weekStart)}`,
                })
              }
            >
              {huecos.map((h) => (
                <TarjetaDeHueco
                  key={h.id}
                  grupoId={grupoId}
                  hueco={h}
                  carreras={plan.carrerasDelPlan}
                  recibe={recibe ? (recibe[h.id] ?? null) : null}
                  verComoAtleta={recibe != null}
                  cambio={cambiosDe.get(h.id) ?? null}
                  repeticion={repeticiones.get(h.id) ?? null}
                  onVer={onVer}
                />
              ))}
            </MarcoDelDia>
          );
        })}
      </div>
    </div>
  );
}

function TarjetaDeHueco({
  grupoId,
  hueco,
  carreras,
  recibe,
  verComoAtleta,
  cambio,
  repeticion,
  onVer,
}: {
  grupoId: string;
  hueco: HuecoVista;
  /** Carreras de sus miembros en el plan: «solo para los que van a X». */
  carreras: readonly CarreraDelPlanDelGrupo[];
  recibe: RecibeElAtleta | null;
  verComoAtleta: boolean;
  /** Con «ver como», lo que cambiaste a mano en ese atleta sobre este hueco. */
  cambio: CambioVisible | null;
  /** El mismo nado el mismo día varias semanas seguidas (solo si avisa). */
  repeticion: RepeticionDelNado | null;
  onVer: (h: HuecoVista) => void;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const t = tarjetaDeHueco(hueco, recibe, verComoAtleta);

  function hacer(accion: () => Promise<{ ok: boolean; error?: string }>, ok: string, deshacer?: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      const r = await accion();
      if (!r.ok) {
        toast.error(r.error ?? "No se pudo guardar.");
        return;
      }
      toast.success(ok, {
        description: "Pendiente de aplicar",
        action: deshacer
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacer().then((d) => {
                  if (!d.ok) toast.error(d.error ?? "No se pudo deshacer.");
                  router.refresh();
                });
              },
            }
          : undefined,
      });
      router.refresh();
    });
  }

  const soloPara = hueco.carreraId ? (carreras.find((c) => c.id === hueco.carreraId) ?? null) : null;
  const suyo = verComoAtleta && recibe ? recibe : null;
  const ver = () => onVer(hueco);

  return (
    <div
      data-hueco={hueco.id}
      className={cn(
        CLASE_TARJETA_DE_SESION,
        hueco.fijado && "border-violet-500/40",
        t.noLeLlega && "opacity-60",
        pendiente && "pointer-events-none opacity-50",
      )}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={ver}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            ver();
          }
        }}
        aria-label={`Ver el entreno: ${t.texto.slice(0, 80)}`}
        data-ayuda="hueco-tarjeta"
        className={cn("flex min-w-0 flex-col gap-1 focus-visible:outline-none", t.noLeLlega && "line-through")}
      >
        <WorkoutCardBody
          discCode={t.disciplina}
          icono={
            t.disciplina === "gimnasio" ? (
              <span className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground" role="img" aria-label="Fuerza">
                <Dumbbell className="size-3" aria-hidden="true" />
              </span>
            ) : null
          }
          zoneCode={t.zona ?? undefined}
          target={t.medida}
          desc={t.texto}
        />
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {t.fijado ? (
          <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/10 px-1 py-px text-[10px] font-medium text-violet-700 dark:text-violet-300">
            <Pin className="size-2.5" aria-hidden="true" />
            fijado
          </span>
        ) : t.peldano ? (
          // Entero y sin pasar el ratón: «peldaño 3/8 · N5» parte en dos líneas si no cabe.
          <span className="min-w-0 break-words font-mono text-[10px] leading-tight tabular-nums text-muted-foreground">
            {t.peldano}
          </span>
        ) : null}
        {repeticion?.avisa && !verComoAtleta ? (
          <span
            data-testid="aviso-repeticion"
            aria-label={`El mismo nado ${repeticion.semanasSeguidas} semanas seguidas`}
            className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1 py-px text-[10px] font-medium text-amber-800 dark:text-amber-200"
          >
            <Repeat className="size-2.5" aria-hidden="true" />
            {repeticion.semanasSeguidas} sem
          </span>
        ) : null}
        {hueco.carreraId ? (
          <span className="inline-flex min-w-0 items-center gap-0.5 rounded bg-rose-500/10 px-1 py-px text-[10px] font-medium text-rose-800 dark:text-rose-200">
            <Trophy className="size-2.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{soloPara ? `${soloPara.nombre} (${soloPara.van.length})` : "carrera"}</span>
          </span>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="touch-target ml-auto flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Acciones del hueco ${hueco.tituloVisible}`}
                disabled={pendiente}
              />
            }
          >
            {pendiente ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <MoreHorizontal className="size-3.5" aria-hidden="true" />}
          </DropdownMenuTrigger>
          {/* Ancho para que nada se parta ni se esconda (iPad): los días en una
              fila de 7 botones táctiles, y cada opción en una línea. */}
          <DropdownMenuContent
            align="end"
            data-testid="acciones-del-hueco"
            className="w-max min-w-84 max-w-[min(40rem,calc(100vw-2rem))] [&_[role=menuitem]]:whitespace-nowrap"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>Pasar al</DropdownMenuLabel>
              <div className="grid grid-cols-7 gap-0.5">
                {DIAS_LARGOS.map((d, i) => (
                  <DropdownMenuItem
                    key={d}
                    disabled={i + 1 === hueco.dia}
                    aria-label={`Pasar al ${d}`}
                    className="min-h-9 justify-center px-0 data-disabled:bg-muted"
                    onClick={() =>
                      hacer(
                        () => cambiarHuecoAction(grupoId, hueco.id, { dia: i + 1 }),
                        `Pasado al ${d}`,
                        () => cambiarHuecoAction(grupoId, hueco.id, { dia: hueco.dia }),
                      )
                    }
                  >
                    {d.slice(0, 3)}
                  </DropdownMenuItem>
                ))}
              </div>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {hueco.workoutId != null ? (
              <DropdownMenuItem
                onClick={() =>
                  hacer(
                    () => cambiarHuecoAction(grupoId, hueco.id, { fijado: !hueco.fijado }),
                    hueco.fijado ? "Cada atleta, a su nivel" : "Fijado: el mismo para todos",
                    () => cambiarHuecoAction(grupoId, hueco.id, { fijado: hueco.fijado }),
                  )
                }
              >
                {hueco.fijado ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
                {hueco.fijado ? "Cada atleta a su nivel" : "Fijar: el mismo para todos"}
              </DropdownMenuItem>
            ) : null}
            {carreras.length > 0 || hueco.carreraId ? (
              <>
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Para quién</DropdownMenuLabel>
                </DropdownMenuGroup>
                {hueco.carreraId ? (
                  <DropdownMenuItem
                    onClick={() =>
                      hacer(
                        () => cambiarHuecoAction(grupoId, hueco.id, { carreraId: null }),
                        "Para todo el grupo",
                        () => cambiarHuecoAction(grupoId, hueco.id, { carreraId: hueco.carreraId ?? null }),
                      )
                    }
                  >
                    <Users aria-hidden="true" />
                    Todo el grupo
                  </DropdownMenuItem>
                ) : null}
                {carreras
                  .filter((c) => c.id !== hueco.carreraId)
                  .map((c) => (
                    <DropdownMenuItem
                      key={c.id}
                      onClick={() =>
                        hacer(
                          () => cambiarHuecoAction(grupoId, hueco.id, { carreraId: c.id }),
                          `Solo para los ${c.van.length} que van a ${c.nombre}`,
                          () => cambiarHuecoAction(grupoId, hueco.id, { carreraId: hueco.carreraId ?? null }),
                        )
                      }
                    >
                      <Trophy aria-hidden="true" />
                      <span className="min-w-0 truncate">
                        Solo los que van a {c.nombre} ({c.van.length})
                      </span>
                    </DropdownMenuItem>
                  ))}
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() =>
                hacer(
                  () => quitarHuecoAction(grupoId, hueco.id),
                  "Hueco quitado",
                  () => quitarHuecoAction(grupoId, hueco.id, true),
                )
              }
            >
              <Trash2 aria-hidden="true" />
              Quitar del grupo
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {suyo?.nota ? (
        <p className="rounded bg-amber-500/10 px-1 py-0.5 text-[10px] leading-tight text-amber-800 dark:text-amber-200">{suyo.nota}</p>
      ) : null}
      {suyo?.enSuPlan ? (
        <p className="rounded bg-amber-500/10 px-1 py-0.5 text-[10px] leading-tight text-amber-800 dark:text-amber-200">
          En su plan: {diaYFecha(suyo.enSuPlan.fecha)}
          {suyo.enSuPlan.aviso ? ` — ${suyo.enSuPlan.aviso}` : ""}
        </p>
      ) : null}
      {hueco.notas ? <p className="text-[10px] italic leading-tight text-muted-foreground">{hueco.notas}</p> : null}
      {cambio ? (
        <p
          className={cn(
            "rounded px-1 py-0.5 text-[10px] leading-tight",
            cambio.conflicto ? "bg-amber-500/15 text-amber-900 dark:text-amber-100" : "bg-violet-500/15 text-violet-900 dark:text-violet-100",
          )}
        >
          {cambio.frase}
        </p>
      ) : null}
    </div>
  );
}
