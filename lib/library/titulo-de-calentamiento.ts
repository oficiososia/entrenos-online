/**
 * EL TÍTULO DE UN CALENTAMIENTO — un NOMBRE, no una descripción.
 *
 * Su instrucción (2026-08-20), literal: *«lo que hay guardado creo que es todo
 * legacy: si te fijas, son como partes. Y lo que me gustaría es guardar los
 * títulos semánticos explicando de qué va el calentamiento»*.
 *
 * Y su corrección (2026-08-28), después de ver los primeros: *«hay que permitir
 * que sean nombres más normales»*. Tenía razón. Lo que salía era esto:
 *
 *     Natación preparación, técnica de respiración y activación con tubo y progresivos
 *
 * Eso no es un nombre: es un inventario con comas. Un entrenador que busca una
 * pieza en una lista no lee once palabras — lee dos o tres. Sus propias
 * familias marcan el tono, y ninguna pasa de cuatro palabras:
 *
 *     «Umbral subiendo puerto» · «Minutos de umbral en llano»
 *     «Natación suave continua» · «Series de 100 en Z3»
 *
 * ── LA REGLA, ENTONCES: UNA CABEZA Y COMO MUCHO UNA COLA ────────────────────
 * La CABEZA es lo más distintivo que tenga la pieza, y solo eso. La COLA es un
 * único calificador. Nada de enumerar todo lo que lleva dentro: el volumen, las
 * series y el material completo ya están en la ficha, y repetirlos en el
 * nombre es justo lo que él pidió quitar.
 *
 * Y SE CAE LA DISCIPLINA. El diálogo enseña un estante de una sola disciplina:
 * 78 de sus 79 piezas de natación empezaban por la palabra «Natación». Una
 * palabra que llevan todas las filas no distingue ninguna — es la coordenada
 * otra vez, que es de lo que veníamos huyendo. (Si algún día estas piezas se
 * listan mezcladas, esto hay que revisarlo: la ficha sí dice la disciplina.)
 *
 * ── EL VOCABULARIO NO ES DE ESTE FICHERO ────────────────────────────────────
 * Antes lo era, y ése era el defecto. Él lo vio desde la pantalla (2026-08-28):
 *   *«no entiendo por qué dice que no entiendes las siglas: `AL` de aletas,
 *    `ESP` de espalda, `PMD` de punto muerto doble y `PL` que son pies»*.
 *
 * **Tenía toda la razón, y no era ignorancia: era duplicación.** `AL`, `ESP` y
 * `PMD` estaban traducidas en el parser desde el 2026-08-12 — este módulo
 * mantenía su propia lista y no se enteraba, así que las declaraba «siglas que
 * no sé traducir» mientras el parser las leía perfectamente a dos ficheros de
 * distancia. Ahora hay UN glosario (`@/lib/workouts/vocabulario-natacion`) y
 * éste lo IMPORTA. Lo que no esté allí es lo único que sale como no reconocido.
 *
 * PURO: sin IO. Ni escribe ni propone escribir; quien guarda es una action
 * detrás de su clic.
 */

import { ACTIVATION_ROLE } from "@/lib/library/piece-series-order";
import { GLOSARIO, SIGLAS_TRADUCIDAS } from "@/lib/workouts/vocabulario-natacion";

/* ========================================================================== */
/* Su vocabulario — DERIVADO del glosario único, no copiado                   */
/* ========================================================================== */

/** Señal que sí se puede afirmar. */
interface Senal {
  /** Cómo se dice en el título. En su palabra, y con tilde. */
  etiqueta: string;
  /** Qué hay que encontrar en su texto. */
  patron: RegExp;
}

const LETRA = "A-Za-zÁÉÍÓÚÜÑáéíóúüñ";

/**
 * Su notación PEGA la sigla al número — `25PN`, `800/20"AL`, `5CL`. Entre el
 * `5` y la `P` no hay frontera de palabra, así que `\bPN\b` **no las ve** (lo
 * cazó un test). La frontera que hace falta es «que no haya una LETRA al lado»,
 * que además evita que `PA` se dispare dentro de `palas`.
 */
