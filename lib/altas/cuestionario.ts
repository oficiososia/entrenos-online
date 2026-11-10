/**
 * EL CUESTIONARIO DE ALTA — el esquema ÚNICO de lo que el atleta rellena en
 * `/alta/<código>` (app del atleta) y de lo que el entrenador revisa en su
 * sección «Por verificar» de `/athletes`. PURO: solo zod, sin BD ni Next.
 *
 * UN ESQUEMA, DOS APPS. Los dos repos se despliegan por separado y no hay
 * paquete común (a propósito, ver `entrenos-atleta/scripts/espejo-check.ts`):
 * este fichero es el ORIGINAL y `entrenos-atleta/lib/altas/cuestionario.ts`
 * su ESPEJO idéntico, carácter a carácter. Lo vigilan dos cosas: su test
 * colocado allí (`cuestionario.test.ts`, que lo compara con este cuando los
 * dos repos están en la misma carpeta) y `npm run espejo:check` del atleta.
 * Un cambio aquí se copia allí en el mismo paso.
 *
 * Lo valida el servidor de la app del atleta ANTES de llamar a
 * `enviar_alta` (la función de la BD solo comprueba nombre, tamaño y
 * consentimiento) y lo vuelve a leer «Por verificar» al pintar y al crear
 * (`leerCuestionario`): un `datos` que no cuadre no se crea a ciegas.
 *
 * EN UN GRUPO MANDA EL GRUPO (decisión del entrenador, 24-oct-2026): al
 * atleta de un grupo (enlace de grupo, enlace con grupo, o «para completar»
 * de una ficha que ya es de un grupo) no se le preguntan los días, el
 * gimnasio ni la piscina (`MANDA_EL_GRUPO`). Lo dice la base
 * (`alta_es_de_grupo`, que también los vacía en `enviar_alta`) y se valida
 * con `esquemaDelCuestionario(true)`, que los IGNORA en vez de rechazarlos.
 *
 * Lo que NO pregunta, a propósito: carreras objetivo, niveles y limitadores
 * (los pone el entrenador), ni horas por semana ni umbrales (FTP, pulso,
 * ritmos): salen después del histórico importado y del nivel que él le ponga
 * (decisión del entrenador, 20-oct-2026).
 *
 * Las columnas a las que va cada campo (`athletes`, `athlete_injuries`,
 * `athlete_discipline_levels`) las
 * decide `lib/altas/de-alta-a-atleta.ts`. Los vocabularios cerrados (zonas y
 * lados de lesión, material) repiten los de `lib/athletes/injuries.ts` y
 * `components/athletes/athlete-equipment-card.tsx` porque este fichero no
 * puede importar nada del repo; `cuestionario.test.ts` comprueba que son los
 * mismos. La única excepción es `lib/consentimientos/textos.ts`, que también
 * es espejo idéntico en las dos apps: los textos y versiones de los
 * consentimientos viven allí (auditoría 10-nov-2026).
 */

import { z } from "zod";

import { VERSIONES, textoDe } from "@/lib/consentimientos/textos";

export const VERSION_CUESTIONARIO = 3 as const;

/** Lo que la versión 2 preguntaba y la 3 ya no (se quita al leer un alta v2). */
const QUITADO_EN_V3 = ["weekly_hours_target", "min_weekly_hours", "max_weekly_hours", "umbrales"] as const;

/* ── El consentimiento de datos de salud ─────────────────────────────────── */

/**
 * Quién responde de los datos: el entrenador (decisión del 20-oct-2026), con
 * el correo de contacto que dio el dueño. Si se vacía, el entrenador no puede
 * crear ni compartir enlaces (`altaDisponible`) y `/alta/<código>` no enseña
 * el formulario.
 */
/**
 * El correo es `CONTACTO_DATOS` de `entrenos-atleta/lib/legal/titular.ts` (24-oct-2026). Va
 * literal porque este fichero es espejo de las dos apps y aquel solo existe en
 * la del atleta; un test de allí comprueba que coinciden.
 */
export const RESPONSABLE_DE_LOS_DATOS = "mi entrenador (contacto: oficiososia@gmail.com)";

/** La política de privacidad (página pública de la app del atleta). */
export const URL_PRIVACIDAD = "/privacidad";

/**
 * La versión del texto de SALUD que se acepta en el alta. Vive en
 * `lib/consentimientos/textos.ts` (con los de términos e IA); aquí se
 * reexporta para el contrato de `enviar_alta` (`p_version`).
 */
