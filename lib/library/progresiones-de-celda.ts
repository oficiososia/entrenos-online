/**
 * UNA PROGRESIÓN SUYA: varias celdas puestas en el orden en que las pinchó.
 *
 * Su definición, literal: *«dentro de una rejilla están las celdas, y el
 * conjunto de ellas ordenadas por otro agente hace una progresión»*. Y su
 * encargo: *«un botón que sea "nueva progresión", y entonces el usuario hace
 * click encima de las celdas… y se guardan como la progresión en el orden del
 * click»*.
 *
 * Aquí vive solo la ARITMÉTICA, sin base de datos y sin React: qué se lee de
 * una cadena de peldaños. La escritura está en
 * `app/(app)/library/progresiones-actions.ts` y el gesto en
 * `components/library/progresion-*.tsx`.
 *
 * ── LOS DOS EJES, QUE SON LA RAZÓN DE QUE ESTO EXISTA ───────────────────────
 * Sus palabras (`docs/biblioteca/VOCABULARIO.md`): *«la idea es que entiendan
 * la complejidad de la progresión EN VOLUMEN Y EN TIEMPO… es lo complejo»*.
 *
 * Una progresión que solo enseñe metros se queda corta, y él lo dice con su
 * propio ejemplo: del peldaño 1 al 2 el volumen sube poco (750 → 900) y **el
 * reloj se aprieta** (`C/45"` → `C/30"`); del 2 al 3 el volumen **se dobla**
 * (900 → 1.800) y el reloj **se devuelve** (`C/30"` → `C/1'`). Cede en un eje
 * para poder saltar en el otro. Por eso este módulo devuelve DOS carriles y no
 * un número por paso.
 *
 * Y no es solo su ejemplo. Medido sobre el catálogo entero (502 casillas-nivel,
 * 3.419 peldaños — `scripts/eval/_prog-columna-vs-fila.ts`): por la COLUMNA
 * (mismo peldaño, nivel a nivel) el volumen sube el 59,1 % de las veces con
 * mediana +10,0 % y el reloj se mueve el 15,5 %; por la FILA (mismo nivel,
 * peldaño a peldaño) el volumen se queda igual el 47,4 % y el reloj se mueve el
 * 68,6 %. **La columna es el eje del volumen y la fila el del tiempo**, y las
 * dos son progresiones suyas. La misma lectura tiene que servir para las dos:
 * en una de fila el carril de volumen se ve quieto, y eso ES la información.
 *
 * ── EL RELOJ SE LEE DE SU TEXTO, NO DE UNA COLUMNA DERIVADA ─────────────────
 * `C/45"`, `C/30"`, `C/1'`, `r=15"`, `R'=3'`, `r=100Z1`. Se leen tal como los
 * escribe y se comparan como los escribe. La dirección (aprieta / devuelve)
 * solo se dice cuando los dos pasos traen una marca EN TIEMPO comparable: un
 * `r=100Z1` son metros, y convertirlos a segundos exigiría un ritmo que aquí no
 * se tiene. Cuando no se puede decir hacia dónde va, se dice que cambia — nunca
 * se inventa un sentido.
 *
 * ── NI UNA NOTA, NI UN SEMÁFORO ─────────────────────────────────────────────
 * Este módulo no juzga si una progresión es buena. El juez es él. Enseña lo
 * medido y se calla.
 */

import { notacionDeVolumen } from "@/lib/workouts/cell-matrix";

/**
 * EL FICHERO QUE HAY QUE APLICAR PARA QUE ESTO PUEDA GUARDAR, y que **no está
 * aplicado** a propósito: es una decisión suya, no un olvido.
 *
 * Vive aquí y no en la acción porque un fichero `"use server"` solo puede
 * exportar funciones asíncronas — lo dice Next al construir, no TypeScript, así
 * que se ve en pantalla y no en `tsc`.
 */
export const MIGRACION_DE_PROGRESIONES =
  "supabase/migrations/PROPUESTA_NO_APLICADA_progresiones_de_celda.sql";

/* -------------------------------------------------------------------------- */
/* UN PASO                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño encadenado, ya resuelto para pintarlo.
 *
 * `workoutId` puede ser `null`: si él borra el entreno, el paso NO desaparece
 * —la progresión se encogería sola y en silencio—; se queda con la notación del
 * día en que lo encadenó y la pantalla lo dice. Un error se ve como error.
 */
