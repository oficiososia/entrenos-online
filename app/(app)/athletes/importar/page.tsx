import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerImportacionesAnteriores } from "@/lib/importacion-tp/anteriores";
import { leerRosterYGrupos, MIGRACION_IMPORTACIONES } from "@/lib/importacion-tp/importaciones";
import { ImportarTp } from "@/components/athletes/importar-tp/importar-tp";
import { Button } from "@/components/ui/button";

/**
 * IMPORTAR DE TRAININGPEAKS — alta de atletas en bloque y, con los ZIP de
 * «Export Data», la pasada en seco de lo que traerían.
 *
 * Tres pasos en UNA página (no un asistente de diálogos: en el iPad un diálogo
 * largo pierde el sitio). Diseño: `docs/specs/importador-tp-atletas/propuesta.md`
 * §2.2. Se llega desde «Importar de TrainingPeaks» en `/athletes` y desde
 * «Importar atletas a este grupo» en `/athletes/grupos/[id]`
 * (`?grupo=<id>`, que da ese grupo a las líneas que no traen uno).
 *
 * Aquí solo se LEE: el roster, los grupos y las importaciones anteriores. Si
 * una lectura falla se dice (nunca se pinta como «no hay datos»); si falta la
 * migración de `tp_importaciones`, se dice con su nombre y el botón de crear
 * queda apagado.
 */
export default async function ImportarPage({
  searchParams,
}: {
  searchParams: Promise<{ grupo?: string | string[] }>;
}) {
  const user = await requireUser();
  const raw = await searchParams;
  const grupoParam = (Array.isArray(raw.grupo) ? raw.grupo[0] : raw.grupo) ?? null;

  const supabase = await createClient();
  const [contexto, anteriores] = await Promise.all([
    leerRosterYGrupos(supabase, user.id),
    leerImportacionesAnteriores(supabase, user.id),
  ]);

  const grupoDelEnlace = grupoParam ? (contexto.ok ? contexto.grupos.find((g) => g.id === grupoParam) : undefined) : undefined;
  const volverAlGrupo = grupoDelEnlace
    ? { href: `/athletes/grupos/${grupoDelEnlace.id}`, texto: grupoDelEnlace.nombre }
    : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-4 sm:px-6">
      <Button
        variant="ghost"
        size="sm"
        render={<Link href={volverAlGrupo?.href ?? "/athletes"} />}
        className="-ml-2 min-h-11 self-start"
      >
        <ArrowLeft aria-hidden="true" />
        {volverAlGrupo ? volverAlGrupo.texto : "Atletas"}
      </Button>

      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Importar de TrainingPeaks</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Pega a tus atletas para crearlos de golpe y, con los ZIP de «Export Data» de TrainingPeaks, mira qué traería
          cada uno. Hoy se crean los atletas y sus grupos; las sesiones de los ficheros se guardarán cuando esté la
          fase de carga.
        </p>
      </header>

      {contexto.ok ? (
        <ImportarTp
          roster={contexto.roster}
          grupos={contexto.grupos}
          grupoInicialId={grupoDelEnlace?.id ?? null}
          avisoDelEnlace={
            grupoParam && !grupoDelEnlace
              ? "El grupo del enlace no existe o no es tuyo: elige a mano el grupo de las líneas que no lo traen."
              : null
          }
          anteriores={anteriores}
          nombreDeLaMigracion={MIGRACION_IMPORTACIONES}
        />
      ) : (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">No he podido leer tus atletas</p>
          <p className="mt-1 text-muted-foreground">
            {contexto.error} Sin tu lista no puedo saber quién existe ya, así que no te dejo importar: recarga la
            página para reintentar.
          </p>
        </div>
      )}
    </div>
  );
}
