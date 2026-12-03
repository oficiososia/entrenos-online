import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { ListaDeBibliotecas, NuevaBiblioteca } from "@/components/competiciones/bibliotecas/lista-de-bibliotecas";
import { TEXTO_DEL_FALLO } from "@/components/competiciones/bibliotecas/textos";
import { requireCoachPage } from "@/lib/auth";
import { leerBibliotecas, leerFirmaActiva, type ClienteDeBibliotecas } from "@/lib/preparacion-carrera/bibliotecas/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/hidratos` — LAS BIBLIOTECAS DE IDEAS DE HIDRATOS del entrenador
 * (PLAN-INTEGRACION-PABLO §4 A5): la tabla densa (`ListaDeBibliotecas`) y «Nueva». La firma,
 * solo con `nutricion_firma_dn_activa` a 1. Sin la migración 54: «sin activar», nunca
 * «no hay nada».
 */
export default async function HidratosPage() {
  await requireCoachPage();
  const cliente = (await createClient()) as unknown as ClienteDeBibliotecas;
  const [lista, firma] = await Promise.all([leerBibliotecas(cliente), leerFirmaActiva(cliente)]);
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="hidratos" acciones={lista.ok ? <NuevaBiblioteca bibliotecas={lista.datos} /> : null} />
      {!lista.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {lista.sinActivar ? TEXTO_DEL_FALLO.sin_activar : "No se pudieron leer las ideas de hidratos."}
        </p>
      ) : (
        <ListaDeBibliotecas bibliotecas={lista.datos} firmaActiva={firma.ok && firma.datos} />
      )}
    </div>
  );
}
