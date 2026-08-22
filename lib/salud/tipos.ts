/**
 * SALUD — el vocabulario de las comprobaciones que corren solas.
 *
 * ── Por qué existe ──────────────────────────────────────────────────────────
 * La app no sabe decir cuándo se equivoca. Todos los fallos de esta semana los
 * encontró alguien mirando: la aritmética del descanso llevaba meses mal, un
 * aviso se calculaba y se escondía, una regla de doctrina se enseña en un texto
 * y no la aplica ningún cálculo. Las medidas que cazan eso YA estaban escritas
 * en `scripts/eval/_calidad-*.ts`; lo único que les faltaba era correr solas y
 * dejar rastro.
 *
 * ── Las tres reglas que este modelo hace imposibles de saltarse ─────────────
 *  1. **Cada número lleva su POBLACIÓN y su FECHA.** Por eso `Medida.poblacion`
 *     es obligatorio y no un número suelto: lleva el denominador Y de qué está
 *     hecho. Una cifra medida sobre el 29% del catálogo se dio por buena esta
 *     semana justo por no llevarla.
 *  2. **«No pude medirlo» NO es «está bien».** `Resultado.estado` distingue
 *     `medida` de `rota`, y una comprobación rota se PINTA rota — nunca cuenta
 *     como cero ni desaparece.
 *  3. **La señal es que EMPEORE, no el valor.** Por eso una `Medida` no lleva
 *     umbral: el umbral es la pasada anterior. Ver `lib/salud/comparar.ts`.
 *
 * Módulo PURO: sin `"use server"`, sin base de datos, sin red. Lo pueden
 * importar tanto la pantalla como el guion.
 */

/**
 * Las tres clases de comprobación. No se pueden tratar igual y por eso la clase
 * es parte del tipo, no un comentario:
 *
 *  · `codigo`  — lee el código del repo. GRATIS y en segundos: corre cuando
 *                quieras, y al empujar.
 *  · `lectura` — lee la base de datos. Cuesta TIEMPO (minutos), no dinero.
 *                Periódica, con el resultado guardado y su fecha.
 *  · `modelo`  — llama al modelo. Cuesta DINERO. Solo bajo petición, y
 *                diciendo lo que va a costar ANTES de gastarlo.
 *
 * Nunca las tres detrás del mismo botón.
 */
export type Clase = "codigo" | "lectura" | "modelo";

/**
 * Hacia qué lado está la mejora.
 *
 * `contexto` es el tercer valor y no es un adorno: hay medidas que **se mueven
 * cuando algo se arregla**. El 2026-08-22, el commit `8c6eccf` arregló la
 * salida del descanso de nado y de paso subió las casillas retiradas por
 * repetidas de 46 a 407 — porque al escribir bien el descanso, más casillas
 * pasaron a colisionar y la rejilla tuvo que retirarlas. Esa subida es la
 * SOMBRA de un arreglo, no una avería.
 *
 * Marcar esas medidas como `menos` haría que el motor gritara justo el día en
 * que alguien arregla algo, y un aviso que grita cuando trabajas es un aviso
 * que se apaga. Con `contexto` el número se enseña, se compara y se ve moverse
 * — pero NO dispara la alarma por sí solo.
 */
export type Mejor = "menos" | "mas" | "contexto";

/**
 * UN número medido, con todo lo que hace falta para creérselo.
 *
 * `n` sin `poblacion` no es una medida: es una anécdota. Aquí no se puede
 * construir una sin su denominador.
 */
export interface Medida {
  /** Clave estable dentro de su comprobación: es lo que ata la medida con su línea base. */
  clave: string;
  /** Cómo se llama en pantalla, en SUS palabras (celda, bloque, peldaño). */
  titulo: string;
  /** El numerador: lo que se ha contado. */
  n: number;
  /** EL DENOMINADOR, y de qué está hecho. Sin esto el número no vale. */
  poblacion: Poblacion;
  /** Unidad de `n` para pintarlo: «celdas», «entrenos», «reglas». */
  unidad: string;
  /** Hacia dónde es mejor. Decide qué significa que suba. */
  mejor: Mejor;
  /**
   * La cifra que él dio por buena, si la dio. Es CONTEXTO para leer el número,
   * NUNCA el disparador de la alarma: la alarma la dispara empeorar respecto a
   * la pasada anterior, no alejarse de este valor.
   */
  deberia?: number | null;
  /**
   * Cuánto puede moverse la proporción sin que cuente como cambio, en puntos
   * porcentuales. Por defecto 0: cualquier subida es empeorar.
   */
  tolerancia?: number;
  /** Ejemplos concretos (ids, notaciones) para poder ir a mirarlos. */
  muestras?: string[];
}

/** El denominador de una medida, con su descripción. */
export interface Poblacion {
  /** Cuántos elementos se han mirado DE VERDAD (no cuántos hay). */
  n: number;
  /** De qué está hecha: «peldaños del catálogo con estructura», «celdas medibles». */
  que: string;
}

/** `medida` = se pudo medir. `rota` = NO se pudo, y eso no es estar bien. */
export type Estado = "medida" | "rota";

/** Lo que devuelve una comprobación cuando corre. */
export interface Resultado {
  clave: string;
  titulo: string;
  clase: Clase;
  estado: Estado;
  /** Cuando `estado === "rota"`: qué falló, con su texto tal cual. */
  fallo?: string;
  /** Vacío si está rota. Nunca ceros de relleno. */
  medidas: Medida[];
  /** LA FECHA del número, en ISO. */
  cuando: string;
  duracionMs: number;
  /** Dólares gastados de verdad. Solo la clase `modelo` lo trae. */
  costeUsd?: number;
}

/** Una pasada entera: varias comprobaciones medidas a la vez. */
export interface Pasada {
  cuando: string;
  /** El commit que produjo estos números. Sin él no se sabe qué código midió. */
  commit: string | null;
  /** Dónde corrió: `local`, `programada`, `empuje`. */
  donde: string;
  resultados: Resultado[];
}

/** El fichero que se guarda: las últimas pasadas, la más nueva primero. */
export interface Historial {
  /** Versión del formato, para poder cambiarlo sin romper lo guardado. */
  version: 1;
  pasadas: Pasada[];
}

/** La proporción de una medida ∈ [0,1], o `null` si la población es cero. */
export function proporcion(m: Medida): number | null {
  return m.poblacion.n > 0 ? m.n / m.poblacion.n : null;
}

/**
 * Una comprobación registrada. `correr` recibe lo que necesite y devuelve sus
 * medidas; el runner se encarga de la fecha, la duración y de convertir un
 * error en `estado: "rota"` — nunca en un cero.
 */
export interface Comprobacion<Ctx = unknown> {
  clave: string;
  /** Su nombre en pantalla, en sus palabras. */
  titulo: string;
  /** Qué caza, en una frase que él pueda leer. */
  caza: string;
  clase: Clase;
  /**
   * Lo que cuesta, dicho ANTES de correrla. `null` en las clases que no gastan
   * dinero. La pantalla lo enseña antes de que él pulse.
   */
  costeEstimadoUsd?: number | null;
  /** Cuánto tarda, aproximado, para no prometer instantaneidad donde no la hay. */
  tardaAprox: string;
  correr: (ctx: Ctx) => Promise<Medida[]>;
}
