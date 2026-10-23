"use client";

/**
 * duplicar-semana-del-grupo.tsx — «Duplicar» en la cabecera de la semana del
 * GRUPO: los huecos de esta semana a las N semanas siguientes del plan, tal
 * cual o con «Progresar» (apagado de salida, como en el plan de un atleta).
 * Antes de escribir enseña, semana a semana, lo que va a pasar
 * (`previsualizarDuplicadoDeHuecosAction`: la misma cuenta que la escritura, y
 * su huella viaja con el clic: si al escribir ya no es la misma, no escribe y
 * se vuelve a calcular). Una semana que ya tiene huecos de hoy en adelante se
 * salta salvo que actives «Sustituir» (con cuántos se quitan y cuántos cambios
 * individuales se quedan); lo que ya pasó no se toca. Lo hecho se deshace
 * desde el aviso. Con «Progresar», cada semana enseña su tabla
 * (`TablaDePeldanos`, la MISMA del plan de un atleta): cada hueco con escalera
 * y sin fijar lleva un selector con sus peldaños de ese nivel (por defecto, el
 * de la política); lo elegido viaja a la vista previa y a la escritura. Su
 * «Escribir otro» es el MISMO del atleta (`useEscribirOtroPeldano`): escribe
 * en la celda y el nivel de referencia del hueco (`nivel_ref`, el de su
 * escalera), el peldaño nuevo queda elegido para esa semana × hueco (y entra
 * en la huella y en la escritura como cualquier elección) y se ofrece llevarlo
 * a los otros niveles, para que cada atleta lo reciba en el suyo al «Aplicar».
 * Un hueco fijado no se elige: ni selector ni «Escribir otro». La regla vive
 * en `lib/grupos/duplicar-huecos.ts`; esto solo la enseña y la pide.
 */

import * as React from "react";
import { Copy, Loader2, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatShortDate } from "@/lib/periodization/utils";
import { MAX_SEMANAS_DUPLICAR } from "@/lib/periodization/duplicate-week";
import type { DestinoDelDuplicado } from "@/lib/grupos/duplicar-huecos";
import type { PrevisualizacionDeHuecos } from "@/lib/grupos/duplicar-huecos-escritura";
import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana";
import {
  TablaDePeldanos,
  useEleccionesDePeldano,
  type CasillaAEscribir,
} from "@/components/periodization/tabla-de-peldanos";
import { useEscribirOtroPeldano } from "@/components/periodization/escribir-otro-peldano";
import {
  deshacerDuplicadoDeHuecosAction,
  duplicarHuecosAction,
  previsualizarDuplicadoDeHuecosAction,
} from "@/app/(app)/athletes/grupos/plan-del-grupo-actions";