function pegadaANumeros(sigla: string): RegExp {
  const esc = sigla.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // MAYÚSCULAS **Y MINÚSCULAS**: él escribe `br tubo pa` y `8x50 ps 500` tal
  // cual, y exigir mayúscula perdía esas piezas — medido: una de ellas se
  // llamaba «Progresivos» teniendo pies y técnica dentro.
  //
  // La única que NO puede ser insensible es `AL`, porque en minúscula es la
  // preposición castellana («al terminar el rodaje») y traducirla pondría
  // «aletas» en el nombre de una pieza que no las lleva.
  const flags = SOLO_EN_MAYUSCULAS.has(sigla) ? "" : "i";
  return new RegExp(`(?<![${LETRA}])${esc}(?![${LETRA}])`, flags);
}

/** Siglas que en minúscula son una palabra castellana: solo valen en mayúscula. */
const SOLO_EN_MAYUSCULAS = new Set(["AL"]);

/**
 * LAS SIGLAS DE UNA SOLA LETRA NO ENTRAN EN UN TÍTULO. `M` es mariposa en su
 * notación **y también metros** (`800 M`), y `N` es nado y también un número
 * suelto. Traducirlas aquí pondría «mariposa» en el nombre de una pieza que
 * solo dice cuántos metros mide — una afirmación falsa, y de las caras. El
 * parser sí puede con ellas porque mira la posición dentro del paso; un título
 * no tiene ese contexto. `X` (estilos, en el glosario desde el 2026-10-26) es
 * también la de las repeticiones («8x50»).
 */
const AMBIGUAS = new Set(["M", "N", "S", "X"]);

/** Las siglas del glosario, ya como señales buscables, por clase. */
function senalesDeClase(clase: "material" | "estilo" | "modo" | "ejercicio"): Senal[] {
  // Varias siglas dan la misma etiqueta (`AL`/`ALETA`/`ALETAS` → aletas): se
  // buscan todas, y `encuentra` ya se encarga de no repetir la etiqueta.
  return GLOSARIO.filter((g) => g.clase === clase && !AMBIGUAS.has(g.sigla)).map(
    (g) => ({ etiqueta: g.etiqueta, patron: pegadaANumeros(g.sigla) }),
  );
}

/**
 * MATERIAL. Sale del glosario (`AL`→aletas, `TUBO`→tubo, `PA`→palas…) más las
 * palabras que él escribe enteras y en minúscula dentro de la prosa.
 */
const MATERIAL: readonly Senal[] = [
  ...senalesDeClase("material"),
  { etiqueta: "tubo", patron: /\btubo\b/i },
  { etiqueta: "tabla", patron: /\btabla\b/i },
  { etiqueta: "palas", patron: /\bpalas\b/i },
  { etiqueta: "aletas", patron: /\baletas\b/i },
  { etiqueta: "pull", patron: /\bpull\b/i },
];

/** ESTILO. `ESP`→espalda, `BZ`→braza, `CR`→crol… Antes no se nombraba ninguno. */
const ESTILO: readonly Senal[] = [
  ...senalesDeClase("estilo"),
  { etiqueta: "espalda", patron: /\bespalda\b/i },
  { etiqueta: "braza", patron: /\bbraza\b/i },
  { etiqueta: "mariposa", patron: /\bmariposa\b/i },
  { etiqueta: "estilos", patron: /\bestilos\b/i },
];

/**
 * EJERCICIO TÉCNICO — lo que de verdad da nombre a un calentamiento suyo.
 * Del glosario salen los que él ha bautizado (`PMD` → punto muerto doble); las
 * demás son palabras que escribe enteras y que nunca fueron siglas.
 */
const EJERCICIO: readonly Senal[] = [
  ...senalesDeClase("ejercicio"),
  { etiqueta: "puños", patron: /\bpu[ñn]os\b/i },
  { etiqueta: "respiración", patron: /\bresp(irando)?\b/i },
  { etiqueta: "ondulatorio", patron: /\bondulatorio\b/i },
  { etiqueta: "gambrill", patron: /\bgambrill\b/i },
  { etiqueta: "recobro", patron: /\brecobro\b/i },
];

/**
 * MODO — cómo se nada ese tramo: `PN`/`PS`/`PL` → pies. (`BR`/`PULL` ya no es
 * modo aquí: es el PULL, material — dictado del entrenador, 2026-10-25.)
 * **`PL` es una de las cuatro siglas que él nombró el 2026-08-28**, y hasta hoy
 * este módulo no la miraba siquiera: el modo estaba en el glosario y el título
 * lo ignoraba entero.
 *
 * `nado` y `técnica` NO entran aquí: «nado» lo es toda pieza de natación (no
 * separa nada) y la técnica ya tiene su propia señal más abajo.
 */
