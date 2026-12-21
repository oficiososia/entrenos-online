/**
 * variantes.ts — LAS CUATRO VARIANTES DE UN PELDAÑO (−vol · −dens · +dens ·
 * +vol) con reglas fijas, y el validador que las comprueba. Puro: sin BD ni IA.
 *
 * CABLEADO en la rejilla (`derivarPeldano`, lib/library/derivar-nivel.ts):
 * −dens y +dens desde el 20-dic, −vol y +vol desde el 21-dic (la cadena de
 * los diez niveles sigue con su motor hacia un volumen). Nace de las capturas del
 * entrenador: allí −dens y +dens cambiaban el volumen (`10x500 → 11x500`,
 * `9x600`) sin tocar el descanso, dos columnas salían iguales y cada variante
 * movía una sola pieza. Las reglas que tiene que cumplir:
 *
 *  · DENSIDAD = descanso por unidad de trabajo, con el volumen igual (±5 %).
 *    +dens acorta los descansos en tiempo (`r=` y `R=`) ×0,75; −dens los alarga
 *    ×1,25. Rejilla de descansos: de 5" por debajo del minuto, de 15" desde el
 *    minuto; un empate va hacia el valor original (el cambio más prudente).
 *  · VOLUMEN = metros (o tiempo) de trabajo ±12 % (banda 5–15 %), repartido
 *    entre TODAS las piezas: repeticiones antes que distancias (`10x500 →
 *    9x500`, `13x2’ → 12x2’`: la repetición de más o de menos que quede en la
 *    banda); la pieza sin repeticiones, o cuyas repeticiones no caben en la
 *    banda, cambia su distancia, redonda (carrera y bici: 100 m; agua: la
 *    piscina, 25 o 50; tiempo: `GRANO_DE_DOSIS_S`) y su descanso en
 *    proporción, para que la densidad no cambie (±12 %). Si el reparto en
 *    proporción no cae en la banda al redondear (`2x(3x800+4x500)` salía
 *    −15,9 %), se busca la COMBINACIÓN más cercana al 12 % que toque menos
 *    distancias y menos piezas: `4x500 → 3x500` en una sola pieza. Las vueltas
 *    de fuera (`2x(…)`) y la `R=` entre series no se tocan; la `R=` (o `R’:`)
 *    de un `Nx` de UNA pieza (`2x7’ R=5’`, `13x2’ R’:2’`) no va entre series:
 *    es su recuperación y se escala con ella.
 *  · LA ZONA no cambia en ninguna. Las cuatro son distintas entre sí y del
 *    original; si dos coinciden, la segunda no se ofrece.
 *
 * Lo que no sabe hacer (y entonces la columna sale vacía con su porqué): la
 * densidad de una sesión sin descansos en tiempo (las de salida `C/`) y
 * pasar de 29 repeticiones.
 */

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  escribirNumero,
  leerSesion,
  normalizarTexto,
  volumenDeTrabajo,
  type NumeroLeido,
  type PiezaLeida,
  type SesionLeida,
} from "@/lib/workouts/sesion-leida";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { GRANO_DE_DOSIS_S, granoDeDosis } from "@/lib/workouts/grano";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

export type ColumnaDeVariante = "menos_vol" | "menos_dens" | "mas_dens" | "mas_vol";
export const COLUMNAS_DE_VARIANTE: readonly ColumnaDeVariante[] = ["menos_vol", "menos_dens", "mas_dens", "mas_vol"];

export interface ReglasDeVariantes {
  /** Cuánto sube o baja el volumen. Defecto 0,12. */
  pasoDeVolumen: number;
  /** Cuánto se acorta (+dens) o alarga (−dens) el descanso. Defecto 0,25. */
  pasoDeDescanso: number;
  /** Lo que se admite que se mueva el volumen en las de densidad. Defecto 0,05. */
  toleranciaDeVolumen: number;
  /**
   * Lo mínimo que tiene que moverse el descanso por unidad de trabajo en una
   * de densidad. Defecto 0,05: juntar una sola pieza de una sesión de varias
   * (`3x1000 → 2x1500` dentro de B) la mueve un 7 %.
   */
  cambioMinimoDeDensidad: number;
  /** Repeticiones máximas (<30 siempre). */
  repsMaximas: number;
  /** Piscina, en el agua. Defecto 25. */
  piscina: 25 | 50;
  /**
   * El grano de las dosis NUEVAS de volumen para una pieza, si quien llama lo
   * sabe (la rejilla: el de su celda, `granoQueManda` en derivar-nivel.ts: sus
   * continuos de 5’ en 5’, sus 2’ de bici de 2’ en 2’). `null` o sin él, el
   * general: 100 m (50 bajo 400), la piscina, `GRANO_DE_DOSIS_S`.
   */
  granoDe?: (pieza: PiezaLeida, valor: number) => number | null;
}

