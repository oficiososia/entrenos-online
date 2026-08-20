/**
 * LOS DOS ESTANTES — el arreglo de fondo del catálogo de calentamientos.
 *
 * El catálogo no está mal medido: está mal MEZCLADO. En la misma estantería
 * conviven calentamientos ENTEROS (varias series encadenadas, su forma de
 * escribirlos) y SERIES SUELTAS (una sola, que es un ingrediente). Medido en BD
 * el 2026-08-20 sobre las 99 piezas de calentamiento: **51 enteros y 48
 * sueltas**, y **15 de esas sueltas son literalmente una serie que ya vive
 * dentro de un entero**. El mismo material servido dos veces hunde la mediana
 * del estante y hace que la mitad de las fichas parezcan pobres cuando son
 * piezas de Lego.
 *
 * Este módulo SEPARA. No borra, no fusiona y no escribe: es una lectura. Qué
 * hacer con las sueltas sigue siendo decisión suya.
 *
 * ── POR QUÉ EL CRITERIO ES EL NÚMERO DE SERIES, Y NO LA PROCEDENCIA ─────────
 * La procedencia (`historico` frente a `escrito`) también parte el catálogo, y
 * casi igual de bien (46 / 46 sobre las mismas 99). Pero vive en la prosa de
 * `notes` y **no se ve en pantalla**: un estante cuyo criterio el entrenador no
 * puede comprobar mirando es un estante en el que no puede confiar. El número
 * de series SÍ se ve — es justo lo que la ficha nueva enseña — así que el
 * estante se explica solo. Consecuencia buena: en bici y carrera el estante de
 * enteros sale VACÍO (ninguna de sus 21 piezas tiene más de una serie), y ese
 * vacío es un hecho suyo, no un fallo de la pantalla.
 *
 * PURO: sin IO, sin `server-only`. Lo importan la query del servidor y el panel
 * de cliente.
 */

import {
  ACTIVATION_ROLE,
  SWIM_ROLE_LABELS,
  isSwimRole,
} from "@/lib/library/piece-series-order";
import { nombreParaMostrar } from "@/lib/library/nombre-de-celda";
import { trabajaTecnica } from "@/lib/library/titulo-de-calentamiento";

/* ========================================================================== */
/* La pieza, tal y como la mira este panel                                    */
/* ========================================================================== */

/** Una serie de la pieza, en orden. Es lo que la ficha enseña. */
export interface SerieDePieza {
  /** La notación tal y como él la escribió. */
  texto: string;
  /** Metros, si la serie mide en metros. `null` = no consta. */
  metros: number | null;
  /** Segundos, si mide en tiempo. `null` = no consta. */
  segundos: number | null;
  /** `session_segments.swim_role`. `null` = no consta. */
  rol: string | null;
}

export type TipoDePiezaDelEstante = "warmup" | "cooldown";

export interface PiezaDelEstante {
  id: string;
  /** El nombre GUARDADO. Que se pinte o no lo decide `nombreDeLaPieza`. */
  nombreGuardado: string;
  tipo: TipoDePiezaDelEstante;
  /** `natacion` | `ciclismo` | `carrera` | `multidisciplina`. */
  discCode: string;
  discNombre: string;
  /** `warmup` | `preparation` | `activation` | `cooldown`. */
  pieceKind: string | null;
  /** Sus series, en orden de `position`. */
  series: SerieDePieza[];
  /** Suma de `volume_meters`. `null` = ninguna serie declara metros. */
  metros: number | null;
  /** Suma de `duration_seconds`. `null` = ninguna serie declara tiempo. */
  segundos: number | null;
  /** `workout_sessions.total_duration_estimate_s`. */
  duracionEstimadaS: number | null;
  /** Cuántos bloques la tienen puesta hoy. */
  bloquesQueLaUsan: number;
  /** `owner_user_id IS NULL` — pieza del catálogo compartido. */
  esDelSistema: boolean;
}

/* ========================================================================== */
/* EL NOMBRE — y por qué la regla que ya existe NO sirve para esta familia     */
/* ========================================================================== */

