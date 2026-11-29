/** @jsxRuntime automatic */
/**
 * EL PERFIL CON SUS TRAMOS DE RITMO (docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md
 * §5): el perfil de desnivel partido en los tramos de `ritmoPorDesnivel` (subida,
 * bajada, llano), con el ritmo de cada uno encima y, debajo, la tabla: km, pendiente,
 * ritmo por km y tiempo del tramo, y la suma (= el tiempo de R7). Carrera llana: un
 * tramo y lo dice («llano: ritmo constante»).
 *
 * Un SVG en línea y una tabla con estilos en línea, sin JS ni dependencias ni clases de
 * nadie (como `mapa-de-la-carrera.tsx`): sirve en `renderToStaticMarkup`, en el navegador
 * y al imprimir. Los avituallamientos, si se pasan, van sobre la línea con los colores de
 * siempre (`colores-de-avituallamiento.ts`).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import { colorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import type { RitmoPorDesnivel, TipoDeTramo } from "@/lib/preparacion-carrera/ritmo-por-desnivel";

const TINTA = "#121a26";
const GRIS = "#5b6270";
const LINEA = "#7d5f2c";
const FONDO_DEL_TRAMO: Record<TipoDeTramo, string> = { subida: "#f3e4d0", bajada: "#dfeaf2", llano: "#f4f2ec" };
const NOMBRE_DEL_TIPO: Record<TipoDeTramo, string> = { subida: "sube", bajada: "baja", llano: "llano" };
/** Lo mínimo que enseña el eje de altitud (m): una carrera llana se tiene que VER llana. */
const EJE_MINIMO_M = 40;

