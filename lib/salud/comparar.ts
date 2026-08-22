/**
 * LA SEÑAL ES QUE EMPEORE, NO EL VALOR.
 *
 * Regla suya, y es la que decide todo el diseño de este módulo: *«Guarda una
 * línea base y avisa del cambio, no del valor.»* Un 37% de casillas repetidas
 * no es una alarma si ayer era 37%; un 3% SÍ lo es si ayer era 2%.
 *
 * Por eso aquí no hay umbrales. Hay una pasada, la anterior, y la comparación
 * entre las dos.
 *
 * ── Se compara la PROPORCIÓN, no la cuenta ──────────────────────────────────
 * Si él mete 500 peldaños nuevos, el numerador sube sin que nada haya
 * empeorado. Comparar `n` a secas convertiría cada semana de trabajo suyo en
 * una alarma falsa, y una alarma falsa repetida es cómo muere un aviso. Se
 * comparan proporciones y se enseñan LAS DOS cuentas, para que se vea si lo
 * que se movió fue el numerador o el denominador.
 *
 * ── «No pude medirlo» tiene su propia dirección ─────────────────────────────
 * `rota` no es `empeora` ni es `igual`: es su propio estado, y sube por encima
 * de todo en el orden. Un error se ve como error, jamás como «no hay datos».
 *
 * ── ARREGLAR ALGO NO PUEDE PARECER ROMPERLO ────────────────────────────────
 * Es el riesgo que mata a un motor como este, y ya pasó: el 2026-08-22 el
 * commit `8c6eccf` arregló la salida del descanso de nado y el MISMO día movió
 * dos indicadores — uno para bien y otro (las casillas retiradas por repetidas,
 * 46 → 407) hacia arriba, como consecuencia directa del arreglo. Un motor que
 * grite ahí es un motor que grita cada vez que alguien trabaja, y a la tercera
 * nadie lo mira.
 *
 * Tres piezas lo evitan, y las tres están aquí:
 *   · `mejora` y `empeora` son direcciones DISTINTAS, y solo `empeora` avisa.
 *   · `mejor: "contexto"` marca las medidas donde moverse no es ni bueno ni
 *     malo: salen como `cambia`, se ven, y no disparan nada.
 *   · `poblacionMovida` avisa cuando el que se movió fue el SUELO, para poder
 *     separar «el número cambió» de «cambió sobre qué se cuenta».
 * Y cada pasada guarda su `commit`, así que un salto se puede atribuir.
 *
 * Módulo PURO. Sin base de datos, sin red, sin reloj.
 */
import type { Medida, Pasada, Resultado } from "./tipos";
import { proporcion } from "./tipos";

/**
 * Qué le ha pasado a una medida entre dos pasadas.
 *
 * `rota` y `se-arregla` son de la MEDICIÓN, no de la medida: hablan de si la
 * comprobación pudo correr.
 */
export type Direccion =
  /** La comprobación no pudo medirse. NO es «está bien». */
  | "rota"
  /** Estaba rota y ha vuelto a medirse. */
  | "se-arregla"
  /** Es la primera vez que se mide: no hay con qué comparar. */
  | "nueva"
  /** Ha ido a peor. Esta es la única que tiene que dar la cara. */
  | "empeora"
  | "mejora"
  /**
   * Se ha movido, y en esta medida moverse NO es ni bueno ni malo
   * (`mejor: "contexto"`). Se enseña; no dispara la alarma.
   */
  | "cambia"
  | "igual";

export interface Cambio {
  claveComprobacion: string;
  tituloComprobacion: string;
  clave: string;
  titulo: string;
  direccion: Direccion;
  /** La medida de ahora, o `null` si la comprobación está rota. */
  ahora: Medida | null;
  /** La de la línea base, o `null` si es nueva. */
  antes: Medida | null;
  /** Diferencia de proporción en PUNTOS PORCENTUALES. `null` si falta un lado. */
  deltaPuntos: number | null;
  /**
   * El SUELO se ha movido: la población de esta pasada no es la de la anterior.
   *
   * Importa porque cambia lo que significa el porcentaje. Si el catálogo pasa
   * de 3.799 a 2.735 celdas de nado y el numerador no se toca, la proporción
   * sube sin que nadie haya roto nada. Se marca para que la frase lo diga y él
   * pueda separar «se movió el número» de «se movió el suelo».
   */
  poblacionMovida: boolean;
  /** Texto listo para leer, en sus palabras. */
  frase: string;
}

