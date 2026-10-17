/**
 * verificar.ts — LA VERIFICACIÓN de una principal propuesta para un pedido:
 * seguridad, no ancla. Pura. Propuesta §4.2.
 *
 * En orden:
 *   1. el lector la lee ENTERA (`parseWorkoutDescription` → `parsed`; el
 *      contexto «subiendo puerto» va aparte, si no la deja a medias);
 *   2. su zona de trabajo es la pedida; si pidió CAMBIOS DE RITMO («Z2 con
 *      cambios de ritmo»), piezas cortas de una zona más alta valen
 *      (`CAMBIO_DE_RITMO_MAXIMO_S`, `CAMBIOS_FRACCION_MAXIMA`) y tiene que
 *      haberlas: escritas en la MISMA zona no son cambios;
 *   3. la ley dura (`lib/workouts/ley-dura.ts`), con el terreno del PEDIDO
 *      (nunca el que diga la IA: B1 de la revisión del 16-oct),
 *      y su notación (nada de paréntesis que envuelvan UNA repetición); y el
 *      techo de trabajo por sesión (`TECHO_DE_TRABAJO_S`, de la escalera);
 *   3b. la serie que él dijo (`serie.ts`: repeticiones, de cuánto, y el
 *      descanso REAL entre esfuerzos), si la dijo;
 *   3c. en el agua, las SALIDAS (`violacionesDeLasSalidas`: horquilla de s/100 m
 *      y, con el ritmo del nivel, el piso de descanso de `salidasBajoPiso`);
 *   3d. en el agua con PISCINA DE 50 (`pedido.piscina`, dicha o guardada),
 *      las distancias de 50 en 50 (`violacionesDeLaPiscina`, con
 *      `pasoDePiscina` de grano.ts; con 25 manda la ley dura, como hoy);
 *   4. CABE en lo pedido con su marco (`marco.ts`; en el agua, el total en
 *      metros con un largo de tolerancia);
 *   5. tiene la forma pedida (series / continuo);
 *   6. no es ya un peldaño del nivel (`buscarDuplicado`, `firma-exacta.ts`):
 *      eso no es un fallo, es «encontrado», y se devuelve aparte.
 *
 * Lo usan la llamada a la IA (`lib/ai/pedido-de-entreno.ts`: si falla, UN
 * reintento con estas violaciones literales), la escalera
 * (`escalera-del-bloque.ts`) y la búsqueda (`buscar.ts`, para medir).
 */

import { buscarDuplicado, type PeldanoComparable } from "@/lib/library/firma-exacta";
import { tiempoDeLaEstructura } from "@/lib/library/tiempo-de-la-sesion";
import { inferTargetZone } from "@/lib/workouts/hardness";
import { esContextoDePuerto, violacionesDeLaNotacion, violacionesDeLeyDura } from "@/lib/workouts/ley-dura";
import { hasClimbContext } from "@/lib/workouts/tope-continuo";
import { readComposition } from "@/lib/workouts/composition";
import { salidasBajoPiso } from "@/lib/workouts/piso-descanso";
import { pasoDePiscina } from "@/lib/workouts/grano";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { leerSesion } from "@/lib/workouts/sesion-leida";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import type { Pedido } from "./leer-pedido";
import { marcoDeLaSesion, type Marco } from "./marco";
import { serieDeLaEstructura, violacionesDeLaSerie } from "./serie";
import { TECHO_DE_TRABAJO_S } from "./escalera-del-bloque";

export interface MedidaDeLaPrincipal {
  /** Lo leído entero. */
  entera: boolean;
  structure: WorkoutStructure | null;
  /** Zona de trabajo (la más alta con trabajo). */
  zona: string | null;
  /** Lo que dura (s), o lo que mide (m) en el agua; `null` = no se puede dar. */
  total: number | null;
  /** Volumen de trabajo en la zona, en su unidad. */
  volumen: number | null;
  unidad: "s" | "m" | null;
  /** Hay más de una repetición (series) o es un solo tramo (continuo). */
  forma: "series" | "continuo" | null;
}

