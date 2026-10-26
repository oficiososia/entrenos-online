"use client";

/**
 * Traer al momento lo entrenado desde intervals.icu, en la app del entrenador
 * (`traerAlMomentoAction`, `lib/intervals/traer-al-momento.ts`):
 *
 *  · `TraerAlAbrir` — no pinta nada: al montarse pide en segundo plano las
 *    actividades de esos atletas y, si entra alguna nueva, refresca la pantalla
 *    (el entreno pasa solo de «Planificado» a hecho). El límite por atleta lo
 *    pone el servidor: abrir diez veces la ficha no son diez traídas.
 *  · `BotonTraer` — el botón pequeño de la cabecera del plan, para no esperar.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { CloudDownload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { traerAlMomentoAction } from "@/app/(app)/athletes/[id]/traer-al-momento-actions";

export function TraerAlAbrir({ athleteIds, emparejar = true }: { athleteIds: string[]; emparejar?: boolean }) {
  const router = useRouter();
  const clave = athleteIds.join(",");
  const pedida = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!clave || pedida.current === clave) return;
    pedida.current = clave;
    // Sin cancelar al desmontar: el ref ya impide la segunda petición (modo
    // estricto), y refrescar tras salir no hace daño.
    traerAlMomentoAction(clave.split(","), { emparejar })
      .then((r) => {
        if (r.nuevas > 0) router.refresh();
      })
      .catch(() => {
        // En segundo plano: un fallo de red no se le enseña a nadie; el cron sigue.
      });
  }, [clave, emparejar, router]);

  return null;
}

export function BotonTraer({ athleteId }: { athleteId: string }) {
  const router = useRouter();
  const [pendiente, empezar] = React.useTransition();

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11"
      aria-label="Traer sus actividades de intervals.icu"
      data-ayuda="icu-traer"
      title="Traer sus actividades de intervals.icu"
      disabled={pendiente}
      onClick={() =>
        empezar(async () => {
          try {
            const r = await traerAlMomentoAction([athleteId], { aMano: true });
            if (r.ok) toast.success(r.mensaje);
            else toast.error(r.mensaje);
            if (r.nuevas > 0) router.refresh();
          } catch {
            toast.error("No se ha podido traer de intervals.icu. Comprueba tu conexión.");
          }
        })
      }
    >
      <CloudDownload className={pendiente ? "animate-pulse" : undefined} aria-hidden="true" />
    </Button>
  );
}
