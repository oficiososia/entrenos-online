/**
 * 404 dentro del grupo (app): hereda el layout con sidebar + header.
 * El archivo raíz `app/not-found.tsx` se sigue usando para rutas fuera del
 * grupo autenticado (login, etc.); este archivo captura los 404 de rutas
 * que caen dentro de `app/(app)/` para que el usuario vea la navegación.
 */
import { MapPin } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";

export default function NotFoundInApp() {
  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6">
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
