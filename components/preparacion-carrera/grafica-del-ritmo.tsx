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
 * en el navegador y al imprimir. Lo pintan el informe personal (`informe-carrera.tsx`: el A4
 * y Nexo) y la guía (`guia-carrera.tsx`).
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import { colorDelPuesto } from "@/lib/preparacion-carrera/colores-de-avituallamiento";
import { RITMO_FRENTE_A_TU_MEDIA } from "@/lib/preparacion-carrera/palabras-del-corredor";
import type { PlanDeRitmo, TipoDeTramo, VientoDelTramo } from "@/lib/preparacion-carrera/plan-de-ritmo";

const TINTA = "#121a26";
const GRIS = "#5b6270";
const LINEA = "#7d5f2c";
const RITMO = "#1f3b63";
/**
 * LOS COLORES DE CADA TRAMO, en UN sitio (la gráfica y el mapa del recorrido, `mapa-de-la-carrera.tsx`):
 * el `fondo` claro, detrás del ritmo en la gráfica; el `trazo`, el de la línea del recorrido en el
 * mapa y el de la base del perfil en la gráfica (la misma tira de color en los dos: así se casan).
 */
export const COLOR_DEL_TRAMO: Record<TipoDeTramo, { fondo: string; trazo: string }> = {
  // La subida en CIRUELA (juez 4-dic, I4): el ocre de antes y la teja del viento de cara casi no se distinguían, y el
  // corredor que pasaba de la guía (viento) al plan (pendiente) leía el mapa al revés. Ningún color dice dos cosas.
  subida: { fondo: "#ece3f2", trazo: "#7a4a9a" },
  bajada: { fondo: "#dfeaf2", trazo: "#3d74a0" },
  llano: { fondo: "#f7f5f0", trazo: TINTA },
};
const FONDO_DEL_TRAMO: Record<TipoDeTramo, string> = { subida: COLOR_DEL_TRAMO.subida.fondo, bajada: COLOR_DEL_TRAMO.bajada.fondo, llano: COLOR_DEL_TRAMO.llano.fondo };
export const COLOR_DEL_VIENTO: Record<Exclude<VientoDelTramo, "flojo">, string> = { cara: "#b4532a", favor: "#2f7d4f", lado: "#9a9ea6" };

/**
 * QUÉ COLOREA LA LÍNEA DEL RECORRIDO con los tramos del ritmo, en UN sitio: el mapa del PDF
 * (`mapa-de-la-carrera.tsx`) y el interactivo de Nexo (`mapa-vivo-del-recorrido.tsx`). Decisión
 * del dueño (4-dic, Sevilla: «la línea va toda en negro»): con viento que marque en ALGÚN tramo,
 * el VIENTO en todo el recorrido (de cara en teja, a favor en verde, de lado en gris; flojo o sin
 * dato, en tinta: los colores de su leyenda). Sin viento que marque, la PENDIENTE
 * (`COLOR_DEL_TRAMO`). Nunca las dos a la vez (la pendiente ya la dibuja la gráfica, la tira de su
 * perfil), y ningún color dice dos cosas: la subida va en ciruela, no en un ocre que se confunda con la
 * teja del viento de cara (juez de producto, 4-dic).
 */
export type TrazoDelRecorrido = "viento" | "pendiente";

export const COLOR_DEL_TRAZO: { viento: Record<VientoDelTramo, string>; pendiente: Record<TipoDeTramo, string> } = {
  viento: { ...COLOR_DEL_VIENTO, flojo: TINTA },
  pendiente: { subida: COLOR_DEL_TRAMO.subida.trazo, bajada: COLOR_DEL_TRAMO.bajada.trazo, llano: COLOR_DEL_TRAMO.llano.trazo },
};

export function trazoDelRecorrido(tramos: ReadonlyArray<{ viento: VientoDelTramo | null }>): TrazoDelRecorrido {
  return tramos.some((t) => t.viento && t.viento !== "flojo") ? "viento" : "pendiente";
}

