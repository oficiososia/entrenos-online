import * as React from "react";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/auth/user-menu";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { MobileSidebar } from "@/components/layout/mobile-sidebar";
import { HeaderSearchButton } from "@/components/layout/header-search-button";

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

      {/* Search → command palette */}
      <HeaderSearchButton />

      {/* Right cluster */}
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <UserMenu displayName={displayName} email={email} />
      </div>
    </header>
  );
}