/**
 * MEDIDO ANTES DE ESCRIBIR NADA (2026-08-20, las 112 piezas):
 * `esNotacionCruda()` acierta **0 de 112** y `esNombreAutogenerado()` **0 de
 * 112**. La regla de `nombre-de-celda.ts` **no ve el problema de esta familia**,
 * y es correcto que no lo vea: está escrita para nombres de BLOQUE
 * (`Z4 · desarrollo_habilidad · N3`) y para notación pelada (`+-300metros`).
 * Estos nombres tienen palabras de sobra, así que pasan el filtro entero.
 *
 * Así que la regla de aquí **no la sustituye: la encadena**. Primero pregunta a
 * la de siempre (si ella ya dice que no es un nombre, se acabó), y después
 * añade lo único que esta familia tiene de propio, que son dos formas medidas:
 *
 *   1. **El nombre repite, literal, el texto de una de sus propias series** —
 *      95 de 112. Sale de la plantilla de un script
 *      (`scripts/tmp-generar-migracion-calentamientos.mjs:56`):
 *      `Calentamiento natacion · ${metros} m en ${n} series · ${primera_serie}`.
 *   2. **Empieza por `<Rol> <disciplina> ·`** — 109 de 112. Es la coordenada de
 *      esta familia, igual que `Z4 · objetivo · N3` lo es de los bloques.
 *
 * Nombres del catálogo que sobreviven a las dos: **3**, y los tres los escribió
 * la app. En el catálogo de hoy **no hay ni un nombre humano**, así que este
 * panel enseña la pieza y no su nombre. En cuanto él escriba uno, aparece.
 */

/** `Calentamiento natacion · …`, `Activación carrera · …`, `Preparación bici · …` */
const PREFIJO_DE_ROL =
  /^(calentamiento|activaci[oó]n|preparaci[oó]n|vuelta a la calma|suave)\s+(nataci[oó]n|ciclismo|bici|carrera|multidisciplina|bici\/carrera)\b/i;

