import { notFound } from "next/navigation";

import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { EditorDeBiblioteca } from "@/components/competiciones/bibliotecas/editor-de-biblioteca";
import { TEXTO_DEL_FALLO } from "@/components/competiciones/bibliotecas/textos";
import { requireCoachPage } from "@/lib/auth";
import { leerBiblioteca, leerFirmaActiva, type ClienteDeBibliotecas } from "@/lib/preparacion-carrera/bibliotecas/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/hidratos/[id]` — EL EDITOR de una biblioteca de ideas de hidratos
 * (PLAN-INTEGRACION-PABLO §4 A5; `EditorDeBiblioteca`). La RLS solo deja leer las suyas: la de
 * otro es un 404. Sin la migración 54: «sin activar».
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BibliotecaDeHidratosPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const cliente = (await createClient()) as unknown as ClienteDeBibliotecas;
  const [r, firma] = await Promise.all([leerBiblioteca(cliente, id), leerFirmaActiva(cliente)]);
  if (r.ok && !r.datos) notFound();
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="hidratos" />
      {!r.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {r.sinActivar ? TEXTO_DEL_FALLO.sin_activar : "No se pudo leer la biblioteca."}
        </p>
      ) : (
        <EditorDeBiblioteca inicial={r.datos!} firmaActiva={firma.ok && firma.datos} />
      )}
    </div>
  );
}
