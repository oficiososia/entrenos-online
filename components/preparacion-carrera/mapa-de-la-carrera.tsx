/** @jsxRuntime automatic */
/**
 * EL MAPA DEL RECORRIDO (docs/specs/preparar-carrera/MAPA-RECORRIDO.md §3): un SVG en
 * línea, sin JS ni dependencias, que sirve igual en `renderToStaticMarkup` (la guía), en
 * el navegador y al imprimir (vectorial en A4). La base y lo de encima ya vienen en
 * coordenadas del lienzo (`planoParaPintar`, `lib/preparacion-carrera/mapa/plano.ts`):
 * aquí solo se dibuja. Sin clases de CSS de nadie (va en la guía, en el A4 del
 * entrenador y en Nexo, cada uno con su hoja de estilos): estilos en línea y la letra,
 * la de la página.
 *
 * REDISEÑO DEL 6-DIC (el dueño: «es lioso y no se entiende»): el `viewBox` es la VISTA del
 * plano (todo lo pintado dentro, con margen); la línea va coloreada por la DISTANCIA (de
 * dorado claro en la salida a la noche en la meta) con FLECHAS del sentido de la marcha y
 * las pasadas repetidas desplazadas; los HITOS de km, una muesca y su número, sin caja; los
 * PUESTOS, un punto en la línea y su etiqueta con la gota y el km, todos. La leyenda, tres
 * cosas: el puesto, el km y el sentido.
 *
 * El crédito va IMPRESO y a la vista bajo el mapa (VALIDACION-SALUD-CONSUMO §6.4), en español.
 * La salida y la meta, como los sitios de la logística: en el mapa una chincheta
 * compacta con su palabra (SALIDA, META), unida a su punto por una raya; el nombre
 * ENTERO del sitio, en la leyenda de debajo (rediseño 2-dic: tapaban medio mapa).
 *
 * Con `ritmo` (la guía y el A4 del informe; encargo del dueño, 4-dic), los TRAMOS del plan de
 * ritmo, solo cuando aportan (`ritmoEnElMapa`: más de un tramo y alguno con cuesta o viento que
 * marque; uno solo, llano o en calma, no dice nada): una BANDA de su color bajo la línea a lo
 * largo de todo el tramo (el viento, o la pendiente), una raya en cada corte y su píldora
 * (`etiquetaDelTramo`, `vientoDelTramo`, `LeyendaDelRitmo` de `grafica-del-ritmo.tsx`; dónde va
 * cada cosa, `capaDelRitmo`). La línea sigue con el color de la distancia.
 *
 * Marcas que lee el carrusel de Nexo (`guia-para-el-carrusel.ts`): `aria-label="Mapa del
 * recorrido…"`, `data-pieza="linea"` (los trozos de la línea), `"tramo"`, `"corte"` y
 * `"tramo-etiqueta"`; todos los textos, centrados en su `x` (`text-anchor="middle"`).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import { useId } from "react";

import { COLORES_DEL_PUESTO, type ColorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import { LETRA_DEL_NOMBRE } from "@/lib/preparacion-carrera/mapa/base";
import { capaDelRitmo, COLORES_DEL_LUGAR, COLORES_DEL_SITIO, MEDIDAS_DEL_PLANO, NOMBRE_DEL_LUGAR, NOMBRE_DEL_SITIO, vistaConCajas, type PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import { RAMPA } from "@/lib/preparacion-carrera/mapa/recorrido-en-el-lienzo";
import type { TipoDeTramo, VientoDelTramo } from "@/lib/preparacion-carrera/plan-de-ritmo";

import { colorDelTrazo, COLOR_DEL_VIENTO, etiquetaDelTramo, LeyendaDelRitmo, trazoDelRecorrido, vientoDelTramo, type PlanParaLaGrafica } from "./grafica-del-ritmo";

const TINTA = "#121a26";
const LATON = "#b08a4a";
const GRIS = "#5b6270";
const TEXTO_DEL_PUESTO: Record<ColorDelPuesto, string> = { agua: "agua o isotónica", solido: "con sólido", gel: "con geles" };
const TONO: Record<"salida" | "meta" | "juntos", string> = { salida: TINTA, meta: LATON, juntos: TINTA };
// La META es latón con letra de TINTA (5,5:1): el blanco sobre latón no llegaba a 3:1 (rediseño 2-dic).
/** «SALIDA Y META» → «Salida y meta», para la leyenda. */
const enLaLeyenda = (etiqueta: string) => etiqueta.charAt(0) + etiqueta.slice(1).toLowerCase().replace(/\bt(\d)\b/g, "T$1");

