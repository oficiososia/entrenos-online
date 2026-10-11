"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import {
  recomputePmc,
  upsertActualTss,
  type AssignmentTssRow,
} from "@/app/(app)/athletes/[id]/pmc-actions";

/**
 * Entrada del entrenador al PMC por disciplina:
 *
 *   1. «Recalcular» → `recomputePmc`. Sin esto nadie construye nunca la serie:
 *      `athlete_performance_history` estaba a cero filas porque ninguna
 *      pantalla llamaba a la action.
 *   2. TSS real por sesión → `upsertActualTss`. El TSS que estima Strava sale
 *      de potencia o de ritmo; cuando el entrenador sabe que la sesión costó
 *      otra cosa, escribe el número y manda sobre lo medido.
 */

const DISCIPLINA: Record<number, string> = {
  1: "Natación",
  2: "Ciclismo",
  3: "Carrera",
  4: "Gimnasio",
};

export function PmcTssPanel({
  athleteId,
  fromDate,
  toDate,
  assignments,
}: {
  athleteId: string;
  fromDate: string;
  toDate: string;
  assignments: AssignmentTssRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [valor, setValor] = useState("");

  function recalcular() {
    setMsg(null);
    startTransition(async () => {
      const res = await recomputePmc({ athleteId, fromDate, toDate });
      setMsg(
        res.ok
          ? { ok: true, text: `PMC recalculado: ${res.days_computed} días.` }
          : { ok: false, text: res.error },
      );
      if (res.ok) router.refresh();
    });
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
    const crudo = entrada.trim();
    const quitar = crudo === "";
    const n = Number(crudo);
    if (!quitar && (!Number.isFinite(n) || n < 0 || n > 2000)) {
      setMsg({
        ok: false,
        text: "El TSS debe ser un número entre 0 y 2000. Déjalo vacío para quitar la corrección.",
      });
      return;
    }
    setMsg(null);
    startTransition(async () => {
      const res = await upsertActualTss({
        assignmentId,
        actualTss: quitar ? null : n,
        markCompleted: true,
      });
      if (res.ok) {
        setEditando(null);
        setValor("");
        setMsg({
          ok: true,
          text: quitar
            ? "Corrección quitada: la sesión vuelve a su TSS de Strava y ya no está marcada como completada. PMC recalculado."
            : res.pmc_recomputed
              ? "TSS real guardado y PMC recalculado."
              : "TSS real guardado.",
        });
        router.refresh();
      } else {
        setMsg({ ok: false, text: res.error });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={recalcular} disabled={pending} size="sm">
          {pending ? "Recalculando…" : "Recalcular PMC"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Rango {fromDate} → {toDate}
        </span>
      </div>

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
          Lo que no se corrige aquí se toma de Strava. Al guardar un TSS real la
          sesión se marca como completada y el PMC se recalcula. Para deshacerlo,
          deja el TSS vacío al guardar: la sesión vuelve a su TSS de Strava y
          deja de estar marcada como completada.
          {/* Aquí NO se nombra el botón de quitar entre «…»: solo existe en las
              sesiones que YA tienen corrección, así que prometerlo en un texto
              fijo sería nombrar un control que la mayoría de las veces no está
              — la avería que guarda `devtest-textos-que-prometen`, y que ese
              guardián cazó al escribir esta misma frase. Lo que se promete es
              el camino que SIEMPRE está: vaciar el campo. */}
        </p>

        {assignments.length === 0 ? (
          <p className="mt-3 rounded-md border border-dashed border-border bg-muted/30 p-3 text-sm text-muted-foreground">
            No hay sesiones planificadas en este rango.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {assignments.slice(0, 20).map((a) => (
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
                        inputMode="numeric"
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
                          : a.actual_tss_source === "strava"
                            ? `real ${formatNumber(a.actual_tss, "auto")} · Strava`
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
                          Strava sale de la actividad emparejada y vuelve solo. */}
                      {a.actual_tss !== null && a.actual_tss_source !== "strava" ? (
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
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
