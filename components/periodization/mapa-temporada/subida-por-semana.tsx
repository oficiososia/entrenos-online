"use client";

/**
 * subida-por-semana.tsx — «Subida» en la barra del mapa de temporada: cuánto
 * sube cada semana de carga sobre la anterior en todo el plan
 * (`BorradorDelMapa.subida_por_semana`, `rampa-del-ciclo.ts`). Tres ritmos de
 * SU histórico (suave, la tuya, rápida) y el porcentaje a mano. Cambia el
 * borrador (las horas del mapa se recalculan al momento) y se guarda con
 * «Guardar cambios…», como los bloques. 44 px, sin hover.
 */

import * as React from "react";

import { cn } from "@/lib/utils";
import {
  RITMOS_DE_SUBIDA,
  ritmoDeSubida,
  subidaPorSemana,
  TECHO_SUBIDA_POR_SEMANA,
  textoDeSubida,
  type RitmoDeSubida,
} from "@/lib/periodization/rampa-del-ciclo";

const NOMBRE: Record<RitmoDeSubida, string> = { suave: "Suave", suya: "La tuya", rapida: "Rápida" };
const ORDEN: RitmoDeSubida[] = ["suave", "suya", "rapida"];

/** «6,5» desde 0,065. */
function aTexto(v: number): string {
  return String(Math.round(subidaPorSemana(v) * 1000) / 10).replace(".", ",");
}

export function SubidaPorSemana({
  valor,
  onCambiar,
}: {
  /** La del plan (null = la tuya). */
  valor: number | null;
  /** null = vuelve a la tuya. */
  onCambiar: (v: number | null) => void;
}) {
  const ritmo = valor == null ? "suya" : ritmoDeSubida(valor);
  const [texto, setTexto] = React.useState(aTexto(valor ?? RITMOS_DE_SUBIDA.suya));
  const [antes, setAntes] = React.useState(valor);
  if (antes !== valor) {
    setAntes(valor);
    setTexto(aTexto(valor ?? RITMOS_DE_SUBIDA.suya));
  }

  function confirmar() {
    const n = Number(texto.replace(",", ".").replace("%", "").trim());
    if (!Number.isFinite(n) || n < 0 || n > TECHO_SUBIDA_POR_SEMANA * 100) {
      setTexto(aTexto(valor ?? RITMOS_DE_SUBIDA.suya));
      return;
    }
    const v = Math.round(n * 10) / 1000;
    onCambiar(Math.round(v * 1000) === Math.round(RITMOS_DE_SUBIDA.suya * 1000) ? null : v);
  }

  return (
    <div role="group" aria-label="Subida por semana de carga" data-ayuda="mapa-subida" className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="mr-1 font-semibold text-foreground/70">Subida semanal</span>
      <div role="radiogroup" aria-label="Ritmo de subida" className="flex items-center gap-1.5">
        {ORDEN.map((r) => {
          const activo = ritmo === r;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => onCambiar(r === "suya" ? null : RITMOS_DE_SUBIDA[r])}
              className={cn(
                "foco touch-target inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5",
                activo ? "border-primary bg-primary/10 text-primary" : "border-border bg-background",
              )}
            >
              <span className="font-medium">{NOMBRE[r]}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{textoDeSubida(RITMOS_DE_SUBIDA[r])}</span>
            </button>
          );
        })}
      </div>
      <label
        className={cn(
          "inline-flex min-h-11 items-center gap-1 rounded-lg border px-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
          ritmo == null ? "border-primary bg-primary/10 text-primary" : "border-border bg-background",
        )}
      >
        {/* Visible y no solo `aria-label`: un «4 %» suelto no decía qué era (QA ENT-21). */}
        <span className="font-medium text-foreground/70">Otra</span>
        <input
          aria-label="Subida por semana, en porcentaje"
          inputMode="decimal"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="h-9 w-12 bg-transparent text-right font-mono tabular-nums outline-none pointer-coarse:text-base"
        />
        <span className="font-mono text-muted-foreground">%</span>
      </label>
    </div>
  );
}
