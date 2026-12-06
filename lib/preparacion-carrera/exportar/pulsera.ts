/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/pulsera.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * LA PULSERA DE CARRERA (PROPUESTA-MEJORAS-2026-11-30 A1): tiras de 3 cm de alto para
 * recortar y llevar en la muñeca, dibujadas en MILÍMETROS REALES (SVG con `viewBox` en
 * mm dentro de una hoja A4 apaisada con `@page`): impresas al 100 % miden lo que dicen.
 * Una regla de 5 cm en la hoja lo comprueba.
 *
 *   · LA DE RITMO: una columna por paso del informe (`cifras.plan.pasos`): el km, el
 *     tiempo de carrera rápido y lento, la hora del día desde su salida y, si el ritmo
 *     cambia por desnivel, el ritmo del tramo en ese km («6:02–06», `ritmoDelPaso`), con
 *     letra de `TAM_RITMO_DEL_PASO` (≥ 7 pt impreso, QA 1-dic: a 5 pt no se leía): las
 *     columnas se ensanchan lo que pida ese texto y, si no caben, van en más tiras (el
 *     largo de la tira es el de su talla, siempre). Con un solo ritmo, en la cabecera.
 *   · LA DE TOMAS: una columna por toma (oscura: km, producto por letra, g, cafeína y si
 *     va con agua) y por puesto sin toma (clara: lo que da). La toma de antes de la
 *     salida, la primera: «−0:10», su letra, sus g y «tu agua». La leyenda de las letras,
 *     en la cabecera. Si no caben, en dos tiras.
 *
 * TALLAS (`TALLAS`): el largo es la muñeca más la solapa para pegar (`SOLAPA_MM`, marcada
 * y sin texto). Tres, para muñecas de hasta 15 cm, de 15 a 17,5 y de más.
 *
 * Puro: devuelve SVG y el documento HTML que se imprime o se guarda en PDF desde el
 * navegador. Lo llaman los botones «Para llevar»; test al lado.
 */
import { fmtReloj, fmtTiempoFinal } from "../rango";
import { fmtKm } from "../pintar-tomas";
import { horaDeLaPrevia, type PlanParaLlevar, type PreviaParaLlevar, type TomaParaLlevar } from "./plan-para-llevar";
import { fmtPaso, nombreCorto } from "./reloj";

export const ALTO_MM = 30;
export const SOLAPA_MM = 25;
const CABECERA_MM = 34;
const MARGEN_MM = 1.5;
/** Lo mínimo de una columna: la de ritmo lleva «1:23:36»; la de tomas, cifras cortas. */
const COLUMNA_MIN_MM = { ritmo: 11, tomas: 10 } as const;
/** La letra del ritmo de cada paso (mm): 2,6 mm ≈ 7,4 pt impreso al 100 % (1 pt = 0,3528 mm). */
export const TAM_RITMO_DEL_PASO = 2.6;
/** Lo que una columna deja a cada lado de su texto (mm). */
const AIRE_MM = 1.2;

export const TALLAS = {
  S: { largo_mm: 190, muneca: "hasta 15 cm" },
  M: { largo_mm: 215, muneca: "15–17,5 cm" },
  L: { largo_mm: 240, muneca: "más de 17,5 cm" },
} as const;
export type Talla = keyof typeof TALLAS;
export const ES_TALLA = (x: unknown): x is Talla => typeof x === "string" && x in TALLAS;

const FUENTE = "Helvetica, Arial, sans-serif";
/** Ancho medio de una letra de Helvetica en em (las cifras miden 0,556): para que nada se salga. */
const EM = 0.58;

export const escaparXml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** El tamaño (mm) con el que `texto` cabe en `ancho` (como mucho `tam`). */
export const tamanoQueCabe = (texto: string, ancho: number, tam: number): number => Math.min(tam, ancho / Math.max(1, [...texto].length * EM));

