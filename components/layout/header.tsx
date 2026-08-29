"use client";

import * as React from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/auth/user-menu";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { MobileSidebar } from "@/components/layout/mobile-sidebar";
import { HeaderSearchButton } from "@/components/layout/header-search-button";
import { useSidebarCollapse } from "@/components/layout/sidebar-collapse-provider";

interface HeaderProps {
  displayName: string;
  email: string;
  role?: string | null;
}

export function Header({ displayName, email, role }: HeaderProps) {
  const { collapsed, toggle } = useSidebarCollapse();

  return (
    <header
      className="sticky top-0 z-30 flex h-[var(--header-height)] items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6"
    >
      {/* Mobile menu trigger — visible only on mobile */}
      <MobileSidebar displayName={displayName} email={email} role={role} />

      {/* Desktop sidebar toggle — visible only on lg+ */}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={collapsed ? "Mostrar menú" : "Ocultar menú"}
        aria-expanded={!collapsed}
        aria-controls="app-sidebar"
        onClick={toggle}
        className="hidden lg:flex"
      >
        {collapsed ? (
          <PanelLeftOpen className="size-4" aria-hidden="true" />
        ) : (
          <PanelLeftClose className="size-4" aria-hidden="true" />
        )}
      </Button>

      {/* Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center">
        <Breadcrumbs />
      </div>

      {/* Search → command palette */}
      <HeaderSearchButton />

      {/* Right cluster */}
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <UserMenu displayName={displayName} email={email} role={role} />
      </div>
    </header>
  );
}