const punto = (color: string) => <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 999, background: color, flex: "none" }} />;

/** La gota de un puesto, de alto `h`, centrada en (cx, cy): la punta arriba. */
export function trazoDeLaGota(cx: number, cy: number, h: number): string {
  const k = h / 1.84;
  const r = (v: number) => Math.round(v * 10) / 10;
  const [top, centro, rad] = [cy - 0.92 * k, cy + 0.3 * k, 0.62 * k];
  return `M${r(cx)} ${r(top)}C${r(cx + 0.35 * k)} ${r(cy - 0.37 * k)} ${r(cx + rad)} ${r(cy - 0.04 * k)} ${r(cx + rad)} ${r(centro)}A${r(rad)} ${r(rad)} 0 0 1 ${r(cx - rad)} ${r(centro)}C${r(cx - rad)} ${r(cy - 0.04 * k)} ${r(cx - 0.35 * k)} ${r(cy - 0.37 * k)} ${r(cx)} ${r(top)}Z`;
}

/** La punta de flecha del sentido de la marcha en (x, y) hacia (dx, dy): un triángulo de largo 2·`a` y ancho 2·`b`, con su entrante. También la del mapa vivo de Nexo. */
export function trazoDeLaFlecha(x: number, y: number, dx: number, dy: number, a = 21, b = 17): string {
  const r = (v: number) => Math.round(v * 10) / 10;
  const [nx, ny] = [-dy, dx];
  return `M${r(x + dx * a)} ${r(y + dy * a)}L${r(x - dx * a + nx * b)} ${r(y - dy * a + ny * b)}L${r(x - dx * a * 0.4)} ${r(y - dy * a * 0.4)}L${r(x - dx * a - nx * b)} ${r(y - dy * a - ny * b)}Z`;
}

/**
 * ¿Llevan los tramos del ritmo al mapa? Solo si aportan (el dueño, 6-dic: «±0 %» no le dice nada a
 * un corredor y parecía un hito): más de un tramo y alguno con cuesta o con viento que marque. La
 * guía lo usa también para el alto que cede el dibujo a su leyenda.
 */
export function ritmoEnElMapa(tramos: ReadonlyArray<{ tipo: TipoDeTramo; viento?: VientoDelTramo | null }>): boolean {
  return tramos.length > 1 && tramos.some((t) => t.tipo !== "llano" || (!!t.viento && t.viento !== "flojo"));
}

/** Las muestras pequeñas de la leyenda: un trozo de línea con su muesca y su número, o con su flecha. */
function MuestraDeLaLeyenda({ que }: { que: "km" | "sentido" }) {
  // Uno por leyenda: con el mapa vivo de Nexo hay dos en la página (y la del SVG, escondida en pantalla).
  const id = `rampa-de-la-leyenda-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true" style={{ display: "block", flex: "none", overflow: "visible" }}>
      {que === "sentido" && (
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="2" x2="24" y1="0" y2="0">
            {RAMPA.map(([t, c]) => (
              <stop key={t} offset={t} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
      )}
      <line x1="2" y1="6" x2="24" y2="6" stroke={que === "sentido" ? `url(#${id})` : LATON} strokeWidth="4" strokeLinecap="round" />
      {que === "km" ? (
        <>
          <line x1="13" y1="1" x2="13" y2="11" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <line x1="13" y1="1" x2="13" y2="11" stroke={TINTA} strokeWidth="1.4" strokeLinecap="round" />
        </>
      ) : (
        <path d="M17 6L10.5 1.5L12.4 6L10.5 10.5Z" fill="#f7f5f0" stroke={TINTA} strokeWidth="1" strokeLinejoin="round" />
      )}
    </svg>
  );
}

