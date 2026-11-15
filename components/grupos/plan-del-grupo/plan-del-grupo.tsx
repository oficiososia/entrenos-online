"use client";

/**
 * plan-del-grupo.tsx — LA PESTAÑA TEMPORADA del grupo (`?tab=temporada` de
 * `/athletes/grupos/[id]`): EL MAPA DE TEMPORADA (`MapaDeTemporada`), único
 * sitio donde se planifica el grupo desde el 15-oct-2026 («el plan de
 * temporada y el mapa son prácticamente lo mismo: dejaría el mapa»), y DEBAJO
 * de su tabla un MES (16-oct, como el calendario de TP; el mes y la semana
 * resaltada los lleva el mapa): sus semanas apiladas, cada una la misma fila
 * que la semana de un atleta con sus huecos y su total bajo la cabecera
 * (`semanas-del-grupo.tsx`, con las horas que el mapa prevé para cada una),
 * «Añadir» (el panel del hueco), «Ver como» cada atleta (en todas las semanas
 * del mes), «Aplicar a los atletas» con vista previa (`aplicar-dialogo.tsx`),
 * deshacer la última versión y los cambios individuales de sus atletas con
 * los conflictos para decidir.
 *
 * La lectura del plan (`leerPlanDelGrupo`) va aparte del mapa: si está
 * pendiente de activar o falla, se dice encima del mapa. El mes solo se
 * abre si el mapa enseña ESE plan ya guardado (no un borrador nuevo).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CornerUpLeft, Loader2, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PlanDelGrupoLeido } from "@/lib/grupos/plan-del-grupo-queries";
import {
  deshacerAplicacionAction,
  mantenerElMioAction,
  volverALoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import {
  MapaDeTemporada,
  type MesAbierto,
  type PropsDelMapa,
} from "@/components/periodization/mapa-temporada/mapa-de-temporada";
import { AplicarDialogo } from "./aplicar-dialogo";
import { PanelHuecoDelGrupo } from "./panel-hueco-grupo";
import { SemanasDelGrupo, type HuecoAbiertoDelGrupo } from "./semanas-del-grupo";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;
type PropsDelMapaDelGrupo = Omit<PropsDelMapa, "filasDelMes">;

export function PlanDelGrupo({
  grupoId,
  plan,
  planesVecinos = [],
  alta,
  mapa,
  claveDelMapa,
}: {
  grupoId: string;
  plan: PlanDelGrupoLeido;
  /** Los planes de las temporadas vecinas: sus semanas salen en el mes que cruza el 1-nov. */
  planesVecinos?: Activo[];
  /** Atletas que acaban de entrar (de «Mover a grupo»): abre su vista previa. */
  alta?: string[] | null;
  /** El mapa de temporada del grupo, tal como lo monta la página. */
  mapa: PropsDelMapaDelGrupo;
  /** Cambia con el plan abierto (o el borrador nuevo): el mapa vuelve a empezar. */
  claveDelMapa: string;
}) {
  const activo = plan.estado === "activo" ? plan : null;
  // El mes se abre solo sobre ESTE plan, ya guardado.
  const mismoPlan = activo != null && !mapa.nuevo && mapa.datos.plan?.id === activo.plan.id;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {plan.estado === "pendiente" ? (
        <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
          <p className="font-medium">Plan del grupo · pendiente de activar</p>
          <p className="mt-1 text-muted-foreground">
            Falta la migración <code className="font-mono">20261013200100_plan_del_grupo</code>.
          </p>
        </div>
      ) : plan.estado === "error" ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No se pudo leer el plan del grupo</p>
          <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({plan.mensaje})</p>
        </div>
      ) : null}
      {activo && mismoPlan ? (
        <ConPlan key={claveDelMapa} grupoId={grupoId} plan={activo} vecinos={planesVecinos} alta={alta ?? null} mapa={mapa} />
      ) : (
        <MapaDeTemporada key={claveDelMapa} {...mapa} />
      )}
    </div>
  );
}

