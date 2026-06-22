"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, ChevronDown, Layers, Flame, Snowflake, Dumbbell } from "lucide-react";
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
          <Button
            aria-haspopup="menu"
            aria-label="Crear nuevo elemento de biblioteca"
            className="flex items-center gap-1.5"
          />
        }
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>Nuevo</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem render={<Link href="/library/new?kind=main_block" />}>
          <Layers className="h-4 w-4" aria-hidden="true" />
          Bloque
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=warmup" />}>
          <Flame className="h-4 w-4" aria-hidden="true" />
          Calentamiento
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=cooldown" />}>
          <Snowflake className="h-4 w-4" aria-hidden="true" />
          Cooldown
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/library/new?kind=full_session" />}>
          <Dumbbell className="h-4 w-4" aria-hidden="true" />
          Sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
