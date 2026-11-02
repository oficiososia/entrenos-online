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
 * Ana». Un hueco de TEXTO enseña sus dos opciones (en bici · recortada) y
 * espera a que elija una: no entra en «Aceptar todas». Con plan de gestión viene aceptada; sin plan, por decidir (no se
 * escribe hasta que decida). Gestión de lesiones, L2.
 *
 * La vista previa la calcula el servidor con el MISMO planificador que luego
 * escribe (`lib/grupos/aplicar-plan.ts`); al confirmar se recalcula (nunca se
 * fía de lo que tiene el navegador). El resultado se deshace entero desde el
 * aviso (D5). Lo monta `plan-del-grupo.tsx`.
 *
 * Se lee DE UN VISTAZO (2-nov-2026): el resumen y el de cada atleta son
 * contadores («1 de 4 atletas · 8 cambian · 2 de día…», la frase entera en su
 * `title`), cada sesión por lesión es un ENTRENO (`FilaPorLesion`, con lo que
 * quita lo recortado tachado) y el aviso de un hueco movido va en una línea
 * («mié → jue · no entrena el mié · …», `avisoDeDiaCorto`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatLongDate } from "@/lib/periodization/utils";
import type { AccionVista, AtletaVista, VistaPrevia } from "@/lib/grupos/plan-del-grupo-escritura";
import type { ResumenDeAplicacion } from "@/lib/grupos/aplicar-plan";
import { COLOR_POR_LESION, FilaPorLesion } from "@/components/athletes/lesiones/fila-por-lesion";
import { TarjetaDeEntreno, deporteDelEntreno, seLeePorBloques } from "@/components/workouts/tarjeta-de-entreno";
import { PorqueAlTocar } from "@/components/domain/porque-al-tocar";
import { avisoDeDiaCorto } from "@/lib/grupos/aviso-de-dia";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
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
  onAplicada,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Se aplicó: quien lo monta enseña «Actualizando…» hasta que llega la versión nueva. */
  onAplicada?: () => void;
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
      onAplicada?.();
      onCerrar();
      router.refresh();
    });
  }

  const data = vista.tipo === "ok" ? vista.data : null;
  const afectados = data?.resumen.atletasAfectados ?? 0;

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!o && !aplicando ? onCerrar() : undefined)}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{soloAtletas && soloAtletas.length > 0 ? "Alta en el plan del grupo" : "Aplicar el plan del grupo"}</DialogTitle>
          <DialogDescription>
            {aplicando ? "Aplicando el plan a tus atletas… puede tardar unos segundos." : "Vista previa · sin guardar"}
          </DialogDescription>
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
          <Button className="pointer-coarse:min-h-11" onClick={aplicar} disabled={aplicando || data == null || afectados === 0} data-ayuda="aplicar-confirmar">
            {aplicando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {aplicando ? "Aplicando…" : afectados === 0 ? "Nada que aplicar" : `Aplicar a ${afectados} atleta${afectados === 1 ? "" : "s"}`}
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
  const r = data.resumen;
  return (
    <>
      <PorqueAlTocar
        data-resumen-aplicar
        data-ayuda="aplicar-resumen"
        porque={r.frase}
        marcas={
          <>
            <Contador n={r.atletasAfectados} texto={`de ${r.atletas} atleta${r.atletas === 1 ? "" : "s"}`} fuerte />
            <Contadores r={r} porDecidir={porDecidir} />
          </>
        }
      />
      {conflictos.length > 0 ? (
        <div
          data-ayuda="aplicar-conflictos"
          className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/5 px-3 py-2 text-sm"
        >
          <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
          <span className="mr-auto">
            {conflictos.length} conflicto{conflictos.length === 1 ? "" : "s"} por decidir
          </span>
          <Button size="sm" className="pointer-coarse:min-h-11" variant="outline" onClick={() => onDecidirTodos("adoptar", conflictos)}>
            Adoptar lo del grupo en todos
          </Button>
          <Button size="sm" className="pointer-coarse:min-h-11" variant="ghost" onClick={() => onDecidirTodos("mantener", conflictos)}>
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

/** Lo que cuentan el resumen de la vista previa y el de cada atleta (los dos tienen estas cifras). */
type Cifras = Pick<
  ResumenDeAplicacion,
  "entran" | "cambian" | "quitan" | "movidos" | "tuyos" | "conflictos" | "pasados" | "porLesion" | "porLesionPorDecidir" | "sinDia" | "semanasSuyas" | "noVa" | "fueraDeSuPlan"
>;

/** Una cifra con su palabra: «8 cambian». */
function Contador({ n, texto, tono, fuerte, title, ...resto }: { n: number; texto: string; tono?: string; fuerte?: boolean; title?: string } & Record<`data-${string}`, unknown>) {
  return (
    <span
      {...resto}
      title={title}
      className={cn("inline-flex items-baseline gap-1 rounded px-1.5 py-0.5 text-xs", tono ?? "bg-muted/60 text-muted-foreground", fuerte && "text-sm")}
    >
      <span className="font-mono font-semibold tabular-nums text-foreground">{n}</span>{" "}
      {texto}
    </span>
  );
}

/** Las cifras que no son cero, en contadores compactos (la frase entera, en el `title` de quien los monta). */
function Contadores({ r, porDecidir }: { r: Cifras; porDecidir?: number }) {
  const sinDecidir = porDecidir ?? r.porLesionPorDecidir;
  const lista: Array<{ n: number; texto: string; tono?: string; title?: string; data?: string }> = [
    { n: r.entran, texto: "entran", tono: COLOR.crear },
    { n: r.cambian, texto: "cambian", tono: COLOR.reemplazar },
    { n: r.quitan, texto: "se quitan", tono: COLOR.quitar },
    { n: r.movidos, texto: "de día", tono: "bg-sky-500/15 text-sky-800 dark:text-sky-200", title: "Movidos de día: a revisar" },
    { n: r.conflictos, texto: "conflicto" + (r.conflictos === 1 ? "" : "s"), tono: COLOR.conflicto },
    { n: r.tuyos, texto: r.tuyos === 1 ? "tuyo" : "tuyos", tono: COLOR.respetado, title: "Cambios tuyos que se respetan" },
    { n: r.porLesion, texto: "por lesión", tono: COLOR_POR_LESION },
    { n: sinDecidir, texto: "sin decidir", tono: "bg-rose-500/25 text-rose-900 dark:text-rose-100", title: "Por lesión sin decidir: no se escriben", data: "por-lesion-por-decidir" },
    { n: r.sinDia, texto: "sin día" },
    { n: r.semanasSuyas, texto: "en semana suya", title: "En semanas suyas: no se pisan" },
    { n: r.noVa, texto: "no va", title: "De subgrupos a los que no va" },
    { n: r.fueraDeSuPlan, texto: "fuera de su plan" },
    { n: r.pasados, texto: "no se tocan", title: "Ya pasados o hechos: no se tocan" },
  ];
  return (
    <>
      {lista
        .filter((x) => x.n > 0)
        .map((x) => (
          <Contador key={x.texto} n={x.n} texto={x.texto} tono={x.tono} title={x.title} {...(x.data ? { [`data-${x.data}`]: "" } : {})} />
        ))}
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
  por_lesion: COLOR_POR_LESION,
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
  const algo = (Object.keys(r) as Array<keyof typeof r>).some((k) => k !== "decididos" && k !== "pasados" && r[k] > 0);
  const conflictosDeEste = atleta.acciones.filter(esDeConflicto).length;
  // «Aceptar todas»: su sesión de texto no entra (la elige él, una a una).
  const deLesion = atleta.acciones.filter((a) => a.porLesion && a.porLesion.accion !== "sin_propuesta" && a.porLesion.accion !== "elegir");
  const nombreCorto = atleta.nombre.split(" ")[0];
  // Lo ruidoso (pasado) se cuenta pero no se lista.
  const visibles = atleta.acciones.filter((a) => a.tipo !== "pasado");
  return (
    <li className="rounded-md border border-border">
      <details open={r.conflictos > 0 || r.porLesion > 0 || r.porLesionPorDecidir > 0}>
        <summary className="touch-target flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <span className="font-medium">{atleta.nombre}</span>
          {algo || r.pasados > 0 ? <Contadores r={r} /> : <span className="text-xs text-muted-foreground">nada cambia</span>}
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
              <Button size="sm" className="pointer-coarse:min-h-11" variant="outline" onClick={() => onDecidirTodos("adoptar")}>
                Adoptar lo del grupo en todos los de {atleta.nombre.split(" ")[0]}
              </Button>
              <Button size="sm" className="pointer-coarse:min-h-11" variant="ghost" onClick={() => onDecidirTodos("mantener")}>
                Mantener tus cambios
              </Button>
            </div>
          ) : null}
          {visibles.length === 0 ? <p className="text-xs text-muted-foreground">Nada que hacer con este atleta.</p> : null}
          {visibles.map((a, i) =>
            a.porLesion ? (
              <FilaPorLesion
                key={`${a.huecoId}-${a.tipo}-${i}`}
                v={a.porLesion}
                fecha={formatLongDate(a.fecha ?? a.fechaDelGrupo)}
                original={a.delGrupo ?? a.titulo}
                etiquetaOriginal="Grupo"
                etiquetaSinAdaptar="Como el grupo"
                aviso={a.aviso ? avisoDeDiaCorto(a.aviso) : null}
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

/** Lo que cambia entre los dos lados de un conflicto (duración, distancia, hora), en su lado. */
function LoQueCambia({ diferencias, lado }: { diferencias: AccionVista["diferencias"]; lado: "suyo" | "grupo" }) {
  if (!diferencias || diferencias.length === 0) return null;
  return (
    <span className="font-mono font-semibold tabular-nums" data-diferencias={lado}>
      {diferencias.map((d) => ` · ${d[lado]}`).join("")}
    </span>
  );
}

/** ¿Los dos textos son del mismo deporte (por su cabecera)? Solo entonces se marcan las series que cambian. */
function mismoDeporte(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = deporteDelEntreno(null, a);
  return da != null && da === deporteDelEntreno(null, b);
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
      </div>
      {conflicto && a.delGrupo ? null : a.antes && a.titulo ? (
        mismoDeporte(a.antes, a.titulo) && seLeePorBloques(a.antes, null) && seLeePorBloques(a.titulo, null) ? (
          // Lo que cambia, en el entreno que entra: lo de antes que ya no está, tachado debajo.
          <TarjetaDeEntreno texto={a.titulo} frente={a.antes} conLasQueSalen />
        ) : (
          <div className="grid gap-1 sm:grid-cols-2">
            <TarjetaDeEntreno texto={a.antes} apagada />
            <TarjetaDeEntreno texto={a.titulo} />
          </div>
        )
      ) : a.titulo || a.antes ? (
        <TarjetaDeEntreno texto={a.titulo ?? a.antes} apagada={a.tipo === "quitar"} />
      ) : null}
      {a.porque && a.porque !== "Adoptas lo del grupo" ? <p className="text-xs text-muted-foreground">{a.porque}</p> : null}
      {a.tecnica ? (
        <p data-tecnica-del-atleta className="font-mono text-[11px] text-violet-700 dark:text-violet-300">
          {a.tecnica}
        </p>
      ) : null}
      {conflicto && a.delGrupo ? (
        <div className="grid gap-1 sm:grid-cols-2">
          <TarjetaDeEntreno
            data-lado="suyo"
            texto={a.titulo}
            cabecera={
              <span className="text-[11px] text-muted-foreground">
                Tuyo
                <LoQueCambia diferencias={a.diferencias} lado="suyo" />
              </span>
            }
          />
          <TarjetaDeEntreno
            data-lado="grupo"
            texto={a.delGrupo}
            frente={mismoDeporte(a.titulo, a.delGrupo) && seLeePorBloques(a.titulo, null) ? a.titulo : null}
            cabecera={
              <span className="text-[11px] text-muted-foreground">
                Grupo, a su nivel
                <LoQueCambia diferencias={a.diferencias} lado="grupo" />
              </span>
            }
          />
        </div>
      ) : null}
      {a.aviso ? (
        <p className="rounded bg-sky-500/10 px-1.5 py-1 text-xs text-sky-900 dark:text-sky-100" title={a.aviso} data-aviso-de-dia>
          {avisoDeDiaCorto(a.aviso)}
        </p>
      ) : null}
      {conflicto ? (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className="pointer-coarse:min-h-11" variant={decision === "adoptar" ? "default" : "outline"} onClick={() => onDecidir("adoptar")} aria-pressed={decision === "adoptar"}>
            Adoptar lo del grupo
          </Button>
          <Button size="sm" className="pointer-coarse:min-h-11" variant={decision === "mantener" ? "default" : "outline"} onClick={() => onDecidir("mantener")} aria-pressed={decision === "mantener"}>
            Mantener tu cambio
          </Button>
        </div>
      ) : null}
    </div>
  );
}