function ConPlan({
  grupoId,
  plan,
  vecinos,
  alta,
  mapa,
}: {
  grupoId: string;
  plan: Activo;
  vecinos: Activo[];
  alta: string[] | null;
  mapa: PropsDelMapaDelGrupo;
}) {
  const router = useRouter();
  const [verComo, setVerComo] = React.useState<string | null>(null);
  const [hueco, setHueco] = React.useState<HuecoAbiertoDelGrupo | null>(null);
  const [aplicar, setAplicar] = React.useState<{ abierto: boolean; solo: string[] | null }>({
    abierto: alta != null && alta.length > 0,
    solo: alta,
  });
  const [deshaciendo, startDeshacer] = React.useTransition();
  const ultima = plan.ultimaAplicacion;
  // Tras aplicar, la versión nueva tarda en llegar: se dice hasta que llega.
  const [actualizando, setActualizando] = React.useState(false);
  const versionVista = ultima ? `${ultima.id}:${ultima.deshecha}` : "";
  // Llega la versión nueva → se deja de decir «actualizando» (ajuste de estado
  // durante el render, sin efecto).
  const [versionAnterior, setVersionAnterior] = React.useState(versionVista);
  if (versionAnterior !== versionVista) {
    setVersionAnterior(versionVista);
    setActualizando(false);
  }
  React.useEffect(() => {
    if (!actualizando) return;
    const t = setTimeout(() => setActualizando(false), 30_000);
    return () => clearTimeout(t);
  }, [actualizando]);
  const conflictos = plan.cambios.filter((c) => c.conflicto).length;

  const filasDelMes = (abierto: MesAbierto) => {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {plan.miembros.length > 0 ? (
            <div role="group" aria-label="Ver como" className="mr-auto flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-foreground/70">Ver como</span>
              <Button
                size="sm"
                className="pointer-coarse:min-h-11"
                variant={verComo == null ? "default" : "outline"}
                onClick={() => setVerComo(null)}
                aria-pressed={verComo == null}
              >
                El grupo
              </Button>
              {plan.miembros.map((m) => (
                <Button
                  key={m.athleteId}
                  size="sm"
                  className="pointer-coarse:min-h-11"
                  variant={verComo === m.athleteId ? "default" : "outline"}
                  onClick={() => setVerComo(m.athleteId)}
                  aria-pressed={verComo === m.athleteId}
                >
                  {m.nombre}
                </Button>
              ))}
            </div>
          ) : (
            <span className="mr-auto text-sm text-muted-foreground">Sin atletas</span>
          )}
          <span className={cn("font-mono text-xs tabular-nums text-muted-foreground", actualizando && "opacity-60")} aria-live="polite">
            {actualizando
              ? "Actualizando…"
              : `${ultima ? `v${ultima.version}${ultima.deshecha ? " deshecha" : ""}` : "Sin aplicar"}${plan.pendientesDeAplicar > 0 ? ` · ${plan.pendientesDeAplicar} ${plan.pendientesDeAplicar === 1 ? "hueco" : "huecos"} sin aplicar` : ""}`}
          </span>
          {ultima && !ultima.deshecha ? (
            <Button
              variant="ghost"
              className="pointer-coarse:min-h-11"
              disabled={deshaciendo}
              data-ayuda="grupo-deshacer"
              onClick={() =>
                startDeshacer(async () => {
                  const r = await deshacerAplicacionAction(grupoId, ultima.id);
                  if (!r.ok) toast.error(r.error);
                  else {
                    toast.success(`Deshecha la versión ${ultima.version}`, {
                      description: r.data.errores.length > 0 ? r.data.errores.join(" · ") : undefined,
                    });
                    router.refresh();
                  }
                })
              }
            >
              {deshaciendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Undo2 aria-hidden="true" />}
              Deshacer versión {ultima.version}
            </Button>
          ) : null}
          <Button
            className="pointer-coarse:min-h-11"
            onClick={() => setAplicar({ abierto: true, solo: null })}
            disabled={plan.miembros.length === 0}
            data-ayuda="grupo-aplicar"
          >
            <Send aria-hidden="true" />
            Aplicar a los atletas
            {plan.pendientesDeAplicar > 0 ? (
              <span
                className="rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums"
                title={`${plan.pendientesDeAplicar} ${plan.pendientesDeAplicar === 1 ? "hueco cambiado" : "huecos cambiados"} del grupo; la vista previa cuenta los entrenos de cada atleta`}
              >
                {plan.pendientesDeAplicar}
              </span>
            ) : null}
          </Button>
        </div>

        {plan.cambios.length > 0 ? <CambiosIndividuales cambios={plan.cambios} conflictos={conflictos} /> : null}

        <SemanasDelGrupo
          grupoId={grupoId}
          plan={plan}
          vecinos={vecinos}
          lunes={abierto.lunes}
          mes={abierto.mes}
          resaltada={abierto.resaltada}
          salto={abierto.salto}
          verComo={verComo}
          onAbrirHueco={setHueco}
          huecoAbierto={hueco}
          horasDe={abierto.horasDe}
        />
      </div>
    );
  };

  return (
    <>
      <MapaDeTemporada {...mapa} filasDelMes={filasDelMes} />
      <PanelHuecoDelGrupo hueco={hueco} onClose={() => setHueco(null)} grupoId={grupoId} planId={hueco?.planId ?? plan.plan.id} />
      <AplicarDialogo
        abierto={aplicar.abierto}
        onCerrar={() => {
          setAplicar({ abierto: false, solo: null });
          if (alta) router.replace(`/athletes/grupos/${grupoId}?tab=temporada`);
        }}
        grupoId={grupoId}
        planId={plan.plan.id}
        soloAtletas={aplicar.solo}
        onAplicada={() => setActualizando(true)}
      />
    </>
  );
}

