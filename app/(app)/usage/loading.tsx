import * as React from "react";

// P2(skeleton-width): los anchos fijos (w-64, w-96) de los skeletons del título
// y descripción no se adaptan bien a pantallas < 400 px. Cambiar a w-full con
// max-w para que no desborden en móvil.
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>

      <Skeleton className="h-64" />
      <Skeleton className="h-72" />
    </div>
  );
}
