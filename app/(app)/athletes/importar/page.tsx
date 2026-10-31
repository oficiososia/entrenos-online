import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerImportacionesAnteriores } from "@/lib/importacion-tp/anteriores";
import { leerRosterYGrupos } from "@/lib/importacion-tp/importaciones";
import { estadoDeLaTablaDeSesiones } from "@/lib/importacion-tp/sesiones-core";
import { leerCobertura } from "@/lib/importacion-tp/cobertura-queries";
import { Cobertura } from "@/components/athletes/importar-tp/cobertura";
import { ImportarTp } from "@/components/athletes/importar-tp/importar-tp";
import { Button } from "@/components/ui/button";

/**
 * Las server actions de esta pantalla cuelgan de esta ruta: el cálculo de los
 * umbrales al terminar (`calcularUmbralesDelImportadoAction`) lee el histórico
 * entero de un atleta (~1.400 actividades con streams) y no cabe en el límite
 * por defecto.
 */
export const maxDuration = 300;

/**
 * IMPORTAR DE TRAININGPEAKS — alta de atletas en bloque y, con los ZIP de
 * «Export Data», la pasada en seco de lo que traerían y su importación: las
 * sesiones hechas se guardan como actividades (tercera fuente), se funden con
 * las de intervals.icu y se calcula su TSS; los días planificados van
 * al corpus con sus temporadas. Sin párrafos que expliquen la pantalla.
 *
 * Tres pasos en UNA página (no un asistente de diálogos: en el iPad un diálogo
 * largo pierde el sitio). Diseño: `docs/specs/importador-tp-atletas/propuesta.md`
 * §2.2. Se llega desde «Importar de TrainingPeaks» en `/athletes` y desde
 * «Importar atletas a este grupo» en `/athletes/grupos/[id]`
 * (`?grupo=<id>`, que da ese grupo a las líneas que no traen uno).
 *
 * Arriba, «Qué falta por importar» (`cobertura.tsx`): por atleta, su última
 * sesión de TP, las semanas con plan y nada hecho y las fechas que hay que
 * pedir en TP para completarlo (la lectura periódica de lo hecho).
 *
 * Aquí solo se LEE: el roster, los grupos, las importaciones anteriores y si se
 * pueden leer las tablas de sesiones y del corpus. Si una lectura falla se dice
 * (nunca se pinta como «no hay datos»); si no se pueden leer esas tablas, el
 * botón de importar queda apagado cuando hay filas que guardar.
 */
export default async function ImportarPage({
  searchParams,
}: {
  searchParams: Promise<{ grupo?: string | string[] }>;
}) {
  const user = await requireCoachPage();
  const raw = await searchParams;
  const grupoParam = (Array.isArray(raw.grupo) ? raw.grupo[0] : raw.grupo) ?? null;

  const supabase = await createClient();
  const [contexto, anteriores, tablaDeSesiones] = await Promise.all([
    leerRosterYGrupos(supabase, user.id),
    leerImportacionesAnteriores(supabase, user.id),
    estadoDeLaTablaDeSesiones(supabase, user.id),
  ]);

  // Qué tiene importado cada atleta y qué le falta: sobre el MISMO roster que usa la pantalla.
  const cobertura = contexto.ok ? await leerCobertura(supabase, user.id, contexto.roster) : null;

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
        <h1 className="text-2xl font-bold tracking-[-0.02em] text-foreground">Importar de TrainingPeaks</h1>
      </header>

      {cobertura ? <Cobertura cobertura={cobertura} /> : null}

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
          tablaDeSesiones={tablaDeSesiones}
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
