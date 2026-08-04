"use client";

import * as React from "react";

import {
  SidebarCollapseProvider,
  useSidebarCollapse,
} from "@/components/layout/sidebar-collapse-provider";
import { BreadcrumbLabelProvider } from "@/components/layout/breadcrumb-label-provider";
import { CollapsibleSidebar } from "@/components/layout/sidebar";

interface AppShellProps {
  displayName: string;
  email: string;
  role?: string | null;
  header: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Client wrapper for the app shell.
 *
 * The server layout (`app/(app)/layout.tsx`) is a Server Component and cannot
 * hold client state.  This component owns the SidebarCollapseProvider so that
 * both the sidebar and the header can read/write the collapsed state via context.
 *
 * The main-content padding is also managed here so it reacts to the same state.
 */
export function AppShell(props: AppShellProps) {
  return (
    <SidebarCollapseProvider>
      {/* Ver breadcrumb-label-provider.tsx: header y children son hermanos
          aquí mismo, así que este es el único sitio donde el contexto puede
          envolver a ambos. */}
      <BreadcrumbLabelProvider>
        <AppShellInner {...props} />
      </BreadcrumbLabelProvider>
    </SidebarCollapseProvider>
  );
}

/** Inner component — lives inside the provider so it can consume the context. */
function AppShellInner({ displayName, email, role, header, children }: AppShellProps) {
  const { collapsed } = useSidebarCollapse();

  return (
    <>
      <CollapsibleSidebar displayName={displayName} email={email} role={role} />
      <div
        className={[
          // min-w-0: este div es flex item del contenedor raíz en fila
          // (`flex min-h-svh`); sin él, min-width:auto le impide encoger por
          // debajo del contenido más ancho (p. ej. la tabla del catálogo,
          // >4300px) y el html entero se desborda — ningún overflow-auto
          // interior puede activarse porque nadie encoge.
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-300 ease-in-out",
          collapsed ? "lg:pl-0" : "lg:pl-[var(--sidebar-width)]",
        ].join(" ")}
      >
        {header}
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
      </div>
    </>
  );
}