export function DuplicarSemanaDelGrupo({
  grupoId,
  planId,
  semana,
  huecos,
}: {
  grupoId: string;
  planId: string;
  semana: { id: string; numero: number; weekStart: string };
  /** Huecos de la semana (sin ninguno no hay qué duplicar). */
  huecos: number;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [cuantas, setCuantas] = React.useState(1);
  const [sustituir, setSustituir] = React.useState(false);
  const [progresar, setProgresar] = React.useState(false);
  /**
   * Sube cuando algo cambió fuera (la escritura se negó, o la biblioteca
   * cambió con «Escribir otro»): se vuelve a calcular sin perder la tabla.
   */
  const [recarga, setRecarga] = React.useState(0);
  const [pendiente, startTransition] = React.useTransition();
  // La temporada es continua (23-oct-2026): las semanas destino que aún no
  // existen se crean solas (`asegurarSemanas`, en la lectura del duplicado).
  const tope = MAX_SEMANAS_DUPLICAR;
  /** Qué se está enseñando, sin lo elegido en la tabla. */
  const claveBase = `${cuantas}|${sustituir ? "s" : "-"}|${progresar ? "p" : "-"}`;

  const [previa, setPrevia] = React.useState<{
    clave: string;
    base: string;
    plan: PrevisualizacionDeHuecos | null;
    error: string | null;
  } | null>(null);
  // Al elegir un peldaño se sigue viendo la tabla anterior mientras llega la nueva.
  const mostrado = previa?.base === claveBase ? previa : null;

  /** Las semanas con tabla (a las que entra algo): lo elegido en otras no cuenta. */
  const conTabla =
    mostrado?.plan?.destinos
      .filter((d) => d.nuevos.length > 0)
      .map((d) => d.microcycleId)
      .join(",") ?? "";
  const destinos = React.useMemo(() => (conTabla ? conTabla.split(",") : []), [conTabla]);
  const { vigentes: elecciones, firma, elegir, limpiar } = useEleccionesDePeldano(destinos, progresar);
  /** «Escribir otro»: el peldaño nuevo queda elegido y se ofrece a los otros niveles. */
  const escribirOtro = useEscribirOtroPeldano({ elegir, alCambiar: () => setRecarga((n) => n + 1) });
  /** Y con lo elegido (y la biblioteca releída): lo que se va a escribir. */
  const clave = `${claveBase}|${firma}|${recarga}`;

  React.useEffect(() => {
    if (!abierto || tope < 1) return;
    let vivo = true;
    const base = claveBase;
    previsualizarDuplicadoDeHuecosAction({
      planId,
      origenId: semana.id,
      cuantas,
      sustituir,
      progresar,
      ...(elecciones.length > 0 ? { elecciones } : {}),
    })
      .then((r) => {
        if (vivo) setPrevia({ clave, base, plan: r.ok ? r.data : null, error: r.ok ? null : r.error });
      })
      .catch(() => {
        if (vivo) setPrevia({ clave, base, plan: null, error: "No he podido calcular lo que va a pasar." });
      });
    return () => {
      vivo = false;
    };
  }, [abierto, tope, planId, semana.id, cuantas, sustituir, progresar, clave, claveBase, elecciones]);

  const vigente = previa?.clave === clave ? previa : null;
  const plan = mostrado?.plan ?? null;
  const ocupadas = plan?.destinos.filter((d) => d.estado === "ocupada" || d.estado === "sustituir") ?? [];
  /** Lo que «Sustituir» quitaría de verdad (de hoy en adelante, sin cambios individuales). */
  const quitables = ocupadas.reduce((n, d) => n + d.quitables, 0);
  const cambiosIndividuales = plan?.destinos.reduce((n, d) => n + d.cambiosIndividuales, 0) ?? 0;

  function duplicar() {
    const aEscribir = vigente?.plan;
    if (!aEscribir || aEscribir.crea === 0 || pendiente) return;
    // Solo lo elegido que la tabla enseña tal cual: lo que se ve es lo que se escribe.
    const ensenadas = elecciones.filter((e) =>
      (aEscribir.lineas[e.semana] ?? []).some(
        (l) => l.sourceId === e.origen && l.escalera != null && l.workoutId === e.workoutId,
      ),
    );
    startTransition(async () => {
      const r = await duplicarHuecosAction(grupoId, {
        planId,
        origenId: semana.id,
        cuantas,
        sustituir,
        progresar,
        huella: aEscribir.huella,
        ...(ensenadas.length > 0 ? { elecciones: ensenadas } : {}),
      });
      if (!r.ok) {
        toast.error(r.error);
        setRecarga((n) => n + 1);
        router.refresh();
        return;
      }
      const { creados, quitados, plan: hecho } = r.data;
      const semanas = hecho.destinos.filter((d) => d.nuevos.length > 0).length;
      toast.success(`${creados.length} hueco${creados.length === 1 ? "" : "s"} en ${semanas} semana${semanas === 1 ? "" : "s"}`, {
        description: quitados.length > 0 ? `${quitados.length} sustituido${quitados.length === 1 ? "" : "s"} · pendiente de aplicar` : "Pendiente de aplicar",
        duration: 15_000,
        action: {
          label: "Deshacer",
          onClick: () =>
            void deshacerDuplicadoDeHuecosAction(grupoId, { planId, creados, quitados }).then((d) => {
              if (!d.ok) toast.error(d.error);
              router.refresh();
            }),
        },
      });
      setAbierto(false);
      setSustituir(false);
      setProgresar(false);
      setCuantas(1);
      limpiar();
      escribirOtro.limpiar();
      router.refresh();
    });
  }

  if (tope < 1) return null;

  return (
    <Dialog open={abierto} onOpenChange={(o) => (!pendiente ? setAbierto(o) : undefined)}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="h-6 w-fit gap-1 px-1.5 text-xs" disabled={huecos === 0} aria-label="Duplicar semana">
            <Copy className="size-3" aria-hidden="true" />
            Duplicar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Sem {semana.numero} · {huecos} hueco{huecos === 1 ? "" : "s"} · {formatShortDate(semana.weekStart)}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
          <div role="group" aria-label="Semanas siguientes" className="flex flex-wrap gap-1.5">
            {Array.from({ length: tope }, (_, i) => i + 1).map((n) => (
              <Button
                key={n}
                size="sm"
                variant={cuantas === n ? "default" : "outline"}
                className="min-w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() => setCuantas(n)}
                aria-pressed={cuantas === n}
                disabled={pendiente}
              >
                {n}
              </Button>
            ))}
          </div>

          <label className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2 text-xs pointer-coarse:min-h-11">
            <span className="flex items-center gap-1 font-medium text-foreground">
              <TrendingUp className="size-3 text-muted-foreground" aria-hidden="true" />
              Progresar los entrenos
            </span>
            <Switch checked={progresar} onCheckedChange={setProgresar} size="sm" disabled={pendiente} aria-label="Progresar los entrenos" />
          </label>

          {ocupadas.length > 0 || sustituir ? (
            <label className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 px-2.5 py-2 text-xs pointer-coarse:min-h-11">
              <span className="flex flex-wrap items-baseline gap-x-2 font-medium text-foreground">
                <span>
                  Sustituir {quitables} hueco{quitables === 1 ? "" : "s"} en {ocupadas.length} semana{ocupadas.length === 1 ? "" : "s"}
                </span>
                {cambiosIndividuales > 0 ? (
                  <span data-cambios-individuales={cambiosIndividuales} className="font-normal text-violet-700 dark:text-violet-300">
                    {cambiosIndividuales} cambio{cambiosIndividuales === 1 ? "" : "s"} individual{cambiosIndividuales === 1 ? "" : "es"}
                  </span>
                ) : null}
              </span>
              <Switch checked={sustituir} onCheckedChange={setSustituir} size="sm" disabled={pendiente} aria-label="Sustituir lo que ya hay" />
            </label>
          ) : null}

          {mostrado == null ? (
            <div className="flex items-center justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : mostrado.error ? (
            <p role="alert" className="text-xs text-destructive">
              {mostrado.error}
            </p>
          ) : plan ? (
            <ul className="flex flex-col gap-1" aria-label="Vista previa">
              {plan.destinos.map((d) => (
                <FilaDeDestino
                  key={d.microcycleId}
                  d={d}
                  lineas={progresar ? (plan.lineas[d.microcycleId] ?? []) : []}
                  escaleras={plan.escaleras}
                  deshabilitado={pendiente}
                  onElegir={elegir}
                  onEscribirOtro={escribirOtro.onEscribirOtro}
                />
              ))}
            </ul>
          ) : null}

          {escribirOtro.diezNiveles}
        </div>

        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            className="pointer-coarse:min-h-11"
            onClick={duplicar}
            disabled={pendiente || !vigente?.plan || vigente.plan.crea === 0}
          >
            {pendiente || vigente == null ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {plan && plan.quita > 0 ? `Duplicar y sustituir ${plan.quita}` : "Duplicar"}
          </Button>
        </DialogFooter>

        {escribirOtro.panel}
      </DialogContent>
    </Dialog>
  );
}

const ESTADO: Record<DestinoDelDuplicado["estado"], string> = {
  copiar: "",
  ocupada: "ya tiene",
  sustituir: "sustituye",
  pasada: "pasada",
};

function FilaDeDestino({
  d,
  lineas,
  escaleras,
  deshabilitado,
  onElegir,
  onEscribirOtro,
}: {
  d: DestinoDelDuplicado;
  /** Con «Progresar»: su tabla (vacía sin ella). */
  lineas: readonly LineaDeProyeccion[];
  escaleras: EscalerasParaElegir;
  deshabilitado: boolean;
  onElegir: (semana: string, origen: string, workoutId: number) => void;
  onEscribirOtro: (casilla: CasillaAEscribir) => void;
}) {
  return (
    <li
      data-destino={d.estado}
      className={cn(
        "flex flex-col gap-1 rounded-md border px-2 py-1.5 text-xs",
        d.estado === "copiar" || d.estado === "sustituir" ? "border-border" : "border-dashed border-border text-muted-foreground",
        d.estado === "sustituir" && "border-destructive/40",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono tabular-nums">{formatShortDate(d.weekStart)}</span>
        {d.estado === "copiar" || (d.estado === "sustituir" && d.quitables === 0) ? null : (
          <span>
            {ESTADO[d.estado]}
            {d.estado === "ocupada" || d.estado === "sustituir" ? ` ${d.quitables}` : ""}
          </span>
        )}
        {d.cambiosIndividuales > 0 && d.estado !== "pasada" ? (
          <span className="text-violet-700 dark:text-violet-300">
            {d.cambiosIndividuales} cambio{d.cambiosIndividuales === 1 ? "" : "s"} individual{d.cambiosIndividuales === 1 ? "" : "es"}
          </span>
        ) : null}
        {d.descarga && d.estado !== "pasada" ? <span className="rounded border border-border px-1 text-muted-foreground">descarga</span> : null}
        <span className="ml-auto flex items-center gap-2 font-mono tabular-nums text-foreground">
          {d.progresados > 0 ? (
            <span className="flex items-center gap-0.5" aria-label={`${d.progresados} cambian de peldaño`}>
              <TrendingUp className="size-3" aria-hidden="true" />
              {d.progresados}
            </span>
          ) : null}
          {d.nuevos.length > 0 ? <span>+{d.nuevos.length}</span> : null}
        </span>
      </div>
      {lineas.length > 0 ? (
        <TablaDePeldanos
          semana={d.microcycleId}
          lineas={lineas}
          escaleras={escaleras}
          deshabilitado={deshabilitado}
          onElegir={onElegir}
          onEscribirOtro={onEscribirOtro}
        />
      ) : null}
    </li>
  );
}