function texto(x: number, y: number, t: string, o: { tam: number; ancho?: number; peso?: number; color?: string; ancla?: "start" | "middle" }): string {
  const tam = o.ancho ? tamanoQueCabe(t, o.ancho, o.tam) : o.tam;
  return `<text x="${r(x)}" y="${r(y)}" font-size="${r(tam)}" font-weight="${o.peso ?? 400}" fill="${o.color ?? "#000"}" text-anchor="${o.ancla ?? "middle"}">${escaparXml(t)}</text>`;
}
const r = (x: number) => Math.round(x * 100) / 100;

/** «9:53–54» (la misma hora), «9:58–10:02», «9:53». */
export function horaCorta(h: { desde: string; hasta: string } | null): string {
  if (!h) return "";
  const sin0 = (s: string) => s.replace(/^0(\d):/, "$1:");
  const [hd] = h.desde.split(":");
  const [hh, mh] = h.hasta.split(":");
  if (h.desde === h.hasta) return sin0(h.desde);
  return hd === hh ? `${sin0(h.desde)}–${mh}` : `${sin0(h.desde)}–${sin0(h.hasta)}`;
}

/** «5:34–5:48» o «5:34». */
export const ritmoCorto = (r: { rapido: number; lento: number }): string => (fmtPaso(r.rapido) === fmtPaso(r.lento) ? fmtPaso(r.rapido) : `${fmtPaso(r.rapido)}–${fmtPaso(r.lento)}`);

/** El ritmo de un paso en la columna, corto como la hora: «6:02–06» (el mismo minuto), «5:58–6:04» o «5:34». */
export function ritmoDelPaso(r: { rapido: number; lento: number }): string {
  const [a, b] = [fmtPaso(r.rapido), fmtPaso(r.lento)];
  if (a === b) return a;
  const [ma, sa] = a.split(":");
  const [mb, sb] = b.split(":");
  return ma === mb && sa !== sb ? `${a}–${sb}` : `${a}–${b}`;
}

interface Tira {
  titulo: string;
  svg: string;
}

function marco(largo: number, cuerpo: string, titulo: string): string {
  const solapa = largo - SOLAPA_MM;
  const rayas = Array.from({ length: Math.floor((SOLAPA_MM - 5) / 3) }, (_, i) => `<line x1="${r(solapa + 1 + i * 3)}" y1="1" x2="${r(solapa + 1 + i * 3 + 3)}" y2="${ALTO_MM - 1}" stroke="#d0d0d0" stroke-width="0.3"/>`).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largo}mm" height="${ALTO_MM}mm" viewBox="0 0 ${largo} ${ALTO_MM}" font-family="${FUENTE}" role="img" aria-label="${escaparXml(titulo)}">` +
    `<rect x="0" y="0" width="${largo}" height="${ALTO_MM}" fill="#fff"/>` +
    rayas +
    texto(solapa + SOLAPA_MM / 2, ALTO_MM / 2 + 1, "pega aquí", { tam: 2.2, color: "#9a9a9a" }) +
    `<line x1="${solapa}" y1="0" x2="${solapa}" y2="${ALTO_MM}" stroke="#bdbdbd" stroke-width="0.25" stroke-dasharray="1 1"/>` +
    cuerpo +
    `<rect x="0.1" y="0.1" width="${largo - 0.2}" height="${ALTO_MM - 0.2}" fill="none" stroke="#000" stroke-width="0.2" stroke-dasharray="2 1.2"/>` +
    `</svg>`
  );
}

/** La cabecera de la izquierda: hasta 6 líneas. */
function cabecera(lineas: Array<{ t: string; tam: number; peso?: number }>): string {
  const ancho = CABECERA_MM - 2 * MARGEN_MM - 1;
  let y = 4.6;
  const fuera: string[] = [];
  for (const l of lineas) {
    const tam = tamanoQueCabe(l.t, ancho, l.tam);
    fuera.push(texto(MARGEN_MM + 0.5, y, l.t, { tam, peso: l.peso ?? 400, ancla: "start" }));
    y += Math.max(tam * 1.32, 3);
  }
  return fuera.join("") + `<line x1="${CABECERA_MM}" y1="2" x2="${CABECERA_MM}" y2="${ALTO_MM - 2}" stroke="#000" stroke-width="0.35"/>`;
}

