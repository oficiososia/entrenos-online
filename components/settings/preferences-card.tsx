"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type ThemeOption = "light" | "dark" | "system";

const THEME_OPTIONS: Array<{
  value: ThemeOption;
  label: string;
  icon: typeof Sun;
}> = [
  { value: "system", label: "Sistema", icon: Monitor },
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Oscuro", icon: Moon },
];

export function PreferencesCard() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const activeTheme: ThemeOption =
    !mounted || !theme
      ? "system"
      : theme === "light" || theme === "dark"
        ? theme
        : "system";

  return (
    <div className="flex flex-col gap-6">
      {/* Tema */}
      <div className="flex flex-col gap-2">
        <Label>Tema</Label>
        <p className="text-xs text-muted-foreground">
          Elige cómo se muestra la interfaz.
        </p>
        <div className="mt-1 flex flex-wrap gap-2">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isActive = activeTheme === option.value;
            return (
              <Button
                key={option.value}
                type="button"
                variant={isActive ? "default" : "outline"}
                size="sm"
                onClick={() => setTheme(option.value)}
                aria-pressed={isActive}
                className={cn(
                  "gap-1.5",
                  !mounted && "opacity-50",
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {option.label}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Email summaries (placeholder) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="pref-email-summaries">
            Recibir resúmenes por email
          </Label>
          <p className="text-xs text-muted-foreground">
            Te enviaremos un resumen semanal de la actividad de tus atletas.
          </p>
          <span className="text-xs font-medium text-muted-foreground">
            Próximamente
          </span>
        </div>
        <Switch id="pref-email-summaries" disabled checked={false} />
      </div>

      {/* Keyboard shortcuts (placeholder) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="pref-shortcuts">Activar atajos de teclado</Label>
          <p className="text-xs text-muted-foreground">
            Atajos avanzados para navegar más rápido. El comando{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">
              ⌘K
            </kbd>{" "}
            está siempre activo.
          </p>
          <span className="text-xs font-medium text-muted-foreground">
            Próximamente
          </span>
        </div>
        <Switch id="pref-shortcuts" disabled checked={false} />
      </div>
    </div>
  );
}
