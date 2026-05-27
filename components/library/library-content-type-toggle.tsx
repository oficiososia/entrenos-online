"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Flame, Layers, Snowflake, Target, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { CONTENT_TYPE_VALUES, type ContentType } from "@/lib/library/types";

interface LibraryContentTypeToggleProps {
  active: ContentType;
}

interface Option {
  value: ContentType;
  label: string;
  icon: LucideIcon;
}

const OPTIONS: ReadonlyArray<Option> = [
  { value: "main", label: "Principal", icon: Target },
  { value: "warmup", label: "Calentamiento", icon: Flame },
  { value: "cooldown", label: "Suave", icon: Snowflake },
  { value: "sessions", label: "Sesiones", icon: Layers },
];

/**
 * Banda sticky con 4 toggles segmentados para conmutar entre las distintas
 * familias de contenido visibles en `/library` (URL-driven via `?content=`).
 */
export function LibraryContentTypeToggle({
  active,
}: LibraryContentTypeToggleProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const buildHref = React.useCallback(
    (next: ContentType): string => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      if (next === "main") {
        params.delete("content");
      } else {
        params.set("content", next);
      }
      // Resetea filtros que no aplican cuando se cambia de familia.
      if (next !== "main") {
        params.delete("zone");
        params.delete("obj");
        params.delete("lvl");
        params.delete("group");
      }
      params.delete("page");
      const q = params.toString();
      return q ? `${pathname}?${q}` : pathname;
    },
    [pathname, searchParams],
  );

  const handleClick = React.useCallback(
    (next: ContentType) => {
      if (next === active) return;
      router.push(buildHref(next));
    },
    [active, buildHref, router],
  );

  // Valida valores (TS guard) — siempre los 4 conocidos.
  const ordered = React.useMemo(
    () => OPTIONS.filter((o) => (CONTENT_TYPE_VALUES as ReadonlyArray<ContentType>).includes(o.value)),
    [],
  );

  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-screen-2xl items-center gap-2 px-6 py-3">
        <div
          role="tablist"
          aria-label="Tipo de contenido"
          className="inline-flex h-9 items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground"
        >
          {ordered.map((opt) => {
            const isActive = opt.value === active;
            const Icon = opt.icon;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleClick(opt.value)}
                className={cn(
                  "inline-flex h-[calc(100%-1px)] items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  isActive
                    ? "bg-background text-foreground shadow-sm dark:border dark:border-input dark:bg-input/30"
                    : "text-foreground/60 hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className="size-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