const PCT = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Redondeo a 4 decimales para que el ruido en coma flotante no invente cambios. */
function limpio(x: number): number {
  return Math.round(x * 1e4) / 1e4;
}

/**
 * Compara UNA medida contra su línea base.
 *
 * `tolerancia` va en puntos porcentuales y por defecto es 0: cualquier
 * movimiento en la dirección mala es empeorar. Se pone a propósito en el lado
 * estricto — un umbral generoso es cómo una regresión pasa de largo.
 */
export function compararMedida(
  ahora: Medida,
  antes: Medida | null,
): { direccion: Direccion; deltaPuntos: number | null } {
  if (!antes) return { direccion: "nueva", deltaPuntos: null };
  const pa = proporcion(ahora);
  const pb = proporcion(antes);
  // Población a cero: no se ha mirado nada. Eso es no poder medir, no un cero.
  if (pa === null || pb === null) return { direccion: "rota", deltaPuntos: null };
  const delta = limpio((pa - pb) * 100);
  const tol = ahora.tolerancia ?? 0;
  if (Math.abs(delta) <= tol) return { direccion: "igual", deltaPuntos: delta };
  // Una medida de contexto se mueve y ya está: ni mejora ni empeora, y sobre
  // todo no dispara la alarma. Ver `Mejor` en tipos.ts para el caso real.
  if (ahora.mejor === "contexto") return { direccion: "cambia", deltaPuntos: delta };
  const subeEsMalo = ahora.mejor === "menos";
  const sube = delta > 0;
  return { direccion: sube === subeEsMalo ? "empeora" : "mejora", deltaPuntos: delta };
}

/** ¿Se ha movido el denominador entre las dos pasadas? */
function poblacionSeMovio(ahora: Medida, antes: Medida | null): boolean {
  return antes !== null && ahora.poblacion.n !== antes.poblacion.n;
}

const VERBO: Partial<Record<Direccion, string>> = {
  empeora: "EMPEORA",
  mejora: "mejora",
  cambia: "se mueve",
};

function fraseDe(
  direccion: Direccion,
  ahora: Medida | null,
  antes: Medida | null,
  deltaPuntos: number | null,
): string {
  if (direccion === "rota") return "no se pudo medir — y eso no es que esté bien";
  if (!ahora) return "sin medida";
  const pa = proporcion(ahora);
  const cuenta = `${ahora.n} de ${ahora.poblacion.n} ${ahora.poblacion.que}`;
  if (direccion === "nueva") {
    return `primera medida: ${cuenta}${pa === null ? "" : ` (${PCT(pa)})`}`;
  }
  if (direccion === "se-arregla") return `vuelve a medirse: ${cuenta}`;
  const pb = antes ? proporcion(antes) : null;
  const desde = pb === null ? "?" : PCT(pb);
  const hasta = pa === null ? "?" : PCT(pa);
  // El suelo movido se dice SIEMPRE, incluso cuando la proporción no se mueve:
  // un porcentaje quieto sobre otra población no es el mismo número.
  const suelo = poblacionSeMovio(ahora, antes)
    ? ` · ojo: el suelo se ha movido, antes eran ${antes!.poblacion.n} y ahora ${ahora.poblacion.n}`
    : "";
  if (direccion === "igual") return `sigue igual: ${cuenta} (${hasta})${suelo}`;
  const signo = (deltaPuntos ?? 0) > 0 ? "+" : "";
  const verbo = VERBO[direccion] ?? direccion;
  return `${verbo}: de ${desde} a ${hasta} (${signo}${(deltaPuntos ?? 0).toFixed(1)} puntos) — ${cuenta}${suelo}`;
}

