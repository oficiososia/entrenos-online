"use client";

/**
 * semanas-del-grupo.tsx — UNA SEMANA del plan del grupo, la que se abre debajo
 * del mapa de temporada al tocarla. Es la MISMA fila que la semana de un
 * atleta (`microcycle-grid.tsx`): el marco con la cabecera de días
 * (`SemanasConCabecera`), la cabecera de la semana a la izquierda (número,
 * fechas, tipo, huecos y «Duplicar»), los siete días (`MarcoDelDia`, varias
 * sesiones por día en su `orden` y el «＋» siempre visible), y la columna de
 * TOTAL a la derecha (`ResumenDeLaSemana`, con la cuenta de sus huecos y las
 * horas que el mapa prevé para la semana).
 *
 * Lo que hay en cada día son HUECOS del grupo (escalera + peldaño), pintados
 * con el cuerpo de la tarjeta de una sesión (`WorkoutCardBody`) a través de
 * `tarjetaDeHueco` (lib/grupos/semana-del-grupo.ts), y con lo suyo a la vista:
 * el peldaño, «fijado», «solo los que van a X» y su menú (pasar a otro día,
 * fijar o soltar, para quién, quitar con «Deshacer»). Tocar la tarjeta abre el
 * entreno entero. Con «Ver como Luis», lo que Luis recibe a su nivel. Nada de
 * esto llega a los atletas hasta «Aplicar». Lo monta `plan-del-grupo.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dumbbell, Loader2, MoreHorizontal, Pin, PinOff, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { formatShortDate, parseDate, shiftIso } from "@/lib/periodization/utils";
import { huecosPorDia, tarjetaDeHueco, totalesComoAtleta, totalesDeHuecos } from "@/lib/grupos/semana-del-grupo";
import {
  CLASE_CABECERA_DE_SEMANA,
  COLUMNAS_SEMANA,
  EtiquetaDeTipoDeSemana,
  SemanasConCabecera,
} from "@/components/periodization/microcycle-grid";
import { MarcoDelDia } from "@/components/periodization/day-cell";
import { CLASE_TARJETA_DE_SESION, WorkoutCardBody } from "@/components/periodization/assignment-card";
import { ResumenDeLaSemana } from "@/components/periodization/resumen-de-la-semana";
import { EntrenoEntero } from "@/components/periodization/entreno-entero";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { DuplicarSemanaDelGrupo } from "./duplicar-semana-del-grupo";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

const DIA_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** «mar 20 oct». */
function diaYFecha(iso: string): string {
  return `${DIA_CORTO[parseDate(iso).getUTCDay()]} ${formatShortDate(iso)}`;
}

const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

export interface HuecoAbiertoDelGrupo {
  microcycleId: string;
  dia: number;
  fecha: string;
  etiquetaSemana: string;
}

/** El hueco cuyo entreno entero se está viendo. */
interface HuecoEnDetalle {
  hueco: HuecoVista;
  workoutId: number | null;
  texto: string;
  peldano: string | null;
  duracionS: number | null;
  metros: number | null;
}

export function SemanasDelGrupo({
  grupoId,
  plan,
  semanaId,
  verComo,
  onAbrirHueco,
  huecoAbierto,
  horasObjetivo = null,
}: {
  grupoId: string;
  plan: Activo;
  /** La semana (microciclo) que se pinta. */
  semanaId: string;
  /** athleteId a cuyo nivel se pinta, o null = el grupo. */
  verComo: string | null;
  onAbrirHueco: (h: HuecoAbiertoDelGrupo) => void;
  huecoAbierto: HuecoAbiertoDelGrupo | null;
  /** Las horas que el mapa prevé para esta semana, si las conoce. */
  horasObjetivo?: number | null;
}) {
  const ordenadas = React.useMemo(() => [...plan.semanas].sort((a, b) => a.weekStart.localeCompare(b.weekStart)), [plan.semanas]);
  const i = ordenadas.findIndex((s) => s.id === semanaId);
  const s = i >= 0 ? ordenadas[i]! : null;
  const deLaSemana = React.useMemo(() => plan.huecos.filter((h) => h.microcycleId === semanaId), [plan.huecos, semanaId]);
  const dias = React.useMemo(() => huecosPorDia(deLaSemana, semanaId), [deLaSemana, semanaId]);
  const recibe = verComo ? (plan.recibe[verComo] ?? {}) : null;
  // «Ver como Luis» enseña también lo que cambiaste a mano en Luis, en su hueco.
  const cambiosDe = React.useMemo(
    () => new Map(plan.cambios.filter((c) => c.athleteId === verComo).map((c) => [c.slotId, c] as const)),
    [plan.cambios, verComo],
  );
  // El TOTAL es el de lo que se ve: el del grupo, o lo que recibe Luis.
  const totales = React.useMemo(
    () => (recibe ? totalesComoAtleta(deLaSemana, recibe, cambiosDe) : totalesDeHuecos(deLaSemana)),
    [deLaSemana, recibe, cambiosDe],
  );
  const [detalle, setDetalle] = React.useState<HuecoEnDetalle | null>(null);

  if (!s) return null;
  const domingo = shiftIso(s.weekStart, 6);

  return (
    <>
      <SemanasConCabecera>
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
            <DuplicarSemanaDelGrupo
              grupoId={grupoId}
              planId={plan.plan.id}
              semana={{ id: s.id, numero: s.numero, weekStart: s.weekStart }}
              huecos={deLaSemana.length}
              semanasDespues={ordenadas.length - i - 1}
            />
          </div>
          {dias.map((huecos, d) => {
            const dia = d + 1;
            const fecha = shiftIso(s.weekStart, d);
            return (
              <MarcoDelDia
                key={dia}
                date={fecha}
                abierto={huecoAbierto?.microcycleId === s.id && huecoAbierto.dia === dia}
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
                    onVer={setDetalle}
                  />
                ))}
              </MarcoDelDia>
            );
          })}
          <ResumenDeLaSemana totales={totales} horasObjetivo={horasObjetivo} />
        </div>
      </SemanasConCabecera>
      <EntrenoDelHueco detalle={detalle} onCerrar={() => setDetalle(null)} />
    </>
  );
}

function TarjetaDeHueco({
  grupoId,
  hueco,
  carreras,
  recibe,
  verComoAtleta,
  cambio,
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
  onVer: (d: HuecoEnDetalle) => void;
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
  const ver = () =>
    onVer({
      hueco,
      workoutId: suyo ? suyo.workoutId : hueco.workoutId,
      texto: t.texto,
      peldano: t.peldano,
      duracionS: suyo ? (suyo.duracionS ?? null) : hueco.duracionS,
      metros: suyo ? (suyo.metros ?? null) : hueco.metros,
    });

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

/** El entreno ENTERO de un hueco (el de referencia, o el que recibe con «ver como»). */
function EntrenoDelHueco({ detalle, onCerrar }: { detalle: HuecoEnDetalle | null; onCerrar: () => void }) {
  return (
    <Dialog open={detalle != null} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        {detalle ? (
          <>
            <DialogHeader>
              <DialogTitle className="line-clamp-2 font-mono text-sm">{detalle.texto}</DialogTitle>
              <DialogDescription>
                {[detalle.hueco.escalera, detalle.peldano, diaYFecha(shiftIso(detalle.hueco.weekStart, detalle.hueco.dia - 1))]
                  .filter(Boolean)
                  .join(" · ")}
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto">
              <EntrenoEntero
                workoutId={detalle.workoutId}
                descripcion={detalle.texto}
                duracionS={detalle.duracionS}
                volumenM={detalle.metros}
                tss={null}
              />
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