export interface PasoDeProgresion {
  /** `workouts.id`. `null` = el peldaño ya no existe. */
  workoutId: number | null;
  /** N1…N10 donde cayó. `null` cuando no se ha podido resolver. */
  nivel: number | null;
  /** Su notación. Si el peldaño ya no existe, la que tenía al encadenarlo. */
  texto: string;
  /** Volumen en zona, en la unidad de la celda. `null` = no medido. */
  volumen: number | null;
  /** El peldaño que había aquí ya no existe. */
  huerfano: boolean;
}

/* -------------------------------------------------------------------------- */
/* EL RELOJ, LEÍDO DE SU TEXTO                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Una marca de tiempo suya, tal como la escribe.
 *
 * `segundos` es `null` cuando la marca NO está en tiempo (`r=100Z1` son cien
 * metros de Z1). No se convierte: para pasar metros a segundos haría falta el
 * ritmo de la zona, que no vive aquí — y un número deducido con la cara de un
 * número suyo es el defecto que esta casa ya paga en otras pantallas.
 */
export interface MarcaDeReloj {
  /** Tal como está escrito, normalizado a comillas rectas y sin espacios. */
  crudo: string;
  /** `C/…` es la SALIDA (tiempo de ciclo); `r=` / `R=` / `R'=` la recuperación. */
  clase: "salida" | "recuperacion";
  /** Segundos, o `null` si la marca no está en tiempo. */
  segundos: number | null;
}

