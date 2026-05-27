"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import { GROUP_BY_VALUES, type GroupBy } from "@/lib/library/types";

interface GroupByToggleProps {
  active: GroupBy;
}

const LABELS: Record<GroupBy, string> = {
  zone: "Por zona",
  level: "Por nivel",
  objective: "Por objetivo",
};

export function GroupByToggle({ active }: GroupByToggleProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const buildHref = React.useCallback(
    (next: GroupBy): string => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      if (next === "zone") {
        params.delete("group");
      } else {
        params.set("group", next);
      }
      params.delete("page");
      const q = params.toString();
      return q ? `${pathname}?${q}` : pathname;
    },
    [pathname, searchParams],
  );

  const handleClick = React.useCallback(
    (next: GroupBy) => {
      router.push(buildHref(next));
    },
    [buildHref, router],
  );

  return (
    <div
      role="tablist"
      aria-label="Agrupar entrenamientos"
      className="inline-flex h-8 items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground"
    >
      {GROUP_BY_VALUES.map((value) => {
        const isActive = value === active;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => handleClick(value)}
            className={cn(
              "inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              isActive
                ? "bg-background text-foreground shadow-sm dark:border dark:border-input dark:bg-input/30"
                : "text-foreground/60 hover:text-foreground",
            )}
          >
            {LABELS[value]}
          </button>
        );
      })}
    </div>
  );
}
