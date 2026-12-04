/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/motor/secciones.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta): el pintor de Nexo la lee.
 *
 * LAS SECCIONES DE «PREPARAR CARRERA», en UN sitio (docs/specs/preparar-carrera/
 * MOTOR-UNICO.md §2.4). Sustituye a las cinco listas que había: las claves y
 * los títulos del informe (`CLAVES_DE_SECCION`, `CLAVES_DE_SECCION_CON_PROSA`,
 * `TITULOS_DE_SECCION`) y los campos y topes de la guía (`CAMPOS_SIMPLES`,
 * `TOPE_DE_CARACTERES`). Cada fila dice en qué alcance sale, con qué título,
 * si la redacta la IA (y con qué tope), si el entrenador la puede ocultar y de
 * dónde sale.
 *
 * Las claves de la guía se FUNDEN con las del informe cuando son lo mismo
 * (`CLAVE_DE_LA_GUIA`): `carrera` → `prueba`, `alrededores` → `entorno`,
 * `comer_y_beber` → `nutricion`. Las claves del informe no cambian.
 *
 * Un texto de varias piezas (la portada: titular y subtitular; la carrera de
 * la guía: entradilla y párrafos; las frases) va en UN `texto` con las piezas
 * separadas por una línea en blanco (`SEPARADOR_DE_PIEZAS`).
 *
 * Puro. Lo usan el motor (`motor/redaccion.ts`, `motor/preparar.ts`,
 * `motor/enmiendas.ts`, `motor/pintar-chat.ts`), `modelo.ts` (el tipo de la
 * clave) y los pintores de las dos apps (`estaVisible`, `tituloDe`).
 */

export const ALCANCES = ["personal", "generico"] as const;
/** `personal`: atleta, petición o externo. `generico`: la guía, igual para todos. */
export type Alcance = (typeof ALCANCES)[number];

/**
 * EL ORDEN CANÓNICO (mejora 10 de «Si yo fuera corredor», 4-dic): el orden de esta lista es el de
 * LECTURA, el mismo en la guía (`HOJAS_DE_LA_GUIA`, guia-carrera.ts), el plan web y el PDF de Nexo
 * (`informe-impreso.tsx` y su índice, `indice-del-plan.ts`) y el A4 del entrenador
 * (`informe-carrera.tsx`). Sigue la lógica del corredor: la carrera, el tiempo, el recorrido, el
 * ritmo, comer y beber, la semana antes (días previos, logística, material), el día D y después;
 * «Alrededores» es la consulta, al final. La nota del entrenador va arriba (tras la portada), y la
 * frase y el cierre son de la guía. Cada pieza pinta las suyas (la guía es genérica y el plan,
 * personal) pero NUNCA en otro orden: lo comprueban sus tests. Los títulos, en `SECCIONES` (abajo),
 * en este mismo orden.
 */
export const CLAVES_DE_SECCION = [
  "portada",
  "nota",
  "resumen",
  "prueba",
  "tiempo",
  "recorrido",
  "gestion",
  "avituallamientos",
  "nutricion",
  "dias_previos",
  "logistica",
  "material",
  "dia_d",
  "despues_de_meta",
  "entorno",
  "frase",
  "cierre",
] as const;
export type ClaveDeSeccion = (typeof CLAVES_DE_SECCION)[number];

/**
 * Quién escribe el texto de la sección:
 *   · `ia`: las reglas (`motor/redaccion.ts`) y, encima, la IA si pasa el validador;
 *   · `reglas`: solo las reglas (una frase fija o del banco propio);
 *   · `entrenador`: solo una enmienda (la nota);
 *   · `ninguno`: es una tabla, sin texto.
 */
export type QuienRedacta = "ia" | "reglas" | "entrenador" | "ninguno";

export interface DefinicionDeSeccion {
  clave: ClaveDeSeccion;
  /** El título en cada alcance; `null` = no sale en ese alcance. */
  titulo: Record<Alcance, string | null>;
  redacta: Record<Alcance, QuienRedacta>;
  /** Caracteres que puede tener lo que devuelve la IA en cada alcance (con los marcadores puestos). */
  tope_ia: Record<Alcance, number>;
  /** ¿Tiene interruptor de ocultar? (la `nutricion` no: lleva el descargo). */
  ocultable: boolean;
  /** En el alcance personal solo sale si hay ese dato (el recorrido, con el GPX oficial). */
  requiere?: "gpx";
  /** De dónde sale (documentación; no se pinta). */
  sale_de: string;
}