/** `’ ‘ ´ \`` → `'` y `” “` → `"`. Su texto viene de mil sitios. */
function normalizar(texto: string): string {
  return texto
    .normalize("NFKC")
    .replace(/[’‘´`]/g, "'")
    .replace(/[”“]/g, '"');
}

/**
 * `45"` → 45 · `1'` → 60 · `1'30` → 90 · `1'30"` → 90 · `100Z1` → `null`.
 *
 * La condición es dura a propósito: sin `'` ni `"` no es tiempo y devuelve
 * `null`. Un `r=100` a secas en una celda de natación son metros.
 */
function segundosDeMarca(valor: string): number | null {
  const v = valor.replace(/\s+/g, "");
  const conMinutos = /^(\d+)'(\d*)"?$/.exec(v);
  if (conMinutos) {
    const min = Number(conMinutos[1]);
    const seg = conMinutos[2] ? Number(conMinutos[2]) : 0;
    return min * 60 + seg;
  }
  const soloSegundos = /^(\d+)"$/.exec(v);
  if (soloSegundos) return Number(soloSegundos[1]);
  return null;
}

/**
 * Las marcas de reloj de un entreno suyo, en el orden en que las escribe.
 *
 * La expresión es la misma con la que se midió el catálogo entero
 * (`scripts/eval/_prog-columna-vs-fila.ts`): lo que se enseña en pantalla y lo
 * que sostiene las cifras del diseño se leen igual, o la pantalla estaría
 * ilustrando otra medida.
 */
export function marcasDeReloj(texto: string): MarcaDeReloj[] {
  const s = normalizar(texto);
  const out: MarcaDeReloj[] = [];
  const re = /([cC]\s*\/\s*|[rR]'?\s*[:=]\s*)(\d+(?:\s*'\s*\d*\s*"?|\s*"|\s*[a-zA-Z]*\d*)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const prefijo = m[1] ?? "";
    const valor = m[2] ?? "";
    out.push({
      crudo: m[0].replace(/\s+/g, ""),
      clase: /^[cC]/.test(prefijo) ? "salida" : "recuperacion",
      segundos: segundosDeMarca(valor),
    });
  }
  return out;
}

/**
 * LO QUE SE ESCRIBE EN EL CHIP: su reloj, tal como lo escribe él.
 *
 * Prioriza la SALIDA porque es la que él mueve en natación —su ejemplo entero
 * son tres salidas—, y cae a la recuperación cuando no hay ninguna. `null`
 * cuando el entreno no escribe reloj: ahí no se pone un cero ni un guion largo,
 * se calla.
 */
export function relojVisible(texto: string): string | null {
  const marcas = marcasDeReloj(texto);
  const salidas = marcas.filter((m) => m.clase === "salida");
  const elegidas = salidas.length > 0 ? salidas : marcas;
  if (elegidas.length === 0) return null;
  return elegidas.map((m) => m.crudo).join(" ");
}

/* -------------------------------------------------------------------------- */
/* LOS DOS CARRILES                                                            */
/* -------------------------------------------------------------------------- */

/** Cómo se mueve el VOLUMEN de un paso al siguiente. */
export interface SaltoDeVolumen {
  clase: "sube" | "baja" | "igual" | "sin_medida";
  /** `+150 m` · `×2` · `−300 m` · `igual` · `sin medir`. */
  texto: string;
}

/** Hacia dónde va el RELOJ de un paso al siguiente. */
export interface SaltoDeReloj {
  /**
   * · `aprieta`   la salida baja: menos descanso para el mismo trabajo.
   * · `devuelve`  la salida sube: se abre el reloj para poder saltar en volumen.
   * · `igual`     escribe lo mismo.
   * · `cambia`    el reloj es otro pero NO se puede decir hacia dónde (las
   *               marcas no están en tiempo, o hay varias y no se arbitra).
   * · `sin_reloj` ninguno de los dos escribe reloj.
   */
  clase: "aprieta" | "devuelve" | "igual" | "cambia" | "sin_reloj";
  texto: string;
}

/**
 * `750 → 900` es `+150 m`; `900 → 1.800` es `×2`. Sus dos maneras de decirlo, y
 * la segunda solo cuando el múltiplo es limpio: un `×1,9` no lo dice nadie.
 */
export function saltoDeVolumen(
  antes: number | null,
  despues: number | null,
  unidad: "m" | "s",
): SaltoDeVolumen {
  if (antes === null || despues === null || antes <= 0) {
    return { clase: "sin_medida", texto: "sin medir" };
  }
  if (antes === despues) return { clase: "igual", texto: "igual" };

  const razon = despues / antes;
  const veces = Math.round(razon);
  if (veces >= 2 && Math.abs(razon - veces) <= 0.01) {
    return { clase: "sube", texto: `×${veces}` };
  }

  const delta = despues - antes;
  const signo = delta > 0 ? "+" : "−"; // menos tipográfico, no un guion
  return {
    clase: delta > 0 ? "sube" : "baja",
    texto: `${signo}${notacionDeVolumen(Math.abs(delta), unidad)}`,
  };
}

/**
 * APRIETA o DEVUELVE, y solo cuando se puede decir.
 *
 * Se compara primero la SALIDA, que es la que él mueve; si no hay salida
 * comparable se prueba con la recuperación EN TIEMPO. Con varias marcas del
 * mismo tipo no se arbitra cuál manda —elegir una escondería la otra— y se dice
 * `cambia`, que es lo único cierto.
 */
export function saltoDeReloj(antes: string, despues: string): SaltoDeReloj {
  const a = marcasDeReloj(antes);
  const b = marcasDeReloj(despues);

  if (a.length === 0 && b.length === 0) return { clase: "sin_reloj", texto: "—" };

  // Se comparan en minúsculas: él escribe `C/30"` y `c/30"` indistintamente y
  // eso NO es un cambio de reloj. Lo que se PINTA conserva su mayúscula.
  const crudoA = a.map((m) => m.crudo.toLowerCase()).join(" ");
  const crudoB = b.map((m) => m.crudo.toLowerCase()).join(" ");

  for (const clase of ["salida", "recuperacion"] as const) {
    const ea = a.filter((m) => m.clase === clase && m.segundos !== null);
    const eb = b.filter((m) => m.clase === clase && m.segundos !== null);
    if (ea.length !== 1 || eb.length !== 1) continue;
    const s0 = ea[0]!.segundos!;
    const s1 = eb[0]!.segundos!;
    if (s1 < s0) return { clase: "aprieta", texto: "aprieta" };
    if (s1 > s0) return { clase: "devuelve", texto: "devuelve" };
    // La salida es la misma; el resto del reloj puede no serlo.
    return crudoA === crudoB
      ? { clase: "igual", texto: "igual" }
      : { clase: "cambia", texto: "cambia" };
  }

  return crudoA === crudoB
    ? { clase: "igual", texto: "igual" }
    : { clase: "cambia", texto: "cambia" };
}

/* -------------------------------------------------------------------------- */
/* LA LECTURA ENTERA                                                           */
/* -------------------------------------------------------------------------- */

/** Los dos carriles de una cadena: N pasos → N−1 transiciones en cada uno. */
export interface LecturaDeProgresion {
  /** El reloj de cada paso, tal como él lo escribe. `null` = no escribe reloj. */
  relojes: (string | null)[];
  /** N−1 saltos de volumen, del paso i al i+1. */
  volumen: SaltoDeVolumen[];
  /** N−1 saltos de reloj, del paso i al i+1. */
  reloj: SaltoDeReloj[];
  /** Los niveles distintos que toca, en orden de aparición. Sin nulos. */
  niveles: number[];
  /** Cruza más de un nivel: es la maniobra de COLUMNA. */
  cruzaNiveles: boolean;
}

export function leerProgresion(
  pasos: readonly PasoDeProgresion[],
  unidad: "m" | "s",
): LecturaDeProgresion {
  const relojes = pasos.map((p) => relojVisible(p.texto));
  const volumen: SaltoDeVolumen[] = [];
  const reloj: SaltoDeReloj[] = [];
  for (let i = 1; i < pasos.length; i++) {
    volumen.push(saltoDeVolumen(pasos[i - 1]!.volumen, pasos[i]!.volumen, unidad));
    reloj.push(saltoDeReloj(pasos[i - 1]!.texto, pasos[i]!.texto));
  }
  const niveles: number[] = [];
  for (const p of pasos) {
    if (p.nivel !== null && !niveles.includes(p.nivel)) niveles.push(p.nivel);
  }
  return { relojes, volumen, reloj, niveles, cruzaNiveles: niveles.length > 1 };
}

/* -------------------------------------------------------------------------- */
/* LA CADENA QUE SE ESTÁ CONSTRUYENDO                                          */
/* -------------------------------------------------------------------------- */

/**
 * Un eslabón mientras él lo está pinchando. Es lo que la rejilla sabe de una
 * casilla suya: el entreno, dónde cayó y qué pone.
 */
export interface EslabonEnConstruccion {
  workoutId: number;
  nivel: number;
  texto: string;
  volumen: number | null;
}

/**
 * VOLVER A PINCHAR LA MISMA CASILLA LA QUITA, y renumera. Es el gesto de
 * deshacer que él espera de un modo en el que se pincha: si añadir es un clic,
 * quitar tiene que ser el mismo clic.
 */
export function alternarEslabon(
  cadena: readonly EslabonEnConstruccion[],
  eslabon: EslabonEnConstruccion,
): EslabonEnConstruccion[] {
  const i = cadena.findIndex((e) => e.workoutId === eslabon.workoutId);
  if (i >= 0) return cadena.filter((_, k) => k !== i);
  return [...cadena, eslabon];
}

/** Mover un chip de sitio: reordenar sin volver a empezar. */
export function moverEslabon(
  cadena: readonly EslabonEnConstruccion[],
  desde: number,
  hasta: number,
): EslabonEnConstruccion[] {
  if (desde === hasta) return [...cadena];
  if (desde < 0 || desde >= cadena.length) return [...cadena];
  const destino = Math.max(0, Math.min(cadena.length - 1, hasta));
  const copia = [...cadena];
  const [movido] = copia.splice(desde, 1);
  if (!movido) return [...cadena];
  copia.splice(destino, 0, movido);
  return copia;
}

/** El orden (1-indexado) de un entreno en la cadena, o `null` si no está. */
export function ordenDe(
  cadena: readonly { workoutId: number }[],
  workoutId: number,
): number | null {
  const i = cadena.findIndex((e) => e.workoutId === workoutId);
  return i < 0 ? null : i + 1;
}

/**
 * UN NOMBRE POR DEFECTO QUE NO MIENTE.
 *
 * No describe la progresión —eso sería juzgarla, y el juez es él— sino dónde
 * empieza y dónde acaba, que es lo único que se sabe sin interpretarla.
 * `N1 → N10` cuando cruza niveles; `N5 · 3 peldaños` cuando se queda dentro de
 * uno. Es un punto de partida para el campo, no una etiqueta impuesta.
 */
export function nombrePorDefecto(pasos: readonly PasoDeProgresion[]): string {
  const niveles = pasos.map((p) => p.nivel).filter((n): n is number => n !== null);
  if (niveles.length === 0) return `${pasos.length} peldaños`;
  const primero = niveles[0]!;
  const ultimo = niveles[niveles.length - 1]!;
  const plural = pasos.length === 1 ? "1 peldaño" : `${pasos.length} peldaños`;
  return primero === ultimo ? `N${primero} · ${plural}` : `N${primero} → N${ultimo}`;
}
