"use client";

/**
 * pestanas-de-la-ficha.tsx — LA BARRA DE PESTAÑAS de la ficha del atleta,
 * bajo su cabecera. Son ENLACES (44 px, el dedo del iPad): la
 * pestaña va en la URL, así que recarga, «atrás» y un enlace compartido
 * caen en la misma. Qué hay y adónde lleva cada una:
 * `lib/athletes/pestanas-de-la-ficha.ts`. La pinta el layout de la ficha
 * (`app/(app)/athletes/[id]/layout.tsx`), que no se vuelve a pintar al
 * navegar: por eso la marcada sale aquí, del segmento y de `?tab=`.
 *
 * «Temporada» vive FUERA de ese layout (`/temporada/atleta/[id]`, pantalla
 * propia): allí la pinta `PantallaDeTemporada` con `activa="temporada"`,
 * porque fuera de la ficha el segmento no dice nada (21-dic-2026: la barra
 * desaparecía al entrar en Temporada y el entrenador perdía la navegación).
 */

import * as React from "react";
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation";

import { ConmutadorDeEnlaces } from "@/components/ui/conmutador-de-enlaces";
import { DesplazamientoHorizontal } from "@/components/ui/desplazamiento-horizontal";
import {
  PESTANAS_DE_LA_FICHA,
  hrefDePestana,
  pestanaActiva,
  type PestanaDeLaFicha,
} from "@/lib/athletes/pestanas-de-la-ficha";

/** Las pestañas que señala algún paso a paso de ayuda (`lib/ayuda/`). */
const AYUDA: Partial<Record<string, string>> = {
  carreras: "pestana-carreras",
  temporada: "pestana-temporada",
  actividades: "pestana-actividades",
};

export function PestanasDeLaFicha({
  athleteId,
  activa: activaFija,
  className,
}: {
  athleteId: string;
  /** La marcada, cuando la barra se pinta fuera del layout de la ficha. */
  activa?: PestanaDeLaFicha;
  className?: string;
}) {
  const segmento = useSelectedLayoutSegment();
  const tab = useSearchParams().get("tab");
  const activa = activaFija ?? pestanaActiva(segmento, tab);
  // En el móvil no caben las ocho: el carril desvanece el borde y pone
  // flechas (QA ENT-20: «PMC · Carga · Actividades» quedaban fuera sin pista).
  return (
    <DesplazamientoHorizontal className={className ?? "max-w-full self-start"} flechas etiquetaFlechas="pestañas">
      <ConmutadorDeEnlaces
        etiqueta="Pestañas de la ficha"
        opciones={PESTANAS_DE_LA_FICHA.map((p) => ({
          clave: p.clave,
          etiqueta: p.etiqueta,
          href: hrefDePestana(athleteId, p.clave),
          actual: activa === p.clave,
          ayuda: AYUDA[p.clave],
        }))}
      />
    </DesplazamientoHorizontal>
  );
}
