"use client";

import * as React from "react";
import { Menu } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarContent } from "@/components/layout/sidebar-content";

interface MobileSidebarProps {
  displayName: string;
  email: string;
  role?: string | null;
}

export function MobileSidebar({ displayName, email, role }: MobileSidebarProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Abrir menú"
            className="lg:hidden"
          />
        }
      >
        <Menu className="size-4" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-[var(--sidebar-width)] p-0 sm:max-w-[var(--sidebar-width)]"
      >
        <SheetTitle className="sr-only">Navegación</SheetTitle>
        <SidebarContent
          displayName={displayName}
          email={email}
          role={role}
          onItemSelect={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
