"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

interface LibraryViewTabsProps {
  active: "list" | "cells";
}

export function LibraryViewTabs({ active }: LibraryViewTabsProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const hrefFor = (target: "list" | "cells") => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    if (target === "list") params.delete("view");
    else params.set("view", "cells");
    params.delete("page");
    const q = params.toString();
    return q ? `${pathname}?${q}` : pathname;
  };

  const tabs: Array<{ key: "list" | "cells"; label: string }> = [
    { key: "list", label: "Lista" },
    { key: "cells", label: "Por celda" },
  ];

  return (
    <div
      role="tablist"
      aria-label="Vista de la biblioteca"
      className="inline-flex h-8 items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground"
    >
      {tabs.map((t) => {
        const isActive = t.key === active;
        return (
          <Link
            key={t.key}
            href={hrefFor(t.key)}
            scroll={false}
            role="tab"
            aria-selected={isActive}
            className={cn(
              "inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              isActive
                ? "bg-background text-foreground shadow-sm dark:border dark:border-input dark:bg-input/30"
                : "text-foreground/60 hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
