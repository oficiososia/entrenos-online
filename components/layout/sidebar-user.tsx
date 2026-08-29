"use client";

import * as React from "react";
import { ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountMenuContent } from "@/components/auth/account-menu-content";

interface SidebarUserProps {
  displayName: string;
  email: string;
  /** `profiles.role`: decide si el menú ofrece «Tu cuenta» o «Tu perfil». */
  role?: string | null;
}

export function SidebarUser({ displayName, email, role }: SidebarUserProps) {
  const initials = React.useMemo(() => {
    const parts = displayName.trim().split(/\s+/);
    const first = parts[0]?.charAt(0) ?? "";
    const second = parts[1]?.charAt(0) ?? "";
    return (first + second || first || "?").toUpperCase();
  }, [displayName]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="lg"
            className="h-auto w-full justify-start gap-2 px-2 py-1.5"
            aria-label="Menú de cuenta"
          />
        }
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-primary">
          {initials}
        </span>
        <span className="flex min-w-0 flex-1 flex-col items-start text-left">
          <span className="truncate text-sm font-medium text-foreground">
            {displayName}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {email}
          </span>
        </span>
        <ChevronsUpDown
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </DropdownMenuTrigger>
      <AccountMenuContent
        displayName={displayName}
        email={email}
        role={role}
        side="top"
      />
    </DropdownMenu>
  );
}
