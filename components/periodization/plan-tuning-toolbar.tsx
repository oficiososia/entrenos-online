"use client";

/**
 * plan-tuning-toolbar.tsx — los tres ajustes del plan que hasta hoy solo se
 * podían pedir escribiéndole al copiloto, ahora en la barra de la Foto.
 *
 * Los tres viven aquí a propósito:
 *   - el VOLUMEN y el % POR ZONA son la foto del plan: es donde el coach los
 *     mira, así que es donde tiene que poder moverlos;
 *   - la PERIODIZACIÓN INVERSA porque es lo que la propia app ya prometía. Tres
 *     pantallas (el editor de bloques, «Cuéntame la temporada» y el panel de
 *     modos) leen su estado para bloquear controles y le dicen al coach
 *     «desactívala (en la Foto)» — y en la Foto no había nada que tocar. Este
 *     es el control al que apuntaban.
 *
 * CONTRATO: proponer → enseñar qué cambia con números → escribir solo al
 * confirmar. Ninguno de los tres botones escribe: piden la propuesta a
 * `propose-actions.ts` (que no toca nada) y la pintan con la MISMA card que ya
 * usaba el chat, que es la que llama a la action que escribe.
 *
 * NUNCA UN BOTÓN QUE YA SE SABE QUE NO PUEDE FUNCIONAR: la página lee antes las
 * precondiciones (`fetchCapacidadesDelPlan`) y, cuando falta algo, el sitio del
 * botón lo ocupa la frase que dice qué falta. No un botón apagado que solo se
 * descubre pulsándolo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Loader2, Percent, TimerReset } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GlobalVolumeAdjustCard } from "@/components/periodization/global-volume-adjust-card";
import { FotoProposalCard } from "@/components/periodization/foto-proposal-card";
import { InverseToggleCard } from "@/components/periodization/inverse-toggle-card";
import {
  fetchCapacidadesDelPlan,
  proposeGlobalVolume,
  proposeInverse,
  proposeZoneShape,
} from "@/app/(app)/periodization/[id]/propose-actions";
import type {
  CapacidadesDelPlan,
  PropuestaDeFormaDeZonas,
  PropuestaDeInversa,
  PropuestaDeVolumenGlobal,
} from "@/lib/periodization/propuestas-de-plan";

/* -------------------------------------------------------------------------- */
/* Vocabulario de pantalla — la palabra del entrenador, nunca el código        */
/* -------------------------------------------------------------------------- */

const FASES: Array<{ valor: "base" | "build" | "peak" | "race"; etiqueta: string }> = [
  { valor: "base", etiqueta: "Base" },
  { valor: "build", etiqueta: "Construcción" },
  { valor: "peak", etiqueta: "Pico" },
  { valor: "race", etiqueta: "Competición" },
];

const DISCIPLINAS: Array<{ valor: string; etiqueta: string }> = [
  { valor: "todas", etiqueta: "Las tres disciplinas" },
  { valor: "natacion", etiqueta: "Solo natación" },
  { valor: "ciclismo", etiqueta: "Solo ciclismo" },
  { valor: "carrera", etiqueta: "Solo carrera" },
];

const ALCANCES: Array<{ valor: "remaining_weeks" | "phase"; etiqueta: string }> = [
  { valor: "remaining_weeks", etiqueta: "Las semanas que quedan" },
  { valor: "phase", etiqueta: "Una fase entera" },
];

const FORMAS: Array<{ valor: string; etiqueta: string; ayuda: string }> = [
  {
    valor: "more_base_volume",
    etiqueta: "Más volumen fácil",
    ayuda: "Sube el peso de Z1-Z2 y baja el resto proporcionalmente.",
  },
  {
    valor: "polarize",
    etiqueta: "Más polarizado",
    ayuda: "Mucho Z1-Z2 y algo de Z5 arriba; vacía la franja de en medio.",
  },
  {
    valor: "pyramidalize",
    etiqueta: "Más piramidal",
    ayuda: "Escalona hacia abajo: mucha base, poca punta.",
  },
  {
    valor: "emphasize_threshold",
    etiqueta: "Énfasis en umbral",
    ayuda: "Sube Z3-Z4. Evidencia baja: es heurística de entrenador.",
  },
  {
    valor: "reduce_peak_intensity",
    etiqueta: "Menos intensidad alta",
    ayuda: "Recorta Z5 y por encima sin tocar la base.",
  },
];

/* -------------------------------------------------------------------------- */
/* Pieza compartida: el hueco de un control que hoy no puede funcionar         */
/* -------------------------------------------------------------------------- */