const MODO: readonly Senal[] = senalesDeClase("modo").filter(
  (s) => s.etiqueta === "pies",
);

/** ¿Hay trabajo técnico declarado, aunque no se sepa de qué? */
const TECNICA_GENERICA: Senal = {
  // También en minúscula y pegada al número: él escribe `500 20tec 100 prog`.
  etiqueta: "técnica",
  patron: /\bt[eé]cnica\b|(?<![A-Za-z])(tec|tca)(?![A-Za-z])/i,
};

/** Cómo sube la intensidad. `PROG` es su palabra más repetida del catálogo. */
const PROGRESIVOS: Senal = {
  etiqueta: "progresivos",
  // `PROG1-4` y `PROG/15"` son suyos, y con `\b` el `PROG1` se escapaba.
  patron:
    /(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])(prog(r|resivos?|resivo)?|porg)(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/i,
};

/** Terreno, solo fuera del agua. */
const SUBIDA: Senal = { etiqueta: "en subida", patron: /\bsubida\b/i };

/**
 * SIGLAS SUYAS QUE SIGUEN SIN TRADUCCIÓN. **Ya no es una lista a mano**: se
 * cazan todas las tiras en mayúsculas de su notación y se descartan las que el
 * glosario sí sabe traducir. Así, cuando alguien añada una sigla al glosario,
 * este módulo deja de declararla desconocida sin tocar una línea de aquí.
 *
 * La lista viva, con la frecuencia con la que él las escribe, la saca
 * `scripts/eval/_siglas-sin-traducir.ts` (archivo 2026-10-11-scripts-versionados).
 */
const POSIBLE_SIGLA = new RegExp(`(?<![${LETRA}])([A-ZÁÉÍÓÚÜÑ]{2,6})(?![${LETRA}])`, "g");

/**
 * Letras que son ESTRUCTURA, no contenido: la zona (`Z6`, `PZ6`, `RZ6`), el
 * descanso (`R=100`), la salida (`C/1'30`) y el multiplicador (`8X25`). El
 * parser las lee; no son siglas que haya que preguntarle.
 */
const NOTACION = /^(P?Z\d?|RZ\d?|R|C|X|CL|RT|DESC|PROG|PORG|REC|RECP|SV|VR|AER|MAX|DESL|POS|PAT|LAT|RESP|TOPE|VML|OK)$/;

function siglasSinTraducir(texto: string): string[] {
  const out = new Set<string>();
  for (const m of texto.matchAll(POSIBLE_SIGLA)) {
    const s = m[1]!;
    if (NOTACION.test(s)) continue;
    if (SIGLAS_TRADUCIDAS.has(s)) continue;
    out.add(s);
  }
  return [...out].sort();
}

/* ========================================================================== */
/* Entrada                                                                    */
/* ========================================================================== */

export interface SerieParaTitular {
  texto: string;
  /** `session_segments.swim_role`. */
  rol: string | null;
}

export interface PiezaParaTitular {
  /** `natacion` | `ciclismo` | `carrera` | otro. */
  discCode: string;
  discNombre: string;
  /** `warmup` | `preparation` | `activation` | `cooldown`. */
  pieceKind: string | null;
  tipo: "warmup" | "cooldown";
  series: readonly SerieParaTitular[];
}

export interface TituloSemantico {
  /**
   * El título propuesto. **`null` = no se puede afirmar nada** — y entonces la
   * ficha se sigue identificando por sus series, que es lo que hace hoy.
   */
  titulo: string | null;
  /** Por qué sale eso, para que se pueda auditar sin leer el código. */
  porQue: string;
  /** Las señales encontradas, en su vocabulario. */
  senales: string[];
  /** Siglas suyas presentes que NADIE en la app traduce todavía. */
  noReconocido: string[];
}

/* ========================================================================== */
/* Las partes: qué hace la pieza                                              */
/* ========================================================================== */

/** Sus papeles medidos (`warmup-checks.ts`), en el orden en que él los escribe. */
type Parte = "entrada" | "técnica" | "activación";

