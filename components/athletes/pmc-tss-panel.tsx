"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { leerTssEscrito, TSS_MAX } from "@/lib/athletes/parse-tss";
import {
  upsertActualTss,
  type AssignmentTssRow,
} from "@/app/(app)/athletes/[id]/pmc-actions";

/**
 * Entrada del entrenador al PMC por disciplina: el TSS real por sesión
 * (`upsertActualTss`). El TSS de sus actividades sale de potencia, ritmo o pulso;
 * cuando el entrenador sabe que la sesión costó otra cosa, escribe el número y
 * manda sobre lo medido.
 *
 * Ya no hay botón «Recalcular PMC» (2026-10-11): el PMC se calcula al vuelo en
 * cada lectura (`fetchPmcRange`), así que no hay serie guardada que se quede
 * vieja ni que haya que acordarse de refrescar.
 */

const DISCIPLINA: Record<number, string> = {
  1: "Natación",
  2: "Ciclismo",
  3: "Carrera",
  4: "Gimnasio",
};

export function PmcTssPanel({
  fromDate,
  toDate,
  assignments,
}: {
  fromDate: string;
  toDate: string;
  assignments: AssignmentTssRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  // Lo que se acaba de guardar, hasta que llega la lista refrescada: la fila
  // cambia al guardar, sin esperar a la página.
  const [guardadas, setGuardadas] = useState<Record<string, { actual_tss: number | null; actual_tss_source: AssignmentTssRow["actual_tss_source"] }>>({});
  // Al llegar la lista refrescada se descartan las filas provisionales
  // (ajuste de estado durante el render, sin efecto).
  const [asignacionesVistas, setAsignacionesVistas] = useState(assignments);
  if (assignments !== asignacionesVistas) {
    setAsignacionesVistas(assignments);
    setGuardadas({});
  }

  /**
   * Guarda el TSS real, o lo QUITA cuando el campo se deja vacío.
   *
   * El vacío ERA un cero. `Number("")` vale 0 y `Number.isFinite(0)` es true,
   * así que vaciar el campo y pulsar «Guardar» escribía `actual_tss = 0` y
   * marcaba la sesión como completada: una corrección que afirma «esta sesión
   * costó cero», indistinguible de un cero deliberado y sin ningún control en
   * la interfaz para deshacerla (el tester tuvo que revertirla por SQL). Ahora
   * el vacío significa lo que significa en cualquier formulario: «no hay dato
   * aquí» → se retira la corrección.
   *
   * Un 0 SÍ sigue siendo escribible, escribiendo el 0: es un dato legítimo
   * (una sesión que se empezó y se abandonó). Lo que deja de existir es el
   * cero por accidente.
   */
  // `entrada` se pasa explícita (y no se lee `valor` del closure) porque
  // «Quitar corrección» tiene que poder vaciar y guardar en el mismo gesto: un
  // `setValor("")` seguido de `guardarTss()` leería el `valor` del render
  // ANTERIOR — el estado de React no ha cambiado todavía— y guardaría el
  // número que se pretendía borrar.
  function guardarTss(assignmentId: string, entrada: string = valor) {
    const leido = leerTssEscrito(entrada);
    if (leido.tipo === "invalido") {
      setMsg({
        ok: false,
        text:
          leido.motivo === "no_numero"
            ? "Escribe el TSS solo con cifras, y coma o punto para el decimal (por ejemplo 50,5). Déjalo vacío para quitar la corrección."
            : `El TSS debe estar entre 0 y ${TSS_MAX}. Déjalo vacío para quitar la corrección.`,
      });
      return;
    }
    const quitar = leido.tipo === "vacio";
    const n = leido.tipo === "numero" ? leido.valor : 0;
    setMsg(null);
    startTransition(async () => {
      const res = await upsertActualTss({
        assignmentId,
        actualTss: quitar ? null : n,
        markCompleted: true,
      });
      if (res.ok) {
        setGuardadas((g) => ({
          ...g,
          [assignmentId]: quitar
            ? { actual_tss: null, actual_tss_source: null }
            : { actual_tss: n, actual_tss_source: "coach" as AssignmentTssRow["actual_tss_source"] },
        }));
        setEditando(null);
        setValor("");
        setMsg({
          ok: true,
          text: quitar
            ? "Corrección quitada: la sesión vuelve al TSS de su actividad."
            : "TSS real guardado: la sesión cuenta como hecha y el PMC ya lo recoge.",
        });
        router.refresh();
      } else {
        setMsg({ ok: false, text: res.error });
      }
    });
  }

  return (
    <div className="space-y-4">
      <span className="text-xs text-muted-foreground">
        Rango {fromDate} → {toDate}
      </span>

      {msg && (
        <p
          className={
            "text-sm " + (msg.ok ? "text-emerald-600" : "text-red-600")
          }
          role="status"
        >
          {msg.text}
        </p>
      )}

      <div>
        <h4 className="text-sm font-semibold">TSS real por sesión</h4>
        <p className="mt-1 text-xs text-muted-foreground">
          Lo que no se corrige aquí se toma de sus actividades (intervals.icu
          o lo importado de TrainingPeaks). Al guardar un TSS real la sesión cuenta como hecha y
          manda sobre lo medido. Para deshacerlo, deja el TSS vacío al guardar:
          la sesión vuelve al TSS de su actividad.
          {/* Aquí NO se nombra el botón de quitar entre «…»: solo existe en las
              sesiones que YA tienen corrección, así que prometerlo en un texto
              fijo sería nombrar un control que la mayoría de las veces no está
              — la avería que guarda `devtest-textos-que-prometen`, y que ese
              guardián cazó al escribir esta misma frase. Lo que se promete es
              el camino que SIEMPRE está: vaciar el campo. */}
        </p>

        {assignments.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No hay sesiones planificadas en este rango.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {assignments.slice(0, 20).map((fila) => {
              const a = { ...fila, ...guardadas[fila.id] };
              return (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="tabular-nums text-muted-foreground">
                    {a.scheduled_date}
                  </span>
                  <span className="truncate">
                    {a.discipline_id
                      ? (DISCIPLINA[a.discipline_id] ?? "—")
                      : "Sin disciplina"}
                  </span>
                </span>

                <span className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {/* `planned_tss` es numeric(6,1) en BD: un 72,5 salía aquí
                        como «plan 72.5», con punto inglés. `"auto"` escribe el
                        decimal sólo cuando el número lo trae. */}
                    plan {formatNumber(a.planned_tss, "auto")}
                  </span>
                  {editando === a.id ? (
                    <>
                      <Input
                        value={valor}
                        onChange={(e) => setValor(e.target.value)}
                        placeholder="vacío = quitar"
                        inputMode="decimal"
                        className="h-8 w-28"
                        aria-label={`TSS real de la sesión del ${a.scheduled_date}`}
                      />
                      <Button
                        size="sm"
                        onClick={() => guardarTss(a.id)}
                        disabled={pending}
                      >
                        Guardar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditando(null)}
                        disabled={pending}
                      >
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    <>
                      <span
                        className={
                          a.actual_tss !== null
                            ? "font-medium tabular-nums"
                            : "text-xs text-muted-foreground"
                        }
                      >
                        {a.actual_tss === null
                          ? "sin TSS real"
                          : a.actual_tss_source === "actividad"
                            ? `real ${formatNumber(a.actual_tss, "auto")} · actividad`
                            : `corregido ${formatNumber(a.actual_tss, "auto")}`}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditando(a.id);
                          setValor(
                            a.actual_tss !== null ? String(a.actual_tss) : "",
                          );
                        }}
                      >
                        {a.actual_tss !== null ? "Cambiar" : "Corregir"}
                      </Button>
                      {/* La salida EXPLÍCITA, a la vista y no escondida detrás
                          de «Cambiar»: una escritura del entrenador sin botón
                          para deshacerla es la avería, y una salida que hay que
                          descubrir entrando a editar es la misma avería con un
                          clic de propina. Solo aparece cuando hay algo que
                          quitar, así que la fila normal no se ensucia. */}
                      {/* Solo se quita lo que puso el entrenador: el TSS de
                          la actividad emparejada vuelve solo. */}
                      {a.actual_tss !== null && a.actual_tss_source !== "actividad" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => guardarTss(a.id, "")}
                          disabled={pending}
                        >
                          Quitar corrección
                        </Button>
                      ) : null}
                    </>
                  )}
                </span>
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
