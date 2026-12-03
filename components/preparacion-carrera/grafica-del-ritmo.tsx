/** @jsxRuntime automatic */
/**
 * LA GRÁFICA DEL PLAN DE RITMO (docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md §7;
 * decisión del dueño, 1-dic: UNA gráfica que sustituye al perfil por tramos y al viento del
 * mapa). Sobre el eje de km, de arriba abajo:
 *   · el RITMO de cada tramo en escalones (más arriba, más rápido) y su ritmo medio en
 *     discontinua; en la guía (`generica`), sin ritmos: la FORMA del esfuerzo parejo
 *     (± % sobre el medio), porque no hay ritmo personal;
 *   · el VIENTO de cada tramo en una banda de color (de cara, a favor, de lado) a su paso;
 *   · el PERFIL con los avituallamientos (sus colores de siempre) y las tomas (rombos);
 *   · la HORA del día en los pasos (la de `cifras.plan.pasos`), solo en el informe personal.
 * Debajo, la tabla de los tramos (km, pendiente, viento, ritmo y hora) y de dónde sale.
 * Cada parte lleva `data-parte` (dibujo, leyenda, tabla): el papel parte la tabla por sus
 * filas y nunca el dibujo (`informe-carrera.css`, QA 2-dic). Cada pieza del dibujo lleva
 * `data-pieza` (perfil, puesto, toma, viento, ritmo…): Nexo la dibuja al verla, en ese
 * orden (`capas-del-informe.tsx`, solo pantalla); al imprimir no cambia nada.
 *
 * Todo sale del plan guardado (`cifras.plan.ritmo_por_tramos`, `plan-de-ritmo.ts`): nada se
 * recalcula aquí. Dos dibujos, el ancho (A4 y pantalla grande) y el estrecho (móvil), y
 * cada uno sale según el ancho de su caja (consulta de contenedor; al imprimir, el ancho).
 * SVG y tabla con estilos en línea, sin JS ni dependencias: sirve en `renderToStaticMarkup`,
 * en el navegador y al imprimir. Lo pintan el A4 (`informe-carrera.tsx`), Nexo
 * (`informe-impreso.tsx`) y la guía (`guia-carrera.tsx`).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import { colorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import type { PlanDeRitmo, TipoDeTramo, VientoDelTramo } from "@/lib/preparacion-carrera/plan-de-ritmo";

const TINTA = "#121a26";
const GRIS = "#5b6270";
const LINEA = "#7d5f2c";
const RITMO = "#1f3b63";
const FONDO_DEL_TRAMO: Record<TipoDeTramo, string> = { subida: "#f3e4d0", bajada: "#dfeaf2", llano: "#f7f5f0" };
export const COLOR_DEL_VIENTO: Record<Exclude<VientoDelTramo, "flojo">, string> = { cara: "#b4532a", favor: "#2f7d4f", lado: "#9a9ea6" };
const NOMBRE_DEL_VIENTO: Record<VientoDelTramo, string> = { cara: "de cara", favor: "a favor", lado: "de lado", flojo: "flojo" };
const CORTO_DEL_VIENTO: Record<VientoDelTramo, string> = { cara: "cara", favor: "a favor", lado: "lado", flojo: "flojo" };
const NOMBRE_DEL_TIPO: Record<TipoDeTramo, string> = { subida: "sube", bajada: "baja", llano: "llano" };
/** Lo mínimo que enseña el eje de altitud (m): una carrera llana se tiene que VER llana. */
const EJE_MINIMO_M = 40;

