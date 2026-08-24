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
 *
 * ## EL OBJETIVO TAMBIÉN PUEDE IR DELANTE — y entonces manda el de delante
 *
 * Sus exports del 2026-08-24 traen la coordenada con el objetivo **en un
 * prefijo**, y el sufijo de detrás contradiciéndolo:
 *
 * ```
 *   M.1N.1-Z6.        el prefijo, y detrás nada
 *   M.1N.3-Z6.D.A     el prefijo, y detrás `D.A`
 * ```
 *
 * En los 98 entrenos de esos dos exports el prefijo es el mismo en los 98
 * (`M.`) y el sufijo aparece **en 66 sí y en 32 no**: los peldaños 1 y 2 no lo
 * llevan NUNCA (20 de los 32) y el peldaño 3 lo lleva SIEMPRE (10 de 10). Un
 * objetivo no cambia de un peldaño al siguiente dentro de la misma escalera,
 * así que un sufijo que aparece y desaparece por peldaño no es un dato: es lo
 * que quedó de copiar y pegar el título del vecino. **Manda el prefijo, y se
 * dice en pantalla que se ha preferido.**
 *
 * ⚠ **`M` NO está confirmado.** La evidencia de que sea `mantenimiento` es
 * fuerte —96 de esos 98 son byte a byte lo que hay guardado hoy en
 * `ciclismo · Z6 · mantenimiento`— pero fuerte no es dicho por él, y esta tabla
 * solo admite lo que él ha dicho. Así que `M` cae donde caen los sufijos
 * desconocidos: **se pregunta en pantalla**. Ver `SUFIJO_OBJETIVO_CONFIRMADO`.
 */
export interface TpTitleCoordinate {
  /** El nivel, 1..10. `null` si el título no lo dice o se sale de rango. */
  level: number | null;
  /** El peldaño, 1..10 (`TOP` es el 10). `null` si no lo dice o se sale. */
  peldano: number | null;
  /** La zona tal cual, `Z1`..`Z8`. `null` si no la dice o no existe. */
  zoneCode: string | null;
  /**
   * El prefijo de objetivo TAL CUAL venía, sin el punto (`"M"`, `""`). Va
   * DELANTE del nivel.
   */
  objectivePrefix: string;
  /**
   * El sufijo de objetivo TAL CUAL venía (`"D.A"`, `"D.MA"`, `""`). Sin
   * interpretar: es lo que se le enseña cuando no lo conocemos.
   */
  objectiveSuffix: string;
  /**
   * El que MANDA de los dos: el prefijo si lo hay, y si no el sufijo. Es la
   * clave con la que se busca el objetivo y con la que se le pregunta.
   */
  objectiveToken: string;
  /**
   * El objetivo del modelo — **solo si el token está confirmado**.
   * `null` significa «no lo sé», nunca «el de por defecto».
   */
  objectiveCode: string | null;
  /**
   * Qué se ha preferido cuando el título decía dos cosas, escrito para que se
   * pinte tal cual. `null` cuando no había nada que preferir.
   */
  avisoObjetivo: string | null;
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
 * SIGUEN SIN CONFIRMAR, y por eso NO están:
 *
 * · **`M`**, el prefijo de sus dos exports del 2026-08-24. La evidencia de que
 *   sea `mantenimiento` es la más fuerte que hemos tenido de un código suyo
 *   —**96 de los 98 entrenos son byte a byte lo que hay hoy en
 *   `ciclismo · Z6 · mantenimiento`**— y aun así no entra: 96 de 98 no es 98
 *   de 98, y las dos que difieren podrían ser justo la señal de que la celda no
 *   es esa. Se le pregunta, contesta una vez, y entonces entra aquí con la
 *   fecha y de dónde salió.
 * · el `-D-…` truncado que se ve en los nombres de sus carpetas y que no ha
 *   traído ningún export todavía.
 * · los **21 títulos sin sufijo ninguno** (`5N.1-Z8`) del censo de sus dos años.
 *
 * Un código que no esté aquí se PREGUNTA en pantalla: mapearlo mal mete cien
 * entrenos suyos en la celda equivocada y no lo ve nadie.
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
  /*
   * El ancla es `<n>N`: sin eso no hay nada que leer.
   *
   * Delante puede ir un PREFIJO de objetivo (`M.`). Se acepta corto y **pegado
   * a un punto literal**, que es como él lo escribe, y no «letras hasta el
   * primer separador»: con lo segundo, un título como «Rodaje suave 5N…» se
   * convertiría en una coordenada de objetivo «RODAJE» que habría que
   * preguntarle. El prefijo ancho no hace entrar ni un entreno más de los
   * suyos y sí ensucia la lista de lo que se le pregunta.
   */
  const m =
    /^(?:([A-Za-z][A-Za-z0-9]{0,2})\.)?(\d{1,3})\s*N\b[.\-\s]*([A-Za-z0-9]{1,3})?\s*[-.\s]*(Z\d{1,2})?\s*[.\-\s]*(.*)$/.exec(
      t,
    );
  if (!m) return null;