const gota = (color: string) => (
  <svg width="9" height="12" viewBox="0 0 9 12" aria-hidden="true" style={{ display: "block", flex: "none" }}>
    <path d={trazoDeLaGota(4.5, 6, 11)} fill={color} />
  </svg>
);
const fila = { display: "inline-flex", alignItems: "center", gap: 4 } as const;

/**
 * La leyenda de lo que se pinta sobre la línea: los puestos (la gota de cada clase, o una sola entrada,
 * «avituallamiento»), el km, el sentido de la marcha y los sitios cercanos. La del SVG y la del mapa
 * vivo de Nexo (`mapa-vivo-del-recorrido.tsx`): una sola.
 */
export function LeyendaDelPlano({ plano, leyendaDePuestos = true }: { plano: Pick<PlanoParaPintar, "leyenda">; leyendaDePuestos?: boolean }) {
  const puestos = leyendaDePuestos
    ? plano.leyenda.puestos.map((p) => ({ clave: p, color: COLORES_DEL_PUESTO[p], texto: TEXTO_DEL_PUESTO[p] }))
    : plano.leyenda.puestos.length > 0
      ? [{ clave: "puesto", color: COLORES_DEL_PUESTO[plano.leyenda.puestos[0]!], texto: "avituallamiento" }]
      : [];
  if (puestos.length === 0 && !plano.leyenda.hitos && !plano.leyenda.sentido && plano.leyenda.lugares.length === 0) return null;
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
      {puestos.map((x) => (
        <span key={x.clave} style={fila}>
          {gota(x.color)} {x.texto}
        </span>
      ))}
      {plano.leyenda.hitos && (
        <span style={fila}>
          <MuestraDeLaLeyenda que="km" /> km {[1, 2, 3].map((n) => n * plano.leyenda.cadaKm).join(", ")}…
        </span>
      )}
      {plano.leyenda.sentido && (
        <span style={fila}>
          <MuestraDeLaLeyenda que="sentido" /> sentido de la marcha
        </span>
      )}
      {plano.leyenda.lugares.map((l) => (
        <span key={l} style={fila}>
          {punto(COLORES_DEL_LUGAR[l])} {NOMBRE_DEL_LUGAR[l]}
        </span>
      ))}
    </span>
  );
}

