"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

export function LibraryNewCta() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button className="flex items-center gap-1.5">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nuevo</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem render={<Link href="/library/new?kind=main_block" />}>
          Bloque
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=warmup" />}>
          Calentamiento
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=cooldown" />}>
          Cooldown
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=full_session" />}>
          Sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
