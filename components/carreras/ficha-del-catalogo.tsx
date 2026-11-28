"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { enlazarAlCatalogoAction } from "@/app/(app)/competiciones/carreras/actions";
import { Label } from "@/components/ui/label";
import type { OpcionDelCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";

/**
 * «Ficha del catálogo» de una carrera del calendario: a qué carrera del
 * catálogo común apunta (`carreras.catalogo_id`). Con ella, el informe de
 * «Preparar carrera» de sus atletas en Nexo toma esa ficha (recorrido,
 * avituallamientos, cortes, normativa). La lista empieza por las del mismo
 * mes. Lo monta `tarjeta-de-carrera.tsx` cuando la carrera está abierta.
 */
const SELECT =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs pointer-coarse:h-11 disabled:opacity-50 foco";

export function FichaDelCatalogo({ carreraId, fecha, catalogoId, opciones }: { carreraId: string; fecha: string; catalogoId: string | null; opciones: OpcionDelCatalogo[] }) {
  const router = useRouter();
  const [pendiente, startTransition] = React.useTransition();
  const id = `ficha-catalogo-${carreraId}`;
  const mes = fecha.slice(0, 7);
  const ordenadas = React.useMemo(
    () => [...opciones].sort((a, b) => Number((b.fecha ?? "").startsWith(mes)) - Number((a.fecha ?? "").startsWith(mes)) || (a.fecha ?? "").localeCompare(b.fecha ?? "")),
    [opciones, mes],
  );
  return (
    <div className="flex flex-col gap-1.5 sm:max-w-md">
      <Label htmlFor={id} className="text-xs">
        Ficha del catálogo (Preparar carrera)
      </Label>
      <select
        id={id}
        className={SELECT}
        value={catalogoId ?? ""}
        disabled={pendiente}
        onChange={(e) => {
          const nuevo = e.target.value || null;
          startTransition(async () => {
            const r = await enlazarAlCatalogoAction(carreraId, nuevo);
            if (!r.ok) {
              toast.error(r.error ?? "No se pudo enlazar.");
              return;
            }
            toast.success(nuevo ? "Carrera enlazada al catálogo" : "Carrera desenlazada del catálogo");
            router.refresh();
          });
        }}
      >
        <option value="">Sin ficha</option>
        {ordenadas.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
            {o.fecha ? ` · ${o.fecha}` : ""}
            {o.ciudad ? ` · ${o.ciudad}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
