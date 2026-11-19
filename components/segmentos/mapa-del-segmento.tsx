"use client";

/**
 * EL MAPA DE UN SEGMENTO (su ficha, `/athletes/segmentos/[id]`): su línea en
 * el color del deporte, el punto claro donde empieza y el oscuro donde acaba,
 * sobre el mapa de la app (`MapaBase`, con su botón «3D»).
 *
 * Va dentro de una página que se desplaza: el dedo mueve la página; el mapa,
 * dos dedos (o Ctrl + rueda).
 */
import { useMemo } from "react";

import { cajaDe, coleccionDelMapa, lineaDelMapa, puntoDelMapa, type PuntoDelMapa } from "@/lib/mapa/geometria";
import type { DeporteDeSegmento } from "@/lib/segmentos/segmento";
import { Boton3d } from "@/components/actividades/mapa-del-recorrido";
import { MapaBase, type CapaDelMapa } from "@/components/mapa/mapa-base";
import { cn } from "@/lib/utils";

/** El aire del encuadre: más arriba, para que el principio del segmento no quede debajo del botón «3D». */
const MARGEN_DEL_MAPA = { top: 64, right: 36, bottom: 36, left: 36 };
const COLOR_DEL_DEPORTE: Record<DeporteDeSegmento, string> = { bici: "var(--color-discipline-ciclismo)", carrera: "var(--color-discipline-carrera)" };

export function MapaDelSegmento({ puntos, deporte, nombre, className }: { puntos: readonly PuntoDelMapa[]; deporte: DeporteDeSegmento; nombre: string; className?: string }) {
  const encuadre = useMemo(() => cajaDe(puntos), [puntos]);
  const capas = useMemo<CapaDelMapa[]>(() => {
    if (puntos.length < 2) return [];
    const color = COLOR_DEL_DEPORTE[deporte];
    return [
      { tipo: "linea", id: "segmento", datos: lineaDelMapa(puntos), color, ancho: 4, funda: "var(--color-background)" },
      { tipo: "puntos", id: "fin", datos: coleccionDelMapa([puntoDelMapa(puntos[puntos.length - 1])]), color: "var(--color-foreground)", borde: "var(--color-background)", radio: 5 },
      { tipo: "puntos", id: "inicio", datos: coleccionDelMapa([puntoDelMapa(puntos[0])]), color: "var(--color-background)", borde: color, radio: 6 },
    ];
  }, [puntos, deporte]);
  if (!encuadre || capas.length === 0) return null;
  return (
    <div className={cn("relative isolate overflow-hidden rounded-md border border-border bg-muted", className)} data-testid="mapa-del-segmento">
      <MapaBase encuadre={encuadre} capas={capas} margen={MARGEN_DEL_MAPA} con3d etiqueta={`Mapa de ${nombre}`} className="absolute inset-0" controles={Boton3d} />
    </div>
  );
}