const TOPE = (personal: number, generico: number): Record<Alcance, number> => ({ personal, generico });
const AMBOS = (personal: QuienRedacta, generico: QuienRedacta): Record<Alcance, QuienRedacta> => ({ personal, generico });

export const SECCIONES: readonly DefinicionDeSeccion[] = [
  { clave: "portada", titulo: { personal: null, generico: "Portada" }, redacta: AMBOS("ninguno", "ia"), tope_ia: TOPE(260, 260), ocultable: false, sale_de: "catálogo" },
  {
    clave: "nota",
    titulo: { personal: "Nota de tu entrenador", generico: "Nota de tu entrenador" },
    redacta: AMBOS("entrenador", "entrenador"),
    tope_ia: TOPE(0, 0),
    ocultable: false,
    sale_de: "enmienda `nota.cabecera`",
  },
  { clave: "resumen", titulo: { personal: "Tu plan en cifras", generico: null }, redacta: AMBOS("ia", "ninguno"), tope_ia: TOPE(600, 600), ocultable: false, sale_de: "cifras" },
  { clave: "prueba", titulo: { personal: "La carrera", generico: "La carrera" }, redacta: AMBOS("ia", "ia"), tope_ia: TOPE(600, 1600), ocultable: false, sale_de: "recorrido, cortes, sello" },
  { clave: "tiempo", titulo: { personal: "El tiempo y la luz", generico: "El tiempo y la luz" }, redacta: AMBOS("ia", "ia"), tope_ia: TOPE(600, 600), ocultable: false, sale_de: "clima, luz.ts" },
  {
    clave: "recorrido",
    titulo: { personal: "El recorrido", generico: "El recorrido" },
    redacta: AMBOS("reglas", "ia"),
    tope_ia: TOPE(400, 400),
    ocultable: true,
    requiere: "gpx",
    sale_de: "logistica, GPX",
  },
  { clave: "gestion", titulo: { personal: "Tu plan de ritmo", generico: null }, redacta: AMBOS("ia", "ninguno"), tope_ia: TOPE(600, 600), ocultable: true, sale_de: "R7–R9" },
  {
    clave: "avituallamientos",
    titulo: { personal: "Avituallamientos", generico: "Avituallamientos" },
    redacta: AMBOS("ia", "ia"),
    tope_ia: TOPE(600, 600),
    ocultable: false,
    sale_de: "estrategia-avituallamientos.ts",
  },
  {
    clave: "nutricion",
    titulo: { personal: "Comer y beber", generico: "Comer y beber" },
    redacta: AMBOS("ia", "ia"),
    tope_ia: TOPE(600, 600),
    ocultable: false,
    sale_de: "reglas.ts + TEXTOS §4 (genérico: pautas sin cifras, NUTRICION-ESTADO §3)",
  },
  { clave: "dias_previos", titulo: { personal: "Días previos", generico: null }, redacta: AMBOS("ia", "ninguno"), tope_ia: TOPE(600, 600), ocultable: true, sale_de: "plan.ts" },
  { clave: "logistica", titulo: { personal: "Logística", generico: "Logística" }, redacta: AMBOS("reglas", "ia"), tope_ia: TOPE(400, 400), ocultable: true, sale_de: "logistica" },
  // Ocultar el material quita la lista; la normativa sigue a la vista (la pintan aparte).
  { clave: "material", titulo: { personal: "Material y normas", generico: "Material y normas" }, redacta: AMBOS("ninguno", "ninguno"), tope_ia: TOPE(0, 0), ocultable: true, sale_de: "material.ts" },
  { clave: "dia_d", titulo: { personal: "El día de la carrera", generico: "El día de la carrera" }, redacta: AMBOS("reglas", "ia"), tope_ia: TOPE(400, 400), ocultable: true, sale_de: "dia-d.ts" },
  // R13 (A7, 3-dic): la pinta el código (`seccionDespuesDeMeta`, informe.ts), nunca la IA (C6); solo a adultos.
  {
    clave: "despues_de_meta",
    titulo: { personal: "Después de meta", generico: null },
    redacta: AMBOS("ninguno", "ninguno"),
    tope_ia: TOPE(0, 0),
    ocultable: true,
    sale_de: "reglas.ts R13 + biblioteca (despues_de_meta) + TEXTOS §4.6",
  },
  { clave: "entorno", titulo: { personal: "Alrededores", generico: "Alrededores" }, redacta: AMBOS("reglas", "ia"), tope_ia: TOPE(400, 400), ocultable: true, sale_de: "carreras_entorno" },
  { clave: "frase", titulo: { personal: null, generico: "Frase" }, redacta: AMBOS("ninguno", "reglas"), tope_ia: TOPE(0, 0), ocultable: true, sale_de: "banco propio (motor/redaccion.ts)" },
  { clave: "cierre", titulo: { personal: null, generico: "Cierre" }, redacta: AMBOS("ninguno", "reglas"), tope_ia: TOPE(0, 0), ocultable: false, sale_de: "fijo + botón de contacto (pintado)" },
];

