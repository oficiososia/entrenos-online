"use client";

/**
 * plan-del-grupo.tsx — EL PLAN DE TEMPORADA DEL GRUPO en su ficha
 * (`/athletes/grupos/[id]`): crearlo, ponerle huecos en la vista de semanas
 * (`semanas-del-grupo.tsx`), verlo «como» cada atleta, «Aplicar» con vista
 * previa (`aplicar-dialogo.tsx`) y deshacer la última versión, y TODOS los
 * cambios individuales de sus atletas a la vista («Cambiado para Luis: el
 * grupo tenía…»), con los conflictos para decidir.
 *
 * Cuatro estados, ninguno escondido: pendiente de activar (la migración
 * 20261013200100 sin aplicar), error de lectura, sin plan, y el plan.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarPlus, CalendarRange, CornerUpLeft, Loader2, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import type { PlanDelGrupoLeido } from "@/lib/grupos/plan-del-grupo-queries";
import {
  deshacerAplicacionAction,
  mantenerElMioAction,
  volverALoDelGrupoAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";
import { AplicarDialogo } from "./aplicar-dialogo";
import { PanelHuecoDelGrupo } from "./panel-hueco-grupo";
import { SemanasDelGrupo, type HuecoAbiertoDelGrupo } from "./semanas-del-grupo";

type Activo = Extract<PlanDelGrupoLeido, { estado: "activo" }>;

export function PlanDelGrupo({
  grupoId,
  plan,
  alta,
}: {
  grupoId: string;
  plan: PlanDelGrupoLeido;
  /** Atletas que acaban de entrar (de «Mover a grupo»): abre su vista previa. */
  alta?: string[] | null;
}) {
  return (
    <Card id="plan">
      <CardHeader>
        <CardTitle>Plan de temporada del grupo</CardTitle>
        <CardDescription>
          Pones los huecos una vez (escalera y peldaño) y cada atleta recibe el entreno de su nivel, en su día. Lo que
          cambies a mano en un atleta se ve aquí y no se vuelve a pisar.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {plan.estado === "pendiente" ? (
          <div role="status" className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
            <p className="font-medium">Plan del grupo · pendiente de activar</p>
            <p className="mt-1 text-muted-foreground">
              Falta aplicar la migración <code className="font-mono">20261013200100_plan_del_grupo</code>. Mientras tanto
              cada atleta tiene su plan como siempre; nada de lo del grupo se escribe.
            </p>
          </div>
        ) : plan.estado === "error" ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
            <p className="font-medium text-destructive">No se pudo leer el plan del grupo</p>
            <p className="mt-1 text-muted-foreground">Recarga la página para reintentar. ({plan.mensaje})</p>
          </div>
        ) : plan.estado === "sin_plan" ? (
          <SinPlan grupoId={grupoId} />
        ) : (
          <ConPlan grupoId={grupoId} plan={plan} alta={alta ?? null} />
        )}
      </CardContent>
    </Card>
  );
}

function SinPlan({ grupoId }: { grupoId: string }) {
  // Crear el plan NUNCA escribe de un clic (decisión del entrenador, 14-oct):
  // abre el mapa de temporada en borrador, donde elige inicio, fin y bloques,
  // y solo «Crear el plan» —con vista previa— escribe.
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">
        Este grupo aún no tiene plan. Se crea en el mapa de temporada: eliges inicio y fin (una carrera o una fecha) y los
        bloques, y lo que quieras de cada deporte. Nada se guarda hasta que pulses «Crear el plan» y veas lo que se escribe.
      </p>
      <Button render={<Link href={`/athletes/grupos/${grupoId}/temporada`} />} className="min-h-11">
        <CalendarPlus aria-hidden="true" />
        Crear el plan del grupo
      </Button>
    </div>
  );
}

