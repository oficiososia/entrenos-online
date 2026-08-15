import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchLibraryCatalog } from "@/lib/library/queries";
import { Button } from "@/components/ui/button";
import {
  NewPieceForm,
  type PieceTab,
} from "@/components/library/new-piece-form";
import type { WarmupCooldownOption } from "@/components/library/block-warmup-cooldown-picker";

export const metadata = {
  title: "Nuevo entrenamiento — Biblioteca",
};

/**
 * El desplegable "+Nuevo" pasa `?kind=` para abrir directamente la pestaña
 * correcta (Bloque / Calentamiento / Cooldown). "Sesión completa" NO llega aquí:
 * va a `/sessions/new`. Cualquier valor desconocido cae en la pestaña por
 * defecto del formulario.
 */
function tabFromKind(kind: string | undefined): PieceTab | undefined {
  if (kind === "warmup" || kind === "main_block" || kind === "cooldown") {
    return kind;
  }
  return undefined;
}

interface NewPiecePageProps {
  searchParams: Promise<{ kind?: string }>;
}

/** Mapea filas de workout_sessions (piece_kind=warmup|cooldown) al shape del picker. */
function mapWarmupCooldownRow(row: {
  id: string;
  name: string;
  piece_kind?: string | null;
  total_duration_estimate_s: number | null;
  disciplines: { code: string } | { code: string }[] | null;
}): WarmupCooldownOption {
  const disc = Array.isArray(row.disciplines) ? (row.disciplines[0] ?? null) : row.disciplines;
  return {
    id: row.id,
    name: row.name,
    // Sin esto la etiqueta "Preparación"/"Activación" del picker nunca se
    // pintaba en esta pantalla (sí en la ficha del bloque, que sí lo mapea).
    piece_kind: row.piece_kind ?? null,
    discipline_code: disc?.code ?? "",
    total_duration_estimate_s: row.total_duration_estimate_s,
  };
}

export default async function NewPiecePage({
  searchParams,
}: NewPiecePageProps) {
  await requireUser();

  const { kind } = await searchParams;
  const initialTab = tabFromKind(kind);

  const supabase = await createClient();

  // El catálogo de disciplinas + las piezas de calentamiento/vuelta a la calma
  // YA existentes se cargan en paralelo: el panel "después de crear" del
  // bloque principal (MainBlockPostCreate) las necesita listas desde el
  // primer render, no tras un viaje de red extra al terminar de escribir.
  const [catalog, warmupRes, cooldownRes] = await Promise.all([
    fetchLibraryCatalog(),
    supabase
      .from("workout_sessions")
      .select("id, name, piece_kind, total_duration_estimate_s, discipline_id, disciplines(code)")
      .in("piece_kind", ["warmup", "preparation", "activation"])
      .order("name"),
    supabase
      .from("workout_sessions")
      .select("id, name, piece_kind, total_duration_estimate_s, discipline_id, disciplines(code)")
      .eq("piece_kind", "cooldown")
      .order("name"),
  ]);

  const warmupOptions = (warmupRes.data ?? []).map(mapWarmupCooldownRow);
  const cooldownOptions = (cooldownRes.data ?? []).map(mapWarmupCooldownRow);

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-8">
      {/* Back button */}
      <div className="mb-6">
        <Button variant="ghost" size="sm" render={<Link href="/library" />}>
          <ChevronLeft aria-hidden="true" />
          Volver a la biblioteca
        </Button>
      </div>

      <h1 className="mb-2 text-2xl font-semibold tracking-tight text-foreground">
        Nuevo entrenamiento
      </h1>
      <p className="mb-8 text-sm text-muted-foreground">
        De una idea a un entreno completo: escribe el bloque, engancha su
        calentamiento y vuelta a la calma, y genera la escalera de niveles —
        todo en esta misma pantalla.
      </p>

      <NewPieceForm
        initialTab={initialTab}
        catalog={{
          disciplines: catalog.disciplines.map((d) => ({
            id: d.id,
            code: d.code,
            name: d.name,
          })),
        }}
        warmupOptions={warmupOptions}
        cooldownOptions={cooldownOptions}
      />
    </div>
  );
}
