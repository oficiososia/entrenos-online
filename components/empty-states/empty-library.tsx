import * as React from "react";
import { Inbox } from "lucide-react";

import { EmptyState } from "./empty-state";

export function EmptyLibrary() {
  return (
    <EmptyState
      icon={Inbox}
      title="Aún no hay workouts en la biblioteca"
      description="Cuando añadas entrenos verás aquí las métricas globales."
      action={{ label: "Ir a la biblioteca", href: "/library" }}
    />
  );
}