export const REGLAS_POR_DEFECTO: ReglasDeVariantes = {
  pasoDeVolumen: 0.12,
  pasoDeDescanso: 0.25,
  toleranciaDeVolumen: 0.05,
  cambioMinimoDeDensidad: 0.05,
  repsMaximas: 29,
  piscina: 25,
};

export interface Variante {
  columna: ColumnaDeVariante;
  texto: string;
  volumen: number;
  unidad: "m" | "s";
  /** Segundos de descanso por unidad de trabajo (s/m o s/s). */
  descansoPorUnidad: number;
}

export type Resultado = { ok: true; variante: Variante } | { ok: false; columna: ColumnaDeVariante; motivo: string };

/* ------------------------------------------------------------------------ */
/* Medir                                                                      */
/* ------------------------------------------------------------------------ */

export interface Medida {
  volumen: number;
  unidad: "m" | "s";
  /** Segundos de descanso (todas las repeticiones incluidas). */
  descanso: number;
  /** Zonas de las piezas de trabajo, en orden. */
  zonas: string[];
  /** Distancias de trabajo (una por pieza). */
  distancias: number[];
  reps: number;
}

export function medir(structure: WorkoutStructure, zonaDeCelda: string | null): Medida {
  const { volumen, unidad } = volumenDeTrabajo(structure, zonaDeCelda);
  let descanso = 0;
  let reps = 0;
  const zonas: string[] = [];
  const distancias: number[] = [];
  const visitar = (steps: readonly Step[], mult: number) => {
    for (const s of steps) {
      if (s.type === "repeat") {
        visitar(s.children ?? [], mult * (s.reps ?? 1));
        continue;
      }
      if (s.type === "rest") {
        descanso += (s.duration_s ?? 0) * mult;
        continue;
      }
      if (s.type === "interval" || s.type === "ramp") {
        reps += mult;
        zonas.push(String(s.target?.zone ?? ""));
        if (s.distance_m !== undefined) distancias.push(s.distance_m);
      }
    }
  };
  visitar(structure.steps, 1);
  return { volumen, unidad, descanso, zonas, distancias, reps };
}

/* ------------------------------------------------------------------------ */
/* Redondear                                                                  */
/* ------------------------------------------------------------------------ */

/** La rejilla de descansos: 5" por debajo del minuto, 15" desde el minuto. */
export function descansoRedondo(segundos: number, original: number): number {
  const g = segundos < 60 ? 5 : 15;
  const abajo = Math.floor(segundos / g) * g;
  const arriba = Math.ceil(segundos / g) * g;
  let v: number;
  if (abajo === arriba) v = abajo;
  else if (segundos - abajo < arriba - segundos) v = abajo;
  else if (arriba - segundos < segundos - abajo) v = arriba;
  else v = Math.abs(abajo - original) < Math.abs(arriba - original) ? abajo : arriba; // empate: hacia el original
  // Siempre se mueve en el sentido pedido.
  if (v === original) v = segundos < original ? original - g : original + g;
  return Math.max(5, v);
}

/** El grano de una distancia: la piscina en el agua; fuera, 100 m (50 m por debajo de 400 m: `20x250`). */
export function granoDeDistancia(disciplina: DisciplineCode, reglas: ReglasDeVariantes, distancia = Infinity): number {
  if (disciplina === "natacion") return reglas.piscina;
  return distancia < 400 ? 50 : 100;
}

function esRedonda(valor: number, unidad: "m" | "s", disciplina: DisciplineCode, reglas: ReglasDeVariantes): boolean {
  if (!Number.isInteger(valor) || valor <= 0) return false;
  return unidad === "m" ? valor % granoDeDistancia(disciplina, reglas, valor) === 0 : valor % granoDeTiempo(valor) === 0;
}

/** El grano de una dosis en tiempo: el del proyecto (`GRANO_DE_DOSIS_S`, grano.ts). */
function granoDeTiempo(segundos: number): number {
  return granoDeDosis(segundos, GRANO_DE_DOSIS_S);
}