export function colorDelTrazo(tr: { tipo: TipoDeTramo; viento: VientoDelTramo | null }, por: TrazoDelRecorrido): string {
  return por === "viento" ? COLOR_DEL_TRAZO.viento[tr.viento ?? "flojo"] : COLOR_DEL_TRAZO.pendiente[tr.tipo];
}
const NOMBRE_DEL_VIENTO: Record<VientoDelTramo, string> = { cara: "de cara", favor: "a favor", lado: "de lado", flojo: "flojo" };
const CORTO_DEL_VIENTO: Record<VientoDelTramo, string> = { cara: "cara", favor: "a favor", lado: "lado", flojo: "flojo" };
const NOMBRE_DEL_TIPO: Record<TipoDeTramo, string> = { subida: "sube", bajada: "baja", llano: "llano" };
/** Lo mínimo que enseña el eje de altitud (m): una carrera llana se tiene que VER llana. */
const EJE_MINIMO_M = 40;
/**
 * El alto de las bandas (unidades del lienzo), según lo que tengan dentro (QA 4-dic: en un
 * recorrido llano la gráfica quedaba medio vacía). El ritmo: alto con escalones, bajo si es
 * parejo de principio a fin (una sola raya). El perfil: del más bajo (sin perfil, solo la base
 * con los puestos) al más alto (desde `RELIEVE_PARA_TODO_EL_ALTO_M` de desnivel entre el punto
 * más bajo y el más alto); el eje sigue siendo de al menos `EJE_MINIMO_M`: lo llano se ve llano.
 */
const ALTO_DEL_RITMO = { escalones: 64, parejo: 36 } as const;
const ALTO_DEL_PERFIL = { sin: 14, minimo: 34, maximo: 78 } as const;
const RELIEVE_PARA_TODO_EL_ALTO_M = 80;
/** Lo que mide de ancho un texto (unidades del lienzo): la letra de la página, en cifras, ~0,6 em por carácter. */
const anchoDelTexto = (texto: string, letra: number) => texto.length * letra * 0.6;

/** El viento de un tramo en corto, para su banda y para el mapa: la flecha (de cara ↓, a favor ↑, de lado ↔) y sus km/h; flojo o sin dato, nada. */
export function vientoDelTramo(tr: Pick<PlanDeRitmo["tramos"][number], "viento" | "viento_kmh" | "de_cara_kmh">): { tipo: Exclude<VientoDelTramo, "flojo">; flecha: string; kmh: number | null } | null {
  if (!tr.viento || tr.viento === "flojo") return null;
  const kmh = tr.viento === "lado" ? tr.viento_kmh : Math.abs(tr.de_cara_kmh ?? 0);
  return { tipo: tr.viento, flecha: tr.viento === "cara" ? "↓" : tr.viento === "favor" ? "↑" : "↔", kmh: kmh ?? null };
}

/** La etiqueta de un tramo (la de su escalón en la gráfica y la de su trozo en el mapa): su ritmo, o en la guía, el esfuerzo sobre el medio. */
export function etiquetaDelTramo(tr: { s_km: number }, medio: number, generica: boolean): string {
  return generica ? fmtPct(((tr.s_km - medio) / medio) * 100) : fmtRitmo(tr.s_km);
}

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
  horasTodas: boolean;
}

const ANCHO: Medidas = { W: 640, izq: 40, der: 12, letra: 11, kmCada: 5, horasTodas: true };
const ESTRECHO: Medidas = { W: 360, izq: 36, der: 8, letra: 12, kmCada: 10, horasTodas: false };