function NoSePuedeTodavia({ que, motivo }: { que: string; motivo: string }) {
  return (
    <span className="text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{que}:</span> {motivo}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 1) Ajustar el volumen                                                       */
/* -------------------------------------------------------------------------- */

function AjustarVolumen({ periodizationId, onCambio }: { periodizationId: string; onCambio: () => void }) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [alcance, setAlcance] = React.useState<"remaining_weeks" | "phase">("remaining_weeks");
  const [fase, setFase] = React.useState<"base" | "build" | "peak" | "race">("base");
  const [disciplina, setDisciplina] = React.useState("todas");
  const [deltaPct, setDeltaPct] = React.useState(-10);
  const [calculando, setCalculando] = React.useState(false);
  const [propuesta, setPropuesta] = React.useState<PropuestaDeVolumenGlobal | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const pedirPropuesta = React.useCallback(() => {
    setCalculando(true);
    setError(null);
    setPropuesta(null);
    void proposeGlobalVolume({
      periodizationId,
      alcance,
      deltaPct,
      fase: alcance === "phase" ? fase : null,
      disciplineCode: disciplina === "todas" ? null : (disciplina as "natacion"),
    }).then((r) => {
      setCalculando(false);
      if (r.ok) setPropuesta(r.propuesta);
      else setError(r.error);
    });
  }, [periodizationId, alcance, fase, disciplina, deltaPct]);

  const cerrar = (v: boolean) => {
    setAbierto(v);
    if (!v) {
      // Al cerrar se refresca: si el coach confirmó, la Foto ya tiene horas
      // nuevas; si no confirmó, no se ha escrito nada y el refresco es inocuo.
      setPropuesta(null);
      setError(null);
      router.refresh();
      onCambio();
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={cerrar}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline" className="gap-1.5">
            <TimerReset className="size-3.5" aria-hidden="true" />
            Ajustar el volumen
          </Button>
        }
      />
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0 pointer-coarse:overflow-visible">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            Ajustar el volumen del plan
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            Sube o baja las horas planificadas de un tramo entero. Primero te enseñamos
            semana a semana qué cambiaría; nada se escribe hasta que confirmes.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vol-alcance" className="text-xs font-semibold">
                Qué tramo
              </Label>
              <Select
                value={alcance}
                onValueChange={(v) => setAlcance(v as "remaining_weeks" | "phase")}
              >
                <SelectTrigger id="vol-alcance" size="sm" className="w-full">
                  <SelectValue>
                    {ALCANCES.find((a) => a.valor === alcance)?.etiqueta}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ALCANCES.map((a) => (
                    <SelectItem key={a.valor} value={a.valor}>
                      {a.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {alcance === "phase" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="vol-fase" className="text-xs font-semibold">
                  Qué fase
                </Label>
                <Select value={fase} onValueChange={(v) => setFase(v as "base")}>
                  <SelectTrigger id="vol-fase" size="sm" className="w-full">
                    <SelectValue>{FASES.find((f) => f.valor === fase)?.etiqueta}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {FASES.map((f) => (
                      <SelectItem key={f.valor} value={f.valor}>
                        {f.etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vol-disciplina" className="text-xs font-semibold">
                Qué disciplina
              </Label>
              <Select value={disciplina} onValueChange={(v) => setDisciplina(v as string)}>
                <SelectTrigger id="vol-disciplina" size="sm" className="w-full">
                  <SelectValue>
                    {DISCIPLINAS.find((d) => d.valor === disciplina)?.etiqueta}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {DISCIPLINAS.map((d) => (
                    <SelectItem key={d.valor} value={d.valor}>
                      {d.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vol-delta" className="text-xs font-semibold">
                Cuánto (%)
              </Label>
              <input
                id="vol-delta"
                type="number"
                min={-60}
                max={60}
                step={5}
                value={deltaPct}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setDeltaPct(Number.isFinite(n) ? Math.max(-60, Math.min(60, n)) : 0);
                }}
                className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm tabular-nums"
              />
              <span className="text-xs text-muted-foreground">
                Negativo baja, positivo sube. Subir más de un 30% de una vez se recorta
                al 30% (techo de subida; heurística de entrenador, no evidencia sólida).
              </span>
            </div>
          </div>

          {error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
              {error}
            </p>
          ) : null}

          {propuesta ? (
            <GlobalVolumeAdjustCard output={propuesta} />
          ) : (
            <p className="text-xs text-muted-foreground">
              Nada se ha escrito todavía. Calcula la propuesta para ver el antes y el
              después de cada semana.
            </p>
          )}
        </div>

        <DialogFooter className="border-t px-6 py-3">
          <DialogClose render={<Button variant="ghost" size="sm" />}>Cerrar</DialogClose>
          <Button size="sm" onClick={pedirPropuesta} disabled={calculando} className="gap-1.5">
            {calculando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {propuesta || error ? "Recalcular" : "Calcular la propuesta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 2) Reformar el % por zona                                                  */
/* -------------------------------------------------------------------------- */

function ReformarZonas({ periodizationId, onCambio }: { periodizationId: string; onCambio: () => void }) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [forma, setForma] = React.useState("more_base_volume");
  const [ambito, setAmbito] = React.useState("todo");
  const [calculando, setCalculando] = React.useState(false);
  const [propuesta, setPropuesta] = React.useState<PropuestaDeFormaDeZonas | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const pedirPropuesta = React.useCallback(() => {
    setCalculando(true);
    setError(null);
    setPropuesta(null);
    void proposeZoneShape({
      periodizationId,
      forma,
      fase: ambito === "todo" ? null : ambito,
    }).then((r) => {
      setCalculando(false);
      if (r.ok) setPropuesta(r.propuesta);
      else setError(r.error);
    });
  }, [periodizationId, forma, ambito]);

  const cerrar = (v: boolean) => {
    setAbierto(v);
    if (!v) {
      setPropuesta(null);
      setError(null);
      router.refresh();
      onCambio();
    }
  };

  const ayuda = FORMAS.find((f) => f.valor === forma)?.ayuda;

  return (
    <Dialog open={abierto} onOpenChange={cerrar}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline" className="gap-1.5">
            <Percent className="size-3.5" aria-hidden="true" />
            Reformar el % por zona
          </Button>
        }
      />
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0 pointer-coarse:overflow-visible">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            Reformar el % por zona
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            Cambia la forma del reparto de todo el plan o de una fase. Te enseñamos el
            antes y el después zona a zona; nada se escribe hasta que confirmes.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="zonas-forma" className="text-xs font-semibold">
                Qué forma quieres
              </Label>
              <Select value={forma} onValueChange={(v) => setForma(v as string)}>
                <SelectTrigger id="zonas-forma" size="sm" className="w-full">
                  <SelectValue>{FORMAS.find((f) => f.valor === forma)?.etiqueta}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {FORMAS.map((f) => (
                    <SelectItem key={f.valor} value={f.valor}>
                      {f.etiqueta}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {ayuda ? <span className="text-xs text-muted-foreground">{ayuda}</span> : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="zonas-ambito" className="text-xs font-semibold">
                Dónde se aplica
              </Label>
              <Select value={ambito} onValueChange={(v) => setAmbito(v as string)}>
                <SelectTrigger id="zonas-ambito" size="sm" className="w-full">
                  <SelectValue>
                    {ambito === "todo"
                      ? "Todo el plan"
                      : `Solo la fase ${FASES.find((f) => f.valor === ambito)?.etiqueta.toLowerCase()}`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">Todo el plan</SelectItem>
                  {FASES.map((f) => (
                    <SelectItem key={f.valor} value={f.valor}>
                      Solo la fase {f.etiqueta.toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
              {error}
            </p>
          ) : null}

          {propuesta ? (
            <FotoProposalCard output={propuesta} />
          ) : (
            <p className="text-xs text-muted-foreground">
              Nada se ha escrito todavía. Las semanas cuyo % editaste a mano se conservan
              intactas.
            </p>
          )}
        </div>

        <DialogFooter className="border-t px-6 py-3">
          <DialogClose render={<Button variant="ghost" size="sm" />}>Cerrar</DialogClose>
          <Button size="sm" onClick={pedirPropuesta} disabled={calculando} className="gap-1.5">
            {calculando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {propuesta || error ? "Recalcular" : "Calcular la propuesta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 3) Periodización inversa                                                   */
/* -------------------------------------------------------------------------- */

function PeriodizacionInversa({
  periodizationId,
  activa,
  onCambio,
}: {
  periodizationId: string;
  activa: boolean;
  onCambio: () => void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = React.useState(false);
  const [calculando, setCalculando] = React.useState(false);
  const [propuesta, setPropuesta] = React.useState<PropuestaDeInversa | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const abrir = (v: boolean) => {
    setAbierto(v);
    if (v) {
      setCalculando(true);
      setError(null);
      setPropuesta(null);
      void proposeInverse({ periodizationId, activar: !activa }).then((r) => {
        setCalculando(false);
        if (r.ok) setPropuesta(r.propuesta);
        else setError(r.error);
      });
    } else {
      setPropuesta(null);
      setError(null);
      router.refresh();
      onCambio();
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={abrir}>
      <DialogTrigger
        render={
          <Button size="sm" variant={activa ? "default" : "outline"} className="gap-1.5">
            <ArrowLeftRight className="size-3.5" aria-hidden="true" />
            {activa ? "Desactivar la inversa" : "Periodización inversa"}
          </Button>
        }
      />
      <DialogContent className="flex max-h-[90vh] w-full max-w-2xl flex-col gap-0 p-0 pointer-coarse:overflow-visible">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-base font-semibold leading-snug">
            {activa ? "Desactivar la periodización inversa" : "Activar la periodización inversa"}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
            {activa
              ? "Vuelve al arco estándar: el perfil más suave a la base y el más intenso a la competición."
              : "Invierte el arco de intensidad entre fases: el perfil más intenso pasa a la base. No reordena ningún bloque."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          {calculando ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Calculando el antes y el después…
            </p>
          ) : error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive">
              {error}
            </p>
          ) : propuesta ? (
            <InverseToggleCard output={propuesta} />
          ) : null}

          {activa ? (
            <p className="text-xs text-muted-foreground">
              Para deshacerlo del todo tendrías que ir semana a semana: al desactivar se
              vuelve a invertir el arco actual, que devuelve la forma original salvo
              redondeos, pero lo que hayas editado a mano desde entonces se queda como está.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Mientras esté activa, los modos de bloque y los diales quedan bloqueados: los
              dos mueven el mismo gradiente y no se combinan.
            </p>
          )}
        </div>

        <DialogFooter className="border-t px-6 py-3">
          <DialogClose render={<Button variant="ghost" size="sm" />}>Cerrar</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* La barra                                                                    */
/* -------------------------------------------------------------------------- */

export interface PlanTuningToolbarProps {
  periodizationId: string;
}

/**
 * Lee las precondiciones ANTES de pintar ningún control (mismo patrón de
 * autolectura que `mesocycle-bar.tsx` y `coach-dials-panel.tsx` usan para el
 * flag de la inversa). Mientras no sabe qué se puede hacer no ofrece botones —
 * pero SÍ dice que está mirando: una fila que desaparece sin más es la forma
 * más silenciosa de esconder un fallo.
 */
export function PlanTuningToolbar({ periodizationId }: PlanTuningToolbarProps) {
  const [capacidades, setCapacidades] = React.useState<CapacidadesDelPlan | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const recargar = React.useCallback(() => {
    void fetchCapacidadesDelPlan(periodizationId)
      .then((r) => {
        if (r.ok) {
          setCapacidades(r.capacidades);
          setError(null);
        } else {
          setCapacidades(null);
          setError(r.error);
        }
      })
      .catch((e: unknown) => {
        // Una excepción de la action (sesión caída, red, migración sin aplicar)
        // NO puede quedarse en una barra vacía que parezca "aquí no hay nada".
        setCapacidades(null);
        setError(e instanceof Error ? e.message : String(e));
      });
  }, [periodizationId]);

  React.useEffect(() => {
    recargar();
  }, [recargar]);

  return (
    <BarraDeAjustes
      periodizationId={periodizationId}
      capacidades={capacidades}
      error={error}
      onCambio={recargar}
    />
  );
}

interface BarraDeAjustesProps {
  periodizationId: string;
  capacidades: CapacidadesDelPlan | null;
  error: string | null;
  onCambio: () => void;
}

/** Separada del contenedor para poder montarla en un test con datos fijos. */
export function BarraDeAjustes({
  periodizationId,
  capacidades,
  error,
  onCambio,
}: BarraDeAjustesProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2">
      <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Ajustes del plan
      </span>

      {error ? (
        <span className="rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1 text-xs leading-snug text-destructive">
          No hemos podido comprobar qué ajustes admite este plan: {error}
        </span>
      ) : null}

      {!error && !capacidades ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          Mirando qué se puede ajustar…
        </span>
      ) : null}

      {capacidades ? (
        <>
          {capacidades.volumenGlobal.disponible ? (
            <AjustarVolumen periodizationId={periodizationId} onCambio={onCambio} />
          ) : (
            <NoSePuedeTodavia
              que="Ajustar el volumen"
              motivo={capacidades.volumenGlobal.motivo ?? "no disponible."}
            />
          )}

          {capacidades.formaDeZonas.disponible ? (
            <ReformarZonas periodizationId={periodizationId} onCambio={onCambio} />
          ) : (
            <NoSePuedeTodavia
              que="Reformar el % por zona"
              motivo={capacidades.formaDeZonas.motivo ?? "no disponible."}
            />
          )}

          {capacidades.inversa.disponible ? (
            <PeriodizacionInversa
              periodizationId={periodizationId}
              activa={capacidades.inversaActiva}
              onCambio={onCambio}
            />
          ) : (
            <NoSePuedeTodavia
              que="Periodización inversa"
              motivo={capacidades.inversa.motivo ?? "no disponible."}
            />
          )}

          {capacidades.inversaActiva ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">
              Inversa activa: los modos de bloque y los diales están bloqueados.
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
