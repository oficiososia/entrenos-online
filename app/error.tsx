'use client'

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // El detalle técnico se queda en consola/logging — al coach solo le
    // mostramos un mensaje genérico (evita filtrar internals de la excepción).
    console.error("[app/error]", error);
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
