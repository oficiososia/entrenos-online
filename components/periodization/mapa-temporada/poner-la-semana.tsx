"use client";

/**
 * poner-la-semana.tsx — «PONER LA SEMANA», el botón del panel de la mini
 * semana de un bloque (F3 de docs/specs/mini-semana-mesociclo/propuesta.md,
 * §5.2 y decisión 15): elegir UNA semana del bloque y poner en ella lo que dice
 * su mini semana; el resto del bloque se lleva con «Duplicar y progresar», que
 * ya existe. Vale para el plan de un grupo (escribe huecos) y el de un atleta
 * (escribe asignaciones): lo decide el plan, aquí no se sabe.
 *
 * Antes de escribir enseña un RESUMEN (`previsualizarPonerLaSemanaAction`, la
 * misma cuenta que la escritura; su `firma` viaja con el clic y, si la semana o
 * la biblioteca se movieron, no escribe y lo dice):
 *   · la tabla de PELDAÑOS de «Duplicar» (`TablaDePeldanos`): cada sesión con
 *     su entreno y su selector de SUS peldaños de ese nivel (lo que elija manda);
 *   · «sin poner»: las sesiones que quedan como INTENCIÓN (sin entreno suyo:
 *     nunca se inventa uno) y las que se omiten, con su porqué en una palabra
 *     (pasado, no entrena, sin piscina, carrera, víspera, transición, ya hay,
 *     fuerza);
 *   · «por lesión» (plan de un atleta con una lesión que la cambia): lo de
 *     siempre y lo adaptado, con Aceptar · Cambiar · Quitar · Sin adaptar
 *     (`FilaPorLesion`); lo por decidir no se escribe.
 * Arriba, «Avanza / Repite» (decisión del 22-oct-2026): con «Repite» cada
 * sesión toma el peldaño de la semana anterior del bloque en vez de subir uno.
 * iPad: objetivos de 44 px, sin hover, sin textos explicativos. Lo puesto se
 * deshace desde el aviso. Las acciones:
 * app/(app)/periodization/poner-la-semana-actions.ts.
 */

import * as React from "react";
import { CalendarCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TablaDePeldanos, useEleccionesDePeldano } from "@/components/periodization/tabla-de-peldanos";
import { FilaPorLesion } from "@/components/athletes/lesiones/fila-por-lesion";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import {
  deshacerPonerLaSemanaAction,
  ponerLaSemanaAction,
  previsualizarPonerLaSemanaAction,
  semanasParaPonerAction,
} from "@/app/(app)/periodization/poner-la-semana-actions";
import { WEEKDAY_LABELS, formatHorasMinutos } from "@/lib/format";
import { ETIQUETA_DEL_MOTIVO } from "@/lib/periodization/poner-la-semana";
import type { PrevisualizacionDePoner, SemanaParaPoner } from "@/lib/periodization/poner-la-semana-queries";
import { formatShortDate } from "@/lib/periodization/utils";
import { cn } from "@/lib/utils";