function dosisRedonda(valor: number, original: number, unidad: "m" | "s", grano: number, suyo: number | null = null): number {
  const g = suyo ?? (unidad === "m" ? grano : granoDeTiempo(original));
  let v = Math.round(valor / g) * g;
  if (v === original) v = valor < original ? original - g : original + g;
  return Math.max(g, v);
}

/* ------------------------------------------------------------------------ */
/* Reescribir                                                                 */
/* ------------------------------------------------------------------------ */

function reescribirTexto(s: SesionLeida, cambios: ReadonlyMap<NumeroLeido, number>): string | null {
  const subs: Array<{ inicio: number; fin: number; nuevo: string }> = [];
  for (const [n, valor] of cambios) {
    if (valor === n.valor) continue;
    const nuevo = escribirNumero(n, valor, s.texto);
    if (nuevo === null) return null;
    subs.push({ inicio: n.inicio, fin: n.fin, nuevo });
  }
  if (subs.length === 0) return null;
  subs.sort((a, b) => b.inicio - a.inicio);
  let t = s.texto;
  for (const x of subs) t = t.slice(0, x.inicio) + x.nuevo + t.slice(x.fin);
  return t;
}

/** Los descansos en tiempo (las `r=` de cada pieza y la `R=` entre series). */
function descansosEnTiempo(s: SesionLeida): NumeroLeido[] {
  return s.numeros.filter((n) => (n.rol === "recuperacion" || n.rol === "entre_series") && n.campo === "duration_s");
}

function proponerDensidad(s: SesionLeida, sentido: 1 | -1, reglas: ReglasDeVariantes): string | null {
  // sentido +1 = +dens (menos descanso), −1 = −dens (más descanso).
  const factor = sentido > 0 ? 1 - reglas.pasoDeDescanso : 1 + reglas.pasoDeDescanso;
  const cambios = new Map<NumeroLeido, number>();
  for (const n of descansosEnTiempo(s)) cambios.set(n, descansoRedondo(n.valor * factor, n.valor));
  return reescribirTexto(s, cambios);
}

/**
 * La otra forma de mover la densidad (su respuesta del 20-dic): +dens JUNTA
 * repeticiones (`3x1000 → 2x1500`, `10x500 → 5x1000`) y −dens las PARTE
 * (`10x500 → 20x250`), con el volumen igual. El descanso va con la pieza
 * nueva —el de la serie más larga, no el de la corta— y, encima, ×0,75 o
 * ×1,25: `3x1000 r=1'30 → 2x1500 r=1'45` (más largo por pieza, menos en total).
 * Solo se toca una pieza si su número nuevo sale redondo.
 */
function proponerJuntarOPartir(s: SesionLeida, sentido: 1 | -1, reglas: ReglasDeVariantes): string | null {
  const factor = sentido > 0 ? 1 - reglas.pasoDeDescanso : 1 + reglas.pasoDeDescanso;
  const cambios = new Map<NumeroLeido, number>();
  for (const p of s.piezas) {
    if (!p.trabajo || !p.reps || !p.dosis) continue;
    const total = p.repsValor * p.valor;
    let elegido: { n: number; d: number } | null = null;
    const candidatos = sentido > 0 ? [p.repsValor - 1, p.repsValor / 2] : [p.repsValor * 2];
    for (const n of candidatos) {
      if (!Number.isInteger(n) || n < 2 || n > reglas.repsMaximas) continue;
      const d = total / n;
      if (esRedonda(d, p.unidad, s.disciplina, reglas)) {
        elegido = { n, d };
        break;
      }
    }
    if (!elegido) continue;
    cambios.set(p.reps, elegido.n);
    cambios.set(p.dosis, elegido.d);
    const r = p.recuperacion;
    if (r && !r.fijo && r.campo === "duration_s") {
      const proporcional = (r.valor * elegido.d) / p.valor;
      cambios.set(r, descansoRedondo(proporcional * factor, r.valor));
    }
  }
  return reescribirTexto(s, cambios);
}

/**
 * El descanso de una pieza dentro de su serie. Además de su `r=`, la `R=` (o
 * `R’:`) que va justo detrás de ella en un `Nx` de UNA pieza: en `2x7’ R=5’`
 * o `13x2’ PZ4 R’:2’PZ1` no hay series que separar, es la recuperación entre
 * repeticiones (el lector la marca entre series por la mayúscula).
 */