function metrosDe(steps: readonly Step[]): number {
  let m = 0;
  for (const s of steps) {
    if (s.type === "repeat") m += (s.reps ?? 1) * metrosDe(s.children ?? []);
    else m += s.distance_m ?? 0;
  }
  return m;
}

function formaDe(structure: WorkoutStructure, zona: string | null): "series" | "continuo" {
  const trabajo = (steps: readonly Step[], k: number): number =>
    steps.reduce((n, s) => {
      if (s.type === "repeat") return n + trabajo(s.children ?? [], k * (s.reps ?? 1));
      // Las piezas de la zona pedida y de las MÁS ALTAS: `3x(5' PZ5…)` en una
      // celda Z4 son series, no «un continuo».
      if ((s.type === "interval" || s.type === "ramp") && (!zona || numeroDeZona(s.target?.zone ?? zona) >= numeroDeZona(zona))) return n + k;
      return n;
    }, 0);
  return trabajo(structure.steps ?? [], 1) > 1 ? "series" : "continuo";
}

/** Mide una principal en una celda (disciplina + zona). */
export function medirPrincipal(texto: string, disciplina: DisciplineCode, zona: string | null): MedidaDeLaPrincipal {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure || p.status === "unparsed") {
    return { entera: false, structure: null, zona: null, total: null, volumen: null, unidad: null, forma: null };
  }
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
  const z = inferTargetZone(p.structure);
  const total =
    disciplina === "natacion"
      ? metrosDe(p.structure.steps ?? []) || null
      : tiempoDeLaEstructura(p.structure, disciplina, null).segundos;
  return {
    entera: p.status === "parsed",
    structure: p.structure,
    zona: z,
    total: p.status === "parsed" ? total : null,
    volumen: s?.volumen ?? null,
    unidad: s?.unidad ?? null,
    forma: formaDe(p.structure, zona),
  };
}

/** ⚠️ PARÁMETRO — un cambio de ritmo es una pieza de una zona más alta de 2’ como mucho. */
export const CAMBIO_DE_RITMO_MAXIMO_S = 120;

/** ⚠️ PARÁMETRO — los cambios suman como mucho el 25 % del trabajo en la zona pedida. */
export const CAMBIOS_FRACCION_MAXIMA = 0.25;

/** ¿El pedido habla de cambios de ritmo? */
export const PIDE_CAMBIOS = /cambios?\s+de\s+ritmo|\bcambios\b|fartlek|aceleraciones/i;

function numeroDeZona(z: string | null | undefined): number {
  return Number(/(\d)/.exec(z ?? "")?.[1] ?? 0);
}

/** El trabajo por zona (número de zona → total y pieza más larga), desplegado. */
function trabajoPorZona(steps: readonly Step[], zona: string, k = 1, out = new Map<number, { total: number; pieza: number }>()) {
  for (const s of steps) {
    if (s.type === "repeat") {
      trabajoPorZona(s.children ?? [], zona, k * Math.max(1, s.reps ?? 1), out);
      continue;
    }
    if (s.type !== "interval" && s.type !== "ramp") continue;
    const z = numeroDeZona((s.type === "ramp" ? s.ramp_to?.zone : s.target?.zone) ?? zona);
    const v = s.duration_s ?? s.distance_m ?? 0;
    const e = out.get(z) ?? { total: 0, pieza: 0 };
    e.total += v * k;
    e.pieza = Math.max(e.pieza, v);
    out.set(z, e);
  }
  return out;
}

