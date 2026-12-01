"use client";

/**
 * EL MAPITA DE «MI HOTEL» PARA CONFIRMAR Y AJUSTAR (nota del dueño, 1-dic): el punto
 * elegido sobre la base PROPIA de la carrera (`MapaDeLaCarrera`, el SVG en línea de la
 * guía y el A4, con la salida, la meta y la consigna), y encima una capa con el mismo
 * `viewBox` para moverlo:
 *   · un toque en el mapa lo pone ahí; se arrastra desde el punto (con el dedo, solo
 *     el punto bloquea el desplazamiento de la página: el resto del mapa deja bajar);
 *   · con el teclado, las flechas lo mueven un paso de la rejilla que se guarda
 *     (0,001°, ~110 m), con Mayúsculas cinco;
 *   · el punto SIEMPRE se pinta ya redondeado (el que se guarda), salvo mientras se
 *     arrastra; debajo, «a X m de la salida», que el lector de pantalla anuncia.
 * Sin teselas ni peticiones a terceros: todo lo pinta la página.
 *
 * ORIGINAL; `entrenos-atleta/components/preparacion-carrera/mapa-del-hotel.tsx` es su
 * ESPEJO idéntico. Lo usan el formulario público de Nexo (`hotel-del-formulario-publico.tsx`)
 * y el editor del entrenador (`components/competiciones/editor-del-hotel.tsx`). Lo puro,
 * en `lib/preparacion-carrera/hotel/mapa-del-hotel.ts`.
 */
import * as React from "react";

import { MapaDeLaCarrera } from "@/components/preparacion-carrera/mapa-de-la-carrera";
import { distanciaDesde, textoDeLaDistancia, type PuntoDeReferencia } from "@/lib/preparacion-carrera/hotel/candidatos";
import { esUnToque, flechaHaciaElPunto, lienzoDelPunto, moverConTecla, planoParaElPunto, puntoDelLienzo } from "@/lib/preparacion-carrera/hotel/mapa-del-hotel";
import type { HotelDeLaRespuesta } from "@/lib/preparacion-carrera/hotel/respuesta";
import { tituloDelPlano, type PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";

const TINTA = "#121a26";
/** El color del alojamiento: ni el de la salida (tinta), ni el de la meta (latón), ni el de un sitio. */
export const COLOR_DEL_HOTEL = "#c2410c";
/** Alto del punto en la pantalla (px), sea cual sea el ancho del mapa. */
const ALTO_DEL_PUNTO_PX = 34;
/** Desde tan cerca del punto (px) un dedo lo arrastra en vez de ponerlo en otro sitio. */
const AGARRE_PX = 30;

const boton: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: "0 12px",
  borderRadius: 999,
  border: `1px solid ${TINTA}33`,
  background: "#fff",
  color: TINTA,
  font: "inherit",
  fontSize: 14,
  fontWeight: 700,
  boxShadow: "0 2px 8px -4px rgb(18 26 38 / .5)",
  cursor: "pointer",
};