function recuperacionDe(s: SesionLeida, p: PiezaLeida): NumeroLeido | null {
  if (p.recuperacion) return p.recuperacion;
  if (!p.rutaDeSusReps) return null;
  const partes = p.ruta.split(".");
  const i = Number(partes.pop());
  const siguiente = [...partes, String(i + 1)].join(".");
  return (
    s.numeros.find((n) => n.rol === "entre_series" && n.campo === "duration_s" && n.rutas.length === 1 && n.rutas[0] === siguiente) ??
    null
  );
}

/** Las repeticiones nuevas de una pieza: la más cercana a `reps × f` que quede en la banda de 5–15 %. */
function repsEnBanda(reps: number, f: number, sentido: 1 | -1, reglas: ReglasDeVariantes): number | null {
  let mejor: number | null = null;
  for (let n = 1; n <= reglas.repsMaximas; n++) {
    const d = n / reps - 1;
    if (Math.sign(d) !== sentido || Math.abs(d) < 0.05 - 1e-9 || Math.abs(d) > 0.15 + 1e-9) continue;
    if (mejor === null || Math.abs(n - reps * f) < Math.abs(mejor - reps * f)) mejor = n;
  }
  return mejor;
}

/** La dosis nueva de una pieza y su descanso en proporción, en `cambios`. */
function cambiarDosis(s: SesionLeida, p: PiezaLeida, d: number, cambios: Map<NumeroLeido, number>): void {
  if (!p.dosis) return;
  cambios.set(p.dosis, d);
  const r = recuperacionDe(s, p);
  if (r && r.campo === "duration_s" && !cambios.has(r)) cambios.set(r, descansoRedondo((r.valor * d) / p.valor, r.valor));
}

/** El reparto en proporción: cada pieza ±12 %, repeticiones antes que distancias. */
function proponerVolumen(s: SesionLeida, sentido: 1 | -1, reglas: ReglasDeVariantes): string | null {
  const f = 1 + sentido * reglas.pasoDeVolumen;
  const cambios = new Map<NumeroLeido, number>();
  for (const p of s.piezas) {
    if (!p.trabajo) continue;
    const grano = granoDeDistancia(s.disciplina, reglas, p.valor);
    if (p.reps && p.repsValor > 1) {
      const n = repsEnBanda(p.repsValor, f, sentido, reglas);
      if (n !== null) {
        cambios.set(p.reps, n);
        continue; // repeticiones antes que distancias; el descanso por repetición no cambia
      }
    }
    if (!p.dosis) continue;
    cambiarDosis(s, p, dosisRedonda(p.valor * f, p.valor, p.unidad, grano, reglas.granoDe?.(p, p.valor) ?? null), cambios);
  }
  return reescribirTexto(s, cambios);
}

/** Lo que se le puede hacer a una pieza en la búsqueda: dejarla, cambiar sus repeticiones o su dosis. */
type Opcion = { tipo: "igual" } | { tipo: "reps"; n: number } | { tipo: "dosis"; d: number };

/** Más allá de 6 piezas la búsqueda no se hace (7^6 combinaciones): queda el reparto en proporción. */
const PIEZAS_MAXIMAS_EN_LA_BUSQUEDA = 6;

/**
 * Cuando el reparto en proporción no cae en la banda: TODAS las combinaciones
 * de ±1–3 repeticiones o ±1–3 granos de dosis por pieza (en tiempo, también
 * de medio grano), con el volumen en la
 * banda, de la mejor a la peor: menos distancias cambiadas (repeticiones
 * antes que distancias), más cerca del 12 %, menos piezas tocadas.
 */
