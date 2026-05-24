import * as React from "react";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/auth/user-menu";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { MobileSidebar } from "@/components/layout/mobile-sidebar";

interface HeaderProps {
  displayName: string;
  email: string;
}

export function Header({ displayName, email }: HeaderProps) {
  return (
    <header
      className="sticky top-0 z-30 flex h-[var(--header-height)] items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6"
    >
      {/* Mobile menu trigger */}
      <MobileSidebar displayName={displayName} email={email} />

      {/* Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center">
        <Breadcrumbs />
      </div>

      {/* Search (placeholder, Fase 8) */}
      <div className="relative hidden md:block md:w-72 lg:w-80">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Buscar"
          placeholder="Buscar… (próximamente)"
          disabled
          className="pl-8"
        />
      </div>

      {/* Right cluster */}
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <UserMenu displayName={displayName} email={email} />
      </div>
    </header>
  );
}
