/**
 * cabecera-de-la-ficha.tsx — LA CABECERA DE LA FICHA DEL ATLETA: banner de
 * lesión, acceso a su app, la cabecera de marca (volver, foto, nombre, edad,
 * correo, estado, modalidad, grupo) y sus pestañas. La pinta el layout de la
 * ficha (`app/(app)/athletes/[id]/layout.tsx`) para todas sus pestañas y la
 * Temporada propia (`app/(app)/temporada/atleta/[id]/page.tsx`), que vive
 * fuera de ese layout: así la cabecera no cambia de forma al entrar en
 * Temporada (pulido 21-dic-2026). De servidor.
 */
import * as React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { computeAgeYears, fetchAthleteById } from "@/lib/athletes/queries";
import { fetchPertenencia } from "@/lib/grupos/pertenencia";
import { ETIQUETA_MODALIDAD_FICHA, esModalidadFicha } from "@/lib/periodization/modalidad";
import type { PestanaDeLaFicha } from "@/lib/athletes/pestanas-de-la-ficha";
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
import { clasePastillaClara } from "@/components/layout/cabecera-de-marca";
import { Skeleton } from "@/components/ui/skeleton";
import { TraerAlAbrir } from "@/components/intervals/traer-al-momento";

const UUID = /^[0-9a-f-]{36}$/i;

/** Mientras llega la cabecera: su silueta. */
export function EsqueletoDeLaCabecera() {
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
export async function CabeceraDeLaFicha({
  athleteId: id,
  activa,
}: {
  athleteId: string;
  /** La pestaña marcada, cuando se pinta fuera del layout de la ficha. */
  activa?: PestanaDeLaFicha;
}) {
  await requireCoachPage();
  if (!UUID.test(id)) notFound();
  const [athlete, pertenencia] = await Promise.all([
    fetchAthleteById(id),
    createClient().then((supabase) => fetchPertenencia(supabase, id)),
  ]);
  if (!athlete) notFound();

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
      <CabeceraDeMarcaDeLaFicha
        athlete={athlete}
        age={age}
        modalityLabel={modalityLabel}
        grupo={grupo ? { id: grupo.id, nombre: grupo.nombre, color: grupo.color } : null}
      />
      {/* Las pestañas en su propia fila: con ocho, compartir fila con la
          cabecera la partía en cuatro líneas en el iPad. */}
      <PestanasDeLaFicha athleteId={athlete.id} activa={activa} />
    </>
  );
}

/**
 * La cabecera de marca de la ficha, sin leer nada: la pinta
 * `CabeceraDeLaFicha` con lo leído (y las páginas de prueba, con datos de mentira).
 */
export function CabeceraDeMarcaDeLaFicha({
  athlete,
  age,
  modalityLabel,
  grupo,
}: {
  athlete: {
    id: string;
    first_name: string;
    last_name: string;
    photo_url: string | null;
    email: string | null;
    is_active: boolean;
  };
  age: number | null;
  modalityLabel: string | null;
  grupo: { id: string; nombre: string; color: string } | null;
}) {
  const fullName = `${athlete.first_name} ${athlete.last_name}`.trim();
  // La cabecera de marca (barrido de estilo, 21-dic-2026): el mismo degradado
  // que la ficha de grupo, Biblioteca y Temporada. Encima, solo blanco (el
  // punto más claro del degradado da 4,87:1) o las pastillas claras.
  return (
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
                    ? clasePastillaClara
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
                  className={`${clasePastillaClara} transition-colors hover:bg-[#f2fbfa] pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
                >
                  {/* Tinta Abismo FIJA: la de `GrupoChip` es `text-foreground`, blanca en oscuro. */}
                  <GrupoChip nombre={grupo.nombre} color={grupo.color} className="text-[#0f2e2c]" />
                </Link>
              ) : null}
            </div>
          </div>
        </AthletePhotoUploader>
    </section>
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