  const falta: string[] = [];

  const nivel = Number(m[2]);
  const level = nivel >= 1 && nivel <= 10 ? nivel : null;
  if (level === null) falta.push(`el nivel «${m[2]}N» se sale de N1–N10`);

  const pel = (m[3] ?? "").toUpperCase();
  let peldano: number | null = null;
  if (pel === "") falta.push("no dice el peldaño");
  else if (pel === "TOP") peldano = 10;
  else if (/^\d{1,2}$/.test(pel)) {
    const n = Number(pel);
    // El peldaño vive en `workouts.variation_index`, y su CHECK lo ata a 1..10.
    if (n >= 1 && n <= 10) peldano = n;
    else falta.push(`el peldaño «${pel}» se sale de 1–10 (TOP es el 10)`);
  } else falta.push(`«${pel}» no es un peldaño: se esperaba 1–9 o TOP`);

  const zona = (m[4] ?? "").toUpperCase();
  let zoneCode: string | null = null;
  if (zona === "") falta.push("no dice la zona");
  else if ((TP_ZONAS as readonly string[]).includes(zona)) zoneCode = zona;
  else falta.push(`la zona «${zona}» no existe (van de Z1 a Z8)`);

  /*
   * EL OBJETIVO: si el título lo dice dos veces, MANDA EL DE DELANTE.
   *
   * No es una preferencia de estilo. En sus dos exports del 24-ago el prefijo
   * es el mismo en los 98 y el sufijo aparece y desaparece según el peldaño —
   * los peldaños 1 y 2 no lo llevan nunca—, y un objetivo no cambia de un
   * peldaño al siguiente dentro de la misma escalera. El que es constante es el
   * dato; el que baila es residuo de copiar y pegar el título del vecino.
   *
   * Y se DICE. Preferir en silencio es exactamente lo que mete cien entrenos en
   * la celda equivocada sin que salte un solo error.
   */
  const objectivePrefix = (m[1] ?? "").trim();
  const objectiveSuffix = (m[5] ?? "").trim();
  const objectiveToken = objectivePrefix !== "" ? objectivePrefix : objectiveSuffix;

  const avisoObjetivo =
    objectivePrefix !== "" && objectiveSuffix !== "" && normalizarSufijo(objectivePrefix) !== normalizarSufijo(objectiveSuffix)
      ? `el título trae «${objectivePrefix}.» delante y «${objectiveSuffix}» detrás: se usa «${objectivePrefix}.», el de delante`
      : null;

  const clave = normalizarSufijo(objectiveToken);
  const objectiveCode = clave === "" ? null : (SUFIJO_OBJETIVO_CONFIRMADO[clave] ?? null);
  if (clave === "") falta.push("el título no dice el objetivo");
  else if (objectiveCode === null) falta.push(`no sabemos qué objetivo es «${objectiveToken}»`);

  return {
    level,
    peldano,
    zoneCode,
    objectivePrefix,
    objectiveSuffix,
    objectiveToken,
    objectiveCode,
    avisoObjetivo,
    falta,
  };
}

