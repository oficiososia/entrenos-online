"use client";

/**
 * EL MAPA DEL RECORRIDO de una actividad: su traza (la polilínea simplificada
 * de `lib/actividades/traza.ts`) sobre las teselas de OpenStreetMap, con su
 * atribución (la licencia ODbL la exige visible). Leaflet no se puede pintar
 * en el servidor: cada primitiva se carga con `ssr: false`.
 *
 * Lo pinta `detalle-del-recorrido.tsx` solo si hay traza: una actividad sin GPS
 * (rodillo, piscina) no deja hueco.
 */
import "leaflet/dist/leaflet.css";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";

import { decodificarPolilinea } from "@/lib/actividades/traza";

const MapContainer = dynamic(() => import("react-leaflet").then((m) => m.MapContainer), { ssr: false });
const TileLayer = dynamic(() => import("react-leaflet").then((m) => m.TileLayer), { ssr: false });
const Polyline = dynamic(() => import("react-leaflet").then((m) => m.Polyline), { ssr: false });
const CircleMarker = dynamic(() => import("react-leaflet").then((m) => m.CircleMarker), { ssr: false });

export function MapaDelRecorrido({ traza, className }: { traza: string; className?: string }) {
  const puntos = useMemo<LatLngTuple[]>(() => decodificarPolilinea(traza).map(([la, ln]) => [la, ln] as LatLngTuple), [traza]);
  if (puntos.length < 2) return null;
  const salida = puntos[0];
  const llegada = puntos[puntos.length - 1];
  return (
    <div className={className} data-testid="mapa-del-recorrido">
      <MapContainer
        bounds={puntos as LatLngBoundsExpression}
        boundsOptions={{ padding: [16, 16] }}
        scrollWheelZoom={false}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          maxZoom={19}
        />
        <Polyline positions={puntos} pathOptions={{ color: "#e4572e", weight: 4, opacity: 0.9 }} />
        <CircleMarker center={salida} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 }} />
        <CircleMarker center={llegada} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: "#111827", fillOpacity: 1 }} />
      </MapContainer>
    </div>
  );
}
