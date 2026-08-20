/**
 * EL TÍTULO SEMÁNTICO DE UN CALENTAMIENTO — de qué VA, no cuánto mide.
 *
 * Su instrucción (2026-08-20), literal: *«lo que hay guardado creo que es todo
 * legacy: si te fijas, son como partes. Y lo que me gustaría es guardar los
 * títulos semánticos explicando de qué va el calentamiento»*.
 *
 * Lo que hay hoy es aritmética disfrazada de nombre —
 * `Calentamiento natacion · 1200 m en 2 series · 8x100/10" AL M/ESP/BR…` —
 * y encima repetida: la insignia ya dice el volumen y la ficha ya dice las
 * series. Un título tiene que decir su FUNCIÓN: qué prepara, qué técnica
 * trabaja, con qué material y hasta dónde activa.
 *
 * ── DE DÓNDE SALE EL VOCABULARIO ────────────────────────────────────────────
 * De SUS 195 series, contadas el 2026-08-20 (`scripts/eval/_panel-cal-vocabulario.ts`).
 * No se inventa ni una palabra: cada término de aquí abajo aparece en su texto
 * con la frecuencia anotada. Es el mismo criterio de `_titulos-propuestos.md`,
 * que compuso los títulos de bloque con su propio vocabulario.
 *
 * ── LO QUE ME NIEGO A NOMBRAR ───────────────────────────────────────────────
 * Su notación lleva siglas suyas —`AL` (20), `PA` (23), `PN` (12), `BR` (13),
 * `CL` (12), `VR` (5), `BZ`, `PMD`, `TCA`— que **no están documentadas en
 * ningún sitio del repositorio**. Traducirlas a ojo pondría en el título una
 * afirmación que nadie ha comprobado, así que **no se traducen**: se devuelven
 * en `noReconocido` para que él las vea y decida. Es la misma sección
 * «Lo que me niego a nombrar» del precedente de títulos de bloque.
 *
 * ── Y EL ROL `drill` NO EXISTE EN LOS DATOS ─────────────────────────────────
 * Medido: de los 195 segmentos, 109 son `warmup`, 25 `preset` y 61 no traen
 * rol. **`drill` aparece CERO veces.** Así que la técnica NO se puede detectar
 * por el rol declarado —hacerlo daría siempre «no hay»— y se detecta por su
 * texto, que es donde él la escribe.
 *
 * PURO: sin IO. Ni escribe ni propone escribir; quien guarda es una action
 * detrás de su clic.
 */

import { ACTIVATION_ROLE } from "@/lib/library/piece-series-order";

/* ========================================================================== */
/* Su vocabulario, con la frecuencia medida                                   */
/* ========================================================================== */

/** Señales que SÍ se pueden afirmar, con el número de veces que él las escribe. */
interface Senal {
  /** Cómo se dice en el título. En su palabra, y con tilde. */
  etiqueta: string;
  /** Qué hay que encontrar en su texto. */
  patron: RegExp;
}

/** Material. Se nombra por su nombre: él lo escribe así. */
const MATERIAL: readonly Senal[] = [
  { etiqueta: "tubo", patron: /\btubo\b/i }, // 12
  { etiqueta: "tabla", patron: /\btabla\b/i }, // 4
  { etiqueta: "palas", patron: /\bpalas\b/i }, // 2
  { etiqueta: "pull", patron: /\bpull\b/i }, // 3
];

/** Trabajo técnico. `drill` no existe como rol: la técnica vive en su texto. */
const TECNICA: readonly Senal[] = [
  { etiqueta: "técnica", patron: /\bt[eé]cnica\b|\btec\b/i }, // 5 + 2
  { etiqueta: "puños", patron: /\bpu[ñn]os\b/i }, // 7
  { etiqueta: "respiración", patron: /\bresp(irando)?\b/i }, // 9 + 2
  { etiqueta: "ondulatorio", patron: /\bondulatorio\b/i }, // 2
  { etiqueta: "gambrill", patron: /\bgambrill\b/i }, // 2
];