export function MapaDelHotel({
  planos,
  punto,
  onCambiar,
  referencia,
  ayuda = "Si no está justo, toca el mapa o arrastra el punto. Con el teclado, las flechas.",
}: {
  /** Del más cerca al más lejos (`planosParaElHotel`). */
  planos: readonly PlanoParaPintar[];
  punto: HotelDeLaRespuesta;
  /** Con el punto YA redondeado (el que se guarda). */
  onCambiar: (p: HotelDeLaRespuesta) => void;
  /** Desde dónde se mide «a X m de…» (`desdeDondeSeMide`). */
  referencia: PuntoDeReferencia | null;
  ayuda?: string;
}) {
  const [indice, setIndice] = React.useState(() => planoParaElPunto(planos, punto));
  const [arrastre, setArrastre] = React.useState<{ x: number; y: number } | null>(null);
  const [enfocado, setEnfocado] = React.useState(false);
  const [unidadesPorPx, setUnidadesPorPx] = React.useState(3);
  const capa = React.useRef<SVGSVGElement>(null);
  const gesto = React.useRef<{ id: number; x: number; y: number; agarrado: boolean } | null>(null);
  const idAyuda = React.useId();

  const plano = planos[Math.max(0, Math.min(planos.length - 1, indice))];
  const b = plano?.base;

  // La escala de la pantalla: el punto mide lo mismo en el móvil que en el iPad.
  React.useEffect(() => {
    const el = capa.current;
    if (!el || !b) return;
    const medir = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setUnidadesPorPx(b.ancho / w);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [b]);

  if (!plano || !b) return null;

  const aLienzo = (clientX: number, clientY: number) => {
    const r = capa.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * b.ancho, y: ((clientY - r.top) / r.height) * b.alto };
  };
  const enElMapa = lienzoDelPunto(b, punto);
  const flecha = flechaHaciaElPunto(b, punto, 24 * unidadesPorPx);
  const pin = arrastre ?? (enElMapa.dentro ? enElMapa : null);
  const u = unidadesPorPx;
  const alto = ALTO_DEL_PUNTO_PX * u;
  const metros = distanciaDesde(referencia, punto);
  const distancia = metros === null ? null : textoDeLaDistancia(metros, referencia?.de);
  const masCerca = indice > 0 ? indice - 1 : null;
  const masLejos = indice < planos.length - 1 ? indice + 1 : null;

  const soltar = (x: number, y: number) => {
    const p = puntoDelLienzo(b, x, y);
    if (p) onCambiar(p);
  };

  return (
    <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
      <div style={{ position: "relative", minWidth: 0 }}>
        <MapaDeLaCarrera plano={plano} titulo={`${tituloDelPlano(plano)}, con tu alojamiento`} leyendaDePuestos={false} />
        <svg
          ref={capa}
          viewBox={`0 0 ${b.ancho} ${b.alto}`}
          tabIndex={0}
          role="application"
          aria-roledescription="mapa"
          aria-label="Dónde duermes, en el mapa de la carrera. Muévelo con las flechas; con Mayúsculas, más deprisa."
          aria-describedby={idAyuda}
          onFocus={() => setEnfocado(true)}
          onBlur={() => setEnfocado(false)}
          onKeyDown={(e) => {
            const p = moverConTecla(punto, e.key, e.shiftKey);
            if (!p) return;
            e.preventDefault();
            onCambiar(p);
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const q = aLienzo(e.clientX, e.clientY);
            const agarrado = !!pin && Math.hypot(q.x - pin.x, q.y - (pin.y - alto * 0.55)) / u < AGARRE_PX;
            gesto.current = { id: e.pointerId, x: e.clientX, y: e.clientY, agarrado };
            if (agarrado) {
              e.currentTarget.setPointerCapture(e.pointerId);
              setArrastre(q);
              e.preventDefault();
            }
          }}
          onPointerMove={(e) => {
            const g = gesto.current;
            if (!g || g.id !== e.pointerId || !g.agarrado) return;
            const q = aLienzo(e.clientX, e.clientY);
            setArrastre({ x: Math.max(0, Math.min(b.ancho, q.x)), y: Math.max(0, Math.min(b.alto, q.y)) });
          }}
          onPointerUp={(e) => {
            const g = gesto.current;
            gesto.current = null;
            if (!g || g.id !== e.pointerId) return;
            const q = aLienzo(e.clientX, e.clientY);
            if (g.agarrado || esUnToque(e.clientX - g.x, e.clientY - g.y)) soltar(q.x, q.y);
            setArrastre(null);
          }}
          onPointerCancel={() => {
            gesto.current = null;
            setArrastre(null);
          }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            aspectRatio: `${b.ancho} / ${b.alto}`,
            height: "auto",
            touchAction: "pan-y pinch-zoom",
            cursor: arrastre ? "grabbing" : "crosshair",
            outline: "none",
            borderRadius: 6,
          }}
        >
          {enfocado ? <rect x={2} y={2} width={b.ancho - 4} height={b.alto - 4} rx={8} fill="none" stroke={TINTA} strokeWidth={3 * u} /> : null}
          {pin ? (
            <g style={{ touchAction: "none", cursor: arrastre ? "grabbing" : "grab" }}>
              {/* La gota con la punta en el sitio. */}
              <path
                d={`M${pin.x} ${pin.y} C ${pin.x - 0.12 * alto} ${pin.y - 0.32 * alto}, ${pin.x - 0.36 * alto} ${pin.y - 0.48 * alto}, ${pin.x - 0.36 * alto} ${pin.y - 0.68 * alto} A ${0.36 * alto} ${0.36 * alto} 0 1 1 ${pin.x + 0.36 * alto} ${pin.y - 0.68 * alto} C ${pin.x + 0.36 * alto} ${pin.y - 0.48 * alto}, ${pin.x + 0.12 * alto} ${pin.y - 0.32 * alto}, ${pin.x} ${pin.y} Z`}
                fill={COLOR_DEL_HOTEL}
                stroke="#fff"
                strokeWidth={2.5 * u}
              />
              {/* Una cama, en blanco. */}
              <g fill="#fff">
                <rect x={pin.x - 0.21 * alto} y={pin.y - 0.7 * alto} width={0.42 * alto} height={0.1 * alto} rx={0.02 * alto} />
                <rect x={pin.x - 0.21 * alto} y={pin.y - 0.86 * alto} width={0.1 * alto} height={0.26 * alto} rx={0.02 * alto} />
                <rect x={pin.x - 0.21 * alto} y={pin.y - 0.6 * alto} width={0.05 * alto} height={0.08 * alto} />
                <rect x={pin.x + 0.16 * alto} y={pin.y - 0.6 * alto} width={0.05 * alto} height={0.08 * alto} />
                <circle cx={pin.x - 0.03 * alto} cy={pin.y - 0.79 * alto} r={0.06 * alto} />
              </g>
              {/* Lo que se puede agarrar, más grande que el dibujo. */}
              <circle cx={pin.x} cy={pin.y - alto * 0.55} r={AGARRE_PX * u} fill="transparent" />
            </g>
          ) : null}
          {!arrastre && flecha ? (
            <g transform={`translate(${flecha.x} ${flecha.y}) rotate(${flecha.grados})`}>
              <circle r={18 * u} fill={COLOR_DEL_HOTEL} stroke="#fff" strokeWidth={2.5 * u} />
              <path d={`M${-7 * u} ${-8 * u} L${9 * u} 0 L${-7 * u} ${8 * u} Z`} fill="#fff" />
            </g>
          ) : null}
        </svg>
        {masCerca !== null || masLejos !== null ? (
          <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 6 }}>
            {masCerca !== null ? (
              <button type="button" style={boton} onClick={() => setIndice(masCerca)} aria-label="Acercar el mapa">
                + Acercar
              </button>
            ) : null}
            {masLejos !== null ? (
              <button type="button" style={boton} onClick={() => setIndice(masLejos)} aria-label="Alejar el mapa">
                − Alejar
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <p id={idAyuda} aria-live="polite" style={{ margin: 0, fontSize: 15, lineHeight: 1.4 }}>
        <strong style={{ color: COLOR_DEL_HOTEL }}>●</strong> <strong>Tu alojamiento</strong>
        {distancia ? `, ${distancia}` : ""}
        {!enElMapa.dentro ? (masLejos !== null ? ": queda fuera de este mapa, pulsa «Alejar»." : ": queda fuera del mapa, en la dirección de la flecha.") : "."}{" "}
        <span style={{ opacity: 0.75 }}>{ayuda}</span>
      </p>
    </div>
  );
}
