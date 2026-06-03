'use client'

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
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-6">
      <EmptyState
        icon={<AlertTriangle className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="Algo fue mal"
        description={error.message ?? "Error inesperado"}
      />
      <Button onClick={reset} type="button">
        Reintentar
      </Button>
    </div>
  );
}