/** Cómo sube la intensidad. `PROG` es su palabra más repetida del catálogo. */
const PROGRESIVOS: Senal = {
  etiqueta: "progresivos",
  // Misma frontera que `SIN_TRADUCCION`: `PROG1-4` y `PROG/15"` son suyos, y
  // con `\b` el `PROG1` se escapaba.
  patron:
    /(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])(prog(r|resivos?|resivo)?|porg)(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/i, // 51 + 4 + 2 (su errata)
};

/** Terreno, solo fuera del agua. */
const SUBIDA: Senal = { etiqueta: "en subida", patron: /\bsubida\b/i }; // 2

/**
 * SIGLAS SUYAS QUE NO SÉ TRADUCIR. No se adivinan: se enseñan.
 *
 * Están medidas y son frecuentes, así que callarlas del todo escondería que el
 * título se ha compuesto sin la mitad de lo que dice su serie.
 */
/**
 * OJO CON `\b`: su notación PEGA la sigla al número — `25PN`, `5CL`, `10CL`.
 * Entre `5` y `P` no hay frontera de palabra, así que un `\bPN\b` **no las ve**
 * (lo cazó un test: de `400/20"AL 25PN ESP` solo salían `AL` y `ESP`). La
 * frontera que hace falta es «que no haya una LETRA al lado», que además evita
 * que `PA` se dispare dentro de `palas`.
 */
const LETRA = "A-Za-zÁÉÍÓÚÜÑáéíóúüñ";
const SIN_TRADUCCION = new RegExp(
  `(?<![${LETRA}])(AL|PA|PN|BR|CL|ESP|VR|BZ|PMD|TCA|PS|REM|LAT|CR)(?![${LETRA}])`,
  "g",
);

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
  /** Siglas suyas presentes que este módulo NO traduce. Se enseñan. */
  noReconocido: string[];
}

/* ========================================================================== */
/* Las partes: qué hace la pieza                                              */
/* ========================================================================== */

type Parte = "preparación" | "técnica" | "activación";

