"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, X, ChevronDown } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  DisciplineBadge,
  type DisciplineCode,
} from "@/components/domain/discipline-badge";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";
import { LevelBadge } from "@/components/domain/level-badge";
import type { ContentType } from "@/lib/library/types";

interface CatalogProp {
  disciplines: Array<{ id: number; code: string; name: string }>;
  allZoneCodes: string[];
  objectives: Array<{ id: number; code: string; name: string }>;
  levels: number[];
}

interface LibraryFiltersProps {
  catalog: CatalogProp;
  /** Currently active values (parsed from URL). */
  initial: {
    disc: string[];
    zone: string[];
    obj: string[];
    lvl: number[];
    q: string;
  };
  /**
   * Tipo de contenido activo. Cuando no es `main` ocultamos zona, objetivo y
   * nivel (no aplican a plantillas / sesiones).
   */
  content: ContentType;
}

const KNOWN_DISCIPLINE_CODES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);
const KNOWN_ZONE_CODES = new Set<ZoneCode>([
  "Z1",
  "Z2",
  "Z3",
  "Z4",
  "Z5",
  "Z6",
  "Z7",
  "Z8",
]);

function isDisciplineCode(value: string): value is DisciplineCode {
  return KNOWN_DISCIPLINE_CODES.has(value as DisciplineCode);
}
function isZoneCode(value: string): value is ZoneCode {
  return KNOWN_ZONE_CODES.has(value as ZoneCode);
}

export function LibraryFilters({
  catalog,
  initial,
  content,
}: LibraryFiltersProps) {
  const showZoneObjLevel = content === "main";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  // Local controlled state for the search box, with debounce.
  const [searchValue, setSearchValue] = React.useState(initial.q);
  const [lastInitialQ, setLastInitialQ] = React.useState(initial.q);
  if (initial.q !== lastInitialQ) {
    setLastInitialQ(initial.q);
    setSearchValue(initial.q);
  }

  const updateParams = React.useCallback(
    (mut: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      mut(params);
      params.delete("page");
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const toggleCsv = React.useCallback(
    (key: string, value: string) => {
      updateParams((params) => {
        const current = (params.get(key) ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const next = current.includes(value)
          ? current.filter((v) => v !== value)
          : [...current, value];
        if (next.length === 0) {
          params.delete(key);
        } else {
          params.set(key, next.join(","));
        }
      });
    },
    [updateParams],
  );

  // Debounced search update.
  React.useEffect(() => {
    if (searchValue === initial.q) return;
    const handle = window.setTimeout(() => {
      updateParams((params) => {
        if (searchValue.trim()) {
          params.set("q", searchValue.trim());
        } else {
          params.delete("q");
        }
      });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchValue, initial.q, updateParams]);

  const clearAll = React.useCallback(() => {
    setSearchValue("");
    // Preserve `group` y `content` (los dos params no-filtro) y dropea el resto.
    const groupParam = searchParams?.get("group");
    const contentParam = searchParams?.get("content");
    const params = new URLSearchParams();
    if (groupParam) params.set("group", groupParam);
    if (contentParam) params.set("content", contentParam);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }, [pathname, router, searchParams]);

  // Keyboard: "/" focuses search (skip when typing).
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "/") return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const hasActiveFilters =
    initial.disc.length > 0 ||
    initial.zone.length > 0 ||
    initial.obj.length > 0 ||
    initial.lvl.length > 0 ||
    initial.q.length > 0;

  const objectiveLabels = new Map(
    catalog.objectives.map((o) => [o.code, o.name]),
  );

  return (
    <div className="sticky top-[var(--header-height)] z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-2 px-6 py-3">
        {/* Row 1: search + disciplines + objective + clear */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={searchInputRef}
              type="search"
              aria-label="Buscar en descripción"
              placeholder="Buscar…  ( / )"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {catalog.disciplines.map((d) => {
              if (!isDisciplineCode(d.code)) return null;
              const active = initial.disc.includes(d.code);
              return (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCsv("disc", d.code)}
                  className={cn(
                    "rounded-full transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <DisciplineBadge code={d.code} size="sm" />
                </button>
              );
            })}
          </div>

          {showZoneObjLevel ? (
            <Popover>
              <PopoverTrigger
                render={
                  <Button variant="outline" size="sm">
                    Objetivo
                    {initial.obj.length > 0 ? (
                      <span className="ml-1 font-mono tabular-nums text-accent">
                        ({initial.obj.length})
                      </span>
                    ) : null}
                    <ChevronDown aria-hidden="true" />
                  </Button>
                }
              />
              <PopoverContent align="start" className="w-64 p-2">
                <ul className="flex flex-col gap-0.5">
                  {catalog.objectives.map((o) => {
                    const checked = initial.obj.includes(o.code);
                    return (
                      <li key={o.id}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted",
                            checked && "bg-muted",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCsv("obj", o.code)}
                            className="size-4 rounded border-input accent-accent"
                          />
                          <span className="flex-1 text-foreground">{o.name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </PopoverContent>
            </Popover>
          ) : null}

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAll}
              aria-label="Limpiar filtros"
              className="ml-auto"
            >
              <X aria-hidden="true" />
              Limpiar filtros
            </Button>
          ) : null}
        </div>

        {/* Row 2: zone chips + level chips — sólo aplican a workouts main */}
        {showZoneObjLevel ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Zona
            </span>
            {catalog.allZoneCodes.map((code) => {
              if (!isZoneCode(code)) return null;
              const active = initial.zone.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCsv("zone", code)}
                  className={cn(
                    "rounded-md transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <ZoneBadge code={code} size="sm" />
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Nivel
            </span>
            {catalog.levels.map((n) => {
              const active = initial.lvl.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCsv("lvl", String(n))}
                  className={cn(
                    "rounded-full transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <LevelBadge n={n} size="sm" />
                </button>
              );
            })}
          </div>

          {/* Active objective chips summary, inline. */}
          {initial.obj.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {initial.obj.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleCsv("obj", code)}
                  className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent/20"
                  aria-label={`Quitar objetivo ${objectiveLabels.get(code) ?? code}`}
                >
                  {objectiveLabels.get(code) ?? code}
                  <X className="size-3" aria-hidden="true" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
        ) : null}
      </div>
    </div>
  );
}
