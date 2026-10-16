"use client";

/**
 * LA TARJETA DE «CRÉAME ESTO» EN EL CHAT DEL COPILOTO.
 *
 * Pinta lo que la tool `abrir_escribir_entreno` (`lib/ai/library-write-tools.ts`)
 * ha preparado —el texto y, si lo sabe, dónde va— y un botón que abre el panel
 * «Escribir un entreno» YA RELLENO. El copiloto no guarda: guarda él, en el
 * panel, con la lectura delante y con deshacer. Es su decisión del 2026-10-14.
 *
 * Fuera de la biblioteca no hay panel (`useEscribirEntreno` devuelve `null`) y
 * entonces no se pinta un botón que no llevaría a ningún sitio.
 */

import * as React from "react";
import { PenLine } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useEscribirEntreno } from "@/components/library/escribir-entreno-context";
import { SCAFFOLD_LEVELS, SCAFFOLD_OBJECTIVES, SCAFFOLD_ZONE_CODES } from "@/lib/library/catalog-scaffold";
import type { DisciplineCode } from "@/lib/workouts/parser";

interface SalidaDeLaTool {
  abrir: "escribir_entreno";
  texto: string;
  discipline_code: DisciplineCode;
  zone_code: string | null;
  objective_code: string | null;
  level_n: number | null;
  nota: string | null;
}

const DISCIPLINAS = ["natacion", "ciclismo", "carrera"] as const;

/** El output llega como `unknown` del stream: se valida a mano, sin fiarse. */
export function leerSalida(output: unknown): SalidaDeLaTool | null {
  if (!output || typeof output !== "object") return null;
  const o = output as Record<string, unknown>;
  if (o.abrir !== "escribir_entreno" || typeof o.texto !== "string" || !o.texto.trim()) return null;
  if (!DISCIPLINAS.includes(o.discipline_code as DisciplineCode)) return null;
  const zona =
    typeof o.zone_code === "string" && (SCAFFOLD_ZONE_CODES as readonly string[]).includes(o.zone_code)
      ? o.zone_code
      : null;
  const objetivo =
    typeof o.objective_code === "string" && SCAFFOLD_OBJECTIVES.some((x) => x.code === o.objective_code)
      ? o.objective_code
      : null;
  const nivel =
    typeof o.level_n === "number" && (SCAFFOLD_LEVELS as readonly number[]).includes(o.level_n)
      ? o.level_n
      : null;
  return {
    abrir: "escribir_entreno",
    texto: o.texto,
    discipline_code: o.discipline_code as DisciplineCode,
    zone_code: zona,
    objective_code: objetivo,
    level_n: nivel,
    nota: typeof o.nota === "string" && o.nota.trim() ? o.nota.trim() : null,
  };
}

export function EscribirEntrenoCard({ output }: { output: unknown }) {
  const escribir = useEscribirEntreno();
  const salida = leerSalida(output);
  if (!salida) return null;

  const completa = salida.zone_code && salida.objective_code && salida.level_n;

  function abrir() {
    if (!escribir || !salida) return;
    escribir.abrir({
      ...(completa
        ? {
            coordenada: {
              disciplina: salida.discipline_code,
              zona: salida.zone_code!,
              objetivo: salida.objective_code!,
              nivel: salida.level_n!,
            },
          }
        : {}),
      texto: salida.texto,
      // Lo ha preparado el copiloto: si lo guarda tal cual sigue siendo de
      // máquina (`machine_generated`); si lo toca, es suyo.
      origen: "copiloto",
      nota: salida.nota ?? "Lo ha preparado el copiloto. Revisa la lectura antes de guardar.",
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card px-3 py-2.5 text-sm">
      <p className="text-xs font-medium text-muted-foreground">Entreno preparado para guardar</p>
      <code className="whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">
        {salida.texto}
      </code>
      {completa ? (
        <p className="text-xs text-muted-foreground">
          {salida.zone_code} · {SCAFFOLD_OBJECTIVES.find((o) => o.code === salida.objective_code)?.name} · N
          {salida.level_n}
        </p>
      ) : null}
      {escribir ? (
        <Button type="button" size="sm" className="self-start pointer-coarse:min-h-11" onClick={abrir}>
          <PenLine className="size-3.5" aria-hidden />
          Abrir para revisarlo y guardarlo
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">Ábrelo desde la biblioteca para guardarlo.</p>
      )}
    </div>
  );
}
