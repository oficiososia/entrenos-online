'use client'

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";
import { Button } from "@/components/ui/button";

/**
 * Boundary de error para TODO el grupo `app/(app)/**` (dashboard, atletas,
 * periodización, biblioteca...). Antes NO existía este fichero: cualquier
 * excepción sin capturar en un Server Component de esta subruta subía hasta
 * `app/error.tsx` (la raíz), perdiendo el shell (sidebar + header) del grupo
 * autenticado — mismo defecto que ya se arregló para el 404 con
 * `app/(app)/not-found.tsx` (su comentario: "para que el usuario vea la
 * navegación").
 *
 * Motivo directo de por qué hacía falta AHORA: `fetchPeriodizationById`
 * (lib/periodization/queries.ts) dejó de devolver `null` ante un fallo real
 * de Postgres (timeout 57014 u otro) — antes ese `null` producía un
 * `notFound()` que MENTÍA ("Página no encontrada" para un plan que sí
 * existe, del coach, con RLS correcta); ahora se PROPAGA como excepción para
 * caer aquí, con un mensaje honesto y un botón de reintentar. Ver
 * bugfix/periodizacion-404-fetchperiodizationbyid-q1 (engram, proyecto
 * entrenos-online).
 *
 * Mismo contenido/tono que `app/error.tsx` (la raíz) — Next.js exige que todo
 * `error.tsx` sea un Client Component (necesita `reset()`, interactivo).
 */
export default function ErrorInApp({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // El detalle técnico se queda en consola/logging — al coach solo le
    // mostramos un mensaje genérico (evita filtrar internals de la excepción;
    // en producción Next.js ya redacta `error.message` de los Server
    // Components, así que esto es sobre todo para dev).
    console.error("[app/(app)/error]", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-6">
      <EmptyState
        icon={<AlertTriangle className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="Algo fue mal"
        description="Ha ocurrido un error inesperado. Inténtalo de nuevo; si el problema persiste, contacta con soporte."
      />
      <Button onClick={reset} type="button">
        Reintentar
      </Button>
    </div>
  );
}
