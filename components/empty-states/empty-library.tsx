import * as React from "react";
import { Inbox } from "lucide-react";

import { EmptyState } from "./empty-state";

export function EmptyLibrary() {
  return (
    <EmptyState
      icon={<Inbox className="size-8 text-muted-foreground" aria-hidden="true" />}
      title="Aún no hay entrenos en la biblioteca"
      description="Cuando añadas entrenos verás aquí sus números."
      action={{ label: "Ir a la biblioteca", href: "/library" }}
    />
  );
}
