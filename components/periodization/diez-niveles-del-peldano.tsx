"use client";

/**
 * DiezNivelesDelPeldano — el peldaño que acaba de escribir en «Duplicar
 * semana» («Escribir otro»), llevado a los otros niveles: la vista previa de
 * `generarParaDiezNiveles` (rejilla derivada, P8) en una tabla densa, nivel a
 * nivel, y «Escribir» con su «Deshacer». Nada se escribe sin pulsar.
 *
 * Se enchufó el 15-oct-2026 porque la cadena, medida con su columna escondida
 * (el caso de un peldaño nuevo), deja el volumen de cada nivel a la mediana
 * del suyo (1,00 en N1…N9; `lib/library/derivar/diez-niveles.test.ts`).
 *
 * Lo montan los dos «Duplicar semana» (atleta y grupo) por
 * `useEscribirOtroPeldano` (escribir-otro-peldano.tsx), y el panel de la
 * biblioteca al guardar en N10. La lógica vive en
 * `lib/library/generar-diez-niveles.ts`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  deshacerGenerarDiezNiveles,
  generarDiezNiveles,
  previsualizarDiezNiveles,
} from "@/app/(app)/library/generar-diez-niveles-actions";
import type { DiezNiveles } from "@/lib/library/generar-diez-niveles";
import type { AccionDeNivel } from "@/lib/library/derivar/diez-niveles";
import { PALABRA_DE_IA } from "@/components/workouts/marca-de-ia";

export const ESTADO_DE_NIVEL: Record<AccionDeNivel, string> = {
  semilla: "este",
  escribir: "nuevo",
  sustituir: "nuevo",
  suyo: "tuyo",
  bloqueado: "candado",
  ocupado_maquina: PALABRA_DE_IA,
  sin_derivada: "—",
};

export function DiezNivelesDelPeldano({
  workoutId,
  onCerrar,
  onCambio,
}: {
  workoutId: number;
  onCerrar: () => void;
  /** La biblioteca ha cambiado (escrito o deshecho): quien lo monta relee. */
  onCambio: () => void;
}) {
  const [previa, setPrevia] = React.useState<{ id: number; data: DiezNiveles | null; error: string | null } | null>(null);
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => {
    let vivo = true;
    previsualizarDiezNiveles(workoutId)
      .then((r) => {
        if (vivo) setPrevia({ id: workoutId, data: r.ok ? r.data : null, error: r.ok ? null : r.error });
      })
      .catch(() => {
        if (vivo) setPrevia({ id: workoutId, data: null, error: "No he podido calcular los otros niveles." });
      });
    return () => {
      vivo = false;
    };
  }, [workoutId]);

  const vigente = previa?.id === workoutId ? previa : null;
  const aEscribir = vigente?.data?.niveles.filter((n) => n.accion === "escribir").length ?? 0;

  function escribir() {
    startTransition(async () => {
      const r = await generarDiezNiveles(workoutId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const escritos = r.data.deshacer?.escritos.length ?? 0;
      const token = r.data.deshacer;
      // Su fila en «Últimos cambios»: deshacer la reclama, y un segundo clic no deshace dos veces.
      const cambioId = r.cambio_id ?? null;
      toast.success(`Escrito en ${escritos} nivel${escritos === 1 ? "" : "es"}.`, {
        duration: 20_000,
        action: token
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacerGenerarDiezNiveles(token, cambioId)
                  .then((d) => {
                    if (!d.ok) toast.error(d.error);
                    else toast.success("Deshecho.");
                    onCambio();
                  })
                  .catch(() => toast.error("No he podido deshacer."));
              },
            }
          : undefined,
      });
      onCambio();
      onCerrar();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border/60 px-2.5 py-2" data-testid="diez-niveles">
      <span className="text-xs font-medium text-foreground">Tu peldaño nuevo en los otros niveles</span>
      {!vigente ? (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          Calculando…
        </span>
      ) : vigente.error ? (
        <span className="text-xs text-destructive">{vigente.error}</span>
      ) : (
        <table className="w-full text-xs">
          <tbody>
            {vigente.data!.niveles.map((n) => (
              <tr key={n.nivel} className="border-t border-border/40 align-top">
                <td className="w-10 py-1 pr-2 font-medium tabular-nums text-muted-foreground">N{n.nivel}</td>
                <td className="py-1 pr-2 font-mono text-foreground">{n.texto ?? ""}</td>
                <td className="w-16 py-1 text-right text-muted-foreground">{ESTADO_DE_NIVEL[n.accion]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={onCerrar} disabled={pending}>
          Ahora no
        </Button>
        <Button
          type="button"
          size="sm"
          className="pointer-coarse:min-h-11"
          onClick={escribir}
          disabled={pending || aEscribir === 0}
        >
          {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
          {`Escribir en ${aEscribir} nivel${aEscribir === 1 ? "" : "es"}`}
        </Button>
      </div>
    </div>
  );
}
