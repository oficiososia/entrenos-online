import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { computeAgeYears, fetchAthleteById } from "@/lib/athletes/queries";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { ETIQUETA_MODALIDAD_FICHA, esModalidadFicha } from "@/lib/periodization/modalidad";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";
import { AthletePhotoUploader } from "@/components/athletes/athlete-photo-uploader";
import { BannerDeLesion } from "@/components/athletes/lesiones/banner-de-lesion";
import { AccesoASuApp } from "@/components/athletes/acceso-a-su-app";
import { accesoDeLaFicha, type ClienteFicha } from "@/lib/altas/acceso-del-atleta";
import { altaDisponible } from "@/lib/altas/cuestionario";
import { athleteAppUrl } from "@/lib/intervals/oauth";
import { PestanasDeLaFicha } from "@/components/athletes/pestanas-de-la-ficha";
import { GrupoChip } from "@/components/grupos/grupo-chip";
import { Skeleton } from "@/components/ui/skeleton";
import { TraerAlAbrir } from "@/components/intervals/traer-al-momento";

const UUID = /^[0-9a-f-]{36}$/i;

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
        <CabeceraDeLaFicha params={params} />
      </React.Suspense>
      {children}
    </div>
  );
}

function EsqueletoDeLaCabecera() {
  return (
    <>
      <div className="flex min-w-0 items-center gap-2.5 rounded-2xl px-4 py-3 shadow-cabecera [background:var(--cabecera-marca)]">
        <Skeleton className="size-10 shrink-0 rounded-full bg-white/20" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-5 w-44 bg-white/20" />
          <Skeleton className="h-3.5 w-64 bg-white/20" />
        </div>
      </div>
      <Skeleton className="h-12 w-[36rem] max-w-full rounded-lg" />
    </>
  );
}

/** La cabecera, el banner de lesión y las pestañas. */
async function CabeceraDeLaFicha({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [athlete, pertenencia] = await Promise.all([
    fetchAthleteById(id),
    createClient().then((supabase) => fetchPertenencia(supabase, id)),
  ]);
  if (!athlete) notFound();

  const fullName = `${athlete.first_name} ${athlete.last_name}`.trim();
  const age = computeAgeYears(athlete.birthdate);
  // La constante sale de `lib/`: importada de un módulo "use client" llegaría
  // a este Server Component como referencia de cliente, no como el objeto.
  const modalityLabel = esModalidadFicha(athlete.modality) ? ETIQUETA_MODALIDAD_FICHA[athlete.modality] : null;
  const grupo = pertenencia?.grupo ?? null;

  return (
    <>
      <BannerDeLesion athleteId={athlete.id} />
      {/* Emparejado con intervals.icu: lo que haya entrenado desde el cron se
          trae en segundo plano al abrir su ficha (y su plan, que es una pestaña). */}
      {athlete.intervals_icu_athlete_id?.trim() ? <TraerAlAbrir athleteIds={[athlete.id]} /> : null}
      {/* Mientras no haya entrado nunca en su app: el paso que le falta (su
          ficha, verificarla o su enlace de acceso). No bloquea la ficha. */}
      <React.Suspense fallback={null}>
        <AccesoDeLaFicha athleteId={athlete.id} />
      </React.Suspense>
      {/* La cabecera de marca (barrido de estilo, 21-dic-2026): el mismo
          degradado que la ficha de grupo, Biblioteca y Temporada. Encima,
          solo blanco (el punto más claro del degradado da 4,87:1). */}
      <section
        aria-labelledby="titulo-de-la-ficha"
        className="flex min-w-0 items-center gap-2.5 rounded-2xl px-4 py-3 text-white shadow-cabecera [background:var(--cabecera-marca)] sm:px-5"
      >
          <Button
            variant="ghost"
            size="icon-sm"
            render={<Link href="/athletes" />}
            aria-label="Volver a atletas"
            title="Volver a atletas"
            className={`-ml-1.5 shrink-0 text-white hover:bg-white/15 hover:text-white focus-visible:outline-white ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
          >
            <ArrowLeft aria-hidden="true" />
            <TouchLabel>Atletas</TouchLabel>
          </Button>
          {/* El nombre sale UNA vez (aquí) y el avatar también: con
              «Subir/Cambiar foto» al lado, no repetido en «Datos». */}
          <AthletePhotoUploader
            athleteId={athlete.id}
            firstName={athlete.first_name}
            lastName={athlete.last_name}
            initialPhotoUrl={athlete.photo_url}
            sobreOscuro
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h1
                id="titulo-de-la-ficha"
                className="truncate font-titulo text-[28px] leading-none font-bold tracking-[-0.3px] text-white"
              >
                {fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-white">
                {age != null ? <span className="tabular-nums">{age} años</span> : null}
                {athlete.email ? <span className="truncate">· {athlete.email}</span> : null}
                <span
                  className={
                    athlete.is_active
                      ? "inline-flex h-5 items-center rounded-full bg-white px-2 text-xs font-semibold text-primary"
                      : "inline-flex h-5 items-center rounded-full bg-[var(--cabecera-boton)] px-2 text-xs font-semibold text-white"
                  }
                >
                  {athlete.is_active ? "Activo" : "Inactivo"}
                </span>
                {modalityLabel ? <span>· {modalityLabel}</span> : null}
                {grupo ? (
                  <Link
                    href={`/athletes/grupos/${grupo.id}`}
                    title="Ficha del grupo"
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 hover:bg-[#f2fbfa]"
                  >
                    <GrupoChip nombre={grupo.nombre} color={grupo.color} />
                  </Link>
                ) : null}
              </div>
            </div>
          </AthletePhotoUploader>
      </section>
      {/* Las pestañas en su propia fila: con ocho, compartir fila con la
          cabecera la partía en cuatro líneas en el iPad. */}
      <PestanasDeLaFicha athleteId={athlete.id} />
    </>
  );
}

/** La tarjeta «Acceso a su app», si toca (`accesoDeLaFicha`). */
async function AccesoDeLaFicha({ athleteId }: { athleteId: string }) {
  // El cliente de supabase-js cumple `ClienteFicha`; sin el cast, TS se ahoga en sus genéricos.
  const paso = await accesoDeLaFicha((await createClient()) as unknown as ClienteFicha, athleteId, {
    altaDisponible: altaDisponible(),
  });
  return paso ? <AccesoASuApp athleteId={athleteId} paso={paso} baseDelEnlace={`${athleteAppUrl()}/alta/`} /> : null;
}