function buscarVolumen(s: SesionLeida, sentido: 1 | -1, reglas: ReglasDeVariantes): string[] {
  const piezas = s.piezas.filter((p) => p.trabajo && p.unidad === s.unidad && (p.dosis || (p.reps && !p.reps.fijo)));
  if (piezas.length === 0 || piezas.length > PIEZAS_MAXIMAS_EN_LA_BUSQUEDA) return [];
  const opciones: Opcion[][] = piezas.map((p) => {
    const o: Opcion[] = [{ tipo: "igual" }];
    if (p.reps && !p.reps.fijo) {
      for (let k = 1; k <= 3; k++) {
        const n = p.repsValor + sentido * k;
        if (n >= 1 && n <= reglas.repsMaximas) o.push({ tipo: "reps", n });
      }
    }
    if (p.dosis) {
      // En tiempo, también el medio grano: con el de 1’ un 6’ solo baja a 5’ (−17 %); con 30", a 5’30.
      // Con el grano de su celda (`granoDe`), solo ése: el medio grano no es suyo.
      const suyo = reglas.granoDe?.(p, p.valor) ?? null;
      const g = suyo ?? (p.unidad === "m" ? granoDeDistancia(s.disciplina, reglas, p.valor) : granoDeTiempo(p.valor));
      const granos = suyo == null && p.unidad === "s" && g >= 10 && g % 2 === 0 ? [g, g / 2] : [g];
      const vistas = new Set<number>();
      for (const gr of granos) {
        const base = sentido > 0 ? Math.floor(p.valor / gr) * gr : Math.ceil(p.valor / gr) * gr;
        for (let k = 1; k <= 3; k++) {
          const d = base + sentido * k * gr;
          if (d <= 0 || vistas.has(d) || Math.abs(d / p.valor - 1) > 0.25 + 1e-9) continue;
          vistas.add(d);
          o.push({ tipo: "dosis", d });
        }
      }
    }
    return o;
  });
  const base = piezas.reduce((a, p) => a + p.multiplicador * p.valor, 0);
  if (!(base > 0)) return [];
  const candidatos: Array<{ elegidas: Opcion[]; dV: number; dosis: number; tocadas: number; orden: number }> = [];
  const elegidas: Opcion[] = [];
  const recorrer = (i: number) => {
    if (i === piezas.length) {
      let vol = 0;
      piezas.forEach((p, j) => {
        const o = elegidas[j]!;
        const mult = o.tipo === "reps" ? (p.multiplicador / p.repsValor) * o.n : p.multiplicador;
        vol += mult * (o.tipo === "dosis" ? o.d : p.valor);
      });
      const dV = (vol - base) / base;
      if (Math.sign(dV) !== sentido || Math.abs(dV) < 0.05 - 1e-9 || Math.abs(dV) > 0.15 + 1e-9) return;
      candidatos.push({
        elegidas: [...elegidas],
        dV,
        dosis: elegidas.filter((o) => o.tipo === "dosis").length,
        tocadas: elegidas.filter((o) => o.tipo !== "igual").length,
        orden: candidatos.length,
      });
      return;
    }
    for (const o of opciones[i]!) {
      elegidas.push(o);
      recorrer(i + 1);
      elegidas.pop();
    }
  };
  recorrer(0);
  const cerca = (dV: number) => Math.round(Math.abs(Math.abs(dV) - reglas.pasoDeVolumen) * 1e6);
  candidatos.sort((a, b) => a.dosis - b.dosis || cerca(a.dV) - cerca(b.dV) || a.tocadas - b.tocadas || a.orden - b.orden);
  const textos: string[] = [];
  for (const c of candidatos) {
    const cambios = new Map<NumeroLeido, number>();
    piezas.forEach((p, j) => {
      const o = c.elegidas[j]!;
      if (o.tipo === "reps" && p.reps) cambios.set(p.reps, o.n);
      if (o.tipo === "dosis") cambiarDosis(s, p, o.d, cambios);
    });
    const t = reescribirTexto(s, cambios);
    if (t) textos.push(t);
  }
  return textos;
}

/** Cuántas propuestas de volumen se validan como mucho antes de rendirse. */
const PROPUESTAS_DE_VOLUMEN_MAXIMAS = 40;

/* ------------------------------------------------------------------------ */
/* Validar                                                                    */
/* ------------------------------------------------------------------------ */

export interface Comprobacion {
  ok: boolean;
  motivos: string[];
  medida: Medida | null;
}

const pct = (x: number) => `${Math.round(x * 1000) / 10} %`;

