import { MapPin } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6">
      <EmptyState
        icon={<MapPin className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="Página no encontrada"
        titleAs="h1"
        description="El recurso que buscas no existe o fue movido."
        action={{ label: "Volver al inicio", href: "/dashboard" }}
        className="w-full max-w-md"
      />
    </div>
  );
}