/**
 * Compara una pasada entera contra la anterior.
 *
 * Devuelve un `Cambio` por cada medida de la pasada nueva MÁS uno por cada
 * comprobación rota (con `ahora: null`), porque una comprobación que se cae no
 * puede desaparecer del informe: desaparecer es exactamente cómo un fallo se
 * confunde con estar bien.
 */
export function compararPasadas(ahora: Pasada, base: Pasada | null): Cambio[] {
  const previos = new Map<string, Resultado>();
  for (const r of base?.resultados ?? []) previos.set(r.clave, r);

  const cambios: Cambio[] = [];
  for (const r of ahora.resultados) {
    const prev = previos.get(r.clave) ?? null;

    if (r.estado === "rota") {
      cambios.push({
        claveComprobacion: r.clave,
        tituloComprobacion: r.titulo,
        clave: r.clave,
        titulo: r.titulo,
        direccion: "rota",
        ahora: null,
        antes: null,
        deltaPuntos: null,
        poblacionMovida: false,
        frase: r.fallo ? `no se pudo medir: ${r.fallo}` : fraseDe("rota", null, null, null),
      });
      continue;
    }

    const antesPorClave = new Map<string, Medida>();
    if (prev?.estado === "medida") for (const m of prev.medidas) antesPorClave.set(m.clave, m);

    for (const m of r.medidas) {
      const previa = antesPorClave.get(m.clave) ?? null;
      const comparado = compararMedida(m, previa);
      // Estaba rota y ahora mide: eso se dice, no se disfraza de «nueva».
      const direccion: Direccion = prev?.estado === "rota" ? "se-arregla" : comparado.direccion;
      cambios.push({
        claveComprobacion: r.clave,
        tituloComprobacion: r.titulo,
        clave: m.clave,
        titulo: m.titulo,
        direccion,
        ahora: m,
        antes: previa,
        deltaPuntos: comparado.deltaPuntos,
        poblacionMovida: poblacionSeMovio(m, previa),
        frase: fraseDe(direccion, m, previa, comparado.deltaPuntos),
      });
    }
  }
  return cambios;
}

/** Orden de gravedad: primero lo que hay que mirar. */
const GRAVEDAD: Record<Direccion, number> = {
  rota: 0,
  empeora: 1,
  nueva: 2,
  cambia: 3,
  "se-arregla": 4,
  mejora: 5,
  igual: 6,
};

/** Ordena los cambios por gravedad, y dentro de cada nivel por tamaño del salto. */
export function porGravedad(cambios: readonly Cambio[]): Cambio[] {
  return [...cambios].sort((a, b) => {
    const g = GRAVEDAD[a.direccion] - GRAVEDAD[b.direccion];
    if (g !== 0) return g;
    return Math.abs(b.deltaPuntos ?? 0) - Math.abs(a.deltaPuntos ?? 0);
  });
}

/**
 * ¿Hay que dar la cara? Sí cuando algo ha EMPEORADO o cuando algo NO se pudo
 * medir. Es lo que decide el código de salida del guion, igual que
 * `inventario:biblioteca:check` sale con 1 cuando el censo está desfasado.
 *
 * Lo que NO avisa, a propósito: `mejora` (alguien lo arregló), `cambia` (una
 * medida de contexto que se ha movido) y `nueva`. Que arreglar algo ponga esto
 * en rojo sería la forma más rápida de que dejara de mirarse.
 */
export function hayQueAvisar(cambios: readonly Cambio[]): boolean {
  return cambios.some((c) => c.direccion === "empeora" || c.direccion === "rota");
}

/** Cuántos hay de cada dirección. Para la cabecera del informe. */
export function resumen(cambios: readonly Cambio[]): Record<Direccion, number> {
  const r: Record<Direccion, number> = {
    rota: 0,
    empeora: 0,
    nueva: 0,
    cambia: 0,
    "se-arregla": 0,
    mejora: 0,
    igual: 0,
  };
  for (const c of cambios) r[c.direccion]++;
  return r;
}
