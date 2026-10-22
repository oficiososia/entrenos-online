"use client";

/**
 * aplicar-dialogo.tsx — «APLICAR A LOS ATLETAS» con VISTA PREVIA (D4): antes
 * de escribir nada, a quién afecta, qué entra, qué cambia, qué se quita, qué
 * se queda como lo cambiaste tú, qué se mueve de día (y por qué) y qué
 * conflictos hay. Los conflictos se deciden uno a uno o en bloque (D6:
 * adoptar lo del grupo / mantener lo tuyo); sin decidir, se quedan como están
 * y siguen a la vista en la ficha del grupo y en el plan del atleta.
 *
 * Las sesiones que una LESIÓN cambia salen «por lesión: …» con lo del grupo y
 * lo adaptado lado a lado, y cuatro salidas: Aceptar · Cambiar (otra opción
 * de su celda) · Quitar · Como el grupo; en bloque, «Aceptar todas las de
 * Ana». Con plan de gestión viene aceptada; sin plan, por decidir (no se
 * escribe hasta que decida). Gestión de lesiones, L2.
 *
 * La vista previa la calcula el servidor con el MISMO planificador que luego
 * escribe (`lib/grupos/aplicar-plan.ts`); al confirmar se recalcula (nunca se
 * fía de lo que tiene el navegador). El resultado se deshace entero desde el
 * aviso (D5). Lo monta `plan-del-grupo.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, HeartPulse, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatLongDate } from "@/lib/periodization/utils";
import type { AccionVista, AtletaVista, VistaPorLesion, VistaPrevia } from "@/lib/grupos/plan-del-grupo-escritura";
import type { DecisionPorLesion } from "@/lib/grupos/aplicar-plan";
import {
  aplicarPlanDelGrupoAction,
  deshacerAplicacionAction,
  previsualizarAplicacionAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

type Decision = "adoptar" | "mantener";
type DecisionesPorLesion = Record<string, DecisionPorLesion>;

const clave = (athleteId: string, huecoId: string) => `${athleteId}:${huecoId}`;

function esDeConflicto(a: AccionVista): boolean {
  return a.tipo === "conflicto" || a.tipo === "mantener" || (a.tipo === "reemplazar" && a.porque === "Adoptas lo del grupo");
}

export function AplicarDialogo({
  abierto,
  onCerrar,
  grupoId,
  planId,
  soloAtletas,
}: {
  abierto: boolean;
  onCerrar: () => void;
  grupoId: string;
  planId: string;
  /** Alta: solo estos atletas (los que acaban de entrar). */
  soloAtletas?: string[] | null;
}) {
  const router = useRouter();
  const [decisiones, setDecisiones] = React.useState<Record<string, Decision>>({});
  const [porLesion, setPorLesion] = React.useState<DecisionesPorLesion>({});
  const [vista, setVista] = React.useState<{ tipo: "cargando" } | { tipo: "ok"; data: VistaPrevia } | { tipo: "error"; error: string }>({
    tipo: "cargando",
  });
  const [aplicando, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    // Al cambiar una decisión se recalcula con la vista anterior a la vista
    // (no se vacía la pantalla mientras llega la nueva).
    previsualizarAplicacionAction(planId, { decisiones, porLesion, soloAtletas: soloAtletas ?? undefined })
      .then((r) => vivo && setVista(r.ok ? { tipo: "ok", data: r.data } : { tipo: "error", error: r.error }))
      .catch(() => vivo && setVista({ tipo: "error", error: "No he podido calcular la vista previa." }));
    return () => {
      vivo = false;
    };
  }, [abierto, planId, decisiones, porLesion, soloAtletas]);

  function decidirTodos(d: Decision, claves: readonly string[]) {
    setDecisiones((prev) => {
      const next = { ...prev };
      for (const k of claves) next[k] = d;
      return next;
    });
  }

  function aplicar() {
    startTransition(async () => {
      const r = await aplicarPlanDelGrupoAction(grupoId, planId, { decisiones, porLesion, soloAtletas: soloAtletas ?? undefined });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const { applicationId, version, resumen, errores } = r.data;
      if (errores.length > 0) {
        toast.error(`No se pudo aplicar a ${errores.map((e) => e.nombre).join(", ")}`, {
          description: errores.map((e) => `${e.nombre}: ${e.error}`).join(" · "),
        });
      }
      toast.success(`Aplicada la versión ${version}`, {
        description: resumen.frase,
        duration: 12_000,
        action: applicationId
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacerAplicacionAction(grupoId, applicationId).then((d) => {
                  if (!d.ok) toast.error(d.error);
                  else {
                    toast.success(`Deshecha la versión ${version}`, {
                      description: d.data.errores.length > 0 ? d.data.errores.join(" · ") : undefined,
                    });
                    router.refresh();
                  }
                });
              },
            }
          : undefined,
      });
      setDecisiones({});
      setPorLesion({});
      onCerrar();
      router.refresh();
    });
  }

  const data = vista.tipo === "ok" ? vista.data : null;
  const afectados = data?.resumen.atletasAfectados ?? 0;

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o ? onCerrar() : undefined)}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{soloAtletas && soloAtletas.length > 0 ? "Alta en el plan del grupo" : "Aplicar el plan del grupo"}</DialogTitle>
          <DialogDescription>Vista previa · sin guardar</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
          {vista.tipo === "cargando" ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Calculando qué recibe cada atleta…
            </div>
          ) : vista.tipo === "error" ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              {vista.error}
            </p>
          ) : (
            <VistaPreviaContenido
              data={vista.data}
              decisiones={decisiones}
              onDecidir={(k, d) => setDecisiones((p) => ({ ...p, [k]: d }))}
              onDecidirTodos={decidirTodos}
              onDecidirPorLesion={(claves, d) =>
                setPorLesion((p) => {
                  const next = { ...p };
                  for (const k of claves) next[k] = d;
                  return next;
                })
              }
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onCerrar} disabled={aplicando}>
            Cancelar
          </Button>
          <Button onClick={aplicar} disabled={aplicando || data == null || afectados === 0}>
            {aplicando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {afectados === 0 ? "Nada que aplicar" : `Aplicar a ${afectados} atleta${afectados === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * El cuerpo de la vista previa: la frase, los conflictos en bloque y cada
 * atleta con lo que le pasa. Presentacional (los datos y las decisiones
 * llegan de fuera).
 */
export function VistaPreviaContenido({
  data,
  decisiones,
  onDecidir,
  onDecidirTodos,
  onDecidirPorLesion = () => undefined,
}: {
  data: VistaPrevia;
  decisiones: Record<string, Decision>;
  onDecidir: (clave: string, d: Decision) => void;
  onDecidirTodos: (d: Decision, claves: readonly string[]) => void;
  /** Lo que decide en una o varias sesiones «por lesión» (claves `athleteId:slotId`). */
  onDecidirPorLesion?: (claves: readonly string[], d: DecisionPorLesion) => void;
}) {
  const conflictos = data.atletas.flatMap((a) => a.acciones.filter(esDeConflicto).map((x) => clave(a.athleteId, x.huecoId)));
  const porDecidir = data.atletas.reduce((n, a) => n + a.acciones.filter((x) => x.porLesion && !x.porLesion.decision).length, 0);
  return (
    <>
      <p className="rounded-md bg-muted/50 px-3 py-2 text-sm font-medium" data-resumen-aplicar>
        {data.resumen.frase}
      </p>
      {porDecidir > 0 ? (
        <p className="flex items-center gap-2 rounded-md border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-sm" data-por-lesion-por-decidir>
          <HeartPulse className="size-4 text-rose-600" aria-hidden="true" />
          {porDecidir} por lesión sin decidir
        </p>
      ) : null}
      {conflictos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/5 px-3 py-2 text-sm">
          <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
          <span className="mr-auto">
            {conflictos.length} conflicto{conflictos.length === 1 ? "" : "s"} por decidir
          </span>
          <Button size="sm" variant="outline" onClick={() => onDecidirTodos("adoptar", conflictos)}>
            Adoptar lo del grupo en todos
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDecidirTodos("mantener", conflictos)}>
            Mantener lo tuyo en todos
          </Button>
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {data.atletas.map((a) => (
          <AtletaEnLaVista
            key={a.athleteId}
            atleta={a}
            decisiones={decisiones}
            onDecidir={onDecidir}
            onDecidirPorLesion={onDecidirPorLesion}
            onDecidirTodos={(d) =>
              onDecidirTodos(
                d,
                a.acciones.filter(esDeConflicto).map((x) => clave(a.athleteId, x.huecoId)),
              )
            }
          />
        ))}
      </ul>
    </>
  );
}

const ETIQUETA: Record<AccionVista["tipo"], string> = {
  crear: "Entra",
  reemplazar: "Cambia",
  quitar: "Se quita",
  conflicto: "Conflicto",
  mantener: "Se queda tu cambio",
  respetado: "Tu cambio se respeta",
  sin_dia: "Sin día",
  pasado: "Ya pasó o está hecho: no se toca",
  fuera_de_su_plan: "Fuera de su plan",
  semana_suya: "No se pisa",
  sin_cambio: "Sin cambio",
  no_va: "No va a esa carrera",
  por_lesion: "Por lesión",
};

const COLOR: Partial<Record<AccionVista["tipo"], string>> = {
  crear: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
  reemplazar: "bg-sky-500/15 text-sky-800 dark:text-sky-200",
  quitar: "bg-destructive/10 text-destructive",
  conflicto: "bg-amber-500/20 text-amber-900 dark:text-amber-100",
  mantener: "bg-violet-500/15 text-violet-800 dark:text-violet-200",
  respetado: "bg-violet-500/15 text-violet-800 dark:text-violet-200",
  por_lesion: "bg-rose-500/15 text-rose-800 dark:text-rose-200",
};

function AtletaEnLaVista({
  atleta,
  decisiones,
  onDecidir,
  onDecidirTodos,
  onDecidirPorLesion,
}: {
  atleta: AtletaVista;
  decisiones: Record<string, Decision>;
  onDecidir: (k: string, d: Decision) => void;
  onDecidirTodos: (d: Decision) => void;
  onDecidirPorLesion: (claves: readonly string[], d: DecisionPorLesion) => void;
}) {
  const r = atleta.resumen;
  const n = (k: number, uno: string, varios: string) => (k > 0 ? `${k} ${k === 1 ? uno : varios}` : null);
  const partes = [
    n(r.entran, "entra", "entran"),
    n(r.cambian, "cambia", "cambian"),
    n(r.quitan, "se quita", "se quitan"),
    n(r.movidos, "movido de día", "movidos de día"),
    n(r.tuyos, "cambio tuyo se respeta", "cambios tuyos se respetan"),
    n(r.conflictos, "conflicto", "conflictos"),
    n(r.semanasSuyas, "en semana suya", "en semanas suyas"),
    n(r.sinDia, "sin día", "sin día"),
    n(r.noVa, "de un subgrupo al que no va", "de subgrupos a los que no va"),
    n(r.porLesion, "adaptada por lesión", "adaptadas por lesión"),
    n(r.porLesionPorDecidir, "por lesión sin decidir", "por lesión sin decidir"),
  ].filter(Boolean);
  const conflictosDeEste = atleta.acciones.filter(esDeConflicto).length;
  const deLesion = atleta.acciones.filter((a) => a.porLesion && a.porLesion.accion !== "sin_propuesta");
  const nombreCorto = atleta.nombre.split(" ")[0];
  // Lo ruidoso (pasado) se cuenta pero no se lista.
  const visibles = atleta.acciones.filter((a) => a.tipo !== "pasado");
  return (
    <li className="rounded-md border border-border">
      <details open={r.conflictos > 0 || r.porLesion > 0 || r.porLesionPorDecidir > 0}>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="font-medium">{atleta.nombre}</span>
          <span className="text-xs text-muted-foreground">{partes.length > 0 ? partes.join(" · ") : "nada cambia"}</span>
          {r.pasados > 0 ? (
            <span className="text-xs text-muted-foreground">
              · {r.pasados === 1 ? "1 ya pasado: no se toca" : `${r.pasados} ya pasados: no se tocan`}
            </span>
          ) : null}
          <span className="basis-full text-xs text-muted-foreground">{atleta.destino}</span>
        </summary>
        <div className="flex flex-col gap-1.5 border-t border-border px-3 py-2">
          {deLesion.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={() => onDecidirPorLesion(deLesion.map((x) => clave(atleta.athleteId, x.huecoId)), { tipo: "aceptar" })}
              >
                Aceptar todas las de {nombreCorto}
              </Button>
            </div>
          ) : null}
          {conflictosDeEste > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => onDecidirTodos("adoptar")}>
                Adoptar lo del grupo en todos los de {atleta.nombre.split(" ")[0]}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onDecidirTodos("mantener")}>
                Mantener tus cambios
              </Button>
            </div>
          ) : null}
          {visibles.length === 0 ? <p className="text-xs text-muted-foreground">Nada que hacer con este atleta.</p> : null}
          {visibles.map((a, i) =>
            a.porLesion ? (
              <FilaPorLesion
                key={`${a.huecoId}-${a.tipo}-${i}`}
                a={a}
                v={a.porLesion}
                onDecidir={(d) => onDecidirPorLesion([clave(atleta.athleteId, a.huecoId)], d)}
              />
            ) : (
              <FilaDeAccion
                key={`${a.huecoId}-${a.tipo}-${i}`}
                a={a}
                decision={decisiones[clave(atleta.athleteId, a.huecoId)]}
                onDecidir={(d) => onDecidir(clave(atleta.athleteId, a.huecoId), d)}
              />
            ),
          )}
        </div>
      </details>
    </li>
  );
}

function FilaDeAccion({ a, decision, onDecidir }: { a: AccionVista; decision: Decision | undefined; onDecidir: (d: Decision) => void }) {
  const conflicto = esDeConflicto(a);
  return (
    <div className="flex flex-col gap-1 rounded-md bg-muted/30 px-2 py-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", COLOR[a.tipo] ?? "bg-muted text-muted-foreground")}>
          {a.tipo === "reemplazar" && a.porque === "Adoptas lo del grupo" ? "Adoptas lo del grupo" : ETIQUETA[a.tipo]}
        </span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatLongDate(a.fecha ?? a.fechaDelGrupo)}</span>
        {a.antes ? (
          <span className="inline-flex flex-wrap items-center gap-1">
            <span className="text-muted-foreground line-through">{a.antes}</span>
            <ArrowRight className="size-3" aria-hidden="true" />
          </span>
        ) : null}
        {a.titulo && !(conflicto && a.delGrupo) ? <span className="min-w-0">{a.titulo}</span> : null}
      </div>
      {a.porque && a.porque !== "Adoptas lo del grupo" ? <p className="text-xs text-muted-foreground">{a.porque}</p> : null}
      {conflicto && a.delGrupo ? (
        <div className="grid gap-1 text-xs sm:grid-cols-2">
          <span className="rounded border border-border px-1.5 py-1">
            <span className="text-muted-foreground">Tiene ahora (tuyo): </span>
            {a.titulo ?? "—"}
          </span>
          <span className="rounded border border-border px-1.5 py-1">
            <span className="text-muted-foreground">El grupo ahora (a su nivel): </span>
            {a.delGrupo}
          </span>
        </div>
      ) : null}
      {a.aviso ? (
        <p className="rounded bg-sky-500/10 px-1.5 py-1 text-xs text-sky-900 dark:text-sky-100">
          {a.movido ? "Para revisar: " : ""}
          {a.aviso}
        </p>
      ) : null}
      {conflicto ? (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant={decision === "adoptar" ? "default" : "outline"} onClick={() => onDecidir("adoptar")} aria-pressed={decision === "adoptar"}>
            Adoptar lo del grupo
          </Button>
          <Button size="sm" variant={decision === "mantener" ? "default" : "outline"} onClick={() => onDecidir("mantener")} aria-pressed={decision === "mantener"}>
            Mantener tu cambio
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** ¿Es esta la decisión que rige? */
function esLa(d: DecisionPorLesion | null, tipo: DecisionPorLesion["tipo"], id?: string): boolean {
  if (!d || d.tipo !== tipo) return false;
  return d.tipo !== "alternativa" || d.id === id;
}

/**
 * Una sesión «por lesión»: lo del grupo y lo adaptado lado a lado, el porqué,
 * y Aceptar · Cambiar · Quitar · Como el grupo. Presentacional.
 */
export function FilaPorLesion({ a, v, onDecidir }: { a: AccionVista; v: VistaPorLesion; onDecidir: (d: DecisionPorLesion) => void }) {
  const [cambiando, setCambiando] = React.useState(false);
  const d = v.decision;
  const otras = v.alternativas.filter((x) => x.id !== "quitar");
  const boton = "pointer-coarse:h-11";
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/5 px-2 py-1.5 text-sm" data-por-lesion>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", COLOR.por_lesion)}>{ETIQUETA.por_lesion}</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatLongDate(a.fecha ?? a.fechaDelGrupo)}</span>
        {!d ? <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-100">Por decidir</span> : null}
      </div>
      <p className="text-xs text-muted-foreground" data-porque>{v.porque}</p>
      <div className="grid gap-1 text-xs sm:grid-cols-2">
        <span className="rounded border border-border bg-background px-1.5 py-1">
          <span className="text-muted-foreground">Grupo: </span>
          {a.delGrupo ?? a.titulo ?? "—"}
        </span>
        <span className="rounded border border-rose-500/40 bg-background px-1.5 py-1" data-propuesta>
          <span className="text-muted-foreground">Adaptado: </span>
          {v.propuesta}
        </span>
      </div>
      {v.avisos.map((x) => (
        <p key={x} className="rounded bg-amber-500/10 px-1.5 py-1 text-xs text-amber-900 dark:text-amber-100">
          {x}
        </p>
      ))}
      {a.aviso ? <p className="rounded bg-sky-500/10 px-1.5 py-1 text-xs text-sky-900 dark:text-sky-100">{a.aviso}</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {v.accion !== "sin_propuesta" ? (
          <Button size="sm" className={boton} variant={esLa(d, "aceptar") ? "default" : "outline"} aria-pressed={esLa(d, "aceptar")} onClick={() => onDecidir({ tipo: "aceptar" })}>
            Aceptar
          </Button>
        ) : null}
        {otras.length > 0 ? (
          <Button
            size="sm"
            className={boton}
            variant={d?.tipo === "alternativa" ? "default" : "outline"}
            aria-pressed={d?.tipo === "alternativa"}
            aria-expanded={cambiando}
            onClick={() => setCambiando((x) => !x)}
          >
            Cambiar
          </Button>
        ) : null}
        <Button size="sm" className={boton} variant={esLa(d, "quitar") ? "default" : "outline"} aria-pressed={esLa(d, "quitar")} onClick={() => onDecidir({ tipo: "quitar" })}>
          Quitar
        </Button>
        <Button
          size="sm"
          className={boton}
          variant={esLa(d, "como_el_grupo") ? "default" : "outline"}
          aria-pressed={esLa(d, "como_el_grupo")}
          onClick={() => onDecidir({ tipo: "como_el_grupo" })}
        >
          Como el grupo
        </Button>
      </div>
      {cambiando && otras.length > 0 ? (
        <div className="flex flex-col gap-1" role="group" aria-label="Otras opciones">
          {otras.map((o) => (
            <Button
              key={o.id}
              size="sm"
              className={cn("h-auto justify-start py-1.5 text-left whitespace-normal", boton)}
              variant={esLa(d, "alternativa", o.id) ? "default" : "outline"}
              aria-pressed={esLa(d, "alternativa", o.id)}
              onClick={() => {
                onDecidir({ tipo: "alternativa", id: o.id });
                setCambiando(false);
              }}
            >
              {o.titulo ? `${o.titulo} · ${o.texto}` : o.texto}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
