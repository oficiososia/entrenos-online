"use client";

import * as React from "react";

import { SidebarContent } from "@/components/layout/sidebar-content";
import { useSidebarCollapse } from "@/components/layout/sidebar-collapse-provider";

interface SidebarProps {
  displayName: string;
  email: string;
  role?: string | null;
}

/**
 * Desktop sidebar — original static version kept for backward compatibility
 * with any direct usage outside the app shell.
 */
export function Sidebar({ displayName, email, role }: SidebarProps) {
  return (
    <aside
      aria-label="Barra lateral"
      className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-[var(--sidebar-width)] lg:flex-col lg:border-r lg:border-sidebar-border"
    >
      <SidebarContent displayName={displayName} email={email} role={role} />
    </aside>
  );
}

/**
 * Desktop sidebar with collapse support.
 * Reads `collapsed` from `SidebarCollapseContext` (provided by `AppShell`).
 * When collapsed, translates off-screen with a smooth CSS transition.
 */
export function CollapsibleSidebar({ displayName, email, role }: SidebarProps) {
  const { collapsed } = useSidebarCollapse();

  return (
    <aside
      id="app-sidebar"
      aria-label="Barra lateral"
      aria-hidden={collapsed}
      className={[
        // Base — always rendered so transition works; hidden on mobile
        "hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex",
        "lg:w-[var(--sidebar-width)] lg:flex-col lg:border-r lg:border-sidebar-border",
        // Smooth slide
        "transition-transform duration-300 ease-in-out",
        collapsed ? "-translate-x-full" : "translate-x-0",
      ].join(" ")}
    >
      <SidebarContent displayName={displayName} email={email} role={role} />
    </aside>
  );
}
