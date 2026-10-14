import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { fetchLibraryCatalog } from "@/lib/library/queries";
import { Button } from "@/components/ui/button";
import {
  NewPieceForm,
  type PieceTab,
} from "@/components/library/new-piece-form";

export const metadata = {
  title: "Nuevo entrenamiento — Biblioteca",
};

/**
 * El desplegable "+Nuevo" pasa `?kind=` para abrir directamente la pestaña
 * correcta (Calentamiento / Cooldown / Importar de TrainingPeaks). «Entreno»
 * abre el panel «Escribir un entreno» sin pasar por aquí y "Sesión completa"
 * va a `/sessions/new`. Cualquier valor desconocido cae en la pestaña por
 * defecto del formulario.
 */
function tabFromKind(kind: string | undefined): PieceTab | undefined {
  if (kind === "warmup" || kind === "cooldown" || kind === "import_tp") {
    return kind;
  }
  return undefined;
}

interface NewPiecePageProps {
  searchParams: Promise<{ kind?: string }>;
}

export default async function NewPiecePage({
  searchParams,
}: NewPiecePageProps) {
  await requireUser();

  const { kind } = await searchParams;
  const initialTab = tabFromKind(kind);

  const catalog = await fetchLibraryCatalog();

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
        Mete varios entrenos de golpe desde TrainingPeaks, o crea un
        calentamiento o una vuelta a la calma reutilizables. Un entreno suelto
        se escribe con «+ Nuevo › Entreno» o tocando una celda de la rejilla.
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
      />
    </div>
  );
}
