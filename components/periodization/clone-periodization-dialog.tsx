"use client";

/**
 * ClonePeriodizationDialog — "Clonar a otro atleta" (F1 "plantilla →
 * asignar", docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md
 * §3/§5.3). Vive en la cabecera de `/periodization/[id]`, junto a
 * `EditPeriodizationDialog` — mismo idioma visual (Button outline/sm, mismos
 * primitivos de Dialog/Select que `DuplicateWeekDialog` y
 * `NewPeriodizationDialog`). Nada se escribe hasta que el coach confirma
 * "Clonar".
 *
 * A diferencia de `DuplicateWeekDialog` (una semana, MISMO plan), esto clona
 * el plan ENTERO a OTRO atleta — la action
 * (`clonePeriodizationToAthlete`) re-ancla todas las fechas, reescala
 * horas/zona al nivel del destino Y (research/clonar-plan-adaptar-nivel)
 * sustituye el `workout_id` de cada sesión por su equivalente en la MISMA
 * familia al nivel del destino, disciplina por disciplina — sin equivalente
 * en el catálogo, se deja el entreno original y queda avisado en el plan
 * (`plan_warnings`, código `brecha_nivel`), nunca inventado. Versión F1: sin
 * selector de "modo de adaptación" (§5.3 del diseño solo esboza "copiar tal
 * cual" / "reescalar" / "adaptar con IA") — este slice SIEMPRE reescala por
 * nivel (el camino determinista); el adaptador IA (L2) es trabajo futuro, no
 * de esta pieza.
 */

import * as React from "react";
import { Copy, Loader2 } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { todayIso } from "@/lib/periodization/utils";
import { clonePeriodizationToAthlete } from "@/app/(app)/periodization/clone-periodization-actions";

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface ClonePeriodizationDialogProps {
  sourcePeriodizationId: string;
  sourcePeriodizationName: string;
  /** Id del atleta DUEÑO del plan origen — se excluye del selector de destino. */
  sourceAthleteId: string;
  /** Atletas del coach (ya activos) — mismo listado que `fetchCoachAthletes()`. */
  athletes: AthleteLite[];
  /** Ids `is_test` a ocultar por defecto — mismo criterio que el resto de la app. */
  testAthleteIds?: string[];
}

