"use client";

/**
 * planificado-y-hecho.tsx — LA REJILLA PLANIFICADO | HECHO de la ficha del
 * entreno de un atleta, como en TrainingPeaks: hora, duración, distancia,
 * velocidad media, ritmo medio y TSS. La columna «Planificado» de la hora, la
 * duración y la distancia se edita aquí mismo («Guardar» → `updateAssignment`:
 * `scheduled_time`, `planned_duration_s`, `planned_distance_m`); lo demás se
 * deriva (`filasPlanificadoYHecho`, lib/periodization/planificado-y-hecho.ts).
 * Lo hecho es la actividad emparejada. Lo monta `assignment-detail-sheet.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updateAssignment } from "@/app/(app)/periodization/actions";
import { filasPlanificadoYHecho, medidaPlanificada } from "@/lib/periodization/planificado-y-hecho";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import { disciplinaDeAsignacion } from "@/lib/publish/sesion-para-pegar";
import { distanciaEnTexto, leerDistancia, leerDuracion, relojLargo, unidadDeDistancia } from "@/lib/workouts/medida-escrita";

const CELDA = "px-2 py-1 font-mono text-xs tabular-nums";
const ENTRADA = "h-11 w-full max-w-36 font-mono tabular-nums";

export function PlanificadoYHecho({ assignment, hecho }: { assignment: AssignmentRow; hecho: ActividadHecha | null }) {
  const router = useRouter();
  const disciplina = disciplinaDeAsignacion(assignment);
  const bloque = assignment.workout?.block ?? null;
  const plan = {
    disciplina,
    duracionDelPlanS: assignment.planned_duration_s ?? null,
    duracionDelBloqueS: bloque?.target_duration_seconds ?? null,
    distanciaDelPlanM: assignment.planned_distance_m ?? null,
    distanciaDelBloqueM: bloque?.target_volume_meters ?? null,
    tss: assignment.planned_tss,
  };
  const medida = medidaPlanificada(plan);
  const horaInicial = assignment.scheduled_time?.slice(0, 5) ?? "";
  const [hora, setHora] = React.useState(horaInicial);
  const [duracion, setDuracion] = React.useState(() => relojLargo(medida.duracionS));
  const [distancia, setDistancia] = React.useState(() => distanciaEnTexto(medida.metros, disciplina));
  const [guardando, startGuardar] = React.useTransition();

  const s = leerDuracion(duracion);
  const m = leerDistancia(distancia, disciplina);
  const cambios: { scheduled_time?: string | null; planned_duration_s?: number | null; planned_distance_m?: number | null } = {};
  if (hora !== horaInicial) cambios.scheduled_time = hora || null;
  if (s !== false && s !== medida.duracionS) cambios.planned_duration_s = s;
  if (m !== false && m !== medida.metros) cambios.planned_distance_m = m;
  const sucio = Object.keys(cambios).length > 0;

  // En vivo: lo derivado (velocidad, ritmo) sale de lo que está escrito.
  const filas = filasPlanificadoYHecho(
    {
      ...plan,
      duracionDelPlanS: s === false ? plan.duracionDelPlanS : (s ?? null),
      duracionDelBloqueS: s === null ? null : plan.duracionDelBloqueS,
      distanciaDelPlanM: m === false ? plan.distanciaDelPlanM : (m ?? null),
      distanciaDelBloqueM: m === null ? null : plan.distanciaDelBloqueM,
    },
    hecho,
    assignment.actual_tss ?? null,
  );

  function guardar() {
    if (s === false || m === false) {
      toast.error(s === false ? "Duración no válida." : "Distancia no válida.");
      return;
    }
    startGuardar(async () => {
      const r = await updateAssignment(assignment.id, cambios);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Guardado");
      router.refresh();
    });
  }

  return (
    <section aria-label="Planificado y hecho" className="flex flex-col gap-2">
      <Table data-testid="planificado-y-hecho" className="table-fixed text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 w-[34%] px-2" />
            <TableHead className="h-8 px-2">Planificado</TableHead>
            <TableHead className="h-8 px-2">Hecho</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="px-2 py-1 text-muted-foreground">Hora</TableCell>
            <TableCell className="px-2 py-1">
              <Input type="time" aria-label="Hora planificada" className={ENTRADA} value={hora} onChange={(e) => setHora(e.target.value)} />
            </TableCell>
            <TableCell className={CELDA}>—</TableCell>
          </TableRow>
          {filas.map((f) => (
            <TableRow key={f.clave}>
              <TableCell className="px-2 py-1 text-muted-foreground">
                {f.clave === "distancia" ? `${f.etiqueta} (${unidadDeDistancia(disciplina)})` : f.etiqueta}
              </TableCell>
              <TableCell className={f.clave === "duracion" || f.clave === "distancia" ? "px-2 py-1" : CELDA}>
                {f.clave === "duracion" ? (
                  <Input
                    aria-label="Duración planificada"
                    inputMode="numeric"
                    placeholder="h:mm:ss"
                    className={ENTRADA}
                    aria-invalid={s === false || undefined}
                    value={duracion}
                    onChange={(e) => setDuracion(e.target.value)}
                    onBlur={() => s !== false && setDuracion(relojLargo(s))}
                  />
                ) : f.clave === "distancia" ? (
                  <Input
                    aria-label="Distancia planificada"
                    inputMode="decimal"
                    className={ENTRADA}
                    aria-invalid={m === false || undefined}
                    value={distancia}
                    onChange={(e) => setDistancia(e.target.value)}
                  />
                ) : (
                  (f.planificado ?? "—")
                )}
              </TableCell>
              <TableCell className={CELDA}>{f.hecho ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {sucio ? (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={guardando}
            onClick={() => {
              setHora(horaInicial);
              setDuracion(relojLargo(medida.duracionS));
              setDistancia(distanciaEnTexto(medida.metros, disciplina));
            }}
          >
            Cancelar
          </Button>
          <Button type="button" className="min-h-11" disabled={guardando} onClick={guardar}>
            {guardando ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Guardar
          </Button>
        </div>
      ) : null}
    </section>
  );
}
