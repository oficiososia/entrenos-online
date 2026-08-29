"use client";

/**
 * DuplicateWeekDialog — "Duplicar semana" (Fase 1 autoría directa,
 * docs/specs/autoria-directa-entrenador/diagnostico.md). Vive en la cabecera
 * de cada microciclo (microcycle-grid.tsx), junto a `<GenerateWeekButton>` —
 * mismo idioma visual (Button outline/sm, h-6). Nada se escribe hasta que el
 * coach confirma "Duplicar" — igual que el resto de diálogos de
 * confirmación del módulo (ladder-fill-dialog.tsx, edit-periodization-dialog.tsx).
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatShortDate } from "@/lib/periodization/utils";
import {
  duplicateMicrocycleAssignments,
  previewDuplicateWeekProgression,
} from "@/app/(app)/periodization/actions";
import type { ResumenPrevioDeProyeccion } from "@/lib/periodization/proyectar-semana";

/** Semana del plan candidata a destino — subconjunto de MicrocycleRow (solo lo que el selector necesita). */
export interface DuplicateWeekTargetOption {
  id: string;
  week_start: string;
}


interface DuplicateWeekDialogProps {
  sourceMicrocycleId: string;
  sourceWeekStart: string;
  /** Nº de asignaciones de la semana origen — ya lo tiene el timeline (microcycle.assignments.length), evita otra query. */
  sourceAssignmentsCount: number;
  /** TODAS las semanas del plan (across mesociclos), pre-ordenadas por `week_start` — para el selector de destino. */
  allMicrocycles: DuplicateWeekTargetOption[];
}

