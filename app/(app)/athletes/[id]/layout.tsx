import * as React from "react";

import { CabeceraDeLaFicha, EsqueletoDeLaCabecera } from "@/components/athletes/cabecera-de-la-ficha";

/**
 * LA FICHA DEL ATLETA, su marco: la cabecera (volver, foto, nombre, edad,
 * correo, estado, modalidad, grupo), sus pestañas debajo y el
 * banner de lesión, para TODAS sus pestañas. Debajo va cada una: Resumen,
 * Zonas y Carreras son `?tab=` de `page.tsx`; Temporada (`temporada/`), PMC
 * (`pmc/`), Carga (`carga/`), Actividades (`actividades/`) y Segmentos (`segmentos/`) son rutas
 * anidadas que leen solo lo suyo (`lib/athletes/pestanas-de-la-ficha.ts`).
 * Así la temporada se ve dentro de la ficha sin salir de ella (24-oct-2026).
 *
 * El marco no espera a nada: la cabecera llega en su propio `Suspense` y cada
 * pestaña en el suyo (`loading.tsx`). `fetchAthleteById` está memoizada por
 * petición: la página de la ficha la vuelve a pedir sin otra lectura.
 */
export default function FichaDelAtletaLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-4 py-3 sm:px-6">
      <React.Suspense fallback={<EsqueletoDeLaCabecera />}>
        <CabeceraConId params={params} />
      </React.Suspense>
      {children}
    </div>
  );
}

/** La cabecera (`components/athletes/cabecera-de-la-ficha.tsx`) con el id de la ruta. */
async function CabeceraConId({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CabeceraDeLaFicha athleteId={id} />;
}