function ConPlan({ grupoId, plan, alta }: { grupoId: string; plan: Activo; alta: string[] | null }) {
  const router = useRouter();
  const [verComo, setVerComo] = React.useState<string | null>(null);
  const [hueco, setHueco] = React.useState<HuecoAbiertoDelGrupo | null>(null);
  const [aplicar, setAplicar] = React.useState<{ abierto: boolean; solo: string[] | null }>({
    abierto: alta != null && alta.length > 0,
    solo: alta,
  });
  const [deshaciendo, startDeshacer] = React.useTransition();
  const ultima = plan.ultimaAplicacion;
  const conflictos = plan.cambios.filter((c) => c.conflicto).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto flex flex-col">
          <span className="font-medium">{plan.plan.nombre}</span>
          <span className="text-xs text-muted-foreground">
            {formatShortDate(plan.plan.start_date)} – {formatShortDate(plan.plan.end_date)} · {plan.semanas.length} semanas ·{" "}
            {plan.huecos.length} huecos
          </span>
        </div>
        {ultima && !ultima.deshecha ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={deshaciendo}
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
        <Button variant="outline" render={<Link href={`/athletes/grupos/${grupoId}/temporada?plan=${plan.plan.id}`} />}>
          <CalendarRange aria-hidden="true" />
          Mapa de temporada
        </Button>
        <Button onClick={() => setAplicar({ abierto: true, solo: null })} disabled={plan.miembros.length === 0}>
          <Send aria-hidden="true" />
          Aplicar a los atletas
          {plan.pendientesDeAplicar > 0 ? (
            <span className="rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums">{plan.pendientesDeAplicar}</span>
          ) : null}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {ultima
          ? `Última aplicación: versión ${ultima.version}${ultima.deshecha ? " (deshecha)" : ""}${ultima.frase ? ` — ${ultima.frase}` : ""}.`
          : "Todavía no se ha aplicado a nadie."}
        {plan.pendientesDeAplicar > 0
          ? ` ${plan.pendientesDeAplicar} hueco${plan.pendientesDeAplicar === 1 ? "" : "s"} cambiado${plan.pendientesDeAplicar === 1 ? "" : "s"} sin aplicar.`
          : ""}
      </p>

      {plan.miembros.length > 0 ? (
        <div role="group" aria-label="Ver el plan como" className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Ver como:</span>
          <Button size="sm" variant={verComo == null ? "default" : "outline"} onClick={() => setVerComo(null)} aria-pressed={verComo == null}>
            El grupo
          </Button>
          {plan.miembros.map((m) => (
            <Button
              key={m.athleteId}
              size="sm"
              variant={verComo === m.athleteId ? "default" : "outline"}
              onClick={() => setVerComo(m.athleteId)}
              aria-pressed={verComo === m.athleteId}
            >
              {m.nombre}
            </Button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Este grupo no tiene atletas: el plan no llega a nadie todavía.</p>
      )}

      {plan.cambios.length > 0 ? <CambiosIndividuales cambios={plan.cambios} conflictos={conflictos} /> : null}

      <SemanasDelGrupo grupoId={grupoId} plan={plan} verComo={verComo} onAbrirHueco={setHueco} huecoAbierto={hueco} />

      <PanelHuecoDelGrupo hueco={hueco} onClose={() => setHueco(null)} grupoId={grupoId} planId={plan.plan.id} />
      <AplicarDialogo
        abierto={aplicar.abierto}
        onCerrar={() => {
          setAplicar({ abierto: false, solo: null });
          if (alta) router.replace(`/athletes/grupos/${grupoId}`);
        }}
        grupoId={grupoId}
        planId={plan.plan.id}
        soloAtletas={aplicar.solo}
      />
    </div>
  );
}

function CambiosIndividuales({ cambios, conflictos }: { cambios: Activo["cambios"]; conflictos: number }) {
  return (
    <section
      aria-label="Cambios individuales"
      className={cn(
        "rounded-lg border px-3 py-2.5",
        conflictos > 0 ? "border-amber-500/50 bg-amber-500/5" : "border-border bg-muted/20",
      )}
    >
      <details open>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
          <span className="font-medium">
            {cambios.length} cambio{cambios.length === 1 ? "" : "s"} individual{cambios.length === 1 ? "" : "es"}
          </span>
          {conflictos > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
              <AlertTriangle className="size-3" aria-hidden="true" />
              {conflictos} por decidir
            </span>
          ) : null}
          <span className="text-xs text-muted-foreground">«Aplicar» no los pisa.</span>
        </summary>
        <ul className="mt-2 flex flex-col gap-1.5">
          {cambios.map((c) => (
            <CambioDeAtleta key={`${c.athleteId}:${c.slotId}`} c={c} />
          ))}
        </ul>
      </details>
    </section>
  );
}

function CambioDeAtleta({ c }: { c: Activo["cambios"][number] }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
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
          variant="outline"
          disabled={pendiente}
          onClick={() =>
            startTransition(async () => {
              const r = await volverALoDelGrupoAction(c.athleteId, c.slotId);
              if (!r.ok) toast.error(r.error);
              else {
                toast.success(`${c.nombre}: ${r.data.hecho}`);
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
