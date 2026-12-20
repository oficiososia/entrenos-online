"use client";

/**
 * BajarAOtrosNiveles — tras guardar en la ventana «Meter un entreno», así
 * quedaría el peldaño en cada nivel POR DEBAJO del suyo. Él marca los que
 * quiere y puede tocar el texto antes (sus decisiones del 20-dic: «desde
 * cualquier nivel hacia abajo», «se aceptan todos o algunos»). Lo que corrige
 * a mano se guarda como suyo; lo demás, como derivada de la máquina.
 *
 * La monta `ventana-de-entreno.tsx`. La vista previa y la escritura son las
 * de `generar-diez-niveles-actions.ts` (`generarParaDiezNiveles` con
 * `seleccion`), con su «Deshacer».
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
import { EtiquetaDePeldano } from "@/components/library/etiqueta-del-peldano";
import { ETIQUETA_DEL_SITIO } from "@/lib/library/etiquetas-del-peldano";

type Previa = { id: number; data: DiezNiveles | null; error: string | null };

export function BajarAOtrosNiveles({
  workoutId,
  nivel,
  onCerrar,
  onCambio,
}: {
  workoutId: number;
  /** El nivel donde se acaba de guardar: se ofrece solo lo de debajo. */
  nivel: number;
  onCerrar: () => void;
  onCambio: () => void;
}) {
  const [previa, setPrevia] = React.useState<Previa | null>(null);
  const [marcados, setMarcados] = React.useState<Record<number, boolean>>({});
  const [textos, setTextos] = React.useState<Record<number, string>>({});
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
  const filas = (vigente?.data?.niveles ?? []).filter((n) => n.nivel < nivel).sort((a, b) => b.nivel - a.nivel);
  const libres = filas.filter((n) => n.accion === "escribir" && n.texto);
  // Sin tocar nada, van todos los que tienen sitio.
  const marcado = (n: number) => marcados[n] ?? true;
  const elegidos = libres.filter((n) => marcado(n.nivel)).map((n) => n.nivel);

  function bajar() {
    const corregidos: Record<string, string> = {};
    for (const n of libres) {
      const t = textos[n.nivel]?.trim();
      if (marcado(n.nivel) && t && t !== n.texto) corregidos[String(n.nivel)] = t;
    }
    startTransition(async () => {
      const r = await generarDiezNiveles(workoutId, {
        niveles: elegidos,
        ...(Object.keys(corregidos).length > 0 ? { textos: corregidos } : {}),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const escritos = r.data.deshacer?.escritos.length ?? 0;
      const token = r.data.deshacer;
      // Su fila en «Últimos cambios»: deshacer la reclama, y un segundo clic no deshace dos veces.
      const cambioId = r.cambio_id ?? null;
      toast.success(`Bajado a ${escritos} nivel${escritos === 1 ? "" : "es"}.`, {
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
      // Lo que él marcó y no se ha bajado, con su porqué: no se calla (Mj).
      const no = r.data.no_bajados ?? [];
      if (no.length > 0) {
        toast.warning(
          `No se ha${no.length === 1 ? "" : "n"} bajado ${no.map((x) => `N${x.nivel} (${x.motivo})`).join(", ")}.`,
          { duration: 12_000 },
        );
      }
      onCambio();
      onCerrar();
    });
  }

  return (
    <div className="flex flex-col gap-4" data-testid="bajar-a-otros-niveles">
      <div>
        <h3 className="text-base font-semibold">Bajarlo a los otros niveles</h3>
        <p className="text-sm text-muted-foreground">Así quedaría en cada nivel. Marca los que quieras; puedes tocar el texto antes.</p>
      </div>
      {!vigente ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Calculando…
        </p>
      ) : vigente.error ? (
        <p className="text-sm text-destructive">{vigente.error}</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {filas.map((n) => {
              const libre = n.accion === "escribir" && !!n.texto;
              return (
                <tr key={n.nivel} className="border-t align-middle">
                  <td className="w-10 py-1.5">
                    {libre ? (
                      <input
                        type="checkbox"
                        className="size-5"
                        aria-label={`Bajar a N${n.nivel}`}
                        checked={marcado(n.nivel)}
                        onChange={(e) => setMarcados((m) => ({ ...m, [n.nivel]: e.target.checked }))}
                      />
                    ) : null}
                  </td>
                  <td className="w-12 py-1.5 font-medium tabular-nums text-muted-foreground">N{n.nivel}</td>
                  <td className="py-1.5 pr-2">
                    {libre ? (
                      <input
                        type="text"
                        aria-label={`Texto de N${n.nivel}`}
                        className="h-11 w-full rounded-md border bg-background px-2 font-mono text-sm"
                        value={textos[n.nivel] ?? n.texto ?? ""}
                        disabled={!marcado(n.nivel)}
                        onChange={(e) => setTextos((t) => ({ ...t, [n.nivel]: e.target.value }))}
                      />
                    ) : (
                      <span className="font-mono text-muted-foreground">{n.texto ?? ""}</span>
                    )}
                  </td>
                  <td className="w-28 py-1.5 text-right">
                    <EtiquetaDePeldano tipo={ETIQUETA_DEL_SITIO[n.accion]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onCerrar} disabled={pending}>
          Ahora no
        </Button>
        <Button type="button" className="min-h-11" onClick={bajar} disabled={pending || elegidos.length === 0}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {`Bajar a ${elegidos.length} nivel${elegidos.length === 1 ? "" : "es"}`}
        </Button>
      </div>
    </div>
  );
}
