"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AccountMenuContent } from "@/components/auth/account-menu-content";

interface UserMenuProps {
  displayName: string;
  email: string;
  /** `profiles.role`: decide si el menú ofrece «Tu cuenta» o «Tu perfil». */
  role?: string | null;
}

export function UserMenu({ displayName, email, role }: UserMenuProps) {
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
            size="sm"
            className="gap-2 pl-1 pr-2"
            aria-label="Menú de cuenta"
          />
        }
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent-foreground">
          {initials}
        </span>
        <span className="hidden text-sm text-foreground sm:inline">
          {displayName}
        </span>
      </DropdownMenuTrigger>
      <AccountMenuContent displayName={displayName} email={email} role={role} />
    </DropdownMenu>
  );
}