function CambiosIndividuales({ cambios, conflictos }: { cambios: Activo["cambios"]; conflictos: number }) {
  return (
    <section
      aria-label="Cambios individuales"
      data-ayuda="grupo-cambios"
      className={cn(
        "rounded-lg border px-3 py-2.5",
        conflictos > 0 ? "border-amber-500/50 bg-amber-500/5" : "border-border bg-muted/20",
      )}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">
            {cambios.length} cambio{cambios.length === 1 ? "" : "s"} individual{cambios.length === 1 ? "" : "es"}
          </span>
          {conflictos > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
              <AlertTriangle className="size-3" aria-hidden="true" />
              {conflictos} por decidir
            </span>
          ) : null}
      </div>
      <ul className="mt-2 flex flex-col gap-1.5">
          {cambios.map((c) => (
            <CambioDeAtleta key={`${c.athleteId}:${c.slotId}`} c={c} />
          ))}
      </ul>
    </section>
  );
}

function CambioDeAtleta({ c }: { c: Activo["cambios"][number] }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  // Resuelto: la fila se retira ya, sin esperar a que llegue la lista nueva.
  const [resuelto, setResuelto] = React.useState(false);
  if (resuelto) return null;
  return (
    <li
      data-cambio-individual
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-md border bg-background px-2.5 py-2 text-sm",
        c.conflicto ? "border-amber-500/50" : "border-border",
      )}
    >
      {c.conflicto ? (
        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
          El grupo lo cambió después
        </span>
      ) : null}
      <span className="min-w-0 flex-1">{c.frase}</span>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          className="pointer-coarse:min-h-11"
          variant="outline"
          disabled={pendiente}
          onClick={() =>
            startTransition(async () => {
              const r = await volverALoDelGrupoAction(c.athleteId, c.slotId);
              if (!r.ok) toast.error(r.error);
              else {
                toast.success(`${c.nombre}: ${r.data.hecho}`);
                setResuelto(true);
                router.refresh();
              }
            })
          }
        >
          {pendiente ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CornerUpLeft aria-hidden="true" />}
          Volver a lo del grupo
        </Button>
        {c.conflicto ? (
          <Button
            size="sm"
            className="pointer-coarse:min-h-11"
            variant="ghost"
            disabled={pendiente}
            onClick={() =>
              startTransition(async () => {
                const r = await mantenerElMioAction(c.athleteId, c.slotId);
                if (!r.ok) toast.error(r.error);
                else {
                  toast.success(`${c.nombre}: se queda tu cambio`);
                  router.refresh();
                }
              })
            }
          >
            Mantener tu cambio
          </Button>
        ) : null}
      </div>
    </li>
  );
}
