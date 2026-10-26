"use client";

/**
 * planificado-y-hecho.tsx — LA REJILLA PLANIFICADO | HECHO de la ficha del
 * entreno de un atleta, como en TrainingPeaks: hora, duración, distancia,
 * velocidad media, ritmo medio y TSS. La columna «Planificado» de la hora, la
 * duración y la distancia se edita aquí mismo («Guardar» → `updateAssignment`:
 * `scheduled_time`, `planned_duration_s`, `planned_distance_m`); lo demás se
 * deriva (`filasPlanificadoYHecho`, lib/periodization/planificado-y-hecho.ts).
 * Lo hecho es la actividad emparejada. Marcada hecha SIN actividad (caso (b) de
 * `estadoDelHecho`, lib/actividades/hecho-del-dia.ts), la columna «Hecho» dice
 * quién la marcó y se rellena con lo planificado, en gris y con «≈». Lo monta
 * `assignment-detail-sheet.tsx`.
 *
 * En un LIBRE (lo escrito, p. ej. lo que vino de TrainingPeaks), debajo, el
 * entreno por bloques con su MARCO (`EntrenoConMarco`, el mismo del modal del
 * hueco del grupo): si lo leído no llega a lo planificado, el marco sale
 * propuesto; aceptarlo o editarlo pone la duración (o en el agua la distancia)
 * en la suma, y «Guardar» guarda las dos cosas (`marco_editado`).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updateAssignment } from "@/app/(app)/periodization/actions";
import { filasPlanificadoYHecho, medidaPlanificada, planificadoDeAsignacion } from "@/lib/periodization/planificado-y-hecho";
import { estadoDelHecho } from "@/lib/actividades/hecho-del-dia";
import { cn } from "@/lib/utils";
import type { AssignmentRow } from "@/lib/periodization/queries";
import type { ActividadHecha } from "@/lib/periodization/vista-semanas";
import { disciplinaDeAsignacion } from "@/lib/publish/sesion-para-pegar";
import { distanciaEnTexto, leerDistancia, leerDuracion, relojLargo, unidadDeDistancia } from "@/lib/workouts/medida-escrita";
import { EntrenoConMarco, useMarcoDelEditor } from "@/components/workouts/marco-del-entreno";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { isDisciplineCode } from "@/lib/workouts/codigos";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";

const CELDA = "px-2 py-1 font-mono text-xs tabular-nums";
const ENTRADA = "h-11 w-full max-w-36 font-mono tabular-nums";

export function PlanificadoYHecho({ assignment, hecho }: { assignment: AssignmentRow; hecho: ActividadHecha | null }) {
  const router = useRouter();
  const disciplina = disciplinaDeAsignacion(assignment);
  const plan = planificadoDeAsignacion(assignment, disciplina);
  const estado = estadoDelHecho(assignment.status, hecho != null);
  const marcadaSinDatos = estado === "marcado-sin-datos";
  const medida = medidaPlanificada(plan);
  const horaInicial = assignment.scheduled_time?.slice(0, 5) ?? "";
  const [hora, setHora] = React.useState(horaInicial);
  const [duracion, setDuracion] = React.useState(() => relojLargo(medida.duracionS));
  const [distancia, setDistancia] = React.useState(() => distanciaEnTexto(medida.metros, disciplina));
  const [guardando, startGuardar] = React.useTransition();
  // Un Libre de resistencia: lo escrito, con su marco.
  const escrito =
    !assignment.workout && !assignment.session && isDisciplineCode(disciplina) ? partirLibre(assignment.custom_description ?? "").cuerpo.trim() : "";
  const marco = useMarcoDelEditor(assignment.marco_editado ?? null);

  const s = leerDuracion(duracion);
  const m = leerDistancia(distancia, disciplina);
  const cambios: {
    scheduled_time?: string | null;
    planned_duration_s?: number | null;
    planned_distance_m?: number | null;
    marco_editado?: MarcoEditado | null;
  } = {};
  if (hora !== horaInicial) cambios.scheduled_time = hora || null;
  if (s !== false && s !== medida.duracionS) cambios.planned_duration_s = s;
  if (m !== false && m !== medida.metros) cambios.planned_distance_m = m;
  if (marco.cambiado) cambios.marco_editado = marco.marco;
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
    estado,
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
      marco.alGuardar();
      if (r.warning) toast.warning(r.warning);
      else toast.success("Guardado");
      router.refresh();
    });
  }

  return (
    <section aria-label="Planificado y hecho" data-ayuda="planificado-hecho" className="flex flex-col gap-2">
      <Table data-testid="planificado-y-hecho" className="table-fixed text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 w-[34%] px-2" />
            <TableHead className="h-8 px-2">Planificado</TableHead>
            <TableHead className="h-8 px-2">Hecho</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {/* La columna «Hecho» es estrecha: quién la marcó va en su propia línea, alineada a ella. */}
          {marcadaSinDatos ? (
            <TableRow data-marcado-sin-datos data-ayuda="planificado-sin-datos">
              <TableCell colSpan={3} className="px-2 py-1 text-right text-xs whitespace-nowrap text-muted-foreground">
                {assignment.completed_by === "coach" ? "Marcado por ti · sin datos" : "Marcado por el atleta · sin datos"}
              </TableCell>
            </TableRow>
          ) : null}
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
              <TableCell
                className={cn(CELDA, f.segunPlan && "text-muted-foreground")}
                data-segun-plan={f.segunPlan || undefined}
                title={f.segunPlan ? "Según lo planificado" : undefined}
              >
                {f.hecho != null && f.segunPlan ? `≈${f.hecho}` : (f.hecho ?? "—")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {escrito ? (
        <EntrenoConMarco
          texto={escrito}
          disciplina={disciplina!}
          planificado={disciplina === "natacion" ? (typeof m === "number" ? m : null) : typeof s === "number" ? s : null}
          marco={marco.marco}
          onMarco={(nuevo, total) => {
            marco.setMarco(nuevo);
            if (total != null && disciplina === "natacion") setDistancia(distanciaEnTexto(total, disciplina));
            else if (total != null) setDuracion(relojLargo(total));
          }}
        />
      ) : null}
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
              marco.deshacer();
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
