"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { TestAthletesToggle } from "@/components/athletes/test-athletes-toggle";

interface AthletesFiltersProps {
  /** Lo que abre la barra, en la misma línea (el conmutador Lista · Temporada). */
  inicio?: React.ReactNode;
  initialQ: string;
  initialOnlyActive: boolean;
  /** Valor actual de `?testAthletes=1`. */
  includeTest: boolean;
  /** Atletas `is_test` bajo el filtro activo; con 0 el interruptor no aparece. */
  testAthleteCount: number;
}

export function AthletesFilters({
  inicio = null,
  initialQ,
  initialOnlyActive,
  includeTest,
  testAthleteCount,
}: AthletesFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchValue, setSearchValue] = React.useState(initialQ);
  const [lastInitialQ, setLastInitialQ] = React.useState(initialQ);
  if (initialQ !== lastInitialQ) {
    setLastInitialQ(initialQ);
    setSearchValue(initialQ);
  }

  const updateParams = React.useCallback(
    (mut: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      mut(params);
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  // Debounced search update.
  React.useEffect(() => {
    if (searchValue === initialQ) return;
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
  }, [searchValue, initialQ, updateParams]);

  function handleToggleActive(checked: boolean) {
    updateParams((params) => {
      if (checked) {
        // default = only active, so we drop the param
        params.delete("active");
      } else {
        params.set("active", "0");
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {inicio}
      <div className="relative w-full sm:w-72">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Buscar atletas"
          placeholder="Buscar por nombre o email…"
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          className="pl-8"
        />
      </div>

      {/* Los dos interruptores en UNA línea (pulido 3, 21-dic-2026): en el
          móvil iban en dos filas de 44 px con mucho aire entre ellas. */}
      <div className="flex flex-wrap items-center gap-x-4">
        <div className="flex items-center gap-2">
          <Switch
            id="athletes-only-active"
            checked={initialOnlyActive}
            onCheckedChange={handleToggleActive}
          />
          <Label htmlFor="athletes-only-active" className="cursor-pointer whitespace-nowrap pointer-coarse:py-3.5">
            Solo activos
          </Label>
        </div>

        <TestAthletesToggle
          id="athletes-show-test"
          includeTest={includeTest}
          testAthleteCount={testAthleteCount}
          etiqueta="Atletas de prueba"
        />
      </div>
    </div>
  );
}