export function ClonePeriodizationDialog({
  sourcePeriodizationId,
  sourcePeriodizationName,
  sourceAthleteId,
  athletes,
  testAthleteIds = [],
}: ClonePeriodizationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [targetAthleteId, setTargetAthleteId] = React.useState("");
  const [newStartDate, setNewStartDate] = React.useState(todayIso());

  // El atleta origen nunca es una opción válida de destino (clonar un plan
  // "a sí mismo" no es el caso de uso de esta pieza — ver docblock de la
  // server action). Los atletas is_test se ocultan por el mismo criterio que
  // en cualquier otro selector de la app (revelables con ?testAthletes=1 en
  // la URL de ESTA página, igual que /periodization).
  const targetOptions = React.useMemo(() => {
    const withoutSource = athletes.filter((a) => a.id !== sourceAthleteId);
    return hideTestAthletes(
      withoutSource,
      (a) => a.id,
      new Set(testAthleteIds),
      (a) => a.id === targetAthleteId,
    ).sort((a, b) => a.first_name.localeCompare(b.first_name));
  }, [athletes, sourceAthleteId, testAthleteIds, targetAthleteId]);

  const canConfirm = targetAthleteId.length > 0 && newStartDate.length > 0 && !pending;

  function handleConfirm() {
    if (!canConfirm) return;
    startTransition(async () => {
      const res = await clonePeriodizationToAthlete(
        sourcePeriodizationId,
        targetAthleteId,
        newStartDate,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const athleteName = targetOptions.find((a) => a.id === targetAthleteId);
      const aQuien = athleteName
        ? `a ${athleteName.first_name} ${athleteName.last_name}`
        : "";
      const { partesNoCopiadas } = res.data;
      if (partesNoCopiadas.length > 0) {
        // Verde sobre un plan al que le faltan piezas es la mentira que este
        // diálogo contaba. El aviso además queda EN EL PLAN (`plan_warnings`),
        // así que este toast puede ser corto: su trabajo es que no se vaya de
        // aquí creyendo que está todo.
        toast.warning(
          `Plan clonado ${aQuien}, pero ${partesNoCopiadas.length} ${
            partesNoCopiadas.length === 1 ? "parte no se copió" : "partes no se copiaron"
          }: ${partesNoCopiadas
            .slice(0, 2)
            .map((p) => p.parte)
            .join("; ")}${partesNoCopiadas.length > 2 ? "…" : ""}. Lo tienes detallado en el aviso del plan.`,
        );
      } else {
        toast.success(aQuien ? `Plan clonado ${aQuien}.` : "Plan clonado.");
      }
      setOpen(false);
      router.push(`/periodization/${res.data.id}`);
    });
  }

  // Sin destinos NO se esconde la acción: se muestra desactivada y explicando
  // por qué. Esconderla se lee como "esta función no existe" — y el caso más
  // probable de lista vacía es que los únicos otros atletas del coach estén
  // marcados como de prueba (el caso real de esta cuenta: 13 de 14), que se
  // revelan con ?testAthletes=1 en la URL.
  const hasOtherAthletes = athletes.some((a) => a.id !== sourceAthleteId);
  if (targetOptions.length === 0) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        title={
          hasOtherAthletes
            ? "Los demás atletas están marcados como de prueba. Añade ?testAthletes=1 a la URL para poder elegirlos."
            : "Necesitas otro atleta para clonar este plan."
        }
      >
        <Copy aria-hidden="true" />
        Clonar a otro atleta
      </Button>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!pending) {
          setOpen(o);
          if (!o) {
            setTargetAthleteId("");
            setNewStartDate(todayIso());
          }
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Copy aria-hidden="true" />
            Clonar a otro atleta
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Clonar periodización a otro atleta</DialogTitle>
          <DialogDescription>
            Copia toda la estructura de &ldquo;{sourcePeriodizationName}&rdquo; (mesociclos,
            semanas y entrenos) a un plan nuevo, re-anclada a la fecha que elijas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cp-athlete">Atleta destino</Label>
            <Select value={targetAthleteId} onValueChange={(v) => setTargetAthleteId((v as string) ?? "")}>
              <SelectTrigger id="cp-athlete" className="w-full">
                <SelectValue placeholder="Selecciona un atleta">
                  {targetAthleteId
                    ? (() => {
                        const a = targetOptions.find((x) => x.id === targetAthleteId);
                        return a ? `${a.first_name} ${a.last_name}` : null;
                      })()
                    : null}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {targetOptions.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.first_name} {a.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cp-start">Fecha de inicio</Label>
            <Input
              id="cp-start"
              type="date"
              value={newStartDate}
              onChange={(e) => setNewStartDate(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-xs text-muted-foreground">
            <p>
              Se copian mesociclos, semanas y entrenos (siempre como planificados —
              no se copia el historial de cumplimiento del atleta origen).
            </p>
            <p>
              Las horas, el reparto de zona y{" "}
              <span className="font-medium text-foreground">
                los entrenos de cada sesión
              </span>{" "}
              se adaptan al nivel del atleta destino, disciplina por disciplina; solo se
              conservan los ajustes que fijaste a mano en el origen.
            </p>
            <p>
              Si alguna sesión no tiene un equivalente en tu biblioteca para ese nivel, se
              deja el entreno original y queda avisado en el plan — nunca se inventa
              contenido.
            </p>
          </div>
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
          <Button size="sm" onClick={handleConfirm} disabled={!canConfirm}>
            {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
            {pending ? "Clonando…" : "Clonar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