function Dibujo({ plan, pasos = [], puestos = [], tomas = [], generica = false, M }: PropsDeLaGrafica & { M: Medidas }) {
  const total = plan.distancia_km ?? plan.tramos.at(-1)?.hasta_km ?? 0;
  const T = plan.objetivo_s ?? 0;
  const medio = total > 0 ? T / total : 0;
  const { W, der, letra } = M;
  // Las filas: ritmo, viento, perfil, km y horas.
  const conViento = plan.tramos.some((t) => t.viento !== null);
  // En la guía la etiqueta del medio es la palabra «medio» (no un ritmo): el margen, lo que ocupa.
  // Con viento, su rótulo «viento» entero a la izquierda de su banda (Nexo a 412 px, 6-dic: se cortaba la «v»).
  const izqBase = generica ? Math.max(M.izq, Math.ceil(letra * 3.6)) : M.izq;
  const izq = conViento ? Math.max(izqBase, Math.ceil(anchoDelTexto("viento", letra) * 0.87) + 6) : izqBase;
  const x = (k: number) => izq + (k / total) * (W - izq - der);
  const conHoras = !generica && pasos.some((p) => p.hora);

  // El ritmo: en s/km (personal) o en % sobre el medio (guía). Más rápido, más arriba.
  const valor = (s: number) => (generica ? ((s - medio) / medio) * 100 : s);
  const valores = plan.tramos.map((t) => valor(t.s_km));
  const parejo = valores.every((v) => Math.abs(v - valor(medio)) < 0.5);

  // El perfil: cuánto sube y baja de verdad (para el alto de su banda).
  const puntos = plan.perfil.map(([k, m]) => ({ km: k, ele: m }));
  const hayPerfil = puntos.length >= 2;
  let min = 0;
  let max = 0;
  if (hayPerfil) {
    min = Math.min(...puntos.map((q) => q.ele));
    max = Math.max(...puntos.map((q) => q.ele));
  }
  const altoDelPerfil = !hayPerfil
    ? ALTO_DEL_PERFIL.sin
    : Math.round(ALTO_DEL_PERFIL.minimo + (ALTO_DEL_PERFIL.maximo - ALTO_DEL_PERFIL.minimo) * Math.min(1, (max - min) / RELIEVE_PARA_TODO_EL_ALTO_M));

  const ritmoArriba = 18;
  const ritmoAbajo = ritmoArriba + (parejo ? ALTO_DEL_RITMO.parejo : ALTO_DEL_RITMO.escalones);
  const vientoArriba = ritmoAbajo + 8;
  const vientoAlto = conViento ? 15 : 0;
  const perfilArriba = vientoArriba + vientoAlto + (conViento ? 8 : 0);
  const perfilAbajo = perfilArriba + altoDelPerfil;
  const kmY = perfilAbajo + letra + 4;
  const horasY = kmY + letra + 4;
  const H = (conHoras ? horasY : kmY) + 6;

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
  // Las dos marcas del eje del ritmo, en un valor REDONDO y pintadas en él (antes «−1 %» arriba y
  // «+2 %» abajo: −1,5 y +1,5 redondeados cada uno a su lado), hacia el medio para no salirse.
  const haciaElMedio = (v: number) => (v < valor(medio) ? Math.ceil(v) : Math.floor(v));
  const marcasDelRitmo = [...new Set([vmin + margen / 2, vmax - margen / 2].map(haciaElMedio))].filter((v) => Math.abs(yR(v) - yR(valor(medio))) > letra + 2);

  // La etiqueta de CADA tramo (QA 4-dic: en los tramos cortos no salía): encima de su escalón y,
  // si ahí pisa otra etiqueta o el escalón de otro tramo, debajo; si tampoco, corrida a un lado o
  // un punto más pequeña. Primero las de los tramos largos (las que mejor se leen en su sitio).
  type Caja = { x0: number; x1: number; y0: number; y1: number };
  const pisan = (a: Caja, b: Caja) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const escalonesComoCajas: Array<Caja & { i: number }> = plan.tramos.map((tr, i) => ({ i, x0: x(tr.desde_km), x1: x(tr.hasta_km), y0: yR(valor(tr.s_km)) - 1.5, y1: yR(valor(tr.s_km)) + 1.5 }));
  const techo = 2;
  const suelo = vientoArriba - 2;
  const puestas: Caja[] = [];
  const etiquetasDeTramo = plan.tramos
    .map((tr, i) => ({ i, tr, v: valor(tr.s_km), texto: etiquetaDelTramo(tr, medio, generica), ancho: x(tr.hasta_km) - x(tr.desde_km) }))
    .sort((a, b) => b.ancho - a.ancho)
    .map((e) => {
      const centro = (x(e.tr.desde_km) + x(e.tr.hasta_km)) / 2;
      const y = yR(e.v);
      for (const f of [letra, letra - 1]) {
        const w = anchoDelTexto(e.texto, f) + 2;
        const dentro = (cx: number) => Math.max(izq + w / 2, Math.min(W - der - w / 2, cx));
        const huecos = [0, -w / 2, w / 2, -w, w].map((d) => dentro(centro + d));
        for (const base of [y - 5, y + f + 3])
          for (const cx of huecos) {
            const caja: Caja = { x0: cx - w / 2, x1: cx + w / 2, y0: base - f * 0.78, y1: base + 1 };
            if (caja.y0 < techo || caja.y1 > suelo) continue;
            if (puestas.some((q) => pisan(q, caja)) || escalonesComoCajas.some((q) => q.i !== e.i && pisan(q, caja))) continue;
            puestas.push(caja);
            return { ...e, x: cx, y: base, letra: f };
          }
      }
      // Sin hueco libre (un tramo de pocos metros entre dos largos): encima, como antes.
      return { ...e, x: Math.max(izq, Math.min(W - der, centro)), y: y - 5, letra: letra - 1 };
    })
    .sort((a, b) => a.i - b.i);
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
      {marcasDelRitmo.map((v) => (
        <text key={`r${v}`} x={izq - 4} y={yR(v) + 3.5} textAnchor="end" {...t}>
          {etiquetaDelEje(v)}
        </text>
      ))}
      <path data-pieza="ritmo-v" d={verticales} fill="none" stroke={RITMO} strokeWidth="1.2" strokeOpacity=".6" />
      <path data-pieza="ritmo" d={escalones} fill="none" stroke={RITMO} strokeWidth="3" strokeLinecap="round" />
      {etiquetasDeTramo.map((e) => (
        <text key={`e${e.i}`} data-pieza="ritmo-etiqueta" x={e.x.toFixed(1)} y={e.y.toFixed(1)} textAnchor="middle" fontSize={e.letra} fontWeight={700} fill={TINTA} stroke={FONDO_DEL_TRAMO[e.tr.tipo]} strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
          {e.texto}
        </text>
      ))}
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
            const v = vientoDelTramo(tr);
            if (!v || !tr.viento || tr.viento === "flojo") return null;
            const ancho = x(tr.hasta_km) - x(tr.desde_km);
            const { kmh, flecha } = v;
            return (
              <g key={`v${i}`} data-pieza="viento">
                <rect x={x(tr.desde_km) + 0.5} y={vientoArriba} width={Math.max(0, ancho - 1)} height={vientoAlto} rx="2" fill={COLOR_DEL_VIENTO[tr.viento]} />
                {ancho >= 12 && (
                  <text x={x(tr.desde_km) + ancho / 2} y={vientoArriba + vientoAlto - 4} textAnchor="middle" fontSize={letra - 1} fontWeight={700} fill="#fff">
                    {ancho >= 62 ? `${flecha} ${NOMBRE_DEL_VIENTO[tr.viento]} ${kmh ?? ""}` : ancho >= 30 ? `${flecha} ${kmh ?? ""}` : flecha}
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
      {/* La base del perfil, con el color de cada tramo: el mismo que su trozo de línea en el mapa del recorrido. */}
      {plan.tramos.map((tr, i) => (
        <line key={`b${i}`} data-pieza="tramo" x1={x(tr.desde_km)} x2={x(tr.hasta_km)} y1={perfilAbajo} y2={perfilAbajo} stroke={COLOR_DEL_TRAMO[tr.tipo].trazo} strokeWidth={tr.tipo === "llano" ? 1 : 3} strokeOpacity={tr.tipo === "llano" ? 0.5 : 1} />
      ))}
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
export const VIENTO_EN_TU_PLAN = "El viento por tramos, a tu paso, lo tienes en «Tu plan de ritmo»: ya va metido en el ritmo de cada tramo.";

/** El texto de cuándo entra el viento (lo comparten la gráfica y los textos que la citan). */
export function textoDelVientoDelPlan(viento: PlanDeRitmo["viento"]): string | null {
  if (viento === "sin_prevision") return "Aún sin previsión: el plan va con el desnivel; el viento por tramos lo añade la previsión de dos días antes.";
  if (viento === "sin_trazado") return "Sin la línea del recorrido no se puede saber por dónde pega el viento: el plan va con el desnivel.";
  return null;
}

const chipDeLaLeyenda = (fondo: string) => ({ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: fondo, marginRight: 4, verticalAlign: "-1px" });

/**
 * LA LEYENDA DEL PLAN DE RITMO, en UN sitio: la de la gráfica y la del mapa del recorrido con sus
 * tramos (`mapa-de-la-carrera.tsx`). La raya del ritmo y los puestos y las tomas, solo donde se
 * pintan (la gráfica); los colores de los tramos y del viento, en las dos. Con `trazo` (los mapas),
 * solo lo que colorea su línea (`trazoDelRecorrido`): con el viento, sin la pendiente y con el tramo flojo.
 */
export function LeyendaDelRitmo({ plan, generica = false, conLaRaya = false, puestos = false, tomas = false, dentroDeUnPie = false, trazo }: { plan: Pick<PlanDeRitmo, "tramos">; generica?: boolean; conLaRaya?: boolean; puestos?: boolean; tomas?: boolean; /** Dentro del pie del mapa: una fila más de él (su letra), no un párrafo con la suya. */ dentroDeUnPie?: boolean; /** Lo que colorea la línea de un mapa (`trazoDelRecorrido`); sin él, la leyenda de la gráfica. */ trazo?: TrazoDelRecorrido }) {
  const chip = chipDeLaLeyenda;
  const Caja = dentroDeUnPie ? "span" : "p";
  const tipos = trazo === "viento" ? [] : (["subida", "bajada", "llano"] as const).filter((k) => plan.tramos.some((t) => t.tipo === k));
  const conFlojo = trazo === "viento" && plan.tramos.some((t) => !t.viento || t.viento === "flojo");
  return (
    <Caja data-parte="leyenda" style={dentroDeUnPie ? { display: "flex", flexWrap: "wrap", gap: "2px 10px" } : { margin: 0, fontSize: 10.5, lineHeight: 1.5, color: GRIS, display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
      {conLaRaya && (
        <span>
          <span style={{ ...chip(RITMO), height: 3, verticalAlign: "3px" }} />
          {generica ? "el ritmo de un esfuerzo parejo (más arriba, más rápido)" : "tu ritmo por tramo (más arriba, más rápido)"}
        </span>
      )}
      {tipos.length > 1 &&
        tipos.map((k) => (
          <span key={k}>
            <span style={{ ...chip(COLOR_DEL_TRAMO[k].trazo), height: 4, verticalAlign: "2px" }} />
            {k === "llano" ? "llano" : `tramo que ${NOMBRE_DEL_TIPO[k]}`}
          </span>
        ))}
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
          {conFlojo && (
            <span>
              <span style={chip(COLOR_DEL_TRAZO.viento.flojo)} />
              flojo
            </span>
          )}
        </>
      )}
      {puestos && (
        <span>
          <span style={{ ...chip(colorDelPuesto(["agua"])), borderRadius: 5 }} />
          puesto
        </span>
      )}
      {tomas && <span>◆ toma</span>}
    </Caja>
  );
}

export function GraficaDelRitmo(props: PropsDeLaGrafica) {
  const { plan, generica = false, className, notaDelViento } = props;
  if (!plan.aplica || plan.tramos.length === 0 || !plan.objetivo_s || !plan.distancia_km) return null;
  const total = plan.distancia_km;
  const medio = plan.objetivo_s / total;
  const conViento = plan.tramos.some((t) => t.viento !== null);
  const conHora = !generica && plan.tramos.some((t) => t.hora);
  const celda = { padding: "3px 6px", borderBottom: "1px solid #e2ded5", textAlign: "right" as const, whiteSpace: "nowrap" as const };
  const chip = chipDeLaLeyenda;
  const id = `grd-${Math.round(plan.objetivo_s)}-${plan.tramos.length}`;
  const vientoQueFalta = textoDelVientoDelPlan(plan.viento);
  return (
    <figure className={className} data-grafica="ritmo" style={{ margin: 0, display: "grid", gap: 6, minWidth: 0, containerType: "inline-size" }}>
      {/* Estrecho (el móvil, 375 px; juez 4-dic, I6: la hora salía cortada): sin la columna del tiempo, sin las palabras
          que repiten el color («sube», «(+6 s)») y con menos aire: la tabla cabe sin desplazarse. */}
      <style>{`.${id}-e{display:none}@container (max-width:440px){.${id}-a,.${id}-t,.${id}-l{display:none}.${id}-e{display:block}.${id}-tb th,.${id}-tb td{padding:3px 4px!important}}@media print{.${id}-a{display:block!important}.${id}-t{display:table-cell!important}.${id}-l{display:inline!important}.${id}-e{display:none!important}}`}</style>
      <div className={`${id}-a`} data-parte="dibujo">
        <Dibujo {...props} M={ANCHO} />
      </div>
      <div className={`${id}-e`} data-parte="dibujo">
        <Dibujo {...props} M={ESTRECHO} />
      </div>
      <LeyendaDelRitmo plan={plan} generica={generica} conLaRaya puestos={(props.puestos?.length ?? 0) > 0} tomas={(props.tomas?.length ?? 0) > 0} />
      <div data-parte="tabla" style={{ overflowX: "auto", minWidth: 0 }}>
        <table className={`${id}-tb`} style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: 1.3, color: TINTA, fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr style={{ color: GRIS, fontSize: 10 }}>
              <th style={{ ...celda, textAlign: "left" }}>km</th>
              <th style={celda}>pendiente</th>
              {conViento && <th style={celda}>viento</th>}
              <th style={celda}>
                {generica ? (
                  RITMO_FRENTE_A_TU_MEDIA
                ) : (
                  <>
                    ritmo<span className={`${id}-l`}> /km</span>
                  </>
                )}
              </th>
              {!generica && (
                <th className={`${id}-t`} style={celda}>
                  tiempo
                </th>
              )}
              {conHora && <th style={celda}>hora</th>}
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
                  {tr.tipo === "llano" ? "" : <span className={`${id}-l`}>{`${NOMBRE_DEL_TIPO[tr.tipo]} `}</span>}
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
                        {!generica && tr.viento_s_km !== 0 ? <span className={`${id}-l`}>{` (${tr.viento_s_km > 0 ? "+" : "−"}${Math.abs(tr.viento_s_km)} s)`}</span> : ""}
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
