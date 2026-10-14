import * as React from "react";

import { getLibraryWorkspaceData } from "@/lib/ai/library-conversation";
import { LibraryWorkspace } from "@/components/library/library-workspace";
import { LibraryTopbar } from "@/components/library/library-topbar";
import { EscribirEntrenoProvider } from "@/components/library/escribir-entreno-context";

export default async function LibraryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { conversationId, initialMessages, threads } =
    await getLibraryWorkspaceData();

  return (
    // EL PANEL «ESCRIBIR UN ENTRENO» envuelve la barra (+ Nuevo), las
    // pantallas y el copiloto: los cuatro lo abren. Ver su contexto.
    <EscribirEntrenoProvider>
      <div className="h-[calc(100svh-var(--mobile-bar-height))] flex flex-col">
        {/* useSearchParams en LibraryTopbar requiere Suspense */}
        <React.Suspense fallback={null}>
          <LibraryTopbar />
        </React.Suspense>

        <div className="min-h-0 flex-1">
          <LibraryWorkspace
            conversationId={conversationId}
            initialMessages={initialMessages}
            threads={threads}
          >
            {children}
          </LibraryWorkspace>
        </div>
      </div>
    </EscribirEntrenoProvider>
  );
}
