import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton propio de la vista de conversación. Sin esto, la ruta heredaba el
 * `loading.tsx` de `/chat` (una grid de tarjetas), que no se parece en nada al
 * shell de sidebar + hilo — parpadeaba el esqueleto equivocado al entrar
 * directo a una conversación.
 */
export default function Loading() {
  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Sidebar (oculto en móvil, igual que ChatSidebar) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card md:flex">
        <div className="flex items-center justify-between border-b border-border px-3 py-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="size-6 rounded-md" />
        </div>
        <div className="flex flex-1 flex-col gap-1 p-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-md" />
          ))}
        </div>
      </aside>

      {/* Columna principal: header + hilo */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <div className="flex h-[var(--header-height,56px)] shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="size-7 rounded-md" />
        </div>

        {/* Hilo de mensajes */}
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 py-6">
          {/* Mensaje del usuario (alineado a la derecha) */}
          <div className="flex justify-end">
            <Skeleton className="h-16 w-2/3 max-w-md rounded-lg" />
          </div>
          {/* Respuesta del asistente (alineada a la izquierda) */}
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
          {/* Otro turno */}
          <div className="flex justify-end">
            <Skeleton className="h-10 w-1/2 max-w-sm rounded-lg" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-border bg-background px-4 py-3">
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
