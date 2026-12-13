/**
 * pagina-no-encontrada.tsx — el contenido del 404 del entrenador, UNO para
 * los dos sitios que lo pintan: `app/not-found.tsx` (una URL que no existe;
 * responde HTTP 404) y `app/(app)/not-found.tsx` (un `notFound()` de una
 * pantalla de la app, p. ej. un atleta que no es suyo).
 */
import { MapPin } from "lucide-react";

import { EmptyState } from "@/components/empty-states/empty-state";

export function PaginaNoEncontrada() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-6">
      <EmptyState
        icon={<MapPin className="size-8 text-muted-foreground" aria-hidden="true" />}
        title="Página no encontrada"
        titleAs="h1"
        description="El recurso que buscas no existe o fue movido."
        action={{ label: "Volver al inicio", href: "/dashboard" }}
      />
    </div>
  );
}