const anchoUtil = (largo: number) => largo - SOLAPA_MM - CABECERA_MM - MARGEN_MM;

/** Las tiras de RITMO (vacío sin pasos). */
export function tirasDeRitmo(plan: PlanParaLlevar, talla: Talla): Tira[] {
  if (plan.pasos.length === 0) return [];
  const largo = TALLAS[talla].largo_mm;
  const unRitmo = plan.tramos.length <= 1;
  // Con ritmo por tramos, la columna mide al menos lo que pide su ritmo a `TAM_RITMO_DEL_PASO`.
  const letras = unRitmo ? 0 : Math.max(0, ...plan.tramos.map((t) => [...ritmoDelPaso(t.s_km)].length));
  const columna = Math.max(COLUMNA_MIN_MM.ritmo, letras * EM * TAM_RITMO_DEL_PASO + AIRE_MM + 0.05);
  const lotes = enLotes(plan.pasos, Math.max(1, Math.floor(anchoUtil(largo) / columna)));
  return lotes.map((pasos, n) => {
    const w = anchoUtil(largo) / pasos.length;
    const cab = cabecera([
      { t: nombreCorto(plan.carrera.nombre, 18), tam: 2.9, peso: 700 },
      { t: `Salida ${plan.salida.hora ?? "—"}${plan.salida.oleada ? ` · oleada ${plan.salida.oleada}` : ""}`, tam: 2.3 },
      ...(plan.tiempo_s ? [{ t: `Meta ${fmtTiempoFinal(plan.tiempo_s)}`, tam: 2.3 }] : []),
      ...(unRitmo && plan.tramos[0] ? [{ t: `Ritmo ${ritmoCorto(plan.tramos[0].s_km)} /km`, tam: 2.3, peso: 700 }] : []),
      ...(lotes.length > 1 ? [{ t: `Ritmo ${n + 1}/${lotes.length}`, tam: 2 }] : []),
    ]);
    const cols = pasos
      .map((p, i) => {
        const x0 = CABECERA_MM + i * w;
        const cx = x0 + w / 2;
        const aw = w - AIRE_MM;
        const km = p.tipo === "meta" ? "META" : p.tipo === "media" ? `½ ${fmtKm(p.km)}` : fmtKm(p.km);
        const tramo = plan.tramos.find((t) => p.km > t.desde_km && p.km <= t.hasta_km + 1e-6) ?? null;
        const raya = i > 0 ? `<line x1="${r(x0)}" y1="2.5" x2="${r(x0)}" y2="${ALTO_MM - 2.5}" stroke="#9a9a9a" stroke-width="0.2"/>` : "";
        const fondo = p.tipo === "km" ? "" : `<rect x="${r(x0 + 0.3)}" y="0.6" width="${r(w - 0.6)}" height="5.6" fill="#000"/>`;
        return (
          raya +
          fondo +
          texto(cx, 5, km, { tam: 3.4, ancho: aw, peso: 700, color: p.tipo === "km" ? "#000" : "#fff" }) +
          texto(cx, unRitmo ? 13 : 12, fmtReloj(p.tiempo_s.rapido), { tam: 3.4, ancho: aw, peso: 700 }) +
          texto(cx, unRitmo ? 18 : 16.6, fmtReloj(p.tiempo_s.lento), { tam: 2.4, ancho: aw, color: "#444" }) +
          texto(cx, unRitmo ? 25.6 : 22.4, horaCorta(p.hora), { tam: unRitmo ? 3 : 2.7, ancho: aw, peso: 700 }) +
          (!unRitmo && tramo ? texto(cx, 27.6, ritmoDelPaso(tramo.s_km), { tam: TAM_RITMO_DEL_PASO, ancho: aw, peso: 700, color: "#222" }) : "")
        );
      })
      .join("");
    const titulo = `Pulsera de ritmo${lotes.length > 1 ? ` ${n + 1} de ${lotes.length}` : ""}`;
    return { titulo, svg: marco(largo, cab + cols, titulo) };
  });
}