export const CONSENTIMIENTO_VERSION = VERSIONES.salud;

/** Por debajo de esta edad acepta su madre, padre o tutor. */
export const EDAD_MINIMA_SIN_TUTOR = 14;

export function altaDisponible(): boolean {
  return RESPONSABLE_DE_LOS_DATOS.trim() !== "";
}

/** El texto de la casilla de salud, con o sin tutor (`textoDe("salud")`). */
export function textoDelConsentimiento(conTutor: boolean): string {
  return textoDe("salud", conTutor);
}

/* ── Vocabularios ─────────────────────────────────────────────────────────── */

export const GENEROS = ["female", "male", "other", "prefer_not_to_say"] as const;
export const GENERO_ETIQUETA: Record<(typeof GENEROS)[number], string> = {
  female: "Mujer",
  male: "Hombre",
  other: "Otro",
  prefer_not_to_say: "Prefiero no decirlo",
};

/** 1 = lunes … 7 = domingo, como `athletes.available_days`. */
export const DIAS = [1, 2, 3, 4, 5, 6, 7] as const;
export const DIA_ETIQUETA: Record<(typeof DIAS)[number], string> = {
  1: "L",
  2: "M",
  3: "X",
  4: "J",
  5: "V",
  6: "S",
  7: "D",
};

/** Los de `MODALIDADES_FICHA` (`lib/periodization/vocabulario-modalidad.ts`, el CHECK de `athletes.modality`). */
export const MODALIDADES = ["triathlon", "running_only", "cycling_only", "swimming_only"] as const;
export const MODALIDAD_ETIQUETA: Record<(typeof MODALIDADES)[number], string> = {
  triathlon: "Triatlón",
  running_only: "Carrera",
  cycling_only: "Ciclismo",
  swimming_only: "Natación",
};

export const DIA_NOMBRE: Record<(typeof DIAS)[number], string> = {
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
  7: "Domingo",
};

export const PISCINAS_ALTA = [25, 50] as const;

export const DISCIPLINAS_ALTA = ["natacion", "ciclismo", "carrera"] as const;
export type DisciplinaAlta = (typeof DISCIPLINAS_ALTA)[number];
export const DISCIPLINA_ETIQUETA: Record<DisciplinaAlta, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
};

/** Material y entorno: claves de `athletes.equipment_profile`. */
export const MATERIAL = ["rodillo", "bici_exterior", "potenciometro", "pulsometro", "cinta", "entorno_cuestas"] as const;
export const MATERIAL_ETIQUETA: Record<(typeof MATERIAL)[number], string> = {
  rodillo: "Rodillo",
  bici_exterior: "Bici de carretera",
  potenciometro: "Potenciómetro",
  pulsometro: "Pulsómetro",
  cinta: "Cinta de correr",
  entorno_cuestas: "Cuestas cerca",
};

/** Material de gimnasio: claves de `athletes.equipment_profile`. */
export const MATERIAL_GYM = ["barra", "mancuernas", "maquina", "polea", "gomas", "cajon", "comba", "barra_fija", "rueda"] as const;
export const MATERIAL_GYM_ETIQUETA: Record<(typeof MATERIAL_GYM)[number], string> = {
  barra: "Barra y discos",
  mancuernas: "Mancuernas",
  maquina: "Máquinas",
  polea: "Polea",
  gomas: "Gomas",
  cajon: "Cajón",
  comba: "Comba",
  barra_fija: "Barra de dominadas",
  rueda: "Rueda abdominal",
};

export const PLATAFORMAS = ["strava", "garmin", "intervals_icu"] as const;
export const PLATAFORMA_ETIQUETA: Record<(typeof PLATAFORMAS)[number], string> = {
  strava: "Strava",
  garmin: "Garmin Connect",
  intervals_icu: "intervals.icu",
};

