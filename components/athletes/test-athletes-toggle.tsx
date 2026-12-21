"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  TEST_ATHLETES_COOKIE,
  TEST_ATHLETES_PARAM,
} from "@/lib/athletes/test-visibility";

interface TestAthletesToggleProps {
  /** Valor actual de `?testAthletes=1` (lo parsea el server component). */
  includeTest: boolean;
  /** Cuántos atletas de prueba hay. Con 0 el interruptor NO se renderiza. */
  testAthleteCount: number;
  /** Debe ser único por página (hay pantallas con más de un listado). */
  id?: string;
  className?: string;
  /** Texto corto para barras estrechas («Atletas de prueba»); por defecto, «Mostrar atletas de prueba». */
  etiqueta?: string;
}

/**
 * Interruptor «Mostrar atletas de prueba (N)».
 *
 * Un único componente para todas las pantallas: escribe `?testAthletes=1` en la
 * URL y deja que el server component vuelva a consultar. El filtrado ocurre
 * SIEMPRE en servidor (`hideTestAthletes` / `.eq("is_test", false)`), nunca
 * ocultando filas ya enviadas al cliente — así los contadores de la cabecera
 * cuadran con lo que se ve.
 *
 * Nació embebido en el roster del dashboard (F1,
 * docs/specs/review-interactiva-entrenador.md) y se extrajo aquí al replicar el
 * criterio en /athletes y /periodization.
 */
export function TestAthletesToggle({
  includeTest,
  testAthleteCount,
  id = "show-test-athletes",
  className,
  etiqueta = "Mostrar atletas de prueba",
}: TestAthletesToggleProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function handleToggle(checked: boolean) {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    // La cookie lo recuerda al cambiar de pantalla (QA ENT-19); la URL sigue
    // llevándolo para que el enlace compartido diga lo mismo.
    document.cookie = checked
      ? `${TEST_ATHLETES_COOKIE}=1; path=/; max-age=31536000; samesite=lax`
      : `${TEST_ATHLETES_COOKIE}=; path=/; max-age=0; samesite=lax`;
    if (checked) {
      params.set(TEST_ATHLETES_PARAM, "1");
    } else {
      params.delete(TEST_ATHLETES_PARAM);
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  if (testAthleteCount <= 0) return null;

  return (
    <div className={className ?? "flex items-center gap-2"}>
      <Switch
        id={id}
        size="sm"
        checked={includeTest}
        onCheckedChange={handleToggle}
      />
      <Label
        htmlFor={id}
        className="cursor-pointer text-sm font-normal text-muted-foreground pointer-coarse:py-3.5"
      >
        {etiqueta} ({testAthleteCount})
      </Label>
    </div>
  );
}
