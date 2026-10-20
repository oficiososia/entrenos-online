"use client";

/**
 * La revisión de un alta que llegó por un enlace «para completar»: campo a
 * campo, lo que tenía la ficha y lo que manda el atleta (`compararConLaFicha`).
 * Lo vacío se rellena solo; lo distinto lo elige el entrenador («Antes» por
 * defecto: no se pisa nada sin querer). El resto del cuestionario (material,
 * lesiones, notas) se suma. «Completar ficha» lo vuelca en ESA ficha.
 * Va dentro de `ficha-del-alta.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { completarFichaDesdeAlta } from "@/app/(app)/athletes/altas-actions";
import { Button } from "@/components/ui/button";
import type { AltaDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { compararConLaFicha, type EleccionesAlCompletar } from "@/lib/altas/completar-ficha";
import type { Cuestionario } from "@/lib/altas/cuestionario";
import { cn } from "@/lib/utils";

function Opcion({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "min-h-11 min-w-0 flex-1 rounded-lg border px-3 py-2 text-left text-sm",
        activo ? "border-primary bg-primary/10 text-foreground" : "border-input bg-background text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function CompletarLaFicha({
  alta,
  cuestionario,
  hoyIso,
  onCerrada,
  acciones,
}: {
  alta: AltaDeLaBandeja & { completa: NonNullable<AltaDeLaBandeja["completa"]> };
  cuestionario: Cuestionario;
  hoyIso: string;
  onCerrada: () => void;
  /** Reabrir y Descartar, los mismos que en «Crear atleta». */
  acciones: React.ReactNode;
}) {
  const router = useRouter();
  const [elecciones, setElecciones] = React.useState<EleccionesAlCompletar>({});
  const [pendiente, startTransition] = React.useTransition();
  const filas = compararConLaFicha(cuestionario, alta.completa, hoyIso).filter((f) => f.caso !== "igual");

  const completar = () =>
    startTransition(async () => {
      const r = await completarFichaDesdeAlta(alta.id, elecciones);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.noGuardado.length > 0) {
        toast.warning(`${r.nombre} completado. No se guardó: ${r.noGuardado.join(", ")}.`, { duration: 12_000 });
      } else {
        toast.success(`${r.nombre} completado`);
      }
      onCerrada();
      router.push(`/athletes/${r.athleteId}`);
    });

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Completar a {alta.completa.first_name} {alta.completa.last_name}
      </h3>
      {filas.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {filas.map((f) => (
            <li key={f.campo} className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">{f.etiqueta}</span>
              {f.caso === "rellenar" ? (
                <span className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-foreground">{f.nuevo}</span>
              ) : (
                <div className="flex gap-2" role="group" aria-label={f.etiqueta}>
                  <Opcion
                    activo={elecciones[f.campo] !== "nuevo"}
                    onClick={() => setElecciones((e) => ({ ...e, [f.campo]: "antes" }))}
                  >
                    <span className="block text-xs">Antes</span>
                    {f.antes}
                  </Opcion>
                  <Opcion
                    activo={elecciones[f.campo] === "nuevo"}
                    onClick={() => setElecciones((e) => ({ ...e, [f.campo]: "nuevo" }))}
                  >
                    <span className="block text-xs">Nuevo</span>
                    {f.nuevo}
                  </Opcion>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11 flex-1" disabled={pendiente} onClick={completar}>
          Completar ficha
        </Button>
        {acciones}
      </div>
    </section>
  );
}
