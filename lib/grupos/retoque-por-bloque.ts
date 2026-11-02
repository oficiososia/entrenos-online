/**
 * retoque-por-bloque.ts — LOS RETOQUES DE UN NADO, BLOQUE A BLOQUE, en la
 * vista previa de «Duplicar semana» del grupo (2-nov-2026, «en el agua su
 * palanca son MÁS REPETICIONES: 8x150 → 10x150»). Los retoques de siempre
 * (`controlesDeLaCopia`, retoque-de-la-copia.ts) solo tocan la serie
 * PRINCIPAL y, en un nado de varios bloques de TrainingPeaks, a menudo no
 * encuentran ninguna: el editor se quedaba sin ±. Aquí cada bloque del texto
 * tiene su control y él elige a cuál le toca:
 *
 *   - una SERIE («8x150/20"», «4x(100 Z2/50 Z4)»): − / + una repetición;
 *   - una PIEZA suelta («400 crol Z1», «+ 200 suave»): − / + metros en el
 *     grano del trozo (`granoAlEscalar`: 25 hasta 100, 50 hasta 400, 100 después).
 *
 * Cada toque reescribe SOLO esa cifra del texto (la cabecera del Libre se
 * conserva). La distancia es la que llevaba MÁS lo que cambia ese bloque
 * (una repetición = los metros de una vuelta; una pieza = su diferencia): no
 * se relee el texto entero, que confunde un ritmo «a 1'45/100» con 100 m o no
 * lee un grupo. Sin distancia de partida, no la inventa. La duración se escala
 * en proporción. No se ofrecen: la línea «Total …», una cifra de un ritmo o de
 * un descanso, ni el reparto dentro del paréntesis de una serie. El resultado
 * es un `Retoque` como los demás: viaja por la MISMA edición «texto». Lo pinta
 * `components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx`
 * (`RetoquesRapidos`). PURO.
 */

import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { granoAlEscalar } from "@/lib/workouts/grano";
import type { CopiaARetocar, Retoque } from "./retoque-de-la-copia";

export interface BloqueARetocar {
  /** Estable mientras se retoca: su tipo y su orden en el texto («series1»). */
  clave: string;
  tipo: "series" | "pieza";
  /** Cómo se reconoce: «8x150/20"», «400 crol». */
  etiqueta: string;
  /** Las repeticiones (series) o los metros (pieza) que lleva. */
  valor: number;
  menos: Retoque | null;
  mas: Retoque | null;
}