/** Comillas, `×`, espacios raros y mayúsculas fuera: comparar contenido, no tipografía. */
function normalizar(s: string): string {
  return s
    .replace(/[’‘′´`]/g, "'")
    .replace(/[”“″]/g, '"')
    .replace(/[×✕]/g, "x")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export interface NombreDePieza {
  /** Lo que se pinta. `null` = no se pinta nada; la ficha se identifica por sus series. */
  texto: string | null;
  /** `true` solo si lo escribió él. */
  esSuyo: boolean;
  /** Por qué no se pinta. Para poder decirlo una vez arriba, no ficha a ficha. */
  motivo: "repite_su_contenido" | "prefijo_de_rol" | "regla_de_bloques" | null;
}

/**
 * ¿Este nombre dice algo, o es el contenido otra vez?
 *
 * `zona` y `codigoObjetivo` van en blanco a propósito: las piezas de biblioteca
 * no tienen coordenada de celda, así que `esNombreAutogenerado` no puede
 * disparar — pero la llamada se hace igual, para que si mañana alguien arregla
 * aquella regla, esta la herede sin tocar nada.
 */
export function nombreDeLaPieza(
  nombreGuardado: string | null | undefined,
  series: readonly { texto: string }[],
): NombreDePieza {
  const bruto = nombreGuardado?.trim();
  if (!bruto) return { texto: null, esSuyo: false, motivo: null };

  const deLaOtraRegla = nombreParaMostrar(bruto, "", "");
  if (!deLaOtraRegla.esReal) {
    return { texto: null, esSuyo: false, motivo: "regla_de_bloques" };
  }

  if (PREFIJO_DE_ROL.test(bruto)) {
    return { texto: null, esSuyo: false, motivo: "prefijo_de_rol" };
  }

  const n = normalizar(bruto);
  for (const s of series) {
    const t = normalizar(s.texto);
    if (t.length >= 4 && n.includes(t)) {
      return { texto: null, esSuyo: false, motivo: "repite_su_contenido" };
    }
  }

  return { texto: deLaOtraRegla.texto, esSuyo: true, motivo: null };
}

/* ========================================================================== */
/* LA MEDIDA — o el hueco, que nunca es un cero                               */
/* ========================================================================== */

export interface MedidaDePieza {
  /** `false` = no hay ninguna medida en ningún sitio. */
  hayMedida: boolean;
  metros: number | null;
  segundos: number | null;
  /**
   * La consecuencia, escrita. Sin medida la pieza **no llega al reloj**: nada
   * la puede publicar ni sumar. Es lo que se pinta en vez de un «—» mudo o de
   * un «Sin objetivo», que dice el estado interno y no lo que pasa.
   */
  consecuencia: string | null;
}

/**
 * Qué mide la pieza. Mira las TRES fuentes, no dos: metros de las series,
 * segundos de las series y la duración estimada de la sesión.
 *
 * Lo de mirar las tres no es celo: la tarjeta de hoy solo mira metros +
 * estimada, así que una pieza medida en segundos de serie le saldría «Sin
 * objetivo» teniéndolos. Medido el 2026-08-20 las dos definiciones coinciden
 * (13 piezas), pero coinciden por casualidad del dato de hoy, no por diseño.
 */
export function medidaDePieza(p: {
  metros: number | null;
  segundos: number | null;
  duracionEstimadaS: number | null;
}): MedidaDePieza {
  const metros = p.metros != null && p.metros > 0 ? p.metros : null;
  const segundosSerie = p.segundos != null && p.segundos > 0 ? p.segundos : null;
  const estimada =
    p.duracionEstimadaS != null && p.duracionEstimadaS > 0
      ? p.duracionEstimadaS
      : null;
  const segundos = segundosSerie ?? estimada;

  if (metros == null && segundos == null) {
    return {
      hayMedida: false,
      metros: null,
      segundos: null,
      consecuencia: "No llega al reloj: sin medida no se puede publicar ni sumar.",
    };
  }
  return { hayMedida: true, metros, segundos, consecuencia: null };
}

/* ========================================================================== */
/* LOS DOS ESTANTES                                                           */
/* ========================================================================== */

export type Estante = "entero" | "suelta";

/** Un entero tiene varias series encadenadas; una suelta, una (o ninguna). */
export function estanteDe(p: { series: readonly unknown[] }): Estante {
  return p.series.length >= 2 ? "entero" : "suelta";
}

export interface Estantes {
  enteros: PiezaDelEstante[];
  sueltas: PiezaDelEstante[];
  /**
   * Ids de sueltas cuyo texto es LITERAL una serie de algún entero. **No se
   * esconden**: se marcan. Que desaparezcan o no es decisión suya, y está
   * abierta.
   */
  yaVivenDentro: Set<string>;
  /** Para cada suelta de `yaVivenDentro`, en qué enteros vive. */
  dondeVive: Map<string, string[]>;
}

/**
 * Parte el catálogo en dos y marca los solapes. **No borra ninguna pieza y no
 * fusiona ninguna**: las dos listas juntas suman exactamente lo que entró.
 */
export function repartirEnEstantes(
  piezas: readonly PiezaDelEstante[],
): Estantes {
  const enteros: PiezaDelEstante[] = [];
  const sueltas: PiezaDelEstante[] = [];
  for (const p of piezas) {
    if (estanteDe(p) === "entero") enteros.push(p);
    else sueltas.push(p);
  }

  // Índice texto normalizado → ids de enteros que lo contienen.
  const indice = new Map<string, string[]>();
  for (const e of enteros) {
    for (const s of e.series) {
      const clave = normalizar(s.texto);
      if (clave.length < 4) continue;
      const lista = indice.get(clave);
      if (lista) lista.push(e.id);
      else indice.set(clave, [e.id]);
    }
  }

  const yaVivenDentro = new Set<string>();
  const dondeVive = new Map<string, string[]>();
  for (const s of sueltas) {
    const texto = s.series[0]?.texto;
    if (!texto) continue;
    const dentro = indice.get(normalizar(texto));
    if (dentro && dentro.length > 0) {
      yaVivenDentro.add(s.id);
      dondeVive.set(s.id, [...new Set(dentro)]);
    }
  }

  return { enteros, sueltas, yaVivenDentro, dondeVive };
}

/* ========================================================================== */
/* LAS CUATRO LECTURAS DE ARRIBA                                              */
/* ========================================================================== */

export interface LecturaDelEstante {
  clave: "enteros" | "sueltas" | "sin_colgar" | "sin_medida";
  n: number;
  titulo: string;
  /** Una línea. Nunca una banda de alerta ni un código de color. */
  frase: string;
  /** `true` cuando el número es un problema y tiene adónde ir. */
  esProblema: boolean;
}

/**
 * Los cuatro números de la cabecera, calculados de lo que hay DELANTE — no
 * copiados de un informe. Si mañana cambia el catálogo, cambian solos.
 */
export function lecturasDelEstante(
  piezas: readonly PiezaDelEstante[],
  estantes: Estantes,
  tipo: TipoDePiezaDelEstante = "warmup",
): LecturaDelEstante[] {
  const sinColgar = piezas.filter((p) => p.bloquesQueLaUsan === 0).length;
  const sinMedida = piezas.filter((p) => !medidaDePieza(p).hayMedida).length;
  const dentro = estantes.yaVivenDentro.size;

  return [
    {
      clave: "enteros",
      n: estantes.enteros.length,
      titulo: estantes.enteros.length === 1 ? "entero" : "enteros",
      frase:
        estantes.enteros.length === 0
          ? "Aquí no hay ninguna pieza de varias series."
          : tipo === "warmup"
            ? "Varias series encadenadas: tu forma de escribirlos."
            : "Varias series encadenadas: tu forma de escribirlas.",
      esProblema: false,
    },
    {
      clave: "sueltas",
      n: estantes.sueltas.length,
      titulo: estantes.sueltas.length === 1 ? "serie suelta" : "series sueltas",
      frase:
        dentro > 0
          ? `Son la despensa. ${dentro} ${dentro === 1 ? "ya vive" : "ya viven"} dentro de un entero.`
          : tipo === "warmup"
            ? "Son la despensa: ingredientes, no calentamientos."
            : "Una serie cada una — que es como las escribes.",
      esProblema: false,
    },
    {
      clave: "sin_colgar",
      n: sinColgar,
      titulo: sinColgar === 1 ? "sin colgar" : "sin colgar",
      frase:
        sinColgar === 0
          ? "Todas están puestas en algún bloque."
          : "No las apunta ningún bloque, así que no las usa ningún plan.",
      esProblema: sinColgar > 0,
    },
    {
      clave: "sin_medida",
      n: sinMedida,
      titulo: "no llegan al reloj",
      frase:
        sinMedida === 0
          ? "Todas dicen cuánto miden."
          : "Sin medida no se pueden publicar ni sumar a la sesión.",
      esProblema: sinMedida > 0,
    },
  ];
}

/* ========================================================================== */
/* BUSCAR EN UN CATÁLOGO SIN NOMBRES                                          */
/* ========================================================================== */

/**
 * NO SE BUSCA POR NOMBRE, PORQUE NO HAY NOMBRES.
 *
 * 95 de 112 nombres repiten el texto de su propia serie, así que un buscador
 * por nombre es, en la práctica, un buscador por notación con un paso de más y
 * con falsos negativos (la plantilla trunca la serie, así que media notación no
 * está en el nombre). Se busca por lo que la pieza ES:
 *
 *   · **la forma**   — cuántas series, si lleva técnica, si lleva activación
 *   · **el tamaño**  — cuánto mide, contra su banda
 *   · **la notación**— el texto de las series, que es el contenido de verdad
 *
 * El campo de texto mira la NOTACIÓN y el nombre a la vez, pero se rotula por
 * lo primero: quien teclea `400` quiere las que llevan un 400 dentro.
 */
export interface FiltroDeBusqueda {
  /** Texto libre contra la notación (y el nombre, por si algún día lo hay). */
  texto?: string;
  /** `null`/ausente = las dos formas. */
  forma?: "con_tecnica" | "con_activacion" | "sin_activacion" | null;
  /** `null`/ausente = cualquier tamaño. */
  tamano?: "sin_medida" | "dentro" | "por_debajo" | "por_encima" | null;
  /** Banda contra la que juzgar `tamano`. Sin banda, ese filtro se apaga. */
  banda?: { min: number; max: number } | null;
}

/**
 * ¿Trabaja técnica?
 *
 * **NO se pregunta por `swim_role='drill'`.** Esa era la primera versión de
 * esto y era un filtro muerto: medido el 2026-08-20 sobre los 195 segmentos,
 * el rol `drill` aparece **CERO veces** (109 `warmup`, 25 `preset`, 61 sin
 * rol). La píldora habría devuelto «ninguna» siempre — justo el botón que ya se
 * sabe que no puede funcionar. La técnica se detecta por SU texto, que es donde
 * él la escribe (`lib/library/titulo-de-calentamiento.ts`).
 */
export function llevaTecnica(p: PiezaDelEstante): boolean {
  return trabajaTecnica(p.series);
}

/** ¿Lleva activación? La señal declarada es `swim_role='preset'`. */
export function llevaActivacion(p: PiezaDelEstante): boolean {
  return (
    p.series.some((s) => s.rol === ACTIVATION_ROLE) || p.pieceKind === "activation"
  );
}

/** La etiqueta del rol en su idioma. `null` cuando el rol no consta. */
export function etiquetaDeRol(rol: string | null): string | null {
  return isSwimRole(rol) ? SWIM_ROLE_LABELS[rol] : null;
}

/**
 * ¿Pasa el filtro? Cada eje se apaga solo cuando no se pide, y **el eje de
 * tamaño se apaga entero si no hay banda**: juzgar «se queda corta» sin banda
 * sería inventar el criterio.
 */
export function pasaElFiltro(
  p: PiezaDelEstante,
  f: FiltroDeBusqueda,
): boolean {
  const texto = f.texto?.trim().toLowerCase();
  if (texto) {
    const heno = [p.nombreGuardado, ...p.series.map((s) => s.texto)]
      .join(" · ")
      .toLowerCase();
    if (!heno.includes(texto)) return false;
  }

  if (f.forma === "con_tecnica" && !llevaTecnica(p)) return false;
  if (f.forma === "con_activacion" && !llevaActivacion(p)) return false;
  if (f.forma === "sin_activacion" && llevaActivacion(p)) return false;

  if (f.tamano) {
    const m = medidaDePieza(p);
    if (f.tamano === "sin_medida") return !m.hayMedida;
    if (!m.hayMedida) return false;
    if (!f.banda) return true; // sin banda no se juzga el tamaño
    const cantidad = m.metros ?? m.segundos;
    if (cantidad == null) return false;
    if (f.tamano === "dentro") {
      return cantidad >= f.banda.min && cantidad <= f.banda.max;
    }
    if (f.tamano === "por_debajo") return cantidad < f.banda.min;
    if (f.tamano === "por_encima") return cantidad > f.banda.max;
  }

  return true;
}