/** La regla 2 (la zona), con los cambios de ritmo si el pedido los pide. */
function violacionesDeLaZona(medida: MedidaDeLaPrincipal, zona: string, textoDelPedido: string): string[] {
  const pedidaN = numeroDeZona(zona);
  const pideCambios = PIDE_CAMBIOS.test(textoDelPedido);
  const porZona = trabajoPorZona(medida.structure?.steps ?? [], zona);
  const encima = [...porZona.entries()].filter(([n]) => n > pedidaN);
  if (pideCambios) {
    if (encima.length === 0) {
      return [`se pidieron cambios de ritmo y no hay ninguno por encima de ${zona}: escríbelos en una zona más alta, cortos (en la misma zona no son cambios)`];
    }
    const enLaZona = porZona.get(pedidaN)?.total ?? 0;
    const sumaCambios = encima.reduce((t, [, e]) => t + e.total, 0);
    const piezaMasLarga = Math.max(...encima.map(([, e]) => e.pieza));
    const fuera: string[] = [];
    if (piezaMasLarga > CAMBIO_DE_RITMO_MAXIMO_S) {
      fuera.push(`un cambio de ritmo dura como mucho ${Math.round(CAMBIO_DE_RITMO_MAXIMO_S / 60)}’ y hay una pieza más alta que ${zona} de ${Math.round(piezaMasLarga / 60)}’`);
    }
    if (enLaZona > 0 && sumaCambios > enLaZona * CAMBIOS_FRACCION_MAXIMA + 1e-9) {
      fuera.push(`los cambios de ritmo suman más del ${Math.round(CAMBIOS_FRACCION_MAXIMA * 100)} % del trabajo en ${zona}`);
    }
    return fuera;
  }
  if (medida.zona && medida.zona.toUpperCase() !== zona.toUpperCase()) {
    // Una pieza MUDA (sin zona escrita) hereda la de la celda, como en la
    // medida (`canInheritZone`, `hardness.ts`): su contraste `12x50 (25X-25Z1)`
    // es trabajo en la zona pedida contra Z1, no «una serie en Z1».
    if (numeroDeZona(medida.zona) < pedidaN && hayTrabajoMudo(medida.structure?.steps ?? [])) return [];
    return [`la zona de trabajo es ${medida.zona} y se pidió ${zona}`];
  }
  return [];
}

/** ¿Hay alguna pieza de trabajo sin zona escrita? */
function hayTrabajoMudo(steps: readonly Step[]): boolean {
  return steps.some((s) =>
    s.type === "repeat" ? hayTrabajoMudo(s.children ?? []) : (s.type === "interval" || s.type === "ramp") && !s.target?.zone && !(s.type === "ramp" && s.ramp_to?.zone),
  );
}

/**
 * ⚠️ PARÁMETRO — A CALIBRAR POR EL ENTRENADOR. La horquilla de una SALIDA de
 * natación (`C/…`), en segundos por 100 m: fuera de ella no es una salida que
 * él escriba. Sale de su población (revisión del 17-oct, §3): todo su catálogo
 * de nado va de 80 s/100 m (`50 c/40"`, Z8) a 400 s/100 m (`75 c/5’`, Z7).
 * Es el mínimo que se comprueba siempre; con el ritmo de la zona del nivel,
 * además, el piso de descanso real (`salidasBajoPiso`, `piso-descanso.ts`).
 */
export const SALIDA_S_POR_100_M = { min: 80, max: 400 } as const;

function textoDeSegundos(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return m > 0 ? `${m}’${r > 0 ? String(r).padStart(2, "0") : ""}` : `${r}"`;
}

/**
 * 3c. Las SALIDAS en el agua: la horquilla de s/100 m siempre y, si quien
 * llama tiene el ritmo de la zona del nivel, el piso del descanso REAL que
 * deja la salida (`salidasBajoPiso`, el guardarraíl que ya existía y no
 * llamaba nadie). Sin ritmo, solo la horquilla: el piso no se puede saber y
 * no se finge.
 */
