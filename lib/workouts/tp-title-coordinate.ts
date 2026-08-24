/**
 * EL TÍTULO ES LA COORDENADA — la gramática, y nada más.
 *
 * Vive en su propio fichero por una razón de peso: es lo único de la
 * importación que el NAVEGADOR necesita, y `import-trainingpeaks.ts` arrastra
 * el lector de natación → el generador → la búsqueda → el cliente de Supabase
 * de servidor → `next/headers`. Importar la gramática desde un componente
 * cliente a través de aquel fichero rompía la página entera con un 500 de
 * «estás importando un módulo que depende de next/headers».
 *
 * Así que este módulo NO IMPORTA NADA. Si algún día le añades un import,
 * comprueba antes que no vuelve a arrastrar medio backend al bundle.
 */


/** Las ocho zonas del modelo. Espeja `SCAFFOLD_ZONE_CODES` sin arrastrarlo. */
const TP_ZONAS = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"] as const;

/**
 * La coordenada que él escribe en el TÍTULO del entreno en TrainingPeaks.
 *
 * ```
 *   10N.TOP-Z6.D.A
 *   │   │   │  └── objetivo: el sufijo. `D.A` (la carpeta lo escribe `D-AR`)
 *   │   │   │      es «Activar y recuperar». Los demás NO se adivinan.
 *   │   │   └───── zona: Z6
 *   │   └───────── peldaño: 1..9 y TOP, que es el DÉCIMO
 *   └───────────── nivel: 10N = N10
 * ```
 *
 * La **disciplina no está aquí**: viene aparte, en la columna `WorkoutType`
 * del export (Bike / Run / Swim).
 *
 * Medido sobre los 931 títulos de sus dos años exportados: 96 llevan esta
 * forma, y de esos **74 traen `D.A`, 21 no traen sufijo ninguno**
 * (`5N.1-Z8`) **y 1 trae `D.MA`**, que no sabemos qué es.
 */
export interface TpTitleCoordinate {
  /** El nivel, 1..10. `null` si el título no lo dice o se sale de rango. */
  level: number | null;
  /** El peldaño, 1..10 (`TOP` es el 10). `null` si no lo dice o se sale. */
  peldano: number | null;
  /** La zona tal cual, `Z1`..`Z8`. `null` si no la dice o no existe. */
  zoneCode: string | null;
  /**
   * El sufijo de objetivo TAL CUAL venía (`"D.A"`, `"D.MA"`, `""`). Sin
   * interpretar: es lo que se le enseña cuando no lo conocemos.
   */
  objectiveSuffix: string;
  /**
   * El objetivo del modelo — **solo si el sufijo está confirmado**.
   * `null` significa «no lo sé», nunca «el de por defecto».
   */
  objectiveCode: string | null;
  /** Lo que le falta a la coordenada para servir, dicho en su idioma. */
  falta: string[];
}

/**
 * Los sufijos de objetivo CONFIRMADOS. Nada más entra aquí sin evidencia.
 *
 * ## Por qué esta tabla es tan corta a propósito
 *
 * Mapear mal un sufijo no da un error: mete cien entrenos en la celda
 * equivocada, en silencio y con toda la apariencia de haber funcionado. Un
 * sufijo desconocido se REPORTA y se pregunta; no se parece a ninguno.
 *
 * El caso que lo demuestra está en su propio histórico: **`D.MA`**, una sola
 * vez (`6N.1-Z6.D.MA`). Encaja igual de bien con dos objetivos suyos —
 * «Habilidad de **ma**ntener» y «Progresión a **má**ximo volumen de zona»— y
 * elegir uno a cara o cruz es exactamente lo que no se puede hacer.
 *
 * La clave es el sufijo NORMALIZADO (mayúsculas, sin separadores): así `D.A`
 * y `D-AR` —la ortografía que usan las carpetas— caen las dos en su sitio sin
 * tener que adivinar de cuál viene cada export.
 *
 * ## Cómo se añade uno
 *
 * Solo cuando ÉL lo diga, y dejando aquí de dónde salió. Mientras tanto la
 * pantalla lo pregunta con un desplegable y su decisión vale para ese pegado,
 * así que **nada se atasca por no tenerlo en esta tabla**: lo único que hace
 * añadirlo es ahorrarle el clic.
 *
 * `D.MA` se contrastó con él el 2026-08-24 y contestó «Habilidad de mantener»,
 * sobre su export de 50 entrenos de esa celda. Por eso está aquí abajo.
 *
 * SIGUEN SIN CONFIRMAR, y por eso NO están: el `-M.` y los `-D-…` truncados que
 * se ven en los nombres de sus carpetas y que no ha traído ningún export
 * todavía, y los **21 títulos sin sufijo ninguno** (`5N.1-Z8`) del censo de sus
 * dos años. Un sufijo que no esté aquí se PREGUNTA en pantalla: mapearlo mal
 * mete cien entrenos suyos en la celda equivocada y no lo ve nadie.
 */
