/**
 * EL ORÁCULO — qué operador usó él para bajar cada peldaño suyo un nivel.
 *
 * Qué hace: para cada par de SUS peldaños con el mismo `variation_index` en dos
 * niveles seguidos (N(k+1) → N(k)), dice si el de abajo sale del de arriba con
 * UN operador (`lib/workouts/operadores.ts`) y con cuál. No clasifica a ojo:
 * la explicación solo cuenta si `reescribir` PRODUCE de verdad, desde su texto
 * de arriba, un texto que el lector mide igual que su texto de abajo. Diseño:
 * `docs/specs/rejilla-derivada/propuesta.md` §2.3 y §7 P1.
 *
 * Para qué sirve, dos cosas:
 *  1. Es la VARA del motor: «un operador explica ~80 % de sus pasos» (medido el
 *     15-oct con un clasificador; aquí se vuelve a medir produciendo). Si un
 *     cambio en los operadores baja ese número, el test lo dice.
 *  2. Es el criterio (1) y (2) de «cuál va en la casilla» (§2.2): la mecánica
 *     que él usó para bajar ESTE peldaño, y la que más usa en la celda
 *     (`frecuenciasDeCelda`).
 *
 * Quién lo llama: `lib/library/derivar-nivel.ts`, `oraculo.test.ts`.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import {
  diferencias,
  leerSesion,
  normalizarTexto,
  reescribir,
  type CambioPedido,
  type NumeroLeido,
  type PiezaLeida,
  type SesionLeida,
} from "@/lib/workouts/sesion-leida";
import { OPERADORES, quitarUltimaSerie, type Mecanica, type Operador } from "@/lib/workouts/operadores";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { peldanoEn, type CeldaDerivable } from "./celda";
import { tablaDeSalidas } from "./tabla-de-salidas";

/* ========================================================================== */
/* Tipos                                                                       */
/* ========================================================================== */

export type Explicacion =
  /** Mismo entreno (su meseta). */
  | { tipo: "igual" }
  /** UN operador lo produce, y se ha comprobado produciéndolo. */
  | { tipo: "operador"; operador: Operador; mecanica: Mecanica; pieza: number | null }
  /** Cambian números de dos mecánicas a la vez. */
  | { tipo: "varios"; mecanicas: Mecanica[] }
  /** Cambia la forma, una zona, un material, o un número que no se localiza. */
  | { tipo: "forma" }
  /** Alguno de los dos no se lee (o lleva una cantidad que el lector no mide). */
  | { tipo: "ilegible" };

/* ========================================================================== */
/* Explicar un paso                                                             */
/* ========================================================================== */

function piezaDe(s: SesionLeida, n: NumeroLeido): PiezaLeida | null {
  return (
    s.piezas.find((p) => p.reps === n || p.dosis === n || p.salida === n || p.recuperacion === n) ?? null
  );
}

/**
 * ¿Con qué operador pasa `desde` a `hacia`? Funciona en los dos sentidos: al
 * bajar (N(k+1) → N(k)) sale `bajarDosis`, `quitarRep`…; al subir, su inverso.
 */
export function explicarTransicion(
  desde: string,
  hacia: string,
  disciplina: DisciplineCode,
  zonaDeCelda: string | null = null,
  /**
   * La salida SUYA de esa pieza en el nivel de llegada (su tabla, ver
   * `tabla-de-salidas.ts`). Una salida que cambia a ésa la cambia el NIVEL, no
   * un operador: no cuenta como segunda mecánica.
   */
  salidaDeNivel: (pieza: PiezaLeida) => number | null = () => null,
): Explicacion {
  if (normalizarTexto(desde) === normalizarTexto(hacia)) return { tipo: "igual" };
  const s = leerSesion(desde, disciplina, { zonaDeCelda });
  const b = parseWorkoutDescription(hacia, disciplina);
  if (!s || !b.structure || b.status === "unparsed" || s.dosisSinMedir) return { tipo: "ilegible" };

  const d = diferencias(s.structure.steps, b.structure.steps);
  if (d === "forma") {
    const q = quitarUltimaSerie(s);
    if (q) {
      const dq = diferencias(q.structure.steps, b.structure.steps);
      if (Array.isArray(dq) && dq.length === 0) return { tipo: "operador", operador: "quitarUltimaSerie", mecanica: "serie", pieza: null };
      if (Array.isArray(dq)) return { tipo: "varios", mecanicas: ["serie", "b"] };
    }
    return { tipo: "forma" };
  }
  if (d === "otro") return { tipo: "forma" };
  if (d.length === 0) return { tipo: "igual" };

  // Cada cambio, a su número. Un número cambia entero (todas sus rutas igual).
  const porNumero = new Map<NumeroLeido, number>();
  for (const x of d) {
    const n = s.numeros.find((k) => k.campo === x.campo && k.rutas.includes(x.ruta));
    if (!n) return { tipo: "forma" };
    const previo = porNumero.get(n);
    if (previo !== undefined && previo !== x.despues) return { tipo: "forma" };
    porNumero.set(n, x.despues);
  }
  for (const [n] of porNumero) {
    if (d.filter((x) => n.rutas.includes(x.ruta) && x.campo === n.campo).length !== n.rutas.length) return { tipo: "forma" };
  }

  const clase = clasificar(s, porNumero, salidaDeNivel);
  if (clase.tipo !== "operador") return clase;

  // Se comprueba PRODUCIÉNDOLO: desde su texto de arriba, el de abajo.
  const cambios: CambioPedido[] = [...porNumero].map(([numero, valor]) => ({ numero, valor }));
  const r = reescribir(s, cambios);
  if (!r) return { tipo: "forma" };
  const final = diferencias(r.structure.steps, b.structure.steps);
  if (!Array.isArray(final) || final.length > 0) return { tipo: "forma" };
  return clase;
}

