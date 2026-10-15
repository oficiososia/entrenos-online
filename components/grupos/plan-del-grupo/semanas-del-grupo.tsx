"use client";

/**
 * semanas-del-grupo.tsx — UNA SEMANA del plan del grupo, la que se abre debajo
 * del mapa de temporada al tocarla: su cabecera (número, fechas, fase, tipo y
 * huecos) y debajo lunes…domingo a todo el ancho, varias sesiones por día y un
 * «＋» siempre visible en cada día. Lo que cambia es lo que hay en cada día: HUECOS
 * del grupo, que se ven como su escalera y su peldaño («Series de umbral ·
 * peldaño 3 de 8 · N5»); con «Ver como Luis», el entreno concreto que Luis
 * recibe a su nivel.
 *
 * Cada hueco tiene sus acciones a la vista (iPad, sin hover): pasarlo a otro
 * día, fijarlo (el mismo entreno para todos) o soltarlo (cada uno a su nivel),
 * dejarlo «solo para los que van a X» (el subgrupo de una carrera: el mismo
 * entreno para los que comparten esa carrera) y quitarlo (con «Deshacer»). Nada de esto llega a los atletas hasta
 * «Aplicar». Lo monta `plan-del-grupo.tsx` (la pestaña Temporada del grupo).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, MoreHorizontal, Pin, PinOff, Plus, Trash2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { addDays, formatDate, formatShortDate, parseDate, todayIso } from "@/lib/periodization/utils";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isDisciplineCode, isZoneCode } from "@/lib/workouts/codigos";
import type {
  CambioVisible,
  CarreraDelPlanDelGrupo,
  HuecoVista,
  PlanDelGrupoLeido,
  RecibeElAtleta,
} from "@/lib/grupos/plan-del-grupo-queries";
import { cambiarHuecoAction, quitarHuecoAction } from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

const DIA_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** «mar 20 oct». */
function diaYFecha(iso: string): string {
  return `${DIA_CORTO[parseDate(iso).getUTCDay()]} ${formatShortDate(iso)}`;
}

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;
/** Los siete días de la semana abierta, a todo el ancho (cabe en el iPad en vertical). */
const SIETE_DIAS = "grid grid-cols-7 gap-1";
const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

export interface HuecoAbiertoDelGrupo {
  microcycleId: string;
  dia: number;
  fecha: string;
  etiquetaSemana: string;
}

