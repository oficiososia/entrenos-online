"use client";

/**
 * EL MAPA DEL RECORRIDO de una actividad: su traza (la polilínea simplificada
 * de `lib/actividades/traza.ts`) sobre las teselas de OpenStreetMap, con su
 * atribución (la licencia ODbL la exige visible). Leaflet no se puede pintar
 * en el servidor: cada primitiva se carga con `ssr: false`.
 *
 * Lo pinta el detalle de una actividad del atleta
 * (`app/(app)/athletes/[id]/actividades/[actividadId]/page.tsx`) ARRIBA, tras
 * la cabecera y antes de las cifras —como intervals.icu—, y solo si hay traza:
 * una actividad sin GPS (rodillo, piscina) no deja hueco. Su gemelo en la app
 * del atleta es `entrenos-atleta/components/actividades/mapa-del-recorrido.tsx`.
 *
 * DOS MODOS, según el puntero, decididos al montar:
 *  · Táctil (`pointer: coarse`, el iPad): el mapa es una VISTA, sin arrastre ni
 *    pellizco, para que el dedo que pasa por encima siga desplazando la página
 *    (Leaflet solo pone `touch-action: none` si el arrastre o el zoom táctil
 *    están activos). «Ampliar» abre el mismo mapa a pantalla completa con todo
 *    el gesto.
 *  · Ratón: arrastre y botones de zoom en el sitio; la rueda NO hace zoom (la
 *    rueda es para bajar por la página).
 *
 * El color de la traza es el de la disciplina (`--color-discipline-*`): una
 * clase en la ruta SVG (`[stroke:var(--color-ruta)]`) pisa el atributo `stroke`
 * que escribe Leaflet, así que no hay colores a fuego ni variables leídas en JS.
 */
import "leaflet/dist/leaflet.css";

import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Maximize2 } from "lucide-react";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";

import { decodificarPolilinea } from "@/lib/actividades/traza";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MapContainer = dynamic(() => import("react-leaflet").then((m) => m.MapContainer), { ssr: false });
const TileLayer = dynamic(() => import("react-leaflet").then((m) => m.TileLayer), { ssr: false });
const Polyline = dynamic(() => import("react-leaflet").then((m) => m.Polyline), { ssr: false });
const CircleMarker = dynamic(() => import("react-leaflet").then((m) => m.CircleMarker), { ssr: false });

const COLOR_DE_DISCIPLINA: Record<string, string> = {
  natacion: "var(--color-discipline-natacion)",
  ciclismo: "var(--color-discipline-ciclismo)",
  carrera: "var(--color-discipline-carrera)",
};

// Clases que van en las rutas SVG de Leaflet: una propiedad de CSS gana al
// atributo de presentación que pone él.
const RUTA = "[stroke:var(--color-ruta)]";
const SALIDA = "[stroke:var(--color-ruta)] [fill:var(--color-background)]";
const LLEGADA = "[stroke:var(--color-background)] [fill:var(--color-foreground)]";

// La caja: `isolate` encierra los z-index de Leaflet (sus capas van de 400 a
// 1000) para que no se pinten encima de la cabecera pegada o de un menú.
const LIENZO =
  "relative isolate overflow-hidden rounded-md border border-border bg-muted [&_.leaflet-container]:bg-muted [&_.leaflet-container]:font-[inherit]";

const CONSULTA_TACTIL = "(pointer: coarse)";

function suscribirPuntero(avisar: () => void) {
  const mq = window.matchMedia(CONSULTA_TACTIL);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
}

/** ¿Puntero táctil? En el servidor se supone que sí: el modo quieto es el seguro. */
function useEsTactil(): boolean {
  return useSyncExternalStore(
    suscribirPuntero,
    () => window.matchMedia(CONSULTA_TACTIL).matches,
    () => true,
  );
}

function Mapa({ puntos, interactivo }: { puntos: LatLngTuple[]; interactivo: boolean }) {
  return (
    <MapContainer
      bounds={puntos as LatLngBoundsExpression}
      boundsOptions={{ padding: [20, 20] }}
      scrollWheelZoom={false}
      dragging={interactivo}
      touchZoom={interactivo}
      doubleClickZoom={interactivo}
      boxZoom={interactivo}
      keyboard={interactivo}
      zoomControl={interactivo}
      style={{ height: "100%", width: "100%" }}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={19}
      />
      <Polyline positions={puntos} pathOptions={{ className: RUTA, weight: 3, opacity: 1 }} />
      <CircleMarker center={puntos[0]} radius={4} pathOptions={{ className: SALIDA, weight: 2, fillOpacity: 1 }} />
      <CircleMarker
        center={puntos[puntos.length - 1]}
        radius={4}
        pathOptions={{ className: LLEGADA, weight: 2, fillOpacity: 1 }}
      />
    </MapContainer>
  );
}

export function MapaDelRecorrido({
  traza,
  disciplina,
  className,
}: {
  traza: string;
  /** `natacion`, `ciclismo`, `carrera` o `null` (la traza va en el color de marca). */
  disciplina: string | null;
  className?: string;
}) {
  const puntos = useMemo<LatLngTuple[]>(() => decodificarPolilinea(traza).map(([la, ln]) => [la, ln] as LatLngTuple), [traza]);
  const tactil = useEsTactil();
  const [ampliado, setAmpliado] = useState(false);
  if (puntos.length < 2) return null;
  const color = { "--color-ruta": (disciplina && COLOR_DE_DISCIPLINA[disciplina]) || "var(--color-brand)" } as CSSProperties;
  return (
    <div className={className} style={color} data-testid="mapa-del-recorrido">
      {/* Alto pensado para el iPad: cabe el mapa y asoman las cifras debajo. */}
      <div className={cn(LIENZO, "h-64 sm:h-80 lg:h-[26rem]")} role="region" aria-label="Mapa del recorrido">
        {/* La `key` remonta el mapa si el modo cambia al hidratar: las opciones
            de `MapContainer` solo se leen al crearlo. */}
        <Mapa key={tactil ? "quieto" : "vivo"} puntos={puntos} interactivo={!tactil} />
        {tactil && (
          <button
            type="button"
            onClick={() => setAmpliado(true)}
            className="absolute top-2 right-2 z-[1000] inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground shadow-sm"
          >
            <Maximize2 className="size-3.5" aria-hidden />
            Ampliar
          </button>
        )}
      </div>
      {/* Pantalla completa (casi): el mapa con todo el gesto. El portal saca
          el diálogo de este envoltorio, así que el color va otra vez en el lienzo. */}
      <Dialog open={ampliado} onOpenChange={setAmpliado}>
        <DialogContent className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-3 p-3 sm:max-w-none">
          <DialogTitle className="pr-10 text-sm">Recorrido</DialogTitle>
          <div style={color} className={cn(LIENZO, "min-h-0 flex-1")}>
            {ampliado && <Mapa puntos={puntos} interactivo />}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