/** Lo de la tira de tomas, por km: la de antes de la salida, las tomas y los puestos sin toma. */
type ColumnaDeTomas =
  | { tipo: "previa"; previa: PreviaParaLlevar; orden: number }
  | { tipo: "toma"; toma: TomaParaLlevar; orden: number }
  | { tipo: "puesto"; km: number; da: string; orden: number };

const DA: Record<string, string> = { agua: "agua", isotonica: "iso", gel: "gel", solido: "sólido" };

export function columnasDeTomas(plan: PlanParaLlevar): ColumnaDeTomas[] {
  const cols: ColumnaDeTomas[] = plan.tomas.map((t) => ({ tipo: "toma", toma: t, orden: t.tramo === "bici" ? -1e6 + (t.km ?? t.min.min / 100) : (t.km ?? 1e5 + t.min.min) }));
  for (const p of plan.puestos) if (!p.con_toma) cols.push({ tipo: "puesto", km: p.km, da: p.da.map((d) => DA[d] ?? d).join("·"), orden: p.km });
  if (plan.previa) cols.push({ tipo: "previa", previa: plan.previa, orden: -2e6 });
  return cols.sort((a, b) => a.orden - b.orden);
}

/** Las tiras de TOMAS (vacío sin tomas). */
export function tirasDeTomas(plan: PlanParaLlevar, talla: Talla): Tira[] {
  if (plan.tomas.length === 0 && !plan.previa) return [];
  const largo = TALLAS[talla].largo_mm;
  const lotes = enLotes(columnasDeTomas(plan), Math.max(1, Math.floor(anchoUtil(largo) / COLUMNA_MIN_MM.tomas)));
  const leyenda = plan.productos.map((p) => ({ t: `${p.letra} ${p.nombre}`, tam: plan.productos.length > 3 ? 1.9 : 2.2 }));
  return lotes.map((cols, n) => {
    const w = anchoUtil(largo) / cols.length;
    const cab = cabecera([{ t: lotes.length > 1 ? `Tomas ${n + 1}/${lotes.length}` : "Tomas", tam: 2.9, peso: 700 }, ...(leyenda.length > 5 ? [...leyenda.slice(0, 4), { t: `y ${leyenda.length - 4} más: en el informe`, tam: 1.9 }] : leyenda)]);
    const cuerpo = cols
      .map((c, i) => {
        const x0 = CABECERA_MM + i * w;
        const cx = x0 + w / 2;
        const aw = w - 1.4;
        if (c.tipo === "puesto") {
          return (
            (i > 0 ? `<line x1="${r(x0)}" y1="2.5" x2="${r(x0)}" y2="${ALTO_MM - 2.5}" stroke="#9a9a9a" stroke-width="0.2"/>` : "") +
            texto(cx, 5.4, fmtKm(c.km), { tam: 3, ancho: aw, peso: 700, color: "#555" }) +
            texto(cx, 13, "puesto", { tam: 2, ancho: aw, color: "#777" }) +
            c.da
              .split("·")
              .map((d, k) => texto(cx, 18 + k * 3.4, d, { tam: 2.3, ancho: aw, color: "#555" }))
              .join("")
          );
        }
        const oscura = `<rect x="${r(x0 + 0.4)}" y="0.6" width="${r(w - 0.8)}" height="${ALTO_MM - 1.2}" rx="1" fill="#000"/>`;
        if (c.tipo === "previa") {
          const v = c.previa;
          return (
            oscura +
            texto(cx, 5.4, horaDeLaPrevia(v), { tam: 3.2, ancho: aw, peso: 700, color: "#fff" }) +
            texto(cx, 14, v.letra, { tam: 6.2, ancho: aw, peso: 700, color: "#fff" }) +
            texto(cx, 19.6, `${v.g} g`, { tam: 2.6, ancho: aw, peso: 700, color: "#fff" }) +
            (v.cafeina_mg > 0 ? texto(cx, 23.6, `${v.cafeina_mg} mg caf`, { tam: 2.1, ancho: aw, color: "#fff" }) : "") +
            texto(cx, 27.6, "tu agua", { tam: 2.1, ancho: aw, color: "#fff" })
          );
        }
        const t = c.toma;
        const km = t.km_texto ?? (t.tramo === "bici" ? `bici ${Math.floor(t.min.min / 60)}:${String(t.min.min % 60).padStart(2, "0")}` : `min ${t.min.min}`);
        return (
          oscura +
          texto(cx, 5.4, km, { tam: 3.2, ancho: aw, peso: 700, color: "#fff" }) +
          texto(cx, 14, t.letra, { tam: 6.2, ancho: aw, peso: 700, color: "#fff" }) +
          texto(cx, 19.6, `${t.g} g`, { tam: 2.6, ancho: aw, peso: 700, color: "#fff" }) +
          (t.cafeina_mg > 0 ? texto(cx, 23.6, `${t.cafeina_mg} mg caf`, { tam: 2.1, ancho: aw, color: "#fff" }) : "") +
          (t.agua !== null ? texto(cx, 27.6, t.agua ? "con agua" : "sin agua", { tam: 2.1, ancho: aw, color: "#fff" }) : "")
        );
      })
      .join("");
    const titulo = `Pulsera de tomas${lotes.length > 1 ? ` ${n + 1} de ${lotes.length}` : ""}`;
    return { titulo, svg: marco(largo, cab + cuerpo, titulo) };
  });
}