const SERIE = /(\d{1,3})\s*[xX×]\s*(?=[(\d])/g;
const PIEZA = /(^|[ \t(+,;])(\d{3,4})(?![\dxX×'"’″′:,./])/gm;
/** «1'45/100», «1:45/100m»: un ritmo, no metros. */
const RITMO = /\d+\s*['’′:]\s*\d*\s*\/\s*\d+\s*m?/g;
/** «/20"», «/1'»: un descanso. */
const DESCANSO = /\/\s*\d+\s*["”″'’′]/g;

/** Los metros de UNA vuelta de una serie: su trozo («8x150») o lo que suman las piezas de su paréntesis. */
function metrosDeUnaVuelta(cuerpo: string, finDeVeces: number): number | null {
  const resto = cuerpo.slice(finDeVeces);
  const simple = /^\s*(\d{2,4})(?![\d'"’″′:])/.exec(resto);
  if (simple) return Number(simple[1]);
  if (!resto.trimStart().startsWith("(")) return null;
  const abre = resto.indexOf("(");
  let nivel = 0;
  let cierra = -1;
  for (let i = abre; i < resto.length; i += 1) {
    if (resto[i] === "(") nivel += 1;
    else if (resto[i] === ")" && --nivel === 0) {
      cierra = i;
      break;
    }
  }
  if (cierra < 0) return null;
  const dentro = resto.slice(abre + 1, cierra).replace(RITMO, " ").replace(DESCANSO, " ");
  const metros = [...dentro.matchAll(/(?<![\dZz])(\d{2,4})(?![\d'"’″′:xX×])/g)].map((m) => Number(m[1])).filter((n) => n >= 25 && n % 25 === 0);
  return metros.length > 0 ? metros.reduce((a, b) => a + b, 0) : null;
}

/** El trozo del texto que nombra un bloque: desde su cifra hasta el siguiente espacio, sin saltar de línea. */
function etiquetaDesde(cuerpo: string, inicio: number, fin: number): string {
  let f = fin;
  while (f < cuerpo.length && !/\s/.test(cuerpo[f]!)) f += 1;
  // «400 crol»: la pieza con su primera palabra (en su misma línea).
  if (f === fin) {
    const m = /^[ \t]+([^\s\d][^\s]*)/.exec(cuerpo.slice(f));
    if (m) f += m[0].length;
  }
  const t = cuerpo.slice(inicio, f).trim().replace(/[,;]$/, "");
  return t.length > 18 ? `${t.slice(0, 17)}…` : t;
}

/** ¿La cifra en `i` va dentro del paréntesis abierto de su línea (el reparto de una serie)? */
function dentroDeUnParentesis(linea: string): boolean {
  let nivel = 0;
  for (const ch of linea) {
    if (ch === "(") nivel += 1;
    else if (ch === ")") nivel = Math.max(0, nivel - 1);
  }
  return nivel > 0;
}

/** Los bloques de un nado y lo que deja cada − / +. `[]` si no es un nado o no hay nada que retocar. PURA. */
export function bloquesDelNado(c: CopiaARetocar): BloqueARetocar[] {
  if (c.disciplina !== "natacion") return [];
  const texto = (c.texto ?? "").trim();
  if (!texto) return [];
  const libre = partirLibre(texto);
  const cuerpo = libre.cuerpo;
  const distanciaM = c.distanciaM ?? null;
  const duracionS = c.duracionS ?? null;

  const reescribir = (inicio: number, largo: number, nuevo: number, deltaM: number | null): Retoque => {
    const nuevoCuerpo = `${cuerpo.slice(0, inicio)}${nuevo}${cuerpo.slice(inicio + largo)}`;
    const metros = distanciaM != null && deltaM != null ? distanciaM + deltaM : distanciaM;
    const factor = distanciaM && metros ? metros / distanciaM : 1;
    return {
      titulo: libre.volver(nuevoCuerpo),
      distanciaM: metros,
      duracionS: duracionS != null ? Math.round((duracionS * factor) / 60) * 60 : null,
    };
  };

  const lineaDe = (i: number) => {
    const ini = cuerpo.lastIndexOf("\n", i - 1) + 1;
    const fin = cuerpo.indexOf("\n", i);
    return { antes: cuerpo.slice(ini, i), entera: cuerpo.slice(ini, fin < 0 ? undefined : fin) };
  };
  const esTotal = (i: number) => /^\s*total\b/i.test(lineaDe(i).entera);

  const bloques: Array<BloqueARetocar & { inicio: number }> = [];
  for (const m of cuerpo.matchAll(SERIE)) {
    const inicio = m.index!;
    const veces = Number(m[1]);
    if (!(veces >= 1) || esTotal(inicio)) continue;
    const vuelta = metrosDeUnaVuelta(cuerpo, inicio + m[0].length);
    bloques.push({
      clave: "",
      inicio,
      tipo: "series",
      etiqueta: etiquetaDesde(cuerpo, inicio, inicio + m[0].length),
      valor: veces,
      menos: veces > 1 ? reescribir(inicio, m[1]!.length, veces - 1, vuelta != null ? -vuelta : null) : null,
      mas: reescribir(inicio, m[1]!.length, veces + 1, vuelta),
    });
  }
  for (const m of cuerpo.matchAll(PIEZA)) {
    const inicio = m.index! + m[1]!.length;
    const metros = Number(m[2]);
    if (metros < 100 || metros % 25 !== 0 || esTotal(inicio)) continue;
    const { antes } = lineaDe(inicio);
    // El reparto de una serie («4x300 (100 crol 100 espalda…)») no es una pieza suelta;
    // tras una serie en la misma línea, solo si algo la separa («6x50 + 200 suave»).
    if (dentroDeUnParentesis(antes)) continue;
    const ultimaSerie = [...antes.matchAll(/\d\s*[xX×]/g)].pop();
    if (ultimaSerie && !/[+;,]/.test(antes.slice(ultimaSerie.index!))) continue;
    const baja = metros - granoAlEscalar(metros - 1);
    const sube = metros + granoAlEscalar(metros);
    bloques.push({
      clave: "",
      inicio,
      tipo: "pieza",
      etiqueta: etiquetaDesde(cuerpo, inicio, inicio + m[2]!.length),
      valor: metros,
      menos: baja >= 100 ? reescribir(inicio, m[2]!.length, baja, baja - metros) : null,
      mas: reescribir(inicio, m[2]!.length, sube, sube - metros),
    });
  }
  const ordenados = bloques.sort((a, b) => a.inicio - b.inicio).map(({ inicio: _i, ...b }, i) => ({ ...b, clave: `${b.tipo}${i}` }));
  // Dos bloques que se escriben igual («8x100/10"» dos veces) se distinguen por su orden: «(1º)», «(2º)».
  const veces = new Map<string, number>();
  for (const b of ordenados) veces.set(b.etiqueta, (veces.get(b.etiqueta) ?? 0) + 1);
  const vistos = new Map<string, number>();
  return ordenados.map((b) => {
    if ((veces.get(b.etiqueta) ?? 0) < 2) return b;
    const n = (vistos.get(b.etiqueta) ?? 0) + 1;
    vistos.set(b.etiqueta, n);
    return { ...b, etiqueta: `${b.etiqueta} (${n}º)` };
  });
}
