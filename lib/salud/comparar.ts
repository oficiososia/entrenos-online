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
 * ── …PERO LA PROPORCIÓN SOLA TAMBIÉN MIENTE: LAS DOS TIENEN QUE ESTAR DE
 *    ACUERDO ──────────────────────────────────────────────────────────────────
 * Medido el 2026-09-21, y costó 26 empujes seguidos en rojo — el último verde
 * fue el 29-ago. Una fracción sobre un censo que ENCOGE sube sola:
 *
 *     doctrina sin enchufar   4 de 1438  →  4 de 1421      0,2782% → 0,2815%
 *
 * Las mismas CUATRO piezas, ni una más. Nadie escribió doctrina nueva: se
 * retiró código, el suelo bajó, y la misma cuenta pasó a ocupar una fracción
 * infinitesimalmente mayor. El comparador lo llamaba `empeora` con un delta de
 * +0,0033 puntos —que el informe ni siquiera podía pintar: sale «+0.0»— y
 * tumbaba el build. Tres semanas empujando sin red por un artefacto de
 * redondeo, y el motor de salud dejó de proteger justo por gritar de más.
 *
 * Lo que NO se hizo, y por qué: subir un umbral. Un umbral generoso tapa este
 * caso y de paso tapa las regresiones pequeñas de verdad; y no distingue «se
 * movió el suelo» de «se movió poquito a peor», que es justo lo que hay que
 * distinguir. Mueve el problema, no lo resuelve. Y además no vale igual para
 * todas: el censo de la biblioteca se mide sobre UNA población de 1, donde
 * cualquier umbral en puntos o se lo come todo o no hace nada.
 *
 * La regla que sí lo resuelve: **hay DOS lecturas del mismo hecho —la
 * proporción y la cuenta absoluta de lo malo— y solo se juzga cuando las dos
 * dicen lo mismo.** `empeora` exige que la proporción suba por el lado malo Y
 * que haya MÁS de lo malo que antes. Si solo se movió el suelo, o si las dos
 * lecturas se contradicen, sale `cambia`: se enseña con sus muestras, se dice
 * cuál de las dos se movió, y no dispara nada. Lo mismo por el otro lado: un
 * porcentaje que baja porque el censo creció NO es una `mejora`, es el mismo
 * problema con otra cara, y decirle «mejora» sería mentirle.
 *
 * Lo que esto NO relaja: la cuenta de lo malo sube un solo punto y, si la
 * proporción acompaña, sigue saliendo `empeora` y sigue tumbando el build.
 * No hay umbral nuevo; la tolerancia sigue siendo 0 por defecto.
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
 * Cuatro piezas lo evitan, y las cuatro están aquí:
 *   · `mejora` y `empeora` son direcciones DISTINTAS, y solo `empeora` avisa.
 *   · `mejor: "contexto"` marca las medidas donde moverse no es ni bueno ni
 *     malo: salen como `cambia`, se ven, y no disparan nada.
 *   · `poblacionMovida` avisa cuando el que se movió fue el SUELO, para poder
 *     separar «el número cambió» de «cambió sobre qué se cuenta».
 *   · `cuentaDeLoMalo` es la segunda lectura, y sin su acuerdo no hay veredicto.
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

/**
 * Por qué una medida sale `cambia`, que no es lo mismo en los dos casos y el
 * informe tiene que poder decirlo con sus palabras.
 */
export type PorQueSeMueve =
  /** La medida es de contexto (`mejor: "contexto"`): moverse no es ni bueno ni malo. */
  | "es-de-contexto"
  /**
   * El porcentaje se movió, la CUENTA de lo malo no — o se movió al revés que
   * el porcentaje. Se movió el suelo, no la medida. No se juzga.
   */
  | "se-movio-el-suelo";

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
   * La SEGUNDA lectura: cuántas piezas malas hay ahora de más (o de menos) que
   * en la línea base, en unidades, no en porcentaje. `null` si falta un lado o
   * si la medida es de contexto (que no tiene lado malo).
   *
   * Es la que separa «hay más de lo malo» de «lo malo cabe en menos sitio».
   */
  deltaCuenta: number | null;
  /** Solo cuando `direccion === "cambia"`: cuál de los dos casos es. */
  porQueSeMueve: PorQueSeMueve | null;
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
 * CUÁNTAS PIEZAS MALAS HAY. En unidades, no en porcentaje.
 *
 * No siempre es el numerador: depende de hacia dónde está la mejora. Si menos
 * es mejor, lo malo es `n` (las 4 piezas de doctrina sin enchufar). Si MÁS es
 * mejor, lo malo es lo que falta (`poblacion − n`): en «el listón del
 * generador», 60 de 100 casillas pasando significa 40 malas, y si mañana entran
 * 200 casillas nuevas que tampoco pasan, lo malo ha crecido de verdad aunque el
 * numerador no se haya movido.
 *
 * `null` en las de contexto: no tienen lado malo, por eso no se juzgan.
 */
export function cuentaDeLoMalo(m: Medida): number | null {
  if (m.mejor === "contexto") return null;
  return m.mejor === "menos" ? m.n : m.poblacion.n - m.n;
}

export interface Comparacion {
  direccion: Direccion;
  deltaPuntos: number | null;
  deltaCuenta: number | null;
  porQueSeMueve: PorQueSeMueve | null;
}

