"use client";

/**
 * PlanTemplateSection — bloque "Plantillas" (función EN RESERVA: sección
 * `plantillas` de /athletes/[id]/temporada/reserva; antes, en /periodization) (L1 de
 * diseno-plantilla-adaptador.md): las plantillas del coach como TABLA densa,
 * coherente con `periodization-list-table.tsx` (una fila por plantilla, las
 * señales que se necesitan antes de aplicar nada: nombre, metodología,
 * distancia, bloques, semanas) + acciones Aplicar / Eliminar.
 *
 * La PÁGINA decide si esta sección existe (fail-soft: `listMyPlanTemplates()`
 * devuelve null con la tabla sin desplegar y la sección entera desaparece);
 * aquí solo se pinta lo que llega. Con 0 plantillas se muestra el vacío
 * elegante — la sección sirve de destino del ancla #plantillas del launcher.
 */

import * as React from "react";
import { LayoutTemplate, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { MethodologyListItem } from "@/lib/methodologies/queries";
import {
  deleteTemplate,
  type PlanTemplateListItem,
} from "@/app/(app)/periodization/template-actions";
import { PlanTemplateApplyDialog } from "@/components/periodization/plan-template-apply-dialog";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

interface AthleteLite {
  id: string;
  first_name: string;
  last_name: string;
}

interface AthleteAEventLite {
  athlete_id: string;
  event_date: string;
  name: string;
}

interface TrainingPhaseLite {
  id: number | string;
  code: string;
  name: string;
  color_hex?: string | null;
}

interface PlanTemplateSectionProps {
  templates: PlanTemplateListItem[];
  athletes: AthleteLite[];
  testAthleteIds?: string[];
  aEvents?: AthleteAEventLite[];
  trainingPhases?: TrainingPhaseLite[];
  methodologies?: MethodologyListItem[];
}

/** Mismas etiquetas de distancia que el diálogo de edición del plan. */
const DISTANCE_LABEL: Record<string, string> = {
  sprint: "Sprint",
  olympic: "Olímpico",
  "70.3": "Medio Ironman (70.3)",
  ironman: "Ironman",
  "5k": "5K",
  "10k": "10K",
  half_marathon: "Media maratón",
  marathon: "Maratón",
  ultra: "Ultra",
  custom: "Personalizada",
};

/** Guion largo como "no hay dato" — mismo idioma que la tabla de planes. */
function Empty() {
  return (
    <span className="text-muted-foreground" aria-label="Sin dato">
      —
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Eliminar (confirmación destructiva, idioma de EditPeriodizationDialog)      */
/* -------------------------------------------------------------------------- */

function DeleteTemplateButton({ template }: { template: PlanTemplateListItem }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  function handleDelete() {
    startTransition(async () => {
      const res = await deleteTemplate(template.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Plantilla «${template.name}» eliminada.`);
      setConfirmOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Eliminar la plantilla ${template.name}`}
        title="Eliminar plantilla"
        onClick={() => setConfirmOpen(true)}
      >
        <Trash2 aria-hidden="true" />
      </Button>

      <AlertDialog open={confirmOpen} onOpenChange={(o) => !pending && setConfirmOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar «{template.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra la plantilla con sus bloques y su semana tipo. Los planes ya
              creados a partir de ella no se tocan. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleDelete} disabled={pending}>
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 aria-hidden="true" />
              )}
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Sección                                                                     */
/* -------------------------------------------------------------------------- */

export function PlanTemplateSection({
  templates,
  athletes,
  testAthleteIds = [],
  aEvents = [],
  trainingPhases = [],
  methodologies = [],
}: PlanTemplateSectionProps) {
  const methodologyById = React.useMemo(
    () => new Map(methodologies.map((m) => [m.id, m.name])),
    [methodologies],
  );

  return (
    // scroll-mt para que el ancla #plantillas del launcher no quede tapada por
    // la cabecera sticky de la app.
    <section id="plantillas" aria-labelledby="plantillas-heading" className="scroll-mt-20">
      <div className="mb-2 flex flex-wrap items-baseline gap-2">
        <h2
          id="plantillas-heading"
          className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-foreground"
        >
          <LayoutTemplate className="size-4 text-muted-foreground" aria-hidden="true" />
          Plantillas
        </h2>
        <p className="text-xs text-muted-foreground">
          {templates.length === 0 ? (
            "Esqueletos reutilizables de plan, sin atleta ni fechas."
          ) : (
            <>
              <span className="font-mono tabular-nums text-foreground">{templates.length}</span>{" "}
              {templates.length === 1 ? "plantilla" : "plantillas"} · se aplican a un atleta
              ancladas por fecha o por su evento A
            </>
          )}
        </p>
      </div>

      {templates.length === 0 ? (
        <div className="flex flex-col items-start gap-1 rounded-md border border-dashed border-border bg-card px-4 py-5">
          <p className="text-sm font-medium text-foreground">Aún no tienes plantillas.</p>
          <p className="text-xs text-muted-foreground">
            Abre un plan y usa{" "}
            <span className="font-medium text-foreground">Guardar como plantilla</span> en su
            cabecera para reutilizar su estructura con otros atletas.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Metodología</TableHead>
                <TableHead>Distancia</TableHead>
                <TableHead className="text-right">Bloques</TableHead>
                <TableHead className="text-right">Semanas</TableHead>
                <TableHead className="w-0" aria-label="Acciones" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {templates.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="max-w-[280px]">
                    <span className="block truncate font-medium text-foreground" title={t.name}>
                      {t.name}
                    </span>
                    {t.notes ? (
                      <span
                        className="block truncate text-xs text-muted-foreground"
                        title={t.notes}
                      >
                        {t.notes}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {t.methodology_id ? (
                      methodologyById.get(t.methodology_id) ?? <Empty />
                    ) : (
                      <Empty />
                    )}
                  </TableCell>
                  <TableCell>
                    {t.target_event_type ? (
                      DISTANCE_LABEL[t.target_event_type] ?? t.target_event_type
                    ) : (
                      <Empty />
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {t.blocks.length}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {t.total_weeks}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <PlanTemplateApplyDialog
                        template={t}
                        athletes={athletes}
                        testAthleteIds={testAthleteIds}
                        aEvents={aEvents}
                        trainingPhases={trainingPhases}
                      />
                      <DeleteTemplateButton template={t} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