function encuentra(texto: string, senales: readonly Senal[]): string[] {
  return senales.filter((s) => s.patron.test(texto)).map((s) => s.etiqueta);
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

/* ========================================================================== */
/* El título                                                                  */
/* ========================================================================== */

/** `Natación` en vez de `natacion`: sus 82 nombres sin tilde son del script. */
const NOMBRE_DE_DISCIPLINA: Readonly<Record<string, string>> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

/**
 * Compone el título a partir de lo que la pieza HACE.
 *
 * Reglas de contención, por orden:
 *  1. Si no hay ni una serie con texto → `null`. No hay de qué hablar.
 *  2. Se nombran las PARTES que la pieza tiene (preparación / técnica /
 *     activación), en el orden en que él las escribe.
 *  3. Se añade **como mucho una** señal distintiva (material, foco técnico o
 *     progresivos) y la zona de la activación si llega a Z3. Más de eso deja de
 *     ser un título y vuelve a ser un inventario.
 *  4. **Con una sola parte y sin ninguna señal se devuelve `null`**: «Natación
 *     preparación» no distingue una pieza de las otras 77, y un título que no
 *     distingue es la coordenada otra vez con más letras.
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

  /* ── Las partes ── */
  const partes = new Set<Parte>();
  let zonaDeActivacion: number | null = null;
  const esPiezaDeActivacion = pieza.pieceKind === "activation";

  for (const s of conTexto) {
    const esActivacion = s.rol === ACTIVATION_ROLE || esPiezaDeActivacion;
    const tieneTecnica = encuentra(s.texto, TECNICA).length > 0;
    if (esActivacion) {
      partes.add("activación");
      const z = zonaMasAlta(s.texto);
      if (z != null && (zonaDeActivacion == null || z > zonaDeActivacion)) {
        zonaDeActivacion = z;
      }
      continue;
    }
    if (tieneTecnica) partes.add("técnica");
    else partes.add("preparación");
  }

  /* ── Las señales, en orden de fuerza ── */
  const material = encuentra(todo, MATERIAL);
  const tecnica = encuentra(todo, TECNICA);
  const progresivos = PROGRESIVOS.patron.test(todo);
  const subida = pieza.discCode !== "natacion" && SUBIDA.patron.test(todo);

  const senales: string[] = [
    ...material,
    ...tecnica,
    ...(progresivos ? [PROGRESIVOS.etiqueta] : []),
    ...(subida ? [SUBIDA.etiqueta] : []),
  ];

  const noReconocido = [
    ...new Set(
      Array.from(todo.matchAll(SIN_TRADUCCION), (m) => m[0]!.toUpperCase()),
    ),
  ].sort();

  /* ── Regla 4: sin nada que distinguir, no hay título ── */
  const hayDistintivo =
    material.length > 0 ||
    tecnica.length > 0 ||
    progresivos ||
    subida ||
    (zonaDeActivacion != null && zonaDeActivacion >= 3);
  if (partes.size <= 1 && !hayDistintivo) {
    return {
      titulo: null,
      porQue:
        "Esta pieza no trae ninguna señal que la distinga de las demás " +
        "(ni material, ni foco técnico, ni progresivos, ni una activación que llegue a Z3), " +
        "así que cualquier título sería la coordenada otra vez con más letras.",
      senales: [],
      noReconocido,
    };
  }

  /* ── El montaje ── */
  const ORDEN: Parte[] = ["preparación", "técnica", "activación"];
  const trozos: string[] = [];

  for (const p of ORDEN) {
    if (!partes.has(p)) continue;
    if (p === "técnica") {
      // El foco técnico va pegado a su parte: «técnica de respiración».
      const foco = tecnica.filter((t) => t !== "técnica")[0];
      trozos.push(foco ? `técnica de ${foco}` : "técnica");
      continue;
    }
    if (p === "activación") {
      trozos.push(
        zonaDeActivacion != null && zonaDeActivacion >= 3
          ? `activación en Z${zonaDeActivacion}`
          : "activación",
      );
      continue;
    }
    trozos.push(p);
  }

  // HASTA DOS SEÑALES EXTRA, por orden de cuánto separan.
  //
  // Con UNA sola, tres piezas distintas suyas salían con el mismo título
  // («Natación preparación y activación con progresivos») — visto en pantalla.
  // Un título que no distingue es la coordenada otra vez con más letras, que es
  // justo de lo que se venía huyendo. El material va primero porque lo escribe
  // poco y separa mucho (tubo 12, tabla 4, palas 2, pull 3); `progresivos` va
  // el último porque lo escribe 51 veces y por sí solo casi no separa.
  //
  // El foco técnico entra también cuando la técnica NO llegó a ser una parte
  // (pasa cuando la escribe DENTRO de la serie de activación): la señal está en
  // su texto y tirarla sería perder lo único que distinguía esa pieza.
  const focoTecnico = tecnica.filter((t) => t !== "técnica")[0];
  const tecnicaSuelta = !partes.has("técnica") && tecnica.length > 0;
  // Los extras se guardan PELADOS y la preposición se pone UNA vez al unirlos:
  // metiendo el «con»/«y» dentro de cada uno salía «…y activación y técnica con
  // progresivos», con dos «y» seguidos. Visto en pantalla.
  const candidatas: string[] = [
    ...(material[0] ? [material[0]] : []),
    ...(tecnicaSuelta
      ? [focoTecnico ? `técnica de ${focoTecnico}` : "técnica"]
      : []),
    ...(progresivos ? ["progresivos"] : []),
  ];
  const dos = candidatas.slice(0, 2);
  const conQue = dos.length > 0 ? `con ${dos.join(" y ")}` : null;
  // El terreno no se une con «con»: él escribe «en subida», no «con subida».
  const extra = [conQue, subida ? "en subida" : null].filter(Boolean).join(" ") || null;

  const disciplina =
    NOMBRE_DE_DISCIPLINA[pieza.discCode] ?? pieza.discNombre.trim();
  const cuerpo =
    trozos.length === 1
      ? trozos[0]!
      : `${trozos.slice(0, -1).join(", ")} y ${trozos[trozos.length - 1]}`;

  const titulo = [disciplina, cuerpo, extra].filter(Boolean).join(" ");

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
  return series.some((s) => encuentra(s.texto, TECNICA).length > 0);
}