/** ¿Cumple `texto` las reglas de su columna respecto al original? */
export function validarVariante(
  original: string,
  texto: string,
  columna: ColumnaDeVariante,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  reglas: ReglasDeVariantes = REGLAS_POR_DEFECTO,
): Comprobacion {
  const motivos: string[] = [];
  const po = parseWorkoutDescription(original, disciplina);
  const pv = parseWorkoutDescription(texto, disciplina);
  if (!po.structure || !pv.structure || pv.status === "unparsed") return { ok: false, motivos: ["no se lee"], medida: null };
  const a = medir(po.structure, zonaDeCelda);
  const b = medir(pv.structure, zonaDeCelda);
  if (a.unidad !== b.unidad) motivos.push("cambia la unidad");
  if (a.zonas.join(",") !== b.zonas.join(",")) motivos.push("cambia la zona o el número de piezas");
  if (b.reps > reglas.repsMaximas) motivos.push(`${b.reps} repeticiones`);
  if (normalizarTexto(original) === normalizarTexto(texto)) motivos.push("es igual que el original");
  // Solo las distancias NUEVAS: las suyas del original no se juzgan.
  const suyas = new Set(a.distancias);
  const mala = b.distancias.find((d) => !suyas.has(d) && d % granoDeDistancia(disciplina, reglas, d) !== 0);
  if (mala !== undefined) motivos.push(`${mala} m no es múltiplo de ${granoDeDistancia(disciplina, reglas, mala)} m`);

  const dV = a.volumen > 0 ? (b.volumen - a.volumen) / a.volumen : 0;
  const da = a.volumen > 0 ? a.descanso / a.volumen : 0;
  const db = b.volumen > 0 ? b.descanso / b.volumen : 0;
  const dD = da > 0 ? (db - da) / da : 0;
  const esVol = columna === "menos_vol" || columna === "mas_vol";
  const signo = columna === "menos_vol" || columna === "mas_dens" ? -1 : 1;
  if (esVol) {
    if (Math.sign(dV) !== signo || Math.abs(dV) < 0.05 || Math.abs(dV) > 0.15 + 1e-9) motivos.push(`volumen ${pct(dV)} (pide ${signo > 0 ? "+" : "−"}5–15 %)`);
    if (Math.abs(dD) > 0.12) motivos.push(`la densidad cambia ${pct(dD)}`);
  } else {
    if (Math.abs(dV) > reglas.toleranciaDeVolumen + 1e-9) motivos.push(`el volumen cambia ${pct(dV)}`);
    // +dens = menos descanso por unidad de trabajo; −dens = más.
    const pide = columna === "mas_dens" ? -1 : 1;
    if (Math.sign(dD) !== pide || Math.abs(dD) < reglas.cambioMinimoDeDensidad - 1e-9) motivos.push(`el descanso por unidad cambia ${pct(dD)}`);
  }
  return { ok: motivos.length === 0, motivos, medida: b };
}

/* ------------------------------------------------------------------------ */
/* La API                                                                     */
/* ------------------------------------------------------------------------ */

/**
 * Las variantes de DENSIDAD que cumplen, en su orden: primero mover los
 * descansos, luego juntar (+dens) o partir (−dens). Las dos se validan; la
 * rejilla enseña la primera y deja la otra como alternativa.
 */
export function alternativasDeDensidad(
  texto: string,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  columna: "menos_dens" | "mas_dens",
  reglas: ReglasDeVariantes = REGLAS_POR_DEFECTO,
): { validas: Array<{ texto: string; via: "descansos" | "juntar" | "partir"; medida: Medida }>; motivo: string | null } {
  const s = leerSesion(texto, disciplina, { zonaDeCelda });
  if (!s || s.dosisSinMedir || s.volumen <= 0) return { validas: [], motivo: "No lo leo." };
  const sentido: 1 | -1 = columna === "mas_dens" ? 1 : -1;
  const propuestas: Array<{ texto: string | null; via: "descansos" | "juntar" | "partir" }> = [
    { texto: proponerDensidad(s, sentido, reglas), via: "descansos" },
    { texto: proponerJuntarOPartir(s, sentido, reglas), via: sentido > 0 ? "juntar" : "partir" },
  ];
  const validas: Array<{ texto: string; via: "descansos" | "juntar" | "partir"; medida: Medida }> = [];
  const vistas = new Set<string>([normalizarTexto(texto)]);
  let motivo: string | null = null;
  for (const p of propuestas) {
    if (!p.texto) continue;
    const c = validarVariante(texto, p.texto, columna, disciplina, zonaDeCelda, reglas);
    if (!c.ok || !c.medida) {
      motivo ??= c.motivos.join("; ");
      continue;
    }
    const n = normalizarTexto(p.texto);
    if (vistas.has(n)) continue;
    vistas.add(n);
    validas.push({ texto: p.texto, via: p.via, medida: c.medida });
  }
  if (validas.length === 0) motivo ??= "No hay descansos en tiempo que mover ni repeticiones que juntar o partir en redondo.";
  return { validas, motivo };
}