/** El operador que mueve exactamente esos números, o por qué no hay uno. */
function clasificar(
  s: SesionLeida,
  cambios: ReadonlyMap<NumeroLeido, number>,
  salidaDeNivel: (pieza: PiezaLeida) => number | null,
): Explicacion {
  const por = (rol: NumeroLeido["rol"]) => [...cambios].filter(([n]) => n.rol === rol);
  const veces = por("veces");
  const vueltas = por("vueltas");
  const dosis = por("dosis");
  const salidas = por("salida");
  const recups = por("recuperacion");
  const entre = por("entre_series");

  const mecanicas = new Set<Mecanica>();
  if (veces.length || vueltas.length) mecanicas.add("a");
  if (dosis.length) mecanicas.add("b");
  if (recups.length) mecanicas.add("recuperacion");
  if (entre.length) mecanicas.add("recuperacion");

  const sentido = (n: NumeroLeido, v: number) => Math.sign(v - n.valor);
  const piezasDeDosis = new Set(dosis.map(([n]) => piezaDe(s, n)));
  // La salida que cambia con SU pieza es parte de la (b): «(b) + salida de esa pieza».
  // Y la que cambia a SU salida del nivel de llegada la cambia el nivel.
  const otrasSalidas = salidas.filter(([n]) => !piezasDeDosis.has(piezaDe(s, n)));
  const deNivel = otrasSalidas.filter(([n, v]) => {
    const p = piezaDe(s, n);
    return p !== null && salidaDeNivel(p) === v;
  });
  const salidasSueltas =
    deNivel.length === cambios.size ? otrasSalidas : otrasSalidas.filter((x) => !deNivel.includes(x));
  if (salidasSueltas.length) mecanicas.add("salida");

  const op = (operador: Operador, pieza: number | null): Explicacion => ({
    tipo: "operador",
    operador,
    mecanica: OPERADORES[operador].mecanica,
    pieza,
  });

  if (entre.length) return { tipo: "varios", mecanicas: [...mecanicas] };

  // La diagonal: reps y dosis de la MISMA pieza en sentidos contrarios.
  if (veces.length === 1 && dosis.length === 1 && !vueltas.length && !recups.length && !salidasSueltas.length) {
    const pv = piezaDe(s, veces[0]![0]);
    const pd = piezaDe(s, dosis[0]![0]);
    if (pv && pv === pd && sentido(...veces[0]!) === -sentido(...dosis[0]!)) {
      return op(sentido(...veces[0]!) > 0 ? "trocear" : "concentrar", pv.indice);
    }
    return { tipo: "varios", mecanicas: ["a", "b"] };
  }
  if (mecanicas.size !== 1) return { tipo: "varios", mecanicas: [...mecanicas] };

  if (veces.length >= 1 && !vueltas.length) {
    // Una pieza, o varias en el mismo sentido: su «(a)» del mismo escalón
    // (`6x50 … + 6x50Z5` → `5x50 … + 5x50Z5`), como `bajarTodas` en la (b).
    const sentidos = new Set(veces.map(([n, v]) => sentido(n, v)));
    if (sentidos.size !== 1) return { tipo: "varios", mecanicas: ["a"] };
    const [n, v] = veces[0]!;
    return op(sentido(n, v) < 0 ? "quitarRep" : "ponerRep", veces.length === 1 ? (piezaDe(s, n)?.indice ?? null) : null);
  }
  if (vueltas.length === 1 && !veces.length) {
    const [n, v] = vueltas[0]!;
    return op(sentido(n, v) < 0 ? "quitarVuelta" : "ponerVuelta", null);
  }
  if (dosis.length >= 1) {
    const sentidos = new Set(dosis.map(([n, v]) => sentido(n, v)));
    if (sentidos.size !== 1) return { tipo: "varios", mecanicas: ["b"] };
    const baja = [...sentidos][0]! < 0;
    if (dosis.length === 1) return op(baja ? "bajarDosis" : "subirDosis", piezaDe(s, dosis[0]![0])?.indice ?? null);
    return op(baja ? "bajarTodas" : "subirTodas", null);
  }
  if (salidasSueltas.length === 1) {
    const [n, v] = salidasSueltas[0]!;
    return op(sentido(n, v) > 0 ? "abrirSalida" : "cerrarSalida", piezaDe(s, n)?.indice ?? null);
  }
  if (recups.length === 1 && recups[0]![0].campo === "duration_s") {
    const [n, v] = recups[0]!;
    return op(sentido(n, v) > 0 ? "masRecup" : "menosRecup", piezaDe(s, n)?.indice ?? null);
  }
  return { tipo: "varios", mecanicas: [...mecanicas] };
}