/** Los de `lib/athletes/injuries.ts` (`BODY_ZONES`), en el mismo orden. */
export const ZONAS_LESION = [
  "rodilla",
  "tobillo",
  "pie_fascia",
  "gemelo_soleo",
  "isquios",
  "cuadriceps",
  "aductor",
  "cadera",
  "espalda_lumbar",
  "cuello",
  "hombro",
  "clavicula",
  "codo",
  "muneca",
  "costillas",
  "otra",
] as const;
export const ZONA_LESION_ETIQUETA: Record<(typeof ZONAS_LESION)[number], string> = {
  rodilla: "Rodilla",
  tobillo: "Tobillo",
  pie_fascia: "Pie / fascia plantar",
  gemelo_soleo: "Gemelo / sóleo",
  isquios: "Isquiotibiales",
  cuadriceps: "Cuádriceps",
  aductor: "Aductor",
  cadera: "Cadera",
  espalda_lumbar: "Espalda / lumbar",
  cuello: "Cuello",
  hombro: "Hombro",
  clavicula: "Clavícula",
  codo: "Codo",
  muneca: "Muñeca",
  costillas: "Costillas",
  otra: "Otra",
};

/** Los de `INJURY_SIDES`. */
export const LADOS_LESION = ["izq", "der", "bilateral"] as const;
export const LADO_LESION_ETIQUETA: Record<(typeof LADOS_LESION)[number], string> = {
  izq: "Izquierdo",
  der: "Derecho",
  bilateral: "Los dos",
};

/** Los de `INJURY_STATUSES`, con las palabras del atleta. */
export const ESTADOS_LESION = ["activa", "recuperandose", "historica"] as const;
export const ESTADO_LESION_ETIQUETA: Record<(typeof ESTADOS_LESION)[number], string> = {
  activa: "Ahora",
  recuperandose: "Recuperándome",
  historica: "Ya pasada",
};

export const MAX_LESIONES = 10;

/* ── Piezas ───────────────────────────────────────────────────────────────── */

