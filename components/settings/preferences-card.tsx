"use client";

import * as React from "react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ThemeOption = "light" | "dark" | "system";

const THEME_OPTIONS: Array<{ value: ThemeOption; label: string }> = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

export function PreferencesCard() {
  const { theme, setTheme } = useTheme();
  // «Ya en el cliente»: falso en el servidor y al hidratar, verdadero después
  // (el tema solo se conoce en el navegador).
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const activeTheme: ThemeOption =
    !mounted || !theme
      ? "system"
      : theme === "light" || theme === "dark"
        ? theme
        : "system";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-foreground">Tema</h2>
      <div className="flex flex-wrap gap-2">
        {THEME_OPTIONS.map((option) => {
          const isActive = activeTheme === option.value;
          return (
            <Button
              key={option.value}
              type="button"
              variant={isActive ? "default" : "outline"}
              onClick={() => setTheme(option.value)}
              aria-pressed={isActive}
              className={cn("min-h-11 px-4", !mounted && "opacity-50")}
            >
              {option.label}
            </Button>
          );
        })}
      </div>
    </section>
  );
}