export function violacionesDeLasSalidas(structure: WorkoutStructure, zona: string, ritmoSegPor100: number | null): string[] {
  const fuera: string[] = [];
  const vistas = new Set<string>();
  const visitar = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.children?.length) visitar(s.children);
      const salida = s.send_off_s;
      const metros = s.distance_m;
      if (s.type === "rest" || !salida || salida <= 0 || !metros || metros <= 0) continue;
      const por100 = (salida * 100) / metros;
      const clave = `${metros}|${salida}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      if (por100 < SALIDA_S_POR_100_M.min || por100 > SALIDA_S_POR_100_M.max) {
        fuera.push(
          `salida C/${textoDeSegundos(salida)} en ${metros} m son ${Math.round(por100)} s por 100 m: fuera de sus salidas (de ${SALIDA_S_POR_100_M.min} a ${SALIDA_S_POR_100_M.max} s por 100 m)`,
        );
      }
    }
  };
  visitar(structure.steps ?? []);
  if (ritmoSegPor100 != null && fuera.length === 0) {
    const comp = readComposition(structure, zona, "m");
    if (comp) {
      for (const v of salidasBajoPiso(comp, "natacion", zona, ritmoSegPor100).violaciones) {
        fuera.push(`${v.reps}x${v.piece} C/${textoDeSegundos(v.sendOffSeconds)}: ${v.check.reason}`);
      }
    }
  }
  return fuera;
}

/** Las distancias de trabajo (no los descansos) de una estructura, desplegadas. */
function distanciasDe(steps: readonly Step[], out: number[] = []): number[] {
  for (const s of steps) {
    if (s.children?.length) distanciasDe(s.children, out);
    if ((s.type === "interval" || s.type === "ramp") && s.distance_m != null && s.distance_m > 0) out.push(s.distance_m);
  }
  return out;
}

/**
 * 3d. Con PISCINA DE 50, cada distancia de la principal va de 50 en 50: la
 * regla es la de siempre, `pasoDePiscina` (grano.ts, «LA PISCINA MANDA»), que
 * dice 50 solo si TODAS lo son. Con 25 (o sin piscina) no añade nada: el
 * múltiplo de 25 ya lo exige la ley dura.
 */
export function violacionesDeLaPiscina(structure: WorkoutStructure, piscina: 25 | 50 | null | undefined): string[] {
  if (piscina !== 50) return [];
  const distancias = distanciasDe(structure.steps ?? []);
  if (pasoDePiscina(distancias) === 50) return [];
  const fuera = [...new Set(distancias.filter((d) => pasoDePiscina([d]) !== 50))];
  return [`piscina de 50: las distancias van de 50 en 50 y ${fuera.map((d) => `${d}`).join(", ")} m no`];
}

export interface Verificacion {
  ok: boolean;
  /** Lo que falla, en palabras suyas (lo que se le manda a la IA en el reintento). */
  violaciones: string[];
  medida: MedidaDeLaPrincipal;
  marco: Marco | null;
  /** Ya es un peldaño del nivel: es «encontrado», no «propuesto». */
  duplicadoDe: PeldanoComparable | null;
}

/** Lo pedido en la unidad del marco (segundos, o metros en el agua). */
export function pedidoEnSuUnidad(p: Pick<Pedido, "disciplina" | "duracionS" | "metros">): number | null {
  if (p.disciplina === "natacion") return p.metros;
  return p.duracionS;
}

/**
 * Verifica una principal para un pedido con disciplina y zona. `espina` son
 * los peldaños del nivel donde se guardaría (para «ya lo tienes»).
 */
export function verificarPrincipal(args: {
  pedido: Pedido;
  principal: string;
  /** El contexto que se ENSEÑA (el de la propuesta); el terreno de la ley sale SOLO de `pedido.contexto`. */
  contexto: string | null;
  nivel: number;
  espina?: readonly PeldanoComparable[];
  /**
   * En el agua: el ritmo de la zona pedida en el nivel (s/100 m), si quien
   * llama lo tiene (`ritmoDeLaZonaN10`, `buscar-queries.ts`). Sin él, las
   * salidas pasan solo la horquilla (`SALIDA_S_POR_100_M`).
   */
  ritmoSegPor100?: number | null;
}): Verificacion {
  const { pedido } = args;
  const disciplina = pedido.disciplina;
  const zona = pedido.zona;
  if (!disciplina || !zona) {
    return {
      ok: false,
      violaciones: ["al pedido le falta el deporte o la zona"],
      medida: { entera: false, structure: null, zona: null, total: null, volumen: null, unidad: null, forma: null },
      marco: null,
      duplicadoDe: null,
    };
  }
  const violaciones: string[] = [];
  const texto = args.principal.trim();
  // El terreno es el del PEDIDO, nunca el que diga la IA (`contexto`): un
  // «subiendo puerto» suyo en un pedido en llano subía el tope de Z4 de 20’ a
  // 60’ y pasaba (revisión de los motores, 16-oct, B1).
  const subida = esContextoDePuerto(pedido.contexto);
  const medida = medirPrincipal(texto, disciplina, zona);

  // 1. Entera.
  if (!medida.entera) violaciones.push(`el lector no lee «${texto}» entero: escribe solo la serie, el contexto aparte`);

  // 2. La zona (con los cambios de ritmo, si los pidió).
  if (medida.structure) violaciones.push(...violacionesDeLaZona(medida, zona, pedido.texto));

  // 3. La ley dura.
  if (medida.structure) {
    violaciones.push(
      ...violacionesDeLeyDura(medida.structure, disciplina, zona, { contextoDePuerto: subida }),
    );
    // Un puerto escrito DENTRO de la principal subiría el tope de bici·Z4 (la
    // ley lo lee del texto): en un pedido en llano eso no vale.
    if (!subida && hasClimbContext(medida.structure)) {
      violaciones.push("se pidió en llano y la principal dice puerto o cuesta: escríbela en llano");
    }
  }
  violaciones.push(...violacionesDeLaNotacion(texto));
  // El techo de trabajo en la zona por sesión (Z4 60’, Z5 24’: sus parámetros
  // viven en `escalera-del-bloque.ts`, una vez).
  const techo = medida.unidad === "s" ? (TECHO_DE_TRABAJO_S[zona.toUpperCase()] ?? null) : null;
  if (techo != null && medida.volumen != null && medida.volumen > techo) {
    violaciones.push(`${Math.round(medida.volumen / 60)}' de trabajo en ${zona}: el techo por sesión es ${Math.round(techo / 60)}'`);
  }

  // 3c. Las salidas en el agua.
  if (disciplina === "natacion" && medida.structure) {
    violaciones.push(...violacionesDeLasSalidas(medida.structure, zona, args.ritmoSegPor100 ?? null));
    violaciones.push(...violacionesDeLaPiscina(medida.structure, pedido.piscina));
  }

  // 3b. La serie que él dijo («tres series de 5 minutos con dos de descanso»).
  if (pedido.serie && medida.structure) {
    violaciones.push(...violacionesDeLaSerie(pedido.serie, serieDeLaEstructura(medida.structure, zona), zona));
  }

  // 4. Cabe.
  const pedidoN = pedidoEnSuUnidad(pedido);
  let marco: Marco | null = null;
  if (pedidoN != null && medida.total != null) {
    marco = marcoDeLaSesion({
      disciplina,
      zona,
      nivel: args.nivel,
      principal: medida.total,
      pedido: pedidoN,
      zonaDelResto: pedido.zonaDelResto,
      piscina: pedido.piscina ?? null,
    });
    if (!marco.cabe) {
      const u = marco.unidad === "s" ? "'" : " m";
      const k = marco.unidad === "s" ? 60 : 1;
      violaciones.push(
        `no cabe: calentamiento ${Math.round(marco.calentamiento / k)}${u} + principal ${Math.round(marco.principal / k)}${u} + vuelta ${Math.round(marco.vuelta / k)}${u} pasa de ${Math.round(pedidoN / k)}${u}`,
      );
    }
  } else if (pedidoN != null && medida.entera && disciplina !== "natacion") {
    violaciones.push("la principal no tiene un total que se pueda medir");
  }

  // 5. La forma.
  if (pedido.forma && medida.forma && medida.forma !== pedido.forma) {
    violaciones.push(`se pidió ${pedido.forma === "series" ? "series" : "un continuo"} y es ${medida.forma === "series" ? "una serie" : "un continuo"}`);
  }

  // 6. Ya está en el nivel.
  const duplicadoDe = args.espina ? buscarDuplicado(texto, null, args.espina, disciplina, zona) : null;

  return { ok: violaciones.length === 0, violaciones, medida, marco, duplicadoDe };
}
