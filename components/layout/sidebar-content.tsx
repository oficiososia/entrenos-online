"use client";

import * as React from "react";
import Link from "next/link";
import { Dumbbell } from "lucide-react";

import { Separator } from "@/components/ui/separator";
import {
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
} from "@/components/layout/nav-items";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { SidebarUser } from "@/components/layout/sidebar-user";

interface SidebarContentProps {
  displayName: string;
  email: string;
  /** Called whenever an interactive element is clicked — used by the mobile
   * drawer to auto-close. */
  onItemSelect?: () => void;
}

export function SidebarContent({
  displayName,
  email,
  onItemSelect,
}: SidebarContentProps) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Logo */}
      <div className="flex h-[var(--header-height)] items-center gap-2 border-b border-sidebar-border px-4">
        <Link
          href="/dashboard"
          onClick={onItemSelect}
          className="flex items-center gap-2"
        >
          <Dumbbell className="size-5 text-accent" aria-hidden />
          <span className="font-semibold tracking-tight text-foreground">
            Entrenos Online
          </span>
        </Link>
      </div>

      {/* Primary nav */}
      <nav
        aria-label="Navegación principal"
        className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4"
      >
        <SidebarNav items={PRIMARY_NAV_ITEMS} onNavigate={onItemSelect} />

        <div className="mt-auto flex flex-col gap-2">
          <Separator />
          <SidebarNav items={SECONDARY_NAV_ITEMS} onNavigate={onItemSelect} />
        </div>
      </nav>

      {/* Footer: coach identity */}
      <div className="border-t border-sidebar-border p-2">
        <SidebarUser displayName={displayName} email={email} />
      </div>
    </div>
  );
}
