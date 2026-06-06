import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { fetchLibraryCatalog } from "@/lib/library/queries";
import { Button } from "@/components/ui/button";
import { NewPieceForm } from "@/components/library/new-piece-form";

export const metadata = {
  title: "Nuevo entrenamiento — Biblioteca",
};

export default async function NewPiecePage() {
  await requireUser();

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
        Crea una pieza reutilizable: calentamiento, bloque principal, vuelta a
        la calma, o sesión completa.
      </p>

      <NewPieceForm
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