export function MapaDeLaCarrera({
  plano,
  titulo,
  leyendaDePuestos = true,
  ritmo = null,
  className,
}: {
  plano: PlanoParaPintar;
  /** Para el lector de pantalla: «Mapa del recorrido de la bici». */
  titulo: string;
  /** Cada clase de puesto en la leyenda (agua, sólido, geles); sin ella, una sola entrada, «avituallamiento». */
  leyendaDePuestos?: boolean;
  /** El plan de ritmo de la carrera a pie: sus tramos, si aportan (solo en el mapa de la carrera a pie, de una vuelta). `generica`: la guía (esfuerzo en %). */
  ritmo?: { plan: PlanParaLaGrafica; generica?: boolean } | null;
  className?: string;
}) {
  const b = plano.base;
  const c = b.colores;
  const M = MEDIDAS_DEL_PLANO;
  const trazo = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  // Los tramos del ritmo: su etiqueta, la de la gráfica («+2 %» o «5:16») y su viento («↓ 7»).
  const pr = ritmo?.plan;
  const medio = pr && pr.objetivo_s && pr.distancia_km ? pr.objetivo_s / pr.distancia_km : 0;
  const por = pr ? trazoDelRecorrido(pr.tramos) : "pendiente";
  // En la guía con viento, la etiqueta lleva UNA cifra, la del viento (juez 4-dic, I5: «−3 % ↑8» mezclaba el
  // ritmo con el viento y no se leía); el % del ritmo se queda en la tabla. Un tramo flojo, sin etiqueta.
  const soloViento = (ritmo?.generica ?? false) && por === "viento";
  const tramos =
    pr && pr.aplica && medio > 0 && plano.clave === "carrera" && ritmoEnElMapa(pr.tramos)
      ? pr.tramos.map((tr) => {
          const v = vientoDelTramo(tr);
          const esfuerzo = soloViento ? "" : etiquetaDelTramo(tr, medio, ritmo?.generica ?? false);
          const delViento = v ? `${v.flecha}${v.kmh ?? ""}` : "";
          return { desde_km: tr.desde_km, hasta_km: tr.hasta_km, tipo: tr.tipo, esfuerzo, v, color: colorDelTrazo(tr, por), etiqueta: [esfuerzo, delViento].filter(Boolean).join(" ") };
        })
      : [];
  const capa = tramos.length > 0 ? capaDelRitmo(plano, tramos) : null;
  // La vista: la del plano y, con los tramos, también sus píldoras (con la misma forma).
  const v = capa ? vistaConCajas(plano, capa.etiquetas.map((e) => e.caja)) : plano.vista;
  return (
    <figure className={className} style={{ margin: 0, display: "grid", gap: 5, minWidth: 0 }}>
      <svg viewBox={`${v.x} ${v.y} ${v.ancho} ${v.alto}`} role="img" aria-label={titulo} style={{ display: "block", width: "100%", height: "auto", borderRadius: 6, fontFamily: "inherit" }}>
        <rect x={v.x} y={v.y} width={v.ancho} height={v.alto} fill={c.fondo} />
        {b.capas.verde && <path d={b.capas.verde} fill={c.verde} />}
        {b.capas.agua && <path d={b.capas.agua} fill={c.agua} />}
        {b.capas.rios && <path d={b.capas.rios} stroke={c.agua} strokeWidth="3" {...trazo} />}
        {b.capas.tren && <path d={b.capas.tren} stroke={c.tren} strokeWidth="2" strokeDasharray="6 4" fill="none" />}
        {b.capas.vias.local && <path d={b.capas.vias.local} stroke={c.via_local} strokeWidth="2.4" {...trazo} />}
        {b.capas.vias.secundaria && (
          <>
            <path d={b.capas.vias.secundaria} stroke={c.via_borde} strokeWidth="6" {...trazo} />
            <path d={b.capas.vias.secundaria} stroke={c.via} strokeWidth="3.6" {...trazo} />
          </>
        )}
        {b.capas.vias.principal && (
          <>
            <path d={b.capas.vias.principal} stroke={c.via_borde} strokeWidth="8" {...trazo} />
            <path d={b.capas.vias.principal} stroke={c.via} strokeWidth="5.2" {...trazo} />
          </>
        )}
        {/* Los tramos del ritmo: una banda de su color bajo la línea, de punta a punta del tramo. */}
        {capa?.trozos.map((t) => {
          const color = tramos[t.i]!.color;
          return <path key={`t${t.i}`} data-pieza="tramo" d={t.d} stroke={color} strokeOpacity={color === TINTA ? 0.14 : 0.5} strokeWidth={M.linea + 22} {...trazo} />;
        })}
        {/* Los cortes entre tramos: un hueco blanco en la banda (bajo la línea; una raya oscura parecía un hito). */}
        {capa?.cortes.map((k) => (
          <g key={`c${k.km}`} data-pieza="corte">
            <line x1={k.x - k.dy * 18} y1={k.y + k.dx * 18} x2={k.x + k.dy * 18} y2={k.y - k.dx * 18} stroke="#fff" strokeWidth="6" strokeLinecap="butt" />
          </g>
        ))}
        {plano.linea && (
          <>
            <path d={plano.linea} stroke="#fff" strokeWidth={M.linea + 7} {...trazo} />
            <path d={plano.linea} stroke={TINTA} strokeOpacity=".3" strokeWidth={M.linea + 2} {...trazo} />
            {/* Cada trozo con su borde blanco: donde se vuelve a pasar, la pasada de después se lee encima. */}
            {plano.trozos.map((t, i) => (
              <g key={`l${i}`}>
                <path d={t.d} stroke="#fff" strokeWidth={M.linea + 8} fill="none" strokeLinecap="butt" strokeLinejoin="round" />
                <path data-pieza="linea" d={t.d} stroke={t.color} strokeWidth={M.linea} {...trazo} />
              </g>
            ))}
          </>
        )}
        {/* Los nombres, encima de la línea (con su halo blanco): que la línea no tape un pueblo. */}
        {(capa?.nombres ?? b.nombres).map((n) => (
          <text
            key={`${n.texto}-${n.x}-${n.y}`}
            x={n.x}
            y={n.y}
            textAnchor="middle"
            fontSize={LETRA_DEL_NOMBRE[n.rango]}
            fontWeight={n.rango === 1 ? 700 : 600}
            fill={n.rango === 3 ? GRIS : "#3a4250"}
            stroke="#fff"
            strokeWidth="4"
            strokeLinejoin="round"
            paintOrder="stroke"
            letterSpacing={n.rango === 3 ? "1" : undefined}
          >
            {n.rango === 3 ? n.texto.toUpperCase() : n.texto}
          </text>
        ))}
        {/* Las flechas del sentido de la marcha, sobre la línea. */}
        {plano.flechas.map((f, i) => (
          <path key={`f${i}`} d={trazoDeLaFlecha(f.x, f.y, f.dx, f.dy)} fill={f.clara ? "#f7f5f0" : TINTA} stroke={f.clara ? TINTA : "#fff"} strokeWidth="3" strokeLinejoin="round" />
        ))}
        {/* Los hitos de km: una muesca blanca en la línea y el número al lado, sin caja. */}
        {plano.hitos.map((h) => {
          const [nx, ny] = [-h.dy, h.dx];
          const l = M.linea / 2 + 5;
          return (
            <g key={`h${h.km}`}>
              <line x1={h.x - nx * l} y1={h.y - ny * l} x2={h.x + nx * l} y2={h.y + ny * l} stroke="#fff" strokeWidth="7" strokeLinecap="round" />
              <line x1={h.x - nx * l} y1={h.y - ny * l} x2={h.x + nx * l} y2={h.y + ny * l} stroke={TINTA} strokeWidth="3" strokeLinecap="round" />
              <text
                x={h.caja.x + h.caja.ancho / 2}
                y={h.caja.y + h.caja.alto / 2 + M.letraHito * 0.36}
                textAnchor="middle"
                fontSize={M.letraHito}
                fontWeight="800"
                fill={TINTA}
                stroke="#fff"
                strokeWidth="5"
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {h.km}
              </text>
            </g>
          );
        })}
        {plano.puestos.map((q, i) => (
          <circle key={`p${i}`} cx={q.x} cy={q.y} r={M.radioPuesto} fill={COLORES_DEL_PUESTO[q.color]} stroke="#fff" strokeWidth="2.5" />
        ))}
        {plano.lugares.map((l, i) => (
          <g key={`${l.tipo}-${l.n ?? i}`}>
            <circle cx={l.x} cy={l.y} r={M.radioLugar} fill={COLORES_DEL_LUGAR[l.tipo]} stroke="#fff" strokeWidth="3" />
            {l.n !== null && (
              <text x={l.x} y={l.y + M.letraLugar * 0.36} textAnchor="middle" fontSize={M.letraLugar} fontWeight="800" fill="#fff">
                {l.n}
              </text>
            )}
          </g>
        ))}
        {/* Primero los puntos de la salida y la meta y sus rayas; encima, las cajas (una caja nunca la tapa el punto del otro). */}
        {plano.extremos.map((e) => (
          <g key={`${e.etiqueta}-punto`}>
            <line x1={e.x} y1={e.y} x2={Math.min(Math.max(e.x, e.caja.x), e.caja.x + e.caja.ancho)} y2={Math.min(Math.max(e.y, e.caja.y), e.caja.y + e.caja.alto)} stroke={TONO[e.tono]} strokeWidth="3" />
            <circle cx={e.x} cy={e.y} r="12" fill={TONO[e.tono]} stroke={e.tono === "juntos" ? LATON : "#fff"} strokeWidth="4" />
          </g>
        ))}
        {/* Las etiquetas de los puestos: la gota y el km, unidas a su punto por una raya si se apartan. */}
        {plano.puestos.map((q, i) => {
          const color = COLORES_DEL_PUESTO[q.color];
          const k = q.caja;
          const gx = k.x + 9 + (M.gotaPuesto * 0.7) / 2;
          const desde = k.x + 9 + M.gotaPuesto * 0.7 + 5;
          return (
            <g key={`pe${i}`} data-pieza="puesto">
              <line x1={q.x} y1={q.y} x2={Math.min(Math.max(q.x, k.x), k.x + k.ancho)} y2={Math.min(Math.max(q.y, k.y), k.y + k.alto)} stroke={color} strokeWidth="2.2" />
              <rect x={k.x} y={k.y} width={k.ancho} height={k.alto} rx={k.alto / 2} fill="#fff" stroke={color} strokeWidth="2.5" />
              <path d={trazoDeLaGota(gx, k.y + k.alto / 2, M.gotaPuesto)} fill={color} />
              <text x={(desde + k.x + k.ancho - 9) / 2} y={k.y + k.alto / 2 + M.letraPuesto * 0.36} textAnchor="middle" fontSize={M.letraPuesto} fontWeight="800" fill={TINTA}>
                {q.km}
              </text>
            </g>
          );
        })}
        {plano.extremos.map((e) => (
          <g key={e.etiqueta}>
            <rect x={e.caja.x} y={e.caja.y} width={e.caja.ancho} height={e.caja.alto} rx={e.caja.alto / 2} fill={TONO[e.tono]} stroke={e.tono === "juntos" ? LATON : "#fff"} strokeWidth="3" />
            <text x={e.caja.x + e.caja.ancho / 2} y={e.caja.y + e.caja.alto / 2 + M.letraEtiqueta * 0.36} textAnchor="middle" fontSize={M.letraEtiqueta} fontWeight="800" letterSpacing="1" fill={e.tono === "meta" ? TINTA : "#f7f5f0"}>
              {e.etiqueta}
            </text>
          </g>
        ))}
        {plano.sitios.map((s) => (
          <g key={s.etiqueta}>
            <line x1={s.x} y1={s.y} x2={Math.min(Math.max(s.x, s.caja.x), s.caja.x + s.caja.ancho)} y2={Math.min(Math.max(s.y, s.caja.y), s.caja.y + s.caja.alto)} stroke={COLORES_DEL_SITIO[s.tipo]} strokeWidth="2.5" />
            <rect x={s.caja.x} y={s.caja.y} width={s.caja.ancho} height={s.caja.alto} rx="8" fill="#fff" stroke={COLORES_DEL_SITIO[s.tipo]} strokeWidth="2.5" />
            <text x={s.caja.x + s.caja.ancho / 2} y={s.caja.y + M.letraSitio + 4} textAnchor="middle" fontSize={M.letraSitio} fontWeight="800" letterSpacing="1" fill={COLORES_DEL_SITIO[s.tipo]}>
              {s.etiqueta}
            </text>
            <circle cx={s.x} cy={s.y} r={M.radioSitio} fill={COLORES_DEL_SITIO[s.tipo]} stroke="#fff" strokeWidth="3" />
            {s.letra && (
              <text x={s.x} y={s.y + M.letraSitio * 0.36} textAnchor="middle" fontSize={M.letraSitio} fontWeight="800" fill="#fff">
                {s.letra}
              </text>
            )}
          </g>
        ))}
        {/* La etiqueta de cada tramo, encima de todo y sin pisar nada (`capaDelRitmo`): una píldora del color de su banda. */}
        {capa?.etiquetas.map((e) => {
          const t = tramos[e.i]!;
          const color = t.color;
          return (
            <g key={`e${e.i}`} data-pieza="tramo-etiqueta">
              <line x1={e.x} y1={e.y} x2={Math.min(Math.max(e.x, e.caja.x), e.caja.x + e.caja.ancho)} y2={Math.min(Math.max(e.y, e.caja.y), e.caja.y + e.caja.alto)} stroke={color} strokeWidth="2.5" />
              <rect x={e.caja.x} y={e.caja.y} width={e.caja.ancho} height={e.caja.alto} rx={e.caja.alto / 2} fill="#fff" stroke={color} strokeWidth="3.5" />
              <text x={e.caja.x + e.caja.ancho / 2} y={e.caja.y + e.caja.alto / 2 + capa.letra * 0.36} textAnchor="middle" fontSize={capa.letra} fontWeight="800" fill={TINTA}>
                {t.esfuerzo}
                {t.v ? (
                  <tspan fill={COLOR_DEL_VIENTO[t.v.tipo]}>
                    {t.esfuerzo ? " " : ""}
                    {t.v.flecha}
                    {t.v.kmh ?? ""}
                  </tspan>
                ) : null}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption style={{ display: "grid", gap: 3, fontSize: 10, lineHeight: 1.35, color: GRIS }}>
        <LeyendaDelPlano plano={plano} leyendaDePuestos={leyendaDePuestos} />
        {plano.extremos.some((e) => e.nombre) && (
          <span style={{ display: "flex", flexWrap: "wrap", gap: "1px 10px" }}>
            {plano.extremos
              .filter((e) => e.nombre)
              .map((e) => (
                <span key={e.etiqueta} style={{ display: "inline-flex", alignItems: "baseline", gap: 4 }}>
                  {punto(TONO[e.tono])}
                  <span>
                    <strong style={{ color: TINTA }}>{enLaLeyenda(e.etiqueta)}</strong>: {e.nombre}
                  </span>
                </span>
              ))}
          </span>
        )}
        {plano.sitios.length > 0 && (
          <span style={{ display: "grid", gap: 1 }}>
            {plano.sitios.map((s) => (
              <span key={s.etiqueta} style={{ display: "inline-flex", alignItems: "baseline", gap: 4 }}>
                {punto(COLORES_DEL_SITIO[s.tipo])}
                <span>
                  <strong style={{ color: COLORES_DEL_SITIO[s.tipo] }}>{`${NOMBRE_DEL_SITIO[s.tipo].charAt(0)}${NOMBRE_DEL_SITIO[s.tipo].slice(1).toLowerCase()}${s.letra ? ` ${s.letra}` : ""}`}</strong>
                  {s.lugar ? `: ${s.lugar}` : ""}
                </span>
              </span>
            ))}
          </span>
        )}
        {capa && pr ? <LeyendaDelRitmo plan={pr} generica={ritmo?.generica ?? false} dentroDeUnPie trazo={por} /> : null}
        <span>
          {plano.nota ? `Línea: ${plano.nota}. ` : ""}
          {plano.credito}
        </span>
      </figcaption>
    </figure>
  );
}