function encuentra(texto: string, senales: readonly Senal[]): string[] {
  const out: string[] = [];
  for (const s of senales) {
    if (!s.patron.test(texto)) continue;
    if (!out.includes(s.etiqueta)) out.push(s.etiqueta);
  }
  return out;
}

/** La zona más alta que toca el texto. `null` = no declara ninguna. */
function zonaMasAlta(texto: string): number | null {
  let max: number | null = null;
  for (const m of texto.matchAll(/\bZ(\d)\b/gi)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && (max == null || n > max)) max = n;
  }
  return max;
}

/** «puños y punto muerto doble». Como mucho dos: a la tercera es un inventario. */
function une(xs: readonly string[]): string {
  const dos = xs.slice(0, 2);
  return dos.length === 2 ? `${dos[0]} y ${dos[1]}` : (dos[0] ?? "");
}

function mayuscula(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ========================================================================== */
/* El título                                                                  */
/* ========================================================================== */

/**
 * Compone un NOMBRE a partir de lo que la pieza hace.
 *
 * Reglas de contención, por orden:
 *  1. Si no hay ni una serie con texto → `null`. No hay de qué hablar.
 *  2. **Una CABEZA**: lo más distintivo que tenga, y solo eso. Por orden de
 *     cuánto separa — el ejercicio técnico primero (lo escribe poco y es lo que
 *     hace única a la pieza), luego el estilo, luego los progresivos, y si no
 *     hay nada de eso, los papeles que la pieza cumple.
 *  3. **Como mucho UNA cola**: el material, o hasta dónde activa, o el terreno.
 *  4. **Sin nada que distinguir se devuelve `null`**: «Entrada» no separa una
 *     pieza de las otras 77, y un título que no distingue es la coordenada otra
 *     vez con más letras.
 */
export function tituloSemanticoDeCalentamiento(
  pieza: PiezaParaTitular,
): TituloSemantico {
  const conTexto = pieza.series.filter((s) => s.texto.trim().length > 0);
  if (conTexto.length === 0) {
    return {
      titulo: null,
      porQue: "La pieza no tiene ni una serie con texto: no hay de qué sacar un título.",
      senales: [],
      noReconocido: [],
    };
  }

  const todo = conTexto.map((s) => s.texto).join(" · ");
  const enAgua = pieza.discCode === "natacion";

  /* ── Las partes ── */
  const partes = new Set<Parte>();
  let zonaDeActivacion: number | null = null;
  const esPiezaDeActivacion = pieza.pieceKind === "activation";

  for (const s of conTexto) {
    const esActivacion = s.rol === ACTIVATION_ROLE || esPiezaDeActivacion;
    if (esActivacion) {
      partes.add("activación");
      const z = zonaMasAlta(s.texto);
      if (z != null && (zonaDeActivacion == null || z > zonaDeActivacion)) {
        zonaDeActivacion = z;
      }
      continue;
    }
    const tieneTecnica =
      encuentra(s.texto, EJERCICIO).length > 0 || TECNICA_GENERICA.patron.test(s.texto);
    if (tieneTecnica) partes.add("técnica");
    else partes.add("entrada");
  }

  /* ── Las señales ── */
  const ejercicios = encuentra(todo, EJERCICIO);
  const estilos = enAgua ? encuentra(todo, ESTILO) : [];
  const modos = enAgua ? encuentra(todo, MODO) : [];
  const tecnica = TECNICA_GENERICA.patron.test(todo);
  const material = encuentra(todo, MATERIAL);
  const progresivos = PROGRESIVOS.patron.test(todo);
  const subida = !enAgua && SUBIDA.patron.test(todo);
  const zonaQueDistingue =
    zonaDeActivacion != null && zonaDeActivacion >= 3 ? zonaDeActivacion : null;

  const senales: string[] = [
    ...ejercicios,
    ...estilos,
    ...modos,
    ...material,
    ...(progresivos ? [PROGRESIVOS.etiqueta] : []),
    ...(subida ? [SUBIDA.etiqueta] : []),
  ];

  const noReconocido = siglasSinTraducir(todo);

  /* ── Regla 4: sin nada que distinguir, no hay título ── */
  const hayDistintivo =
    ejercicios.length > 0 ||
    estilos.length > 0 ||
    modos.length > 0 ||
    material.length > 0 ||
    progresivos ||
    subida ||
    zonaQueDistingue != null;
  if (partes.size <= 1 && !hayDistintivo) {
    return {
      titulo: null,
      porQue:
        "Esta pieza no trae ninguna señal que la distinga de las demás " +
        "(ni material, ni estilo, ni ejercicio técnico, ni progresivos, ni una " +
        "activación que llegue a Z3), así que cualquier título sería la " +
        "coordenada otra vez con más letras.",
      senales: [],
      noReconocido,
    };
  }

  /* ── LA CABEZA: lo que NOMBRA el contenido, por orden de cuánto separa ──
     El ejercicio primero porque lo escribe poco y es lo que hace única a la
     pieza; luego el estilo; luego el modo. Se cogen los DOS primeros, vengan de
     la clase que vengan: «Punto muerto doble y puños», «Espalda y pies». */
  //
  // Y si con eso solo sale UNA palabra, se rellena la segunda plaza con la
  // técnica y luego con los progresivos. Sin ese relleno, tres piezas distintas
  // suyas se llamaban «Pies» a secas y doce «Progresivos» — medido sobre sus 79.
  const nombran = [...ejercicios, ...estilos, ...modos];
  if (nombran.length < 2 && tecnica) nombran.push(TECNICA_GENERICA.etiqueta);
  if (nombran.length < 2 && progresivos) nombran.push(PROGRESIVOS.etiqueta);

  let cabeza: string;
  if (nombran.length > 0) cabeza = une(nombran);
  else {
    const ORDEN: Parte[] = ["entrada", "técnica", "activación"];
    cabeza = une(ORDEN.filter((p) => partes.has(p)));
  }

  /* ── LAS COLAS: hasta DOS, y por ese orden ──
     Con UNA sola cola, 16 de sus 67 piezas salían llamándose «Progresivos» a
     secas — medido, no supuesto. `PROG` lo escribe 51 veces: por sí solo casi
     no separa, y un título que no distingue es la coordenada otra vez. Con la
     segunda cola son «Progresivos con tubo en Z7», que sigue siendo un nombre
     (cinco palabras, como su «Minutos de umbral en llano») y sí separa. */
  const colas: string[] = [];
  if (material.length > 0 && cabeza !== une(material)) colas.push(`con ${une(material)}`);
  if (subida) colas.push("en subida");
  if (zonaQueDistingue != null) colas.push(`en Z${zonaQueDistingue}`);

  // SEIS PALABRAS ES EL TECHO, y se hace cumplir aquí en vez de confiar en que
  // salga corto: «Respiración y técnica con tubo en Z8» son siete y vuelve a ser
  // la frase de la que él se quejó. Las colas se van añadiendo mientras quepan,
  // y la que no cabe se cae — lo que se pierde está en la ficha, el nombre no.
  const MAX_PALABRAS = 6;
  let titulo = cabeza;
  for (const cola of colas.slice(0, 2)) {
    const conCola = `${titulo} ${cola}`;
    if (conCola.split(/\s+/).length > MAX_PALABRAS) break;
    titulo = conCola;
  }
  titulo = mayuscula(titulo);

  return {
    titulo,
    porQue:
      `Sale de lo que la pieza hace: ${[...partes].join(" + ")}` +
      (senales.length > 0 ? `, y de tus palabras «${senales.join("», «")}»` : "") +
      ". El volumen y el número de series no entran: ya están en la ficha.",
    senales,
    noReconocido,
  };
}

/* ========================================================================== */
/* La técnica, para el filtro del panel                                       */
/* ========================================================================== */

/**
 * ¿Esta pieza trabaja técnica?
 *
 * **NO se pregunta por el rol `drill`**: medido el 2026-08-20, ese rol aparece
 * CERO veces en los 195 segmentos. Un filtro que preguntara por él sería un
 * botón que ya se sabe que no puede funcionar — devolvería «ninguna» siempre.
 * Se pregunta por su texto, que es donde él escribe la técnica.
 */
export function trabajaTecnica(series: readonly SerieParaTitular[]): boolean {
  return series.some(
    (s) =>
      encuentra(s.texto, EJERCICIO).length > 0 || TECNICA_GENERICA.patron.test(s.texto),
  );
}