/** La posición de una sección en el orden canónico (`CLAVES_DE_SECCION`); lo desconocido, al final. */
export function posicionDeLectura(clave: string): number {
  const i = (CLAVES_DE_SECCION as readonly string[]).indexOf(clave);
  return i < 0 ? CLAVES_DE_SECCION.length : i;
}

/** Las secciones (o lo que lleve `clave`) en el orden canónico; las que empatan, en el suyo. */
export function enOrdenDeLectura<T extends { clave: string }>(xs: readonly T[]): T[] {
  return xs
    .map((x, i) => ({ x, i }))
    .sort((a, b) => posicionDeLectura(a.x.clave) - posicionDeLectura(b.x.clave) || a.i - b.i)
    .map((y) => y.x);
}

/** Las piezas de un texto de varias (portada, la carrera de la guía, las frases). */
export const SEPARADOR_DE_PIEZAS = "\n\n";

/** Las claves de la guía que son el mismo concepto que una del informe. */
export const CLAVE_DE_LA_GUIA = { carrera: "prueba", alrededores: "entorno", comer_y_beber: "nutricion" } as const satisfies Record<string, ClaveDeSeccion>;

const POR_CLAVE = new Map(SECCIONES.map((s) => [s.clave, s]));

export function definicionDe(clave: ClaveDeSeccion): DefinicionDeSeccion {
  return POR_CLAVE.get(clave)!;
}

export function esClaveDeSeccion(v: unknown): v is ClaveDeSeccion {
  return typeof v === "string" && POR_CLAVE.has(v as ClaveDeSeccion);
}

/** Las secciones de un alcance, en su orden. `conGpx`: el recorrido personal solo sale con el GPX oficial. */
export function seccionesDelAlcance(alcance: Alcance, o: { conGpx?: boolean } = {}): DefinicionDeSeccion[] {
  return SECCIONES.filter((s) => s.titulo[alcance] !== null && !(alcance === "personal" && s.requiere === "gpx" && !o.conGpx));
}

/** El título de una sección; en un alcance donde no sale, el del otro (nunca vacío). */
export function tituloDe(clave: ClaveDeSeccion, alcance: Alcance): string {
  const t = definicionDe(clave).titulo;
  return t[alcance] ?? t[alcance === "personal" ? "generico" : "personal"]!;
}

/** Las que entran en el esquema de la IA en ese alcance (`motor/redaccion.ts`). */
export function clavesConIa(alcance: Alcance): ClaveDeSeccion[] {
  return seccionesDelAlcance(alcance, { conGpx: true })
    .filter((s) => s.redacta[alcance] === "ia")
    .map((s) => s.clave);
}

/** ¿Lleva texto la sección en ese alcance (de la IA, de las reglas o del entrenador)? */
export function llevaTexto(clave: ClaveDeSeccion, alcance: Alcance): boolean {
  return definicionDe(clave).redacta[alcance] !== "ninguno";
}

export function esOcultable(clave: ClaveDeSeccion): boolean {
  return definicionDe(clave).ocultable;
}

/**
 * ¿Se pinta la sección? Una fila de antes (sin `visible`) se ve; una sección
 * que no está en la lista también (las tablas de los informes de antes no
 * tenían entrada). Solo `visible: false` la oculta. Lo usan los pintores y
 * `motor/pintar-chat.ts`.
 */
export function estaVisible(secciones: ReadonlyArray<{ clave: string; visible?: boolean }> | null | undefined, clave: ClaveDeSeccion): boolean {
  return (secciones ?? []).find((s) => s.clave === clave)?.visible !== false;
}
