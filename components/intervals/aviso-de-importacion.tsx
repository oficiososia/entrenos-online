"use client";

/**
 * El aviso de Inicio «No entran las actividades de…»: UNO para todos los
 * atletas del entrenador, con una línea por motivo y lo que hay que hacer. Lo
 * pinta `app/(app)/dashboard/page.tsx`; cuándo sale y qué dice lo decide
 * `lib/intervals/estado-de-la-traida.ts`. Se va solo cuando vuelven a entrar.
 */

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { ocultarAvisoDeImportacion } from "@/app/(app)/dashboard/aviso-importacion-actions";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { DIAS_OCULTO, type AvisoDeImportacion as Datos } from "@/lib/intervals/estado-de-la-traida";

export function AvisoDeImportacion({ aviso }: { aviso: Datos }) {
  const [ocultando, empezar] = React.useTransition();

  function ocultar() {
    empezar(async () => {
      const r = await ocultarAvisoDeImportacion(aviso.claves).catch(() => ({ ok: false }));
      if (!r.ok) toast.error("No se ha podido ocultar el aviso. Inténtalo otra vez.");
    });
  }

  return (
    <Aviso
      tono="atencion"
      rol="status"
      titulo={aviso.titulo}
      acciones={
        <>
          <Button variant="outline" className="min-h-11" render={<Link href="/settings?tab=integraciones" />}>
            Ver estado
          </Button>
          <Button variant="ghost" className="min-h-11" onClick={ocultar} disabled={ocultando}>
            {ocultando ? "Ocultando…" : `Ocultar ${DIAS_OCULTO} días`}
          </Button>
        </>
      }
    >
      <ul className="m-0 mt-1 flex list-none flex-col gap-1.5 p-0">
        {aviso.lineas.map((l) => (
          <li key={l.clave}>
            <span className="font-medium text-foreground">{l.nombres}:</span> {l.texto}
          </li>
        ))}
      </ul>
    </Aviso>
  );
}