export function SemanasDelGrupo({
  grupoId,
  plan,
  semanaId,
  verComo,
  onAbrirHueco,
  huecoAbierto,
}: {
  grupoId: string;
  plan: Activo;
  /** La semana (microciclo) que se pinta. */
  semanaId: string;
  /** athleteId a cuyo nivel se pinta, o null = el grupo. */
  verComo: string | null;
  onAbrirHueco: (h: HuecoAbiertoDelGrupo) => void;
  huecoAbierto: HuecoAbiertoDelGrupo | null;
}) {
  const porSemanaYDia = React.useMemo(() => {
    const m = new Map<string, HuecoVista[]>();
    for (const h of plan.huecos) {
      const k = `${h.microcycleId}|${h.dia}`;
      m.set(k, [...(m.get(k) ?? []), h]);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.orden - b.orden || a.id.localeCompare(b.id));
    return m;
  }, [plan.huecos]);
  const recibe = verComo ? (plan.recibe[verComo] ?? {}) : null;
  // «Ver como Luis» enseña también lo que cambiaste a mano en Luis, en su hueco.
  const cambiosDe = React.useMemo(
    () => new Map(plan.cambios.filter((c) => c.athleteId === verComo).map((c) => [c.slotId, c] as const)),
    [plan.cambios, verComo],
  );
  const hoy = todayIso();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {plan.semanas.filter((s) => s.id === semanaId).map((s) => {
        const domingo = formatDate(addDays(parseDate(s.weekStart), 6));
        const vivida = domingo < hoy;
        const n = plan.huecos.filter((h) => h.microcycleId === s.id).length;
        return (
          <div key={s.id} className="flex min-w-0 flex-col gap-1.5" data-semana-del-grupo={s.id}>
            <div
              className={cn(
                "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-muted/30 px-2 py-1.5 text-xs",
                s.descarga && "border-dashed",
                vivida && "opacity-60",
              )}
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="text-sm font-semibold text-foreground">Sem {s.numero}</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {formatShortDate(s.weekStart)}–{formatShortDate(domingo)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {s.fase ? <span className="text-muted-foreground">{s.fase}</span> : null}
                {s.tipo ? (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider",
                      s.descarga ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-foreground/80",
                    )}
                  >
                    {s.tipo}
                  </span>
                ) : null}
              </div>
              <p className="text-muted-foreground">
                <span className="font-mono tabular-nums text-foreground">{n}</span> {n === 1 ? "hueco" : "huecos"}
                {vivida ? " · ya pasó" : ""}
              </p>
            </div>
            <div className={cn(SIETE_DIAS, "text-xs text-muted-foreground")}>
              {DIAS.map((d) => (
                <span key={d} className="text-center font-medium">
                  {d}
                </span>
              ))}
            </div>
            <div className={SIETE_DIAS}>
              {Array.from({ length: 7 }, (_, i) => {
                const dia = i + 1;
                const fecha = formatDate(addDays(parseDate(s.weekStart), i));
                const huecos = porSemanaYDia.get(`${s.id}|${dia}`) ?? [];
                const abierto = huecoAbierto?.microcycleId === s.id && huecoAbierto.dia === dia;
                return (
                  <div
                    key={dia}
                    className={cn(
                      "flex min-h-[88px] min-w-0 flex-col gap-1 rounded-md border border-border bg-card p-1.5",
                      fecha < hoy && "bg-muted/40",
                      abierto && "border-primary ring-2 ring-primary/30",
                    )}
                  >
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">{parseDate(fecha).getUTCDate()}</span>
                    {huecos.map((h) => (
                      <TarjetaDeHueco
                        key={h.id}
                        grupoId={grupoId}
                        hueco={h}
                        carreras={plan.carrerasDelPlan}
                        recibe={recibe ? (recibe[h.id] ?? null) : null}
                        verComoAtleta={recibe != null}
                        cambio={cambiosDe.get(h.id) ?? null}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirHueco({
                          microcycleId: s.id,
                          dia,
                          fecha,
                          etiquetaSemana: `Sem ${s.numero} · ${DIAS_LARGOS[i]} ${formatShortDate(fecha)}`,
                        })
                      }
                      aria-label={`Añadir hueco el ${DIAS_LARGOS[i]} de la semana ${s.numero}`}
                      aria-expanded={abierto}
                      className={cn(
                        "mt-auto flex min-h-8 items-center justify-center gap-1 rounded border border-dashed border-border py-1 pointer-coarse:min-h-11 text-xs text-muted-foreground transition-colors hover:border-primary hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        abierto && "border-primary text-foreground",
                      )}
                    >
                      <Plus className="size-3" aria-hidden="true" />
                      <span className="sr-only sm:not-sr-only">Añadir</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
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
}: {
  grupoId: string;
  hueco: HuecoVista;
  /** Carreras de sus miembros en el plan: «solo para los que van a X». */
  carreras: readonly CarreraDelPlanDelGrupo[];
  recibe: RecibeElAtleta | null;
  verComoAtleta: boolean;
  /** Con «ver como», lo que cambiaste a mano en ese atleta sobre este hueco. */
  cambio: CambioVisible | null;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();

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

  const titulo = verComoAtleta ? (recibe?.titulo ?? hueco.tituloVisible) : hueco.tituloVisible;
  const soloPara = hueco.carreraId ? (carreras.find((c) => c.id === hueco.carreraId) ?? null) : null;
  const linea = verComoAtleta ? recibe?.texto : hueco.textoEscalera;

  return (
    <div
      data-hueco={hueco.id}
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-md border bg-background p-1.5 text-xs",
        hueco.fijado ? "border-violet-500/40" : "border-border",
        pendiente && "opacity-60",
      )}
    >
      <div className="flex items-center gap-1">
        {isDisciplineCode(hueco.disciplina) ? (
          <DisciplineBadge code={hueco.disciplina} size="sm" showLabel={false} />
        ) : (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">
            {hueco.disciplina === "gimnasio" ? "Fuerza" : hueco.disciplina}
          </span>
        )}
        {hueco.zona && isZoneCode(hueco.zona) ? <ZoneBadge code={hueco.zona} size="sm" /> : null}
        {hueco.fijado ? <Pin className="size-3 text-violet-600 dark:text-violet-300" aria-label="Fijado: el mismo para todos" /> : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="touch-target ml-auto flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Acciones del hueco ${hueco.tituloVisible}`}
                disabled={pendiente}
              />
            }
          >
            {pendiente ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <MoreHorizontal className="size-3.5" aria-hidden="true" />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {DIAS_LARGOS.map((d, i) =>
              i + 1 === hueco.dia ? null : (
                <DropdownMenuItem
                  key={d}
                  onClick={() =>
                    hacer(
                      () => cambiarHuecoAction(grupoId, hueco.id, { dia: i + 1 }),
                      `Pasado al ${d}`,
                      () => cambiarHuecoAction(grupoId, hueco.id, { dia: hueco.dia }),
                    )
                  }
                >
                  Pasar al {d}
                </DropdownMenuItem>
              ),
            )}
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
                      Solo los que van a {c.nombre} ({c.van.length})
                    </DropdownMenuItem>
                  ))}
                <DropdownMenuSeparator />
              </>
            ) : null}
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
      {soloPara || hueco.carreraId ? (
        <p className="rounded bg-rose-500/10 px-1 py-0.5 text-[11px] text-rose-900 dark:text-rose-100">
          Solo {soloPara ? `los ${soloPara.van.length} que van a ${soloPara.nombre}` : "los de una carrera"}
        </p>
      ) : null}
      <p className={cn("line-clamp-3 break-words leading-snug text-foreground", verComoAtleta && recibe?.noLeLlega && "line-through opacity-60")}>
        {titulo}
      </p>
      {hueco.escalera && !verComoAtleta ? (
        <p className="truncate text-[11px] text-muted-foreground" title={hueco.escalera}>
          {hueco.escalera}
        </p>
      ) : null}
      {linea ? <p className="text-[11px] text-muted-foreground">{linea}</p> : null}
      {verComoAtleta && recibe?.nota ? (
        <p className="rounded bg-amber-500/10 px-1 py-0.5 text-[11px] text-amber-800 dark:text-amber-200">{recibe.nota}</p>
      ) : null}
      {verComoAtleta && recibe?.enSuPlan ? (
        <p
          className="rounded bg-amber-500/10 px-1 py-0.5 text-[11px] text-amber-800 dark:text-amber-200"
          title={recibe.enSuPlan.aviso ?? undefined}
        >
          En su plan: {diaYFecha(recibe.enSuPlan.fecha)}
          {recibe.enSuPlan.aviso ? ` — ${recibe.enSuPlan.aviso}` : ""}
        </p>
      ) : null}
      {hueco.notas ? <p className="text-[11px] italic text-muted-foreground">{hueco.notas}</p> : null}
      {cambio ? (
        <p
          className={cn(
            "rounded px-1 py-0.5 text-[11px]",
            cambio.conflicto
              ? "bg-amber-500/15 text-amber-900 dark:text-amber-100"
              : "bg-violet-500/15 text-violet-900 dark:text-violet-100",
          )}
        >
          {cambio.frase}
        </p>
      ) : null}
    </div>
  );
}
