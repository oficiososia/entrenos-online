import * as React from "react";

import { SidebarContent } from "@/components/layout/sidebar-content";

interface SidebarProps {
  displayName: string;
  email: string;
}

/**
 * Desktop sidebar. Fixed, full-height, 240px wide, hidden on mobile (use
 * `MobileSidebar` for the drawer variant).
 */
export function Sidebar({ displayName, email }: SidebarProps) {
  return (
    <aside
      aria-label="Barra lateral"
      className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-[var(--sidebar-width)] lg:flex-col lg:border-r lg:border-sidebar-border"
    >
      <SidebarContent displayName={displayName} email={email} />
    </aside>
  );
}