/** 338 → «5:38». */
export const fmtRitmo = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
/** 14267 → «3:57:47»; 1085 → «18:05». */
export const fmtTiempo = (s: number) => {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
const fmtKm = (k: number) => (Math.round(k * 10) / 10).toLocaleString("es-ES", { maximumFractionDigits: 1 });
/** +4 → «+4 %»; −0,3 → «±0 %» (se redondea ANTES de poner el signo: nunca «−0 %»). */
const fmtPct = (x: number) => {
  const r = Math.round(x);
  return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${Math.abs(r)} %`;
};

export type PlanParaLaGrafica = Pick<PlanDeRitmo, "aplica" | "tramos" | "perfil" | "distancia_km" | "objetivo_s" | "banda_s" | "viento" | "llano" | "modelo">;

export interface PropsDeLaGrafica {
  plan: PlanParaLaGrafica;
  /** Los pasos del plan (`cifras.plan.pasos`): la hora del día en esos km (solo el informe personal). */
  pasos?: ReadonlyArray<{ km: number; tipo: string; hora: { desde: string; hasta: string } | null }>;
  /** Los avituallamientos de la carrera a pie (km y sus clases). */
  puestos?: ReadonlyArray<{ km: number; clases: readonly string[] }>;
  /** Las tomas de la carrera a pie (sus km). */
  tomas?: ReadonlyArray<{ km: number | null }>;
  /** La guía: sin ritmos ni horas, la forma del esfuerzo parejo. */
  generica?: boolean;
  /** La frase de para quién vale el viento (la guía: su corredor de referencia). */
  notaDelViento?: string | null;
  className?: string;
}

interface Medidas {
  W: number;
  izq: number;
  der: number;
  letra: number;
  kmCada: number;
  /** Etiqueta de ritmo encima de un escalón si mide al menos esto (unidades del lienzo). */
  conEtiqueta: number;
  horasTodas: boolean;
}

const ANCHO: Medidas = { W: 640, izq: 40, der: 12, letra: 11, kmCada: 5, conEtiqueta: 46, horasTodas: true };
const ESTRECHO: Medidas = { W: 360, izq: 36, der: 8, letra: 12, kmCada: 10, conEtiqueta: 40, horasTodas: false };

function Dibujo({ plan, pasos = [], puestos = [], tomas = [], generica = false, M }: PropsDeLaGrafica & { M: Medidas }) {
  const total = plan.distancia_km ?? plan.tramos.at(-1)?.hasta_km ?? 0;
  const T = plan.objetivo_s ?? 0;
  const medio = total > 0 ? T / total : 0;
  const { W, der, letra } = M;
  // En la guía la etiqueta del medio es la palabra «medio» (no un ritmo): el margen, lo que ocupa.
  const izq = generica ? Math.max(M.izq, Math.ceil(letra * 3.6)) : M.izq;
  const x = (k: number) => izq + (k / total) * (W - izq - der);
  // Las filas: ritmo, viento, perfil, km y horas.
  const conViento = plan.tramos.some((t) => t.viento !== null);
  const conHoras = !generica && pasos.some((p) => p.hora);
  const ritmoArriba = 18;
  const ritmoAbajo = 82;
  const vientoArriba = ritmoAbajo + 8;
  const vientoAlto = conViento ? 15 : 0;
  const perfilArriba = vientoArriba + vientoAlto + (conViento ? 8 : 0);
  const perfilAbajo = perfilArriba + 78;
  const kmY = perfilAbajo + letra + 4;
  const horasY = kmY + letra + 4;
  const H = (conHoras ? horasY : kmY) + 6;

  // El ritmo: en s/km (personal) o en % sobre el medio (guía). Más rápido, más arriba.
  const valor = (s: number) => (generica ? ((s - medio) / medio) * 100 : s);
  const valores = plan.tramos.map((t) => valor(t.s_km));
  const margen = generica ? 1 : 3;
  let vmin = Math.min(valor(medio), ...valores) - margen;
  let vmax = Math.max(valor(medio), ...valores) + margen;
  if (vmax - vmin < (generica ? 4 : 10)) {
    const c = (vmax + vmin) / 2;
    vmin = c - (generica ? 2 : 5);
    vmax = c + (generica ? 2 : 5);
  }
  const yR = (v: number) => ritmoArriba + ((v - vmin) / (vmax - vmin)) * (ritmoAbajo - ritmoArriba);

  // El perfil.
  const puntos = plan.perfil.map(([k, m]) => ({ km: k, ele: m }));
  const hayPerfil = puntos.length >= 2;
  let min = 0;
  let max = 0;
  if (hayPerfil) {
    min = Math.min(...puntos.map((q) => q.ele));
    max = Math.max(...puntos.map((q) => q.ele));
  }
  const mitad = (min + max) / 2;
  const lo = Math.max(min >= 0 ? 0 : -Infinity, Math.floor(Math.min(min, mitad - EJE_MINIMO_M / 2) / 10) * 10);
  const hi = Math.max(Math.ceil(max / 10) * 10, lo + EJE_MINIMO_M, Math.ceil((mitad + EJE_MINIMO_M / 2) / 10) * 10);
  const yP = (e: number) => perfilArriba + (1 - (e - lo) / Math.max(1, hi - lo)) * (perfilAbajo - perfilArriba);
  const linea = hayPerfil ? puntos.map((q, i) => `${i === 0 ? "M" : "L"}${x(q.km).toFixed(1)},${yP(q.ele).toFixed(1)}`).join(" ") : `M${x(0)},${yP(lo + 5)} L${x(total)},${yP(lo + 5)}`;
  const eleEn = (k: number) => {
    if (!hayPerfil) return lo + 5;
    const j = puntos.findIndex((q) => q.km >= k);
    if (j <= 0) return puntos[Math.max(0, j)]!.ele;
    const a = puntos[j - 1]!;
    const b = puntos[j]!;
    return b.km === a.km ? b.ele : a.ele + ((b.ele - a.ele) * (k - a.km)) / (b.km - a.km);
  };
  const marcasDeKm = Array.from({ length: Math.floor(total / M.kmCada) }, (_, i) => (i + 1) * M.kmCada).filter((k) => x(total) - x(k) > letra * 4.5);
  const escalones = plan.tramos.map((t) => `M${x(t.desde_km).toFixed(1)},${yR(valor(t.s_km)).toFixed(1)} H${x(t.hasta_km).toFixed(1)}`).join(" ");
  const verticales = plan.tramos.slice(1).map((t, i) => `M${x(t.desde_km).toFixed(1)},${yR(valor(plan.tramos[i]!.s_km)).toFixed(1)} V${yR(valor(t.s_km)).toFixed(1)}`).join(" ");
  // Las horas de los pasos sin pisarse: primero la meta y la media, luego los km que quepan.
  const horas: Array<(typeof pasos)[number]> = [];
  if (conHoras) {
    const orden = [...pasos.filter((p) => p.hora && (M.horasTodas || p.tipo !== "km"))].sort((a, b) => (a.tipo === "km" ? 1 : 0) - (b.tipo === "km" ? 1 : 0));
    for (const p of orden) if (horas.every((q) => Math.abs(x(q.km) - x(p.km)) >= letra * 3.2)) horas.push(p);
  }
  const etiquetaDelEje = (v: number) => (generica ? fmtPct(v) : fmtRitmo(v));
  const t = { fontSize: letra, fill: GRIS } as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={generica ? "Perfil, viento por tramos y forma del esfuerzo parejo" : "Plan de ritmo: ritmo por tramos, viento y perfil"} style={{ display: "block", width: "100%", height: "auto", fontFamily: "inherit" }}>
      {/* Fondo de cada tramo según la pendiente, del ritmo al perfil. */}
      {plan.tramos.map((tr, i) => (
        <g key={`f${i}`}>
          <rect x={x(tr.desde_km)} y={ritmoArriba - 6} width={Math.max(0, x(tr.hasta_km) - x(tr.desde_km))} height={perfilAbajo - ritmoArriba + 6} fill={FONDO_DEL_TRAMO[tr.tipo]} />
          {i > 0 && <line x1={x(tr.desde_km)} x2={x(tr.desde_km)} y1={ritmoArriba - 6} y2={perfilAbajo} stroke={TINTA} strokeOpacity=".18" strokeDasharray="2 3" />}
        </g>
      ))}
      {/* El ritmo. */}
      <line data-pieza="ritmo-medio" x1={izq} x2={W - der} y1={yR(valor(medio))} y2={yR(valor(medio))} stroke={RITMO} strokeOpacity=".55" strokeDasharray="5 4" />
      <text data-pieza="ritmo-medio" x={izq - 4} y={yR(valor(medio)) + 3.5} textAnchor="end" {...t} fill={RITMO} fontWeight={700}>
        {generica ? "medio" : fmtRitmo(medio)}
      </text>
      {[vmin + margen / 2, vmax - margen / 2]
        .filter((v) => Math.abs(yR(v) - yR(valor(medio))) > letra + 2)
        .map((v) => (
          <text key={`r${v}`} x={izq - 4} y={yR(v) + 3.5} textAnchor="end" {...t}>
            {etiquetaDelEje(v)}
          </text>
        ))}
      <path data-pieza="ritmo-v" d={verticales} fill="none" stroke={RITMO} strokeWidth="1.2" strokeOpacity=".6" />
      <path data-pieza="ritmo" d={escalones} fill="none" stroke={RITMO} strokeWidth="3" strokeLinecap="round" />
      {plan.tramos.map((tr, i) => {
        const ancho = x(tr.hasta_km) - x(tr.desde_km);
        if (ancho < M.conEtiqueta) return null;
        const v = valor(tr.s_km);
        const texto = generica ? fmtPct(v) : fmtRitmo(tr.s_km);
        return (
          <text key={`e${i}`} data-pieza="ritmo-etiqueta" x={(x(tr.desde_km) + x(tr.hasta_km)) / 2} y={yR(v) - 5} textAnchor="middle" fontSize={letra} fontWeight={700} fill={TINTA}>
            {texto}
          </text>
        );
      })}
      {/* El viento. */}
      {conViento && (
        <g>
          <text x={izq - 4} y={vientoArriba + vientoAlto - 4} textAnchor="end" {...t}>
            viento
          </text>
          {plan.tramos.every((tr) => tr.viento === "flojo") && (
            <g data-pieza="viento">
              <rect x={izq} y={vientoArriba} width={W - izq - der} height={vientoAlto} rx="2" fill="#eceae4" />
              <text x={izq + 6} y={vientoArriba + vientoAlto - 4} fontSize={letra - 1} fill={GRIS}>
                {`flojo en todo el recorrido (~${Math.max(...plan.tramos.map((tr) => tr.viento_kmh ?? 0))} km/h): no cambia el ritmo`}
              </text>
            </g>
          )}
          {plan.tramos.map((tr, i) => {
            if (!tr.viento || tr.viento === "flojo") return null;
            const ancho = x(tr.hasta_km) - x(tr.desde_km);
            const kmh = tr.viento === "lado" ? tr.viento_kmh : Math.abs(tr.de_cara_kmh ?? 0);
            const flecha = tr.viento === "cara" ? "↓" : tr.viento === "favor" ? "↑" : "↔";
            return (
              <g key={`v${i}`} data-pieza="viento">
                <rect x={x(tr.desde_km) + 0.5} y={vientoArriba} width={Math.max(0, ancho - 1)} height={vientoAlto} rx="2" fill={COLOR_DEL_VIENTO[tr.viento]} />
                {ancho >= 30 && (
                  <text x={x(tr.desde_km) + ancho / 2} y={vientoArriba + vientoAlto - 4} textAnchor="middle" fontSize={letra - 1} fontWeight={700} fill="#fff">
                    {ancho >= 62 ? `${flecha} ${NOMBRE_DEL_VIENTO[tr.viento]} ${kmh ?? ""}` : `${flecha} ${kmh ?? ""}`}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      )}
      {/* El perfil. */}
      {hayPerfil &&
        [lo, hi].map((v) => (
          <text key={`a${v}`} x={izq - 4} y={yP(v) + 3.5} textAnchor="end" {...t}>
            {v} m
          </text>
        ))}
      <path data-pieza="perfil-area" d={`${linea} L${x(total).toFixed(1)},${perfilAbajo} L${x(0).toFixed(1)},${perfilAbajo} Z`} fill={LINEA} fillOpacity=".16" />
      <path data-pieza="perfil" d={linea} fill="none" stroke={LINEA} strokeWidth="2" strokeLinejoin="round" />
      <line x1={x(0)} x2={x(total)} y1={perfilAbajo} y2={perfilAbajo} stroke={TINTA} strokeOpacity=".5" />
      {puestos
        .filter((q) => q.km >= 0 && q.km <= total)
        .map((q) => (
          <circle key={`p${q.km}`} data-pieza="puesto" cx={x(q.km)} cy={yP(eleEn(q.km))} r={q.clases.includes("gel") ? 4.5 : 3.6} fill={colorDelPuesto(q.clases)} stroke="#fff" strokeWidth="1.5" />
        ))}
      {tomas
        .filter((m): m is { km: number } => m.km !== null && m.km >= 0 && m.km <= total)
        .map((m, i) => {
          const cx = x(m.km);
          const cy = perfilAbajo - 6;
          return <path key={`t${i}`} data-pieza="toma" d={`M${cx},${cy - 5} L${cx + 4},${cy} L${cx},${cy + 5} L${cx - 4},${cy} Z`} fill={TINTA} stroke="#fff" strokeWidth="1" />;
        })}
      {marcasDeKm.map((k) => (
        <text key={`k${k}`} x={x(k)} y={kmY} textAnchor="middle" {...t}>
          {k}
        </text>
      ))}
      <text x={x(total)} y={kmY} textAnchor="end" fontSize={letra} fontWeight={700} fill={TINTA}>
        {fmtKm(total)} km
      </text>
      {horas.map((p) => (
        <text key={`h${p.km}`} x={Math.min(x(p.km), W - der)} y={horasY} textAnchor={p.tipo === "meta" ? "end" : "middle"} fontSize={letra - 1} fill={p.tipo === "km" ? GRIS : TINTA} fontWeight={p.tipo === "km" ? 400 : 700}>
          {p.hora!.desde}
        </text>
      ))}
      {conHoras && (
        <text x={izq - 4} y={horasY} textAnchor="end" fontSize={letra - 1} fill={GRIS}>
          hora
        </text>
      )}
    </svg>
  );
}

/** Los puestos de la carrera a pie, de `cifras.avituallamientos` (los mismos del mapa). */
export function puestosParaLaGrafica(avituallamientos: ReadonlyArray<{ tramo: string; puestos: ReadonlyArray<{ km: number; clases: readonly string[] }> }> | null | undefined) {
  return (avituallamientos ?? []).find((t) => t.tramo === "carrera")?.puestos ?? [];
}

/** Las tomas de la carrera a pie, de `cifras.plan.tomas` (sus km). */
export function tomasParaLaGrafica(tomas: { tramos?: ReadonlyArray<{ tramo: string; tomas: ReadonlyArray<{ km: number | null }> }> } | null | undefined) {
  return (tomas?.tramos ?? []).filter((t) => t.tramo === "carrera").flatMap((t) => t.tomas);
}

/** En el informe PERSONAL, «El tiempo» solo señala dónde está el viento por tramos (decisión del dueño, 1-dic: una gráfica, no un segundo mapa). */
export const VIENTO_EN_TU_PLAN = "El viento por tramos, a tu paso, lo tienes en tu plan de ritmo («Ritmo y estrategia»): ya va metido en el ritmo de cada tramo.";

/** El texto de cuándo entra el viento (lo comparten la gráfica y los textos que la citan). */
export function textoDelVientoDelPlan(viento: PlanDeRitmo["viento"]): string | null {
  if (viento === "sin_prevision") return "Aún sin previsión: el plan va con el desnivel; el viento por tramos lo añade la previsión de dos días antes.";
  if (viento === "sin_trazado") return "Sin la línea del recorrido no se puede saber por dónde pega el viento: el plan va con el desnivel.";
  return null;
}

export function GraficaDelRitmo(props: PropsDeLaGrafica) {
  const { plan, generica = false, className, notaDelViento } = props;
  if (!plan.aplica || plan.tramos.length === 0 || !plan.objetivo_s || !plan.distancia_km) return null;
  const total = plan.distancia_km;
  const medio = plan.objetivo_s / total;
  const conViento = plan.tramos.some((t) => t.viento !== null);
  const conHora = !generica && plan.tramos.some((t) => t.hora);
  const celda = { padding: "3px 6px", borderBottom: "1px solid #e2ded5", textAlign: "right" as const, whiteSpace: "nowrap" as const };
  const chip = (fondo: string) => ({ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: fondo, marginRight: 4, verticalAlign: "-1px" });
  const id = `grd-${Math.round(plan.objetivo_s)}-${plan.tramos.length}`;
  const vientoQueFalta = textoDelVientoDelPlan(plan.viento);
  return (
    <figure className={className} data-grafica="ritmo" style={{ margin: 0, display: "grid", gap: 6, minWidth: 0, containerType: "inline-size" }}>
      <style>{`.${id}-e{display:none}@container (max-width:440px){.${id}-a,.${id}-t{display:none}.${id}-e{display:block}}@media print{.${id}-a{display:block!important}.${id}-t{display:table-cell!important}.${id}-e{display:none!important}}`}</style>
      <div className={`${id}-a`} data-parte="dibujo">
        <Dibujo {...props} M={ANCHO} />
      </div>
      <div className={`${id}-e`} data-parte="dibujo">
        <Dibujo {...props} M={ESTRECHO} />
      </div>
      <p data-parte="leyenda" style={{ margin: 0, fontSize: 10.5, lineHeight: 1.5, color: GRIS, display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
        <span>
          <span style={{ ...chip(RITMO), height: 3, verticalAlign: "3px" }} />
          {generica ? "esfuerzo parejo (más arriba, más rápido)" : "tu ritmo por tramo (más arriba, más rápido)"}
        </span>
        {plan.tramos.some((t) => t.viento && t.viento !== "flojo") && (
          <>
            <span>
              <span style={chip(COLOR_DEL_VIENTO.cara)} />
              viento de cara
            </span>
            <span>
              <span style={chip(COLOR_DEL_VIENTO.favor)} />a favor
            </span>
            <span>
              <span style={chip(COLOR_DEL_VIENTO.lado)} />
              de lado (km/h)
            </span>
          </>
        )}
        {(props.puestos?.length ?? 0) > 0 && (
          <span>
            <span style={{ ...chip(colorDelPuesto(["agua"])), borderRadius: 5 }} />
            puesto
          </span>
        )}
        {(props.tomas?.length ?? 0) > 0 && <span>◆ toma</span>}
      </p>
      <div data-parte="tabla" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: 1.3, color: TINTA, fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr style={{ color: GRIS, fontSize: 10 }}>
              <th style={{ ...celda, textAlign: "left" }}>km</th>
              <th style={celda}>pendiente</th>
              {conViento && <th style={celda}>viento</th>}
              <th style={celda}>{generica ? "esfuerzo" : "ritmo /km"}</th>
              {!generica && (
                <th className={`${id}-t`} style={celda}>
                  tiempo
                </th>
              )}
              {conHora && <th style={celda}>hacia</th>}
            </tr>
          </thead>
          <tbody>
            {plan.tramos.map((tr, i) => (
              <tr key={i}>
                <td style={{ ...celda, textAlign: "left" }}>
                  <span style={{ ...chip(FONDO_DEL_TRAMO[tr.tipo]), border: `1px solid ${GRIS}`, width: 8, height: 8 }} />
                  {fmtKm(tr.desde_km)}–{fmtKm(tr.hasta_km)}
                </td>
                <td style={celda}>
                  {tr.tipo === "llano" ? "" : `${NOMBRE_DEL_TIPO[tr.tipo]} `}
                  {tr.pendiente_pct > 0 ? "+" : ""}
                  {(tr.pendiente_pct || 0).toLocaleString("es-ES")} %
                </td>
                {conViento && (
                  <td style={celda}>
                    {tr.viento ? (
                      <>
                        {tr.viento !== "flojo" && <span style={chip(COLOR_DEL_VIENTO[tr.viento])} />}
                        {CORTO_DEL_VIENTO[tr.viento]}
                        {tr.viento === "cara" || tr.viento === "favor" ? ` ${Math.abs(tr.de_cara_kmh ?? 0)}` : tr.viento === "lado" ? ` ${tr.viento_kmh ?? ""}` : ""}
                        {!generica && tr.viento_s_km !== 0 ? ` (${tr.viento_s_km > 0 ? "+" : "−"}${Math.abs(tr.viento_s_km)} s)` : ""}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
                <td style={{ ...celda, fontWeight: 700 }}>{generica ? fmtPct(((tr.s_km - medio) / medio) * 100) : fmtRitmo(tr.s_km)}</td>
                {!generica && (
                  <td className={`${id}-t`} style={celda}>
                    {fmtTiempo(tr.tiempo_s)}
                  </td>
                )}
                {conHora && <td style={celda}>{tr.hora ?? "—"}</td>}
              </tr>
            ))}
            {!generica && (
              <tr>
                <td style={{ ...celda, textAlign: "left", fontWeight: 700, borderBottom: "none", whiteSpace: "normal" }} colSpan={6}>
                  Meta: {fmtTiempo(plan.objetivo_s)}
                  {plan.banda_s > 0 ? `, entre ${fmtTiempo(plan.objetivo_s - plan.banda_s)} y ${fmtTiempo(plan.objetivo_s + plan.banda_s)}` : ""}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <figcaption style={{ fontSize: 10, lineHeight: 1.4, color: GRIS }}>
        {generica
          ? "La forma de un esfuerzo parejo: más lento donde sube o el viento pega de cara, más rápido donde baja o empuja. Tu ritmo de cada tramo, en tu informe."
          : `Tu objetivo repartido por lo que cuesta correr cada tramo: la pendiente y el viento a tu paso${plan.llano ? " (llano y sin viento que marque: ritmo constante)" : ""}. La suma de los tramos es tu meta.`}{" "}
        {notaDelViento ? `${notaDelViento} ` : ""}
        {vientoQueFalta ? `${vientoQueFalta} ` : ""}
        Modelo: {plan.modelo.map((m) => `${m.cita} (doi:${m.doi})`).join("; ")}.
      </figcaption>
    </figure>
  );
}