/** Parte una lista en lotes iguales de como mucho `max`. */
export function enLotes<T>(xs: readonly T[], max: number): T[][] {
  if (xs.length === 0) return [];
  const n = Math.ceil(xs.length / max);
  const base = Math.floor(xs.length / n);
  const extra = xs.length % n;
  const fuera: T[][] = [];
  let i = 0;
  for (let k = 0; k < n; k++) {
    const por = base + (k < extra ? 1 : 0);
    fuera.push(xs.slice(i, i + por));
    i += por;
  }
  return fuera;
}

export function tirasDeLaPulsera(plan: PlanParaLlevar, talla: Talla): Tira[] {
  return [...tirasDeRitmo(plan, talla), ...tirasDeTomas(plan, talla)];
}

/**
 * La hoja para imprimir (A4 apaisado): las tiras de la talla, dos copias de cada una
 * (una de repuesto) mientras quepan, y una regla de 5 cm para comprobar la escala.
 * `imprimir`: llama a `print()` al cargar (desde el botón; el QA lo apaga).
 */
export function hojaDeLaPulsera(plan: PlanParaLlevar, talla: Talla, o: { imprimir?: boolean } = {}): string {
  const tiras = tirasDeLaPulsera(plan, talla);
  const ALTO_UTIL = 210 - 2 * 8 - 14;
  const cabenCopias = Math.max(1, Math.floor((ALTO_UTIL + 4) / ((ALTO_MM + 4) * Math.max(1, tiras.length))));
  const copias = Math.min(2, cabenCopias);
  const filas: string[] = [];
  for (let c = 0; c < copias; c++) for (const t of tiras) filas.push(`<div class="tira">${t.svg}</div>`);
  const titulo = `Pulsera · ${plan.carrera.nombre}`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaparXml(titulo)}</title><style>
@page { size: A4 landscape; margin: 8mm; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; color: #000; font-family: ${FUENTE}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.hoja { width: 281mm; padding: 0; }
.pie { display: flex; align-items: center; gap: 6mm; height: 10mm; font-size: 3mm; }
.regla { display: inline-block; width: 50mm; height: 2.5mm; border: 0.3mm solid #000; border-top: 0; }
.tira { margin: 0 0 4mm 0; height: ${ALTO_MM}mm; line-height: 0; }
.tira svg { display: block; }
@media screen { body { padding: 8mm; } }
</style></head><body><div class="hoja">
<div class="pie"><strong>${escaparXml(plan.carrera.nombre)}</strong><span>Talla ${talla} · muñeca ${escaparXml(TALLAS[talla].muneca)} · imprime a tamaño real (100 %)</span><span class="regla" aria-label="5 cm"></span><span>5 cm</span></div>
${filas.join("\n")}
</div>${o.imprimir ? `<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},250)})</script>` : ""}</body></html>`;
}