/**
 * Las variantes de VOLUMEN que cumplen, en su orden: primero el reparto en
 * proporción entre todas las piezas y luego la búsqueda de la combinación más
 * cercana al paso (`buscarVolumen`). Todas pasan el validador; la rejilla
 * enseña la primera y deja las demás como alternativas (su decisión del
 * 21-dic: −vol y +vol pasan a este generador, el mismo de la densidad).
 */
export function alternativasDeVolumen(
  texto: string,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  columna: "menos_vol" | "mas_vol",
  reglas: ReglasDeVariantes = REGLAS_POR_DEFECTO,
): { validas: Array<{ texto: string; medida: Medida }>; motivo: string | null } {
  const s = leerSesion(texto, disciplina, { zonaDeCelda });
  if (!s || s.dosisSinMedir || s.volumen <= 0) return { validas: [], motivo: "No lo leo." };
  const sentido: 1 | -1 = columna === "mas_vol" ? 1 : -1;
  const propuestas = [proponerVolumen(s, sentido, reglas), ...buscarVolumen(s, sentido, reglas)]
    .filter((t): t is string => t !== null)
    .slice(0, PROPUESTAS_DE_VOLUMEN_MAXIMAS);
  if (propuestas.length === 0) return { validas: [], motivo: "No hay repeticiones ni distancias que cambiar." };
  const validas: Array<{ texto: string; medida: Medida }> = [];
  const vistas = new Set<string>([normalizarTexto(texto)]);
  let motivo: string | null = null;
  for (const t of propuestas) {
    const c = validarVariante(texto, t, columna, disciplina, zonaDeCelda, reglas);
    if (!c.ok || !c.medida) {
      motivo ??= c.motivos.join("; ");
      continue;
    }
    const n = normalizarTexto(t);
    if (vistas.has(n)) continue;
    vistas.add(n);
    validas.push({ texto: t, medida: c.medida });
  }
  return { validas, motivo: validas.length > 0 ? null : motivo };
}

/** Las cuatro variantes de un peldaño; una columna que no cumple sale con su porqué. */
export function variantesDelPeldano(
  texto: string,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  reglas: ReglasDeVariantes = REGLAS_POR_DEFECTO,
): Record<ColumnaDeVariante, Resultado> {
  const s = leerSesion(texto, disciplina, { zonaDeCelda });
  const out = {} as Record<ColumnaDeVariante, Resultado>;
  const vistas = new Set<string>([normalizarTexto(texto)]);
  for (const columna of COLUMNAS_DE_VARIANTE) {
    if (!s || s.dosisSinMedir || s.volumen <= 0) {
      out[columna] = { ok: false, columna, motivo: "No lo leo." };
      continue;
    }
    const sentido: 1 | -1 = columna === "mas_vol" || columna === "mas_dens" ? 1 : -1;
    if (columna === "menos_dens" || columna === "mas_dens") {
      const alt = alternativasDeDensidad(texto, disciplina, zonaDeCelda, columna, reglas);
      const libre = alt.validas.find((v) => !vistas.has(normalizarTexto(v.texto)));
      if (!libre) {
        out[columna] = { ok: false, columna, motivo: alt.validas.length > 0 ? "Sale igual que otra columna." : (alt.motivo ?? "") };
        continue;
      }
      vistas.add(normalizarTexto(libre.texto));
      const m = libre.medida;
      out[columna] = {
        ok: true,
        variante: { columna, texto: libre.texto, volumen: m.volumen, unidad: m.unidad, descansoPorUnidad: m.volumen > 0 ? m.descanso / m.volumen : 0 },
      };
      continue;
    }
    // Primero el reparto en proporción; si no cumple, la búsqueda.
    const alt = alternativasDeVolumen(texto, disciplina, zonaDeCelda, columna, reglas);
    const elegida = alt.validas.find((v) => !vistas.has(normalizarTexto(v.texto)));
    if (!elegida) {
      out[columna] = { ok: false, columna, motivo: alt.validas.length > 0 ? "Sale igual que otra columna." : (alt.motivo ?? "") };
      continue;
    }
    vistas.add(normalizarTexto(elegida.texto));
    const m = elegida.medida;
    out[columna] = {
      ok: true,
      variante: { columna, texto: elegida.texto, volumen: m.volumen, unidad: m.unidad, descansoPorUnidad: m.volumen > 0 ? m.descanso / m.volumen : 0 },
    };
  }
  return out;
}
