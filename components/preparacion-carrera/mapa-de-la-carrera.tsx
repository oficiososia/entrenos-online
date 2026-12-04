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
 * El crédito va IMPRESO y a la vista bajo el mapa (VALIDACION-SALUD-CONSUMO §6.4).
 * La salida y la meta, como los sitios de la logística: en el mapa una chincheta
 * compacta con su palabra (SALIDA, META), unida a su punto por una raya; el nombre
 * ENTERO del sitio, en la leyenda de debajo (rediseño 2-dic: tapaban medio mapa).
 *
 * Con `ritmo` (la guía y el A4 del informe; encargo del dueño, 4-dic: «píntalo también en el
 * mapa»), la línea de la carrera a pie va POR TRAMOS, con los colores, los cortes y las etiquetas
 * de la gráfica del plan de ritmo (`grafica-del-ritmo.tsx`: `COLOR_DEL_TRAMO`, `etiquetaDelTramo`,
 * `vientoDelTramo` y su leyenda, `LeyendaDelRitmo`); dónde va cada cosa, `capaDelRitmo` (plano.ts).
 * El color de la línea, el de `colorDelTrazo`: con viento que marque, el VIENTO de cada tramo (que
 * el corredor vea de un golpe dónde le da de cara); sin él, la pendiente. Un barrio que pisa la
 * etiqueta de un tramo se oculta (`capa.nombres`).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import { COLORES_DEL_PUESTO, type ColorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import { LETRA_DEL_NOMBRE } from "@/lib/preparacion-carrera/mapa/base";
import { CADA_KM, capaDelRitmo, COLORES_DEL_LUGAR, COLORES_DEL_SITIO, MEDIDAS_DEL_PLANO, NOMBRE_DEL_LUGAR, NOMBRE_DEL_SITIO, type PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";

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
  /** La leyenda de los colores de los puestos (la guía ya la lleva al pie de la hoja). */
  leyendaDePuestos?: boolean;
  /** El plan de ritmo de la carrera a pie: su línea, por tramos (solo en el mapa de la carrera a pie, de una vuelta). `generica`: la guía (esfuerzo en %). */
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
    pr && pr.aplica && medio > 0 && plano.clave === "carrera"
      ? pr.tramos.map((tr) => {
          const v = vientoDelTramo(tr);
          const esfuerzo = soloViento ? "" : etiquetaDelTramo(tr, medio, ritmo?.generica ?? false);
          const delViento = v ? `${v.flecha}${v.kmh ?? ""}` : "";
          return { desde_km: tr.desde_km, hasta_km: tr.hasta_km, tipo: tr.tipo, esfuerzo, v, color: colorDelTrazo(tr, por), etiqueta: [esfuerzo, delViento].filter(Boolean).join(" ") };
        })
      : [];
  const capa = tramos.length > 0 ? capaDelRitmo(plano, tramos) : null;
  const leyenda = [
    ...(leyendaDePuestos ? plano.leyenda.puestos.map((p) => ({ clave: p, color: COLORES_DEL_PUESTO[p], texto: TEXTO_DEL_PUESTO[p] })) : []),
    ...plano.leyenda.lugares.map((l) => ({ clave: l, color: COLORES_DEL_LUGAR[l], texto: NOMBRE_DEL_LUGAR[l] })),
  ];
  return (
    <figure className={className} style={{ margin: 0, display: "grid", gap: 5, minWidth: 0 }}>
      <svg viewBox={`0 0 ${b.ancho} ${b.alto}`} role="img" aria-label={titulo} style={{ display: "block", width: "100%", height: "auto", borderRadius: 6, fontFamily: "inherit" }}>
        <rect x="0" y="0" width={b.ancho} height={b.alto} fill={c.fondo} />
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
        {plano.linea && (
          <>
            <path d={plano.linea} stroke="#fff" strokeWidth={capa ? M.lineaDelRitmo + 8 : M.linea * 2} {...trazo} />
            {capa ? (
              capa.trozos.map((t) => <path key={`t${t.i}`} data-pieza="tramo" d={t.d} stroke={tramos[t.i]!.color} strokeWidth={M.lineaDelRitmo} {...trazo} />)
            ) : (
              <path d={plano.linea} stroke={TINTA} strokeWidth={M.linea} {...trazo} />
            )}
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
        {plano.hitos.map((h) => (
          <g key={h.km}>
            <line x1={h.x} y1={h.y} x2={h.ex} y2={h.ey} stroke={TINTA} strokeOpacity=".45" strokeWidth="1.5" />
            <circle cx={h.ex} cy={h.ey} r={M.radioHito} fill="#fff" stroke={TINTA} strokeWidth="1.8" />
            <text x={h.ex} y={h.ey + M.letraHito * 0.36} textAnchor="middle" fontSize={h.km >= 100 ? M.letraHito * 0.8 : M.letraHito} fontWeight="800" fill={TINTA}>
              {h.km}
            </text>
          </g>
        ))}
        {/* Los cortes entre tramos: una raya de lado a lado de la línea. */}
        {capa?.cortes.map((c) => (
          <g key={`c${c.km}`} data-pieza="corte">
            <line x1={c.x - c.dy * 20} y1={c.y + c.dx * 20} x2={c.x + c.dy * 20} y2={c.y - c.dx * 20} stroke="#fff" strokeWidth="9" strokeLinecap="round" />
            <line x1={c.x - c.dy * 18} y1={c.y + c.dx * 18} x2={c.x + c.dy * 18} y2={c.y - c.dx * 18} stroke={TINTA} strokeWidth="4.5" strokeLinecap="round" />
          </g>
        ))}
        {plano.puestos.map((q, i) => (
          <circle key={i} cx={q.x} cy={q.y} r={M.radioPuesto} fill={COLORES_DEL_PUESTO[q.color]} stroke="#fff" strokeWidth="3" />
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
            <text x={s.caja.x + 13} y={s.caja.y + M.letraSitio + 4} fontSize={M.letraSitio} fontWeight="800" letterSpacing="1" fill={COLORES_DEL_SITIO[s.tipo]}>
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
        {/* La etiqueta de cada tramo, encima de todo y sin pisar nada (`capaDelRitmo`). */}
        {capa?.etiquetas.map((e) => {
          const t = tramos[e.i]!;
          const color = t.color;
          return (
            <g key={`e${e.i}`} data-pieza="tramo-etiqueta">
              <line x1={e.x} y1={e.y} x2={Math.min(Math.max(e.x, e.caja.x), e.caja.x + e.caja.ancho)} y2={Math.min(Math.max(e.y, e.caja.y), e.caja.y + e.caja.alto)} stroke={color} strokeWidth="2.5" />
              <circle cx={e.x} cy={e.y} r="6" fill={color} stroke="#fff" strokeWidth="2" />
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
        {(leyenda.length > 0 || plano.leyenda.hitos) && (
          <span style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px" }}>
            {leyenda.map((x) => (
              <span key={x.clave} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                {punto(x.color)} {x.texto}
              </span>
            ))}
            {plano.leyenda.hitos && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ display: "inline-grid", placeItems: "center", width: 12, height: 12, borderRadius: 999, border: `1px solid ${TINTA}`, fontSize: 7, fontWeight: 800, color: TINTA }}>{CADA_KM}</span> un hito cada {CADA_KM} km
              </span>
            )}
          </span>
        )}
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
        {plano.nota && <span>Línea: {plano.nota}.</span>}
        <span>{plano.credito}</span>
      </figcaption>
    </figure>
  );
}