/** 338 → «5:38». */
export const fmtRitmo = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
/** 14267 → «3:57:47»; 1085 → «18:05». */
export const fmtTiempo = (s: number) => {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
const fmtKm = (k: number) => (Math.round(k * 10) / 10).toLocaleString("es-ES", { maximumFractionDigits: 1 });
const rango = (r: { rapido: number; lento: number }, f: (s: number) => string) => (f(r.rapido) === f(r.lento) ? f(r.rapido) : `${f(r.rapido)}–${f(r.lento)}`);

export function PerfilPorTramos({
  perfil,
  distancia_km,
  ritmo,
  puestos = [],
  ancho = 560,
  alto = 175,
  className,
}: {
  /** Los puntos `[km, m]` del perfil guardado (`extra.altimetria.carrera.puntos`). */
  perfil: ReadonlyArray<readonly [number, number]>;
  /** La distancia OFICIAL (el perfil se lleva a ella, como en `ritmoPorDesnivel`). */
  distancia_km: number;
  ritmo: RitmoPorDesnivel;
  /** Los avituallamientos del tramo (km del tramo y sus clases). */
  puestos?: ReadonlyArray<{ km: number; clases: readonly string[] }>;
  ancho?: number;
  alto?: number;
  className?: string;
}) {
  if (!ritmo.aplica || ritmo.tramos.length === 0 || perfil.length < 2) return null;
  const total = distancia_km;
  const escala = total / perfil[perfil.length - 1]![0];
  const puntos = perfil.map(([k, m]) => ({ km: k * escala, ele: m }));
  let min = Infinity;
  let max = -Infinity;
  for (const q of puntos) {
    min = Math.min(min, q.ele);
    max = Math.max(max, q.ele);
  }
  const medio = (min + max) / 2;
  // Sin bajar de 0 si nada baja de 0 (una carrera a nivel del mar no se pinta bajo el mar).
  const lo = Math.max(min >= 0 ? 0 : -Infinity, Math.floor(Math.min(min, medio - EJE_MINIMO_M / 2) / 10) * 10);
  const hi = Math.max(Math.ceil(max / 10) * 10, lo + EJE_MINIMO_M, Math.ceil((medio + EJE_MINIMO_M / 2) / 10) * 10);
  const izq = 34;
  const der = 10;
  const arriba = 30;
  const abajo = 22;
  const x = (k: number) => izq + (k / total) * (ancho - izq - der);
  const y = (e: number) => arriba + (1 - (e - lo) / Math.max(1, hi - lo)) * (alto - arriba - abajo);
  const base = alto - abajo;
  const linea = puntos.map((q, i) => `${i === 0 ? "M" : "L"}${x(q.km).toFixed(1)},${y(q.ele).toFixed(1)}`).join(" ");
  const eleEn = (k: number) => {
    const j = puntos.findIndex((q) => q.km >= k);
    if (j <= 0) return puntos[Math.max(0, j)]!.ele;
    const a = puntos[j - 1]!;
    const b = puntos[j]!;
    return b.km === a.km ? b.ele : a.ele + ((b.ele - a.ele) * (k - a.km)) / (b.km - a.km);
  };
  const marcasDeKm = Array.from({ length: Math.floor(total / 5) }, (_, i) => (i + 1) * 5).filter((k) => total - k > 3.5);
  const marcasDeAltitud = [lo, Math.round((lo + hi) / 2 / 10) * 10, hi].filter((v, i, a) => a.indexOf(v) === i);
  const celda = { padding: "3px 6px", borderBottom: "1px solid #e2ded5", textAlign: "right" as const, whiteSpace: "nowrap" as const };
  return (
    <figure className={className} style={{ margin: 0, display: "grid", gap: 6, minWidth: 0 }}>
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label="Perfil de desnivel con los tramos de ritmo" style={{ display: "block", width: "100%", height: "auto", fontFamily: "inherit" }}>
        {ritmo.tramos.map((t, i) => (
          <g key={`f${i}`}>
            <rect x={x(t.desde_km)} y={arriba - 4} width={Math.max(0, x(t.hasta_km) - x(t.desde_km))} height={base - arriba + 4} fill={FONDO_DEL_TRAMO[t.tipo]} />
            {i > 0 && <line x1={x(t.desde_km)} x2={x(t.desde_km)} y1={arriba - 22} y2={base} stroke={TINTA} strokeOpacity=".35" strokeDasharray="3 3" />}
          </g>
        ))}
        {marcasDeAltitud.map((v) => (
          <g key={`a${v}`}>
            <line x1={izq} x2={ancho - der} y1={y(v)} y2={y(v)} stroke="#d8d3c8" strokeWidth="0.8" />
            <text x={izq - 5} y={y(v) + 3.5} textAnchor="end" fontSize="11" fill={GRIS}>
              {v}
            </text>
          </g>
        ))}
        <text x={izq - 5} y={arriba - 12} textAnchor="end" fontSize="11" fill={GRIS}>
          m
        </text>
        <path d={`${linea} L${x(total).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`} fill={LINEA} fillOpacity=".16" />
        <path d={linea} fill="none" stroke={LINEA} strokeWidth="2" strokeLinejoin="round" />
        <line x1={x(0)} x2={x(total)} y1={base} y2={base} stroke={TINTA} strokeOpacity=".5" />
        {marcasDeKm.map((k) => (
          <text key={`k${k}`} x={x(k)} y={base + 15} textAnchor="middle" fontSize="11" fill={GRIS}>
            {k}
          </text>
        ))}
        <text x={x(total)} y={base + 15} textAnchor="end" fontSize="11" fontWeight="700" fill={TINTA}>
          {fmtKm(total)} km
        </text>
        {puestos
          .filter((q) => q.km >= 0 && q.km <= total)
          .map((q) => (
            <circle key={`p${q.km}`} cx={x(q.km)} cy={y(eleEn(q.km))} r={q.clases.includes("gel") ? 4.5 : 3.6} fill={colorDelPuesto(q.clases)} stroke="#fff" strokeWidth="1.5" />
          ))}
        {ritmo.tramos.map((t, i) => {
          const w = x(t.hasta_km) - x(t.desde_km);
          const texto = ritmo.llano ? `llano · ${rango(t.s_km, fmtRitmo)} /km` : w >= 58 ? rango(t.s_km, fmtRitmo) : w >= 16 ? String(i + 1) : "";
          return texto ? (
            <text key={`t${i}`} x={(x(t.desde_km) + x(t.hasta_km)) / 2} y={arriba - 10} textAnchor="middle" fontSize="12" fontWeight="700" fill={TINTA}>
              {texto}
            </text>
          ) : null;
        })}
      </svg>
      {ritmo.llano ? (
        <p style={{ margin: 0, fontSize: 11.5, lineHeight: 1.4, color: TINTA }}>
          <strong>Llano: ritmo constante.</strong> {rango(ritmo.tramos[0]!.s_km, fmtRitmo)} /km de la salida a la meta ({rango(ritmo.tiempo_s!, fmtTiempo)}).
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: 1.3, color: TINTA, fontVariantNumeric: "tabular-nums" }}>
            <thead>
              <tr style={{ color: GRIS, fontSize: 10 }}>
                <th style={{ ...celda, textAlign: "left" }}>Tramo</th>
                <th style={celda}>km</th>
                <th style={celda}>pendiente</th>
                <th style={celda}>ritmo /km</th>
                <th style={celda}>tiempo</th>
              </tr>
            </thead>
            <tbody>
              {ritmo.tramos.map((t, i) => (
                <tr key={i}>
                  <td style={{ ...celda, textAlign: "left" }}>
                    <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: FONDO_DEL_TRAMO[t.tipo], border: `1px solid ${GRIS}`, marginRight: 5 }} />
                    {i + 1} · {NOMBRE_DEL_TIPO[t.tipo]}
                  </td>
                  <td style={celda}>
                    {fmtKm(t.desde_km)}–{fmtKm(t.hasta_km)}
                  </td>
                  <td style={celda}>
                    {t.pendiente_pct > 0 ? "+" : ""}
                    {(t.pendiente_pct === 0 ? 0 : t.pendiente_pct).toLocaleString("es-ES")} % ({t.desnivel_m > 0 ? "+" : ""}
                    {t.desnivel_m === 0 ? 0 : t.desnivel_m} m)
                  </td>
                  <td style={{ ...celda, fontWeight: 700 }}>{rango(t.s_km, fmtRitmo)}</td>
                  <td style={celda}>{rango(t.tiempo_s, fmtTiempo)}</td>
                </tr>
              ))}
              <tr>
                <td style={{ ...celda, textAlign: "left", fontWeight: 700, borderBottom: "none" }} colSpan={4}>
                  Total
                </td>
                <td style={{ ...celda, fontWeight: 700, borderBottom: "none" }}>{rango(ritmo.tiempo_s!, fmtTiempo)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <figcaption style={{ fontSize: 10, lineHeight: 1.35, color: GRIS }}>
        El tiempo objetivo repartido por lo que cuesta correr cada pendiente ({ritmo.modelo.cita}, doi:{ritmo.modelo.doi}).
      </figcaption>
    </figure>
  );
}