/* ========================================================================== */
/* Medir una celda                                                              */
/* ========================================================================== */

export interface TransicionSuya {
  variation_index: number;
  /** Nivel de arriba (k+1); el de abajo es `nivel - 1`. */
  nivel: number;
  desde: string;
  hacia: string;
  explicacion: Explicacion;
}

export interface MedidaDeCelda {
  transiciones: TransicionSuya[];
  total: number;
  iguales: number;
  cambian: number;
  /** De las que cambian, cuántas explica UN operador (producido). */
  explicadas: number;
  porMecanica: Record<Mecanica, number>;
  porOperador: Partial<Record<Operador, number>>;
}

/** Sus pares N(k+1) → N(k) del mismo `variation_index`, explicados. */
export function medirCelda(celda: CeldaDerivable): MedidaDeCelda {
  const transiciones: TransicionSuya[] = [];
  const tabla = tablaDeSalidas(celda);
  const vis = [...new Set(celda.peldanos.map((p) => p.variation_index))].sort((a, b) => a - b);
  for (const vi of vis) {
    for (let k = 10; k >= 2; k--) {
      const a = peldanoEn(celda, k, vi);
      const b = peldanoEn(celda, k - 1, vi);
      if (!a || !b || !esDelEntrenador(a.source) || !esDelEntrenador(b.source)) continue;
      transiciones.push({
        variation_index: vi,
        nivel: k,
        desde: a.texto,
        hacia: b.texto,
        explicacion: explicarTransicion(a.texto, b.texto, celda.disciplina, celda.zona, (pz) =>
          tabla.unicaEnNivel(pz.valor, pz.zona, k - 1),
        ),
      });
    }
  }
  const porMecanica: Record<Mecanica, number> = { a: 0, b: 0, diagonal: 0, salida: 0, recuperacion: 0, serie: 0 };
  const porOperador: Partial<Record<Operador, number>> = {};
  let iguales = 0;
  let explicadas = 0;
  for (const t of transiciones) {
    if (t.explicacion.tipo === "igual") iguales++;
    if (t.explicacion.tipo === "operador") {
      explicadas++;
      porMecanica[t.explicacion.mecanica]++;
      porOperador[t.explicacion.operador] = (porOperador[t.explicacion.operador] ?? 0) + 1;
    }
  }
  return {
    transiciones,
    total: transiciones.length,
    iguales,
    cambian: transiciones.length - iguales,
    explicadas,
    porMecanica,
    porOperador,
  };
}

/**
 * Las mecánicas que él usa en esta celda, de la más usada a la menos (criterio
 * (2) de «cuál va en la casilla»). Las que no usa nunca van al final, en el
 * orden de su doctrina: (b) antes que (a) (`escalado-nivel.ts`), y la diagonal,
 * la salida y la recuperación detrás.
 */
export function frecuenciasDeCelda(medida: Pick<MedidaDeCelda, "porMecanica">): Mecanica[] {
  const doctrina: Mecanica[] = ["b", "a", "diagonal", "salida", "recuperacion", "serie"];
  return [...doctrina].sort(
    (x, y) => medida.porMecanica[y] - medida.porMecanica[x] || doctrina.indexOf(x) - doctrina.indexOf(y),
  );
}

/** Lo que él usó para bajar ESE peldaño de ese nivel al de abajo (criterio (1)). */
export function suBajada(medida: MedidaDeCelda, nivel: number, vi: number): Explicacion | null {
  return medida.transiciones.find((t) => t.nivel === nivel && t.variation_index === vi)?.explicacion ?? null;
}