export const SUFIJO_OBJETIVO_CONFIRMADO: Readonly<Record<string, string>> = {
  DA: "desarrollo_activar",
  DAR: "desarrollo_activar",
  DMA: "desarrollo_habilidad",
};

/** Mayúsculas y sin separadores: `D.A` → `DA`, `D-AR` → `DAR`. */
export function normalizarSufijo(suffix: string): string {
  return suffix.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * `10N.TOP-Z6.D.A` → nivel 10, peldaño 10, Z6, objetivo `desarrollo_activar`.
 *
 * Devuelve `null` cuando el título **ni siquiera lo intenta** (un «Rodaje
 * suave» no es una coordenada rota: es otra cosa). Devuelve el objeto con
 * `falta` lleno cuando lo intenta y no llega — que es el caso que hay que
 * enseñar en pantalla en vez de tragárselo.
 */
export function leerCoordenadaDelTitulo(title: string): TpTitleCoordinate | null {
  const t = title.trim();
  // El ancla es `<n>N` al principio: sin eso no hay nada que leer.
  const m = /^(\d{1,3})\s*N\b[.\-\s]*([A-Za-z0-9]{1,3})?\s*[-.\s]*(Z\d{1,2})?\s*[.\-\s]*(.*)$/.exec(t);
  if (!m) return null;

  const falta: string[] = [];

  const nivel = Number(m[1]);
  const level = nivel >= 1 && nivel <= 10 ? nivel : null;
  if (level === null) falta.push(`el nivel «${m[1]}N» se sale de N1–N10`);

  const pel = (m[2] ?? "").toUpperCase();
  let peldano: number | null = null;
  if (pel === "") falta.push("no dice el peldaño");
  else if (pel === "TOP") peldano = 10;
  else if (/^\d{1,2}$/.test(pel)) {
    const n = Number(pel);
    // El peldaño vive en `workouts.variation_index`, y su CHECK lo ata a 1..10.
    if (n >= 1 && n <= 10) peldano = n;
    else falta.push(`el peldaño «${pel}» se sale de 1–10 (TOP es el 10)`);
  } else falta.push(`«${pel}» no es un peldaño: se esperaba 1–9 o TOP`);

  const zona = (m[3] ?? "").toUpperCase();
  let zoneCode: string | null = null;
  if (zona === "") falta.push("no dice la zona");
  else if ((TP_ZONAS as readonly string[]).includes(zona)) zoneCode = zona;
  else falta.push(`la zona «${zona}» no existe (van de Z1 a Z8)`);

  const objectiveSuffix = (m[4] ?? "").trim();
  const clave = normalizarSufijo(objectiveSuffix);
  const objectiveCode = clave === "" ? null : (SUFIJO_OBJETIVO_CONFIRMADO[clave] ?? null);
  if (clave === "") falta.push("el título no dice el objetivo");
  else if (objectiveCode === null) falta.push(`no sabemos qué objetivo es «${objectiveSuffix}»`);

  return { level, peldano, zoneCode, objectiveSuffix, objectiveCode, falta };
}