export function DuplicateWeekDialog({
  sourceMicrocycleId,
  sourceWeekStart,
  sourceAssignmentsCount,
  allMicrocycles,
}: DuplicateWeekDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [replace, setReplace] = React.useState(false);
  const [progresar, setProgresar] = React.useState(false);
  /**
   * El resultado del resumen previo, ETIQUETADO con la semana destino a la que
   * corresponde. Se guarda la etiqueta y no un flag de "cargando" aparte porque
   * así "¿estoy esperando?" y "¿esto es de la semana que hay elegida ahora?" se
   * DERIVAN de un único estado (mismo principio que `effectiveTargetId` más
   * abajo: https://react.dev/learn/you-might-not-need-an-effect). Sin esto
   * harían falta tres setState síncronos dentro del efecto, que es justo lo que
   * provoca renders en cascada.
   */
  const [resultado, setResultado] = React.useState<{
    targetId: string;
    data: ResumenPrevioDeProyeccion | null;
    error: string | null;
  } | null>(null);

  // Cualquier semana del plan EXCEPTO la propia origen (duplicar una semana
  // sobre sí misma no tiene sentido de producto — la action además lo
  // rechaza como defensa de cinturón-y-tirantes).
  const targets = React.useMemo(
    () => allMicrocycles.filter((m) => m.id !== sourceMicrocycleId),
    [allMicrocycles, sourceMicrocycleId],
  );

  // Default: la semana INMEDIATAMENTE SIGUIENTE a la origen (allMicrocycles
  // ya viene ordenada por week_start) — el caso de uso más común ("repite
  // esta semana la que viene"). Si la origen es la última del plan, cae a la
  // primera semana disponible en `targets`.
  const defaultTargetId = React.useMemo(() => {
    const sourceIdx = allMicrocycles.findIndex((m) => m.id === sourceMicrocycleId);
    const next = sourceIdx >= 0 ? allMicrocycles[sourceIdx + 1] : undefined;
    return next?.id ?? targets[0]?.id ?? "";
  }, [allMicrocycles, sourceMicrocycleId, targets]);

  const [targetId, setTargetId] = React.useState(defaultTargetId);

  // Valor EFECTIVO mostrado/usado: si `targetId` (el último elegido, o el
  // default inicial) ya no aparece en `targets` -- p. ej. el default se
  // calculó en el primer render antes de que `allMicrocycles` trajera datos
  // reales -- cae al default recalculado. Se deriva en cada render en vez de
  // "resincronizar" el estado con un efecto (mismo principio que
  // https://react.dev/learn/you-might-not-need-an-effect: un valor derivable
  // de las props/estado existentes no necesita su propio estado+efecto).
  const effectiveTargetId = targets.some((t) => t.id === targetId) ? targetId : defaultTargetId;

  /**
   * QUÉ VA A PASAR, ANTES DE ESCRIBIR. Se pide al encender el interruptor y
   * cada vez que cambia la semana destino (el peldaño depende de si esa semana
   * es de carga o de descarga y de cuántas semanas de carga tiene su ciclo).
   * No escribe nada: `previewDuplicateWeekProgression` solo lee.
   *
   * `vivo` corta las respuestas que llegan tarde: cambiar de destino dos veces
   * seguidas no puede dejar en pantalla el resumen de la primera.
   */
  React.useEffect(() => {
    if (!open || !progresar || !effectiveTargetId) return;
    let vivo = true;
    previewDuplicateWeekProgression(sourceMicrocycleId, effectiveTargetId)
      .then((res) => {
        if (!vivo) return;
        setResultado(
          res.ok
            ? { targetId: effectiveTargetId, data: res.data ?? null, error: null }
            : { targetId: effectiveTargetId, data: null, error: res.error },
        );
      })
      .catch(() => {
        if (!vivo) return;
        setResultado({
          targetId: effectiveTargetId,
          data: null,
          error: "No hemos podido calcular lo que va a pasar.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [open, progresar, effectiveTargetId, sourceMicrocycleId]);

  // Solo vale el resumen de la semana que hay elegida AHORA: cambiar de destino
  // dos veces seguidas no puede dejar en pantalla el de la primera.
  const vigente = resultado?.targetId === effectiveTargetId ? resultado : null;
  const cargandoResumen = progresar && !!effectiveTargetId && vigente == null;

  function handleConfirm() {
    if (!effectiveTargetId || pending) return;
    startTransition(async () => {
      const res = await duplicateMicrocycleAssignments(sourceMicrocycleId, effectiveTargetId, {
        replace,
        progresar,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const copied = res.data?.copied ?? 0;
      const progresados = res.data?.progresados ?? 0;
      const targetWeek = allMicrocycles.find((m) => m.id === effectiveTargetId);
      toast.success(
        `${copied} entreno${copied === 1 ? "" : "s"} copiado${copied === 1 ? "" : "s"}` +
          (targetWeek ? ` a la semana del ${formatShortDate(targetWeek.week_start)}.` : ".") +
          // Se dice SIEMPRE cuántos avanzaron, incluido el cero: "0 de 6 han
          // subido de peldaño" es información, no un fallo (Z1/Z2 no llevan
          // escalera por doctrina y un tercio de las casillas solo tiene uno).
          (progresar
            ? ` ${progresados} de ${copied} ${progresados === 1 ? "cambia" : "cambian"} de peldaño.`
            : ""),
      );
      setOpen(false);
      setReplace(false);
      setProgresar(false);
      router.refresh();
    });
  }

  // Solo hay una semana en el plan (o ninguna otra) — nada a lo que duplicar.
  if (targets.length === 0) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) setOpen(o);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            disabled={sourceAssignmentsCount === 0}
            className="h-6 gap-1 px-1.5 text-xs"
            aria-label="Duplicar semana"
            title={
              sourceAssignmentsCount === 0
                ? "Esta semana no tiene entrenos que duplicar"
                : undefined
            }
          >
            <Copy className="size-3" aria-hidden />
            Duplicar semana
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicar semana</DialogTitle>
          <DialogDescription>
            Copia los {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"} de
            la semana del {formatShortDate(sourceWeekStart)} a otra semana del plan.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">Semana destino</span>
            <Select value={effectiveTargetId} onValueChange={(v) => setTargetId(v as string)}>
              <SelectTrigger size="sm" className="w-full">
                {/* `<Select>` (@base-ui/react) no deriva la etiqueta del
                trigger a partir de los `<SelectItem>` montados en el popup
                -- son dos caminos de render independientes (mismo gotcha que
                new-periodization-dialog.tsx con el selector de atleta): sin
                children explícitos, `<SelectValue>` cae a mostrar el `value`
                crudo (el UUID) en el estado CERRADO, aunque el popup abierto
                pinte bien las opciones. */}
                <SelectValue placeholder="Elige una semana">
                  {effectiveTargetId
                    ? (() => {
                        const target = targets.find((t) => t.id === effectiveTargetId);
                        return target ? `Semana del ${formatShortDate(target.week_start)}` : null;
                      })()
                    : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {targets.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    Semana del {formatShortDate(m.week_start)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
            <div className="flex flex-col">
              <span className="text-xs font-medium text-foreground">
                Reemplazar entrenos existentes del destino
              </span>
              <span className="text-xs text-muted-foreground">
                Desactivado: añade sin tocar lo que ya haya esa semana.
              </span>
            </div>
            <Switch checked={replace} onCheckedChange={setReplace} size="sm" disabled={pending} />
          </div>

          {/* "Y LAS CAMBIA" — lo que hoy hace a mano en TrainingPeaks. Apagado
              por defecto: sin tocarlo, duplicar sigue siendo copiar. */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 px-2.5 py-2">
            <div className="flex flex-col">
              <span className="flex items-center gap-1 text-xs font-medium text-foreground">
                <TrendingUp className="size-3 text-muted-foreground" aria-hidden />
                Progresar los entrenos
              </span>
              <span className="text-xs text-muted-foreground">
                Desactivado: copia el mismo entreno. Activado: cada uno avanza al peldaño que le
                toca a esa semana.
              </span>
            </div>
            <Switch
              checked={progresar}
              onCheckedChange={setProgresar}
              size="sm"
              disabled={pending}
            />
          </div>

          {progresar ? (
            <ResumenDeLaProyeccion
              cargando={cargandoResumen}
              error={vigente?.error ?? null}
              resumen={vigente?.data ?? null}
            />
          ) : null}

          <p className="text-xs text-muted-foreground">
            Se copiarán {sourceAssignmentsCount} entreno{sourceAssignmentsCount === 1 ? "" : "s"}.
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button size="sm" onClick={handleConfirm} disabled={pending || !effectiveTargetId}>
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending ? "Duplicando…" : "Duplicar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * EL RESUMEN PREVIO — "estas N suben, estas M se quedan igual y por qué".
 *
 * Los dos motivos de "se queda igual" NO se conflactan, y esa es la razón de
 * que este bloque exista: `plana_por_diseno` es DOCTRINA (Z1/Z2 no llevan
 * escalera de catálogo; ahí la dosis la mueve el volumen de la semana, que ya
 * ondula con el mesociclo) y `plana_por_carencia` es un HUECO real del catálogo
 * — 138 de las 361 casillas-nivel tienen un solo peldaño. Decir "no progresa"
 * a secas sería la avería de siempre en esta casa: «la consulta falló» mostrado
 * como «no hay datos».
 *
 * Y enseña la limitación en vez de esconderla: la escalera del motor no cruza
 * niveles, así que mueve la FORMA y el reloj (la fila) y no el VOLUMEN (la
 * columna). Sus progresiones medidas mueven las dos, así que esto es media
 * progresión y el coach tiene que saberlo antes de aceptar.
 */
function ResumenDeLaProyeccion({
  cargando,
  error,
  resumen,
}: {
  cargando: boolean;
  error: string | null;
  resumen: ResumenPrevioDeProyeccion | null;
}) {
  if (cargando) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Calculando qué peldaño le toca a cada entreno…
      </div>
    );
  }

  if (error) {
    // "La consulta falló" NUNCA se pinta como "no hay datos".
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-xs text-destructive">
        {error}
      </div>
    );
  }

  if (!resumen) return null;

  const { resumen: r } = resumen;
  const semana = resumen.esDescarga
    ? `Semana ${resumen.semanaDelBloque} del bloque — DESCARGA: los entrenos bajan de peldaño.`
    : `Semana ${resumen.semanaDelBloque} del bloque, de carga — el paso se reparte entre las ${resumen.semanasDeCarga} semana${resumen.semanasDeCarga === 1 ? "" : "s"} de carga de su ciclo.`;

  const detalle: string[] = [];
  if (r.sinEscaleraPorDiseno > 0) {
    detalle.push(
      `${r.sinEscaleraPorDiseno} en Z1/Z2 — no ${r.sinEscaleraPorDiseno === 1 ? "lleva" : "llevan"} escalera por doctrina: ahí la dosis la mueve el volumen de la semana.`,
    );
  }
  if (r.sinEscaleraPorCarencia > 0) {
    detalle.push(
      `${r.sinEscaleraPorCarencia} sin más peldaños en su casilla del catálogo — esa progresión no da más de sí.`,
    );
  }
  if (r.fueraDeCatalogo > 0) {
    detalle.push(
      `${r.fueraDeCatalogo} de fuerza o texto libre — la fuerza sí avanza: se re-deriva su dosis para esa semana.`,
    );
  }
  if (r.sinCelda > 0) {
    detalle.push(
      `${r.sinCelda} que no hemos podido situar en el catálogo — se ${r.sinCelda === 1 ? "copia" : "copian"} tal cual.`,
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2">
      <span className="text-xs font-medium text-foreground">{semana}</span>
      <span className="text-xs text-foreground">
        {r.suben > 0
          ? `${r.suben} ${r.suben === 1 ? "sube" : "suben"} de peldaño`
          : "Ninguno sube de peldaño"}
        {r.bajan > 0 ? ` · ${r.bajan} ${r.bajan === 1 ? "baja" : "bajan"}` : ""}
        {r.seMantienen > 0
          ? ` · ${r.seMantienen} se ${r.seMantienen === 1 ? "queda" : "quedan"} en el suyo`
          : ""}
        {" · "}
        {r.total} entreno{r.total === 1 ? "" : "s"} en total.
      </span>
      {detalle.length > 0 ? (
        <ul className="flex list-disc flex-col gap-0.5 pl-4 text-xs text-muted-foreground">
          {detalle.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
      <span className="text-xs text-muted-foreground">{resumen.aviso}</span>
    </div>
  );
}