/**
 * Compara UNA medida contra su línea base.
 *
 * `tolerancia` va en puntos porcentuales y por defecto es 0: cualquier
 * movimiento en la dirección mala es empeorar. Se pone a propósito en el lado
 * estricto — un umbral generoso es cómo una regresión pasa de largo. Por eso el
 * artefacto del denominador NO se arregla con un umbral, sino exigiendo que la
 * CUENTA de lo malo diga lo mismo que la proporción (ver la cabecera).
 */
export function compararMedida(ahora: Medida, antes: Medida | null): Comparacion {
  const nada = { deltaPuntos: null, deltaCuenta: null, porQueSeMueve: null };
  if (!antes) return { direccion: "nueva", ...nada };
  const pa = proporcion(ahora);
  const pb = proporcion(antes);
  // Población a cero: no se ha mirado nada. Eso es no poder medir, no un cero.
  if (pa === null || pb === null) return { direccion: "rota", ...nada };

  const delta = limpio((pa - pb) * 100);
  const malosAhora = cuentaDeLoMalo(ahora);
  const malosAntes = cuentaDeLoMalo(antes);
  const deltaCuenta =
    malosAhora === null || malosAntes === null ? null : malosAhora - malosAntes;
  const base = { deltaPuntos: delta, deltaCuenta, porQueSeMueve: null };

  const tol = ahora.tolerancia ?? 0;
  if (Math.abs(delta) <= tol) return { direccion: "igual", ...base };
  // Una medida de contexto se mueve y ya está: ni mejora ni empeora, y sobre
  // todo no dispara la alarma. Ver `Mejor` en tipos.ts para el caso real.
  if (ahora.mejor === "contexto") {
    return { direccion: "cambia", ...base, porQueSeMueve: "es-de-contexto" };
  }

  // LAS DOS LECTURAS. La proporción dice si lo malo pesa más; la cuenta dice si
  // hay más de lo malo. Un veredicto necesita las dos: con solo la proporción,
  // encoger el censo «empeora» sin que nadie haya roto nada, y crecerlo
  // «mejora» sin que nadie haya arreglado nada.
  const subeEsMalo = ahora.mejor === "menos";
  const laProporcionEmpeora = (delta > 0) === subeEsMalo;
  const hayMasDeLoMalo = (deltaCuenta ?? 0) > 0;
  const hayMenosDeLoMalo = (deltaCuenta ?? 0) < 0;

  if (laProporcionEmpeora && hayMasDeLoMalo) return { direccion: "empeora", ...base };
  if (!laProporcionEmpeora && hayMenosDeLoMalo) return { direccion: "mejora", ...base };
  // Desacuerdo, o la cuenta quieta: lo que se movió es el SUELO. Se enseña con
  // sus muestras y no se juzga.
  return { direccion: "cambia", ...base, porQueSeMueve: "se-movio-el-suelo" };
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
  deltaCuenta: number | null,
  porQueSeMueve: PorQueSeMueve | null,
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
  const pct = `de ${desde} a ${hasta} (${signo}${(deltaPuntos ?? 0).toFixed(1)} puntos)`;

  // El caso del denominador: el porcentaje se movió y lo malo NO. Decirlo con
  // el verbo «empeora» fue lo que tuvo el build 26 empujes en rojo, así que la
  // frase tiene que dejar claro cuál de las dos lecturas se movió.
  if (direccion === "cambia" && porQueSeMueve === "se-movio-el-suelo") {
    const malosAhora = cuentaDeLoMalo(ahora);
    const malosAntes = antes ? cuentaDeLoMalo(antes) : null;
    if (deltaCuenta === 0) {
      return (
        `se mueve el SUELO, no la cuenta: siguen siendo ${malosAhora} — ` +
        `el porcentaje va ${pct} porque cambió el denominador, no porque haya más. ` +
        `${cuenta}${suelo}`
      );
    }
    const haciaDonde = (deltaCuenta ?? 0) > 0 ? "más" : "menos";
    return (
      `se mueve, y las dos lecturas NO dicen lo mismo: hay ${haciaDonde} de lo malo ` +
      `(${malosAntes} → ${malosAhora}) mientras el porcentaje va ${pct}. ` +
      `Se enseña y no se juzga. ${cuenta}${suelo}`
    );
  }

  const verbo = VERBO[direccion] ?? direccion;
  return `${verbo}: ${pct} — ${cuenta}${suelo}`;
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
        deltaCuenta: null,
        porQueSeMueve: null,
        poblacionMovida: false,
        frase: r.fallo
          ? `no se pudo medir: ${r.fallo}`
          : fraseDe("rota", null, null, null, null, null),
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
      const porQueSeMueve = direccion === "cambia" ? comparado.porQueSeMueve : null;
      cambios.push({
        claveComprobacion: r.clave,
        tituloComprobacion: r.titulo,
        clave: m.clave,
        titulo: m.titulo,
        direccion,
        ahora: m,
        antes: previa,
        deltaPuntos: comparado.deltaPuntos,
        deltaCuenta: comparado.deltaCuenta,
        porQueSeMueve,
        poblacionMovida: poblacionSeMovio(m, previa),
        frase: fraseDe(
          direccion,
          m,
          previa,
          comparado.deltaPuntos,
          comparado.deltaCuenta,
          porQueSeMueve,
        ),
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
 * medida de contexto, o una a la que se le movió el SUELO y no la cuenta) y
 * `nueva`. Que arreglar algo —o retirar código— ponga esto en rojo sería la
 * forma más rápida de que dejara de mirarse, y ya pasó: 26 empujes seguidos.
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