export function PonerLaSemana({
  planId,
  mesocicloId,
  titulo,
  semanaInicialId = null,
  etiqueta = "Poner la semana",
}: {
  planId: string;
  mesocicloId: string;
  titulo: string;
  /** La semana que se elige al abrir, si es del bloque y no ha pasado (la Temporada nueva: la semana abierta). */
  semanaInicialId?: string | null;
  /** El texto del botón que lo abre. */
  etiqueta?: string;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [semanas, setSemanas] = React.useState<SemanaParaPoner[] | null>(null);
  const [errorSemanas, setErrorSemanas] = React.useState<string | null>(null);
  const [semanaId, setSemanaId] = React.useState<string | null>(semanaInicialId);
  const [repetir, setRepetir] = React.useState(false);
  // Lo que decide en las sesiones que cambia su lesión (sesión tipo → decisión).
  const [porLesion, setPorLesion] = React.useState<Record<string, DecisionPorLesion>>({});
  const [pendiente, startTransition] = React.useTransition();

  // Las semanas del bloque, al abrir. La primera que aún no ha pasado queda elegida.
  // Al abrir (o cambiar de bloque) se vacía lo leído antes: ajuste de estado
  // durante el render; el efecto de abajo solo lee.
  const [lecturaDeSemanas, setLecturaDeSemanas] = React.useState({ abierto, planId, mesocicloId });
  if (lecturaDeSemanas.abierto !== abierto || lecturaDeSemanas.planId !== planId || lecturaDeSemanas.mesocicloId !== mesocicloId) {
    setLecturaDeSemanas({ abierto, planId, mesocicloId });
    if (abierto) {
      setSemanas(null);
      setErrorSemanas(null);
    }
  }

  React.useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    semanasParaPonerAction({ planId, mesocicloId })
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) return setErrorSemanas(r.error);
        setSemanas(r.data);
        setSemanaId((actual) =>
          actual && r.data.some((s) => s.microcycleId === actual && !s.vivida) ? actual : (r.data.find((s) => !s.vivida)?.microcycleId ?? null),
        );
      })
      .catch(() => vivo && setErrorSemanas("No he podido leer las semanas del bloque."));
    return () => {
      vivo = false;
    };
  }, [abierto, planId, mesocicloId]);

  const destinos = React.useMemo(() => (semanaId ? [semanaId] : []), [semanaId]);
  const { vigentes: elecciones, firma: firmaElecciones, elegir, limpiar } = useEleccionesDePeldano(destinos, true);
  const clave = `${semanaId ?? ""}|${repetir ? "r" : "a"}|${firmaElecciones}|${JSON.stringify(porLesion)}`;
  const conPorLesion = Object.keys(porLesion).length > 0 ? { porLesion } : {};

  const [previa, setPrevia] = React.useState<{
    clave: string;
    semana: string | null;
    plan: PrevisualizacionDePoner | null;
    error: string | null;
  } | null>(null);
  const [recarga, setRecarga] = React.useState(0);

  React.useEffect(() => {
    if (!abierto || !semanaId) return;
    let vivo = true;
    previsualizarPonerLaSemanaAction({
      planId,
      mesocicloId,
      microcycleId: semanaId,
      ...(elecciones.length > 0 ? { elecciones: elecciones.map((e) => ({ sesionId: e.origen, workoutId: e.workoutId })) } : {}),
      ...(repetir ? { repetir: true } : {}),
      ...conPorLesion,
    })
      .then((r) => vivo && setPrevia({ clave, semana: semanaId, plan: r.ok ? r.data : null, error: r.ok ? null : r.error }))
      .catch(() => vivo && setPrevia({ clave, semana: semanaId, plan: null, error: "No he podido calcular la semana." }));
    return () => {
      vivo = false;
    };
    // `elecciones` entra por su firma (`clave`): su identidad cambia a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, planId, mesocicloId, semanaId, clave, recarga]);

  // Al cambiar de semana se sigue viendo la tabla anterior hasta que llega la nueva.
  const mostrado = previa && previa.semana === semanaId ? previa : null;
  const vigente = previa?.clave === clave ? previa : null;
  const plan = mostrado?.plan ?? null;
  const sinPoner = plan?.lineas.filter((l) => l.estado !== "poner") ?? [];
  // En el grupo la intención se escribe como hueco; en el atleta no hay dónde dejarla.
  // Lo que su lesión deja por decidir o quita no se escribe.
  const noSeEscriben = plan ? plan.resumen.porLesionPorDecidir + plan.resumen.porLesionQuitadas : 0;
  const seEscribe = plan ? plan.resumen.poner - noSeEscriben + (plan.destino === "grupo" ? plan.resumen.intencion : 0) : 0;
  const conLesion = plan ? plan.lineas.filter((l) => plan.porLesion[l.sesionId]) : [];

  function poner() {
    const aEscribir = vigente?.plan;
    if (!aEscribir || !semanaId || seEscribe === 0 || pendiente) return;
    startTransition(async () => {
      const r = await ponerLaSemanaAction({
        planId,
        mesocicloId,
        microcycleId: semanaId,
        firma: aEscribir.firma,
        ...(elecciones.length > 0 ? { elecciones: elecciones.map((e) => ({ sesionId: e.origen, workoutId: e.workoutId })) } : {}),
        ...(repetir ? { repetir: true } : {}),
        ...conPorLesion,
      });
      if (!r.ok) {
        toast.error(r.error);
        setRecarga((n) => n + 1);
        router.refresh();
        return;
      }
      const { ids, ajustes, puestas, intenciones, omitidas, destino } = r.data;
      toast.success(`${puestas} puesta${puestas === 1 ? "" : "s"}${intenciones > 0 ? ` · ${intenciones} sin entreno` : ""}${omitidas > 0 ? ` · ${omitidas} sin poner` : ""}`, {
        duration: 15_000,
        action:
          ids.length > 0 || (ajustes?.length ?? 0) > 0
            ? {
                label: "Deshacer",
                onClick: () =>
                  void deshacerPonerLaSemanaAction({ planId, destino, ids, ...(ajustes?.length ? { ajustes } : {}) }).then((d) => {
                    if (!d.ok) toast.error(d.error);
                    router.refresh();
                  }),
              }
            : undefined,
      });
      setAbierto(false);
      limpiar();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        if (pendiente) return;
        setAbierto(o);
        if (!o) {
          limpiar();
          setPrevia(null);
          setRepetir(false);
          setPorLesion({});
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="pointer-coarse:min-h-11" aria-label={etiqueta}>
            <CalendarCheck aria-hidden="true" />
            {etiqueta}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Poner la semana</DialogTitle>
          <DialogDescription>{titulo}</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
          {errorSemanas ? (
            <p role="alert" className="text-xs text-destructive">
              {errorSemanas}
            </p>
          ) : semanas == null ? (
            <Cargando />
          ) : (
            <div role="group" aria-label="Semana del bloque" className="flex flex-wrap gap-1.5">
              {semanas.map((s) => (
                <Button
                  key={s.microcycleId}
                  size="sm"
                  variant={semanaId === s.microcycleId ? "default" : "outline"}
                  aria-pressed={semanaId === s.microcycleId}
                  disabled={pendiente || s.vivida}
                  className="min-w-11 tabular-nums pointer-coarse:min-h-11"
                  onClick={() => setSemanaId(s.microcycleId)}
                >
                  {s.semanaDelBloque}
                  <span className="font-normal opacity-80">{formatShortDate(s.weekStart)}</span>
                  {s.descarga ? <span aria-label="descarga">↓</span> : null}
                </Button>
              ))}
            </div>
          )}

          {semanas != null && semanas.length > 0 ? (
            <div role="group" aria-label="Peldaño" className="flex gap-1.5">
              {([false, true] as const).map((r) => (
                <Button
                  key={String(r)}
                  size="sm"
                  variant={repetir === r ? "default" : "outline"}
                  aria-pressed={repetir === r}
                  disabled={pendiente}
                  className="min-w-11 pointer-coarse:min-h-11"
                  onClick={() => {
                    if (repetir === r) return;
                    setRepetir(r);
                    limpiar();
                  }}
                >
                  {r ? "Repite" : "Avanza"}
                </Button>
              ))}
            </div>
          ) : null}

          {semanaId && mostrado == null && !errorSemanas ? <Cargando /> : null}
          {mostrado?.error ? (
            <p role="alert" className="text-xs text-destructive">
              {mostrado.error}
            </p>
          ) : null}

          {plan ? (
            <>
              <p className="flex flex-wrap gap-x-3 text-xs tabular-nums" aria-label="Resumen">
                <span>
                  <b className="font-medium">{plan.resumen.poner}</b> a poner
                </span>
                {plan.resumen.intencion > 0 ? <span>{plan.resumen.intencion} sin entreno</span> : null}
                {plan.resumen.omitidas > 0 ? <span>{plan.resumen.omitidas} sin poner</span> : null}
                {plan.horas && (plan.horas.excesoS > 0 || plan.horas.holguraS > 0) ? (
                  <span aria-label="Horas frente al mapa" className={plan.horas.excesoS > 0 ? "text-destructive" : undefined}>
                    {plan.horas.excesoS > 0
                      ? `+${formatHorasMinutos(plan.horas.excesoS)}`
                      : `-${formatHorasMinutos(plan.horas.holguraS)}`}
                  </span>
                ) : null}
              </p>

              {plan.proyeccion.length > 0 ? (
                <TablaDePeldanos
                  semana={plan.microcycleId}
                  lineas={plan.proyeccion}
                  escaleras={plan.escaleras}
                  deshabilitado={pendiente}
                  onElegir={elegir}
                />
              ) : null}

              {conLesion.length > 0 ? (
                <div className="flex flex-col gap-1.5" aria-label="Por lesión">
                  {conLesion.map((l) => (
                    <FilaPorLesion
                      key={l.sesionId}
                      v={plan.porLesion[l.sesionId]!}
                      fecha={`${WEEKDAY_LABELS[l.dia - 1]} ${formatShortDate(l.fecha)}`}
                      original={plan.proyeccion.find((x) => x.sourceId === l.sesionId)?.titulo ?? l.texto}
                      deshabilitado={pendiente}
                      onDecidir={(d) => setPorLesion((x) => ({ ...x, [l.sesionId]: d }))}
                    />
                  ))}
                </div>
              ) : null}

              {sinPoner.length > 0 ? (
                <ul className="flex flex-col gap-1" aria-label="Sin poner">
                  {sinPoner.map((l) => (
                    <li
                      key={l.sesionId}
                      data-estado={l.estado}
                      className={cn(
                        "flex min-h-8 items-center gap-2 rounded-md border px-2 py-1 text-xs pointer-coarse:min-h-11",
                        l.estado === "intencion" ? "border-dashed border-border" : "border-border/50 text-muted-foreground",
                      )}
                    >
                      <span className="w-7 shrink-0 tabular-nums text-muted-foreground">{WEEKDAY_LABELS[l.dia - 1]}</span>
                      <span className="min-w-0 flex-1 break-words">{l.texto}</span>
                      <Badge variant={l.estado === "intencion" ? "secondary" : "outline"}>{l.motivo ? ETIQUETA_DEL_MOTIVO[l.motivo] : ""}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" className="pointer-coarse:min-h-11" onClick={() => setAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button className="pointer-coarse:min-h-11" onClick={poner} disabled={pendiente || !vigente?.plan || seEscribe === 0}>
            {pendiente || (plan != null && vigente == null) ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarCheck aria-hidden="true" />}
            {seEscribe > 0 ? `Poner ${seEscribe}` : "Poner"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Cargando() {
  return (
    <div className="flex items-center justify-center py-4">
      <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  );
}