const texto = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres`);
const textoOpcional = (max: number) => texto(max).nullable();

function esFechaReal(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "Fecha no válida")
  .refine(esFechaReal, "Fecha no válida");

/** Años cumplidos el día `hoyIso` (YYYY-MM-DD). */
export function edadEn(nacimiento: string, hoyIso: string): number {
  const [a, m, d] = nacimiento.split("-").map(Number);
  const [ha, hm, hd] = hoyIso.split("-").map(Number);
  return ha! - a! - (hm! < m! || (hm === m && hd! < d!) ? 1 : 0);
}

const hoy = () => new Date().toISOString().slice(0, 10);

/** Entre 1920 y hace cinco años. */
const nacimiento = fecha.refine((s) => s >= "1920-01-01" && edadEn(s, hoy()) >= 5, "Fecha no válida");

const entero = (min: number, max: number, msg: string) => z.number().int(msg).min(min, msg).max(max, msg);
const sinRepetidos = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;
const dias = z.array(z.number().int().min(1).max(7)).max(7).refine(sinRepetidos, "Días repetidos");

const lesionSchema = z
  .strictObject({
    body_zone: z.enum(ZONAS_LESION, "Elige la zona"),
    side: z.enum(LADOS_LESION).nullable(),
    status: z.enum(ESTADOS_LESION, "Elige si es de ahora o pasada"),
    desde: fecha.nullable(),
    hasta: fecha.nullable(),
    notas: textoOpcional(500),
  })
  .superRefine((l, ctx) => {
    if (l.status === "historica" && !l.hasta) {
      ctx.addIssue({ code: "custom", path: ["hasta"], message: "¿Cuándo se te pasó?" });
    }
    if (l.status !== "historica" && l.hasta) {
      ctx.addIssue({ code: "custom", path: ["hasta"], message: "Solo las ya pasadas llevan fecha de fin" });
    }
    if (l.desde && l.hasta && l.desde > l.hasta) {
      ctx.addIssue({ code: "custom", path: ["hasta"], message: "El fin va después del inicio" });
    }
  });

/* ── El cuestionario ──────────────────────────────────────────────────────── */

const camposDelCuestionario = {
  version: z.literal(VERSION_CUESTIONARIO),
  // Datos básicos
  first_name: texto(80).min(1, "Pon tu nombre"),
  last_name: texto(120).min(1, "Pon tus apellidos"),
  email: z.string().trim().max(200).email("Correo no válido"),
  birthdate: nacimiento,
  gender: z.enum(GENEROS, "Elige una opción"),
  body_weight_kg: z.number("Pon tu peso").min(25, "Peso no válido").max(200, "Peso no válido"),
  modality: z.enum(MODALIDADES, "Elige tu deporte"),
  /** Solo si es menor de `EDAD_MINIMA_SIN_TUTOR`: quien acepta por él. */
  tutor: z.strictObject({ nombre: texto(120).min(2, "Pon el nombre de tu madre, padre o tutor") }).nullable(),
  // Disponibilidad (en un grupo, los días y el gimnasio los pone el grupo)
  available_days: dias.min(1, "Marca al menos un día"),
  includes_gym: z.boolean(),
  menstrual_cycle_tracking: z.boolean(),
  // Material (en un grupo, la piscina la pone el grupo)
  pool_length_m: z.union([z.literal(25), z.literal(50)]).nullable(),
  pool_days: dias,
  material: z.array(z.enum(MATERIAL)).refine(sinRepetidos),
  material_gym: z.array(z.enum(MATERIAL_GYM)).refine(sinRepetidos),
  material_notas: textoOpcional(500),
  // Referencias
  anos: z.strictObject({
    natacion: entero(0, 80, "Años no válidos").nullable(),
    ciclismo: entero(0, 80, "Años no válidos").nullable(),
    carrera: entero(0, 80, "Años no válidos").nullable(),
  }),
  marcas: textoOpcional(1000),
  reloj: textoOpcional(80),
  plataformas: z.array(z.enum(PLATAFORMAS)).refine(sinRepetidos),
  /** Como `athletes.intervals_icu_athlete_id`: el número de su perfil, con o sin «i». */
  intervals_icu_athlete_id: z
    .string()
    .trim()
    .max(32)
    .regex(/^i?\d+$/u, "Es el número de tu perfil, p. ej. i664334")
    .nullable(),
  // Salud
  lesiones: z.array(lesionSchema).max(MAX_LESIONES, `Como mucho ${MAX_LESIONES} lesiones`),
  salud_notas: textoOpcional(1000),
};

/**
 * Lo que en un GRUPO pone el grupo y no se pregunta: los días, el gimnasio
 * (y con él su material) y la piscina (largo y días). El grupo lleva los
 * días, las horas, el ciclo y la piscina (`athlete_groups.pool_length_m`); el
 * gimnasio, su plan. El resto (material, lesiones, referencias…) se pregunta igual.
 */
export const MANDA_EL_GRUPO = ["available_days", "includes_gym", "pool_length_m", "pool_days", "material_gym"] as const;
type LoQueMandaElGrupo = {
  available_days: number[];
  includes_gym: boolean;
  pool_length_m: 25 | 50 | null;
  pool_days: number[];
  material_gym: (typeof MATERIAL_GYM)[number][];
};

/** El cuestionario con lo que manda el grupo vacío: lo que diga el atleta de eso no cuenta. */
export function sinLoQueMandaElGrupo<T extends LoQueMandaElGrupo>(c: T): T {
  return { ...c, available_days: [], includes_gym: false, pool_length_m: null, pool_days: [], material_gym: [] };
}

type CuestionarioSinReglas = z.infer<z.ZodObject<typeof camposDelCuestionario>>;

function reglas(c: CuestionarioSinReglas, ctx: z.RefinementCtx): void {
  if (c.menstrual_cycle_tracking && c.gender !== "female") {
    ctx.addIssue({ code: "custom", path: ["menstrual_cycle_tracking"], message: "Solo si eres mujer" });
  }
  if (c.intervals_icu_athlete_id && !c.plataformas.includes("intervals_icu")) {
    ctx.addIssue({ code: "custom", path: ["intervals_icu_athlete_id"], message: "Solo si usas intervals.icu" });
  }
  if (esFechaReal(c.birthdate)) {
    const menor = edadEn(c.birthdate, hoy()) < EDAD_MINIMA_SIN_TUTOR;
    if (menor && !c.tutor) {
      ctx.addIssue({ code: "custom", path: ["tutor", "nombre"], message: "Pon el nombre de tu madre, padre o tutor" });
    }
    if (!menor && c.tutor) {
      ctx.addIssue({ code: "custom", path: ["tutor", "nombre"], message: "Solo para menores de 14" });
    }
  }
  if (!c.includes_gym && c.material_gym.length > 0) {
    ctx.addIssue({ code: "custom", path: ["material_gym"], message: "Sin gimnasio no hay material de gimnasio" });
  }
}

/** El cuestionario de un atleta suelto: lo pregunta todo. */
export const cuestionarioSchema = z.strictObject(camposDelCuestionario).superRefine(reglas);

/** El de un atleta de grupo: lo que manda el grupo se IGNORA (se deja vacío) antes de validar. */
const cuestionarioDeGrupoSchema = z.preprocess(
  (d) => (d && typeof d === "object" && !Array.isArray(d) ? sinLoQueMandaElGrupo(d as LoQueMandaElGrupo) : d),
  z.strictObject({ ...camposDelCuestionario, available_days: dias }).superRefine(reglas),
);

export type Cuestionario = z.infer<typeof cuestionarioSchema>;
export type LesionDelCuestionario = Cuestionario["lesiones"][number];

/** El esquema que vale para este enlace; `deGrupo` lo dice la base (`alta_es_de_grupo`). */
export function esquemaDelCuestionario(deGrupo: boolean): z.ZodType<Cuestionario> {
  return deGrupo ? cuestionarioDeGrupoSchema : cuestionarioSchema;
}

/**
 * El envío entero: el cuestionario + sus tres casillas, separadas
 * (`lib/consentimientos/textos.ts`): términos y salud, obligatorias; la de
 * la IA con sus datos de salud, OPCIONAL (sin ella se envía igual).
 */
export function esquemaDelEnvio(deGrupo: boolean) {
  return z.strictObject({
    codigo: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]{8,32}$/u, "Código no válido"),
    datos: esquemaDelCuestionario(deGrupo),
    terminos: z.literal(true, "Acepta los términos y la privacidad para enviar"),
    consentimiento: z.literal(true, "Marca la casilla de salud para enviar"),
    version_consentimiento: z.literal(CONSENTIMIENTO_VERSION),
    ia_salud: z.boolean(),
  });
}

/** El envío de un atleta suelto. */
export const envioAltaSchema = esquemaDelEnvio(false);

/** Lo que el formulario tiene a medias: igual, salvo lo que empieza sin elegir. */
export type BorradorDeCuestionario = Omit<Cuestionario, "gender" | "modality" | "body_weight_kg"> & {
  gender: Cuestionario["gender"] | null;
  modality: Cuestionario["modality"] | null;
  body_weight_kg: number | null;
};

/** El cuestionario vacío del que arranca el formulario. */
export function cuestionarioVacio(): BorradorDeCuestionario {
  return {
    version: VERSION_CUESTIONARIO,
    first_name: "",
    last_name: "",
    email: "",
    birthdate: "",
    gender: null,
    body_weight_kg: null,
    modality: null,
    tutor: null,
    available_days: [],
    includes_gym: false,
    menstrual_cycle_tracking: false,
    pool_length_m: null,
    pool_days: [],
    material: [],
    material_gym: [],
    material_notas: null,
    anos: { natacion: null, ciclismo: null, carrera: null },
    marcas: null,
    reloj: null,
    plataformas: [],
    intervals_icu_athlete_id: null,
    lesiones: [],
    salud_notas: null,
  };
}

/**
 * Lee un `datos` guardado: el cuestionario o `null` si no cuadra con el
 * esquema. Un alta v2 se lee como v3 quitándole lo que ya no se pregunta;
 * una v1 (sin deporte ni peso) no se puede leer: solo se descarta.
 *
 * `deGrupo`: el atleta es de un grupo, y lo que manda el grupo se lee vacío
 * aunque lo trajera (un alta enviada antes del 24-oct-2026). Sin él, un alta
 * sin días (la huella de un envío de grupo) se lee también como de grupo: que
 * el atleta saliera del grupo antes de revisarla no la deja ilegible.
 */
export function leerCuestionario(datos: unknown, { deGrupo = false }: { deGrupo?: boolean } = {}): Cuestionario | null {
  let d = datos;
  if (d && typeof d === "object" && !Array.isArray(d) && (d as { version?: unknown }).version === 2) {
    const copia: Record<string, unknown> = { ...(d as Record<string, unknown>), version: VERSION_CUESTIONARIO };
    for (const k of QUITADO_EN_V3) delete copia[k];
    d = copia;
  }
  const r = esquemaDelCuestionario(deGrupo).safeParse(d);
  if (r.success) return r.data;
  const dias = (d as { available_days?: unknown } | null)?.available_days;
  if (deGrupo || !Array.isArray(dias) || dias.length > 0) return null;
  const g = cuestionarioDeGrupoSchema.safeParse(d);
  return g.success ? g.data : null;
}

/** El primer error, con la ruta del campo (para llevar el foco a él). */
export function primerError(error: z.ZodError): { campo: string; mensaje: string } {
  const i = error.issues[0];
  return { campo: (i?.path ?? []).join("."), mensaje: i?.message ?? "Revisa los datos" };
}
