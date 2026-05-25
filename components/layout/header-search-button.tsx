"use client";

import * as React from "react";
import { Search } from "lucide-react";

import { openCommandPalette } from "@/components/layout/command-palette";

export function HeaderSearchButton() {
  const [shortcutLabel, setShortcutLabel] = React.useState("⌘K");

  React.useEffect(() => {
    // Show the platform-appropriate modifier hint after mount to avoid hydration
    // mismatches (server can't know the user's OS).
    if (typeof navigator !== "undefined") {
      const isMac = /Mac|iPod|iPhone|iPad/i.test(navigator.platform);
      setShortcutLabel(isMac ? "⌘K" : "Ctrl K");
    }
  }, []);

  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Abrir búsqueda y comandos"
      className="group relative hidden h-8 w-72 items-center gap-2 rounded-md border border-input bg-background pl-8 pr-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:inline-flex lg:w-80"
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground group-hover:text-foreground"
      />
      <span className="flex-1 truncate">Buscar…</span>
      <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
        {shortcutLabel}
      </kbd>
    </button>
  );
}
