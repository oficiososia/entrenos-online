"use client";

/**
 * ClonePeriodizationDialog — "Clonar a otros atletas": desde Funciona-3 se
 * eligen VARIOS atletas a la vez (el «grupo» mínimo sin concepto de grupo) y,
 * al terminar, el diálogo enseña un informe por atleta: plan creado, qué nivel
 * se usó en cada disciplina y dónde le faltaba nivel (lib/periodization/
 * varios-atletas.ts). UI mínima a propósito, a la espera del boceto.
 *
 * Historia (F1 "plantilla →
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
import Link from "next/link";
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
import { hideTestAthletes } from "@/lib/athletes/test-visibility";
import { todayIso } from "@/lib/periodization/utils";
import { clonePeriodizationToAthletes } from "@/app/(app)/periodization/clone-periodization-actions";
import {
  fraseDeNiveles,
  leFaltaNivel,
  type InformeClonAtleta,
} from "@/lib/periodization/varios-atletas";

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
  const [targetAthleteIds, setTargetAthleteIds] = React.useState<string[]>([]);
  const [informe, setInforme] = React.useState<InformeClonAtleta[] | null>(null);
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
      (a) => targetAthleteIds.includes(a.id),
    ).sort((a, b) => a.first_name.localeCompare(b.first_name));
  }, [athletes, sourceAthleteId, testAthleteIds, targetAthleteIds]);

  const canConfirm = targetAthleteIds.length > 0 && newStartDate.length > 0 && !pending;

  function handleConfirm() {
    if (!canConfirm) return;
    startTransition(async () => {
      const res = await clonePeriodizationToAthletes(
        sourcePeriodizationId,
        targetAthleteIds,
        newStartDate,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      // El informe se queda EN el diálogo: con varios atletas, un toast de
      // cuatro segundos no da para leer qué nivel se usó con cada uno.
      setInforme(res.data);
      const bien = res.data.filter((r) => r.ok).length;
      if (bien === res.data.length) toast.success(`Plan clonado a ${bien} atleta${bien === 1 ? "" : "s"}.`);
      else toast.warning(`Clonado a ${bien} de ${res.data.length}. Mira el informe.`);
      router.refresh();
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
            setTargetAthleteIds([]);
            setInforme(null);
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
          <DialogTitle>Clonar periodización a otros atletas</DialogTitle>
          <DialogDescription>
            Copia toda la estructura de &ldquo;{sourcePeriodizationName}&rdquo; (mesociclos,
            semanas y entrenos) a un plan nuevo, re-anclada a la fecha que elijas.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {informe ? (
            <ul className="flex flex-col gap-1.5 rounded-md border border-border/60 px-2.5 py-2 text-xs" data-testid="informe-clonado">
              {informe.map((r) => (
                <li key={r.athleteId} className="flex flex-col gap-0.5">
                  <span className="font-medium text-foreground">
                    {r.nombre}:{" "}
                    {r.ok && r.planId ? (
                      <Link className="underline" href={`/periodization/${r.planId}`}>
                        plan creado
                      </Link>
                    ) : (
                      <span className="text-destructive">no se pudo — {r.error}</span>
                    )}
                  </span>
                  {r.ok ? (
                    <span className={leFaltaNivel(r.informeNivel) ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
                      {r.informeNivel ? fraseDeNiveles(r.informeNivel.niveles) : "Sin adaptación de nivel."}
                      {r.informeNivel && r.informeNivel.sinEquivalente > 0
                        ? ` · ${r.informeNivel.sinEquivalente} sesión(es) sin equivalente a su nivel: se quedan como en el origen (avisado en el plan).`
                        : ""}
                      {(r.partesNoCopiadas ?? []).length > 0
                        ? ` · No se copió: ${(r.partesNoCopiadas ?? []).map((p) => p.parte).join("; ")}.`
                        : ""}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Atletas destino</span>
            <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-border/60 px-2.5 py-2">
              {targetOptions.map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
                  <input
                    type="checkbox"
                    className="pointer-coarse:size-5"
                    checked={targetAthleteIds.includes(a.id)}
                    disabled={pending}
                    onChange={(e) =>
                      setTargetAthleteIds((prev) =>
                        e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id),
                      )
                    }
                  />
                  {a.first_name} {a.last_name}
                </label>
              ))}
            </div>
          </div>
          )}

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
          {informe ? null : (
            <Button size="sm" onClick={handleConfirm} disabled={!canConfirm}>
              {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
              {pending
                ? "Clonando…"
                : targetAthleteIds.length > 1
                  ? `Clonar a ${targetAthleteIds.length} atletas`
                  : "Clonar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
