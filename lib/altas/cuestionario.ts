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
 * Lo que NO pregunta, a propósito: carreras objetivo, niveles, modalidad y
 * limitadores. Los pone el entrenador.
 *
 * Las columnas a las que va cada campo (`athletes`, `athlete_thresholds` →
 * `athlete_physiology`, `athlete_injuries`, `athlete_discipline_levels`) las
 * decide `lib/altas/de-alta-a-atleta.ts`. Los vocabularios cerrados (zonas y
 * lados de lesión, material) repiten los de `lib/athletes/injuries.ts` y
 * `components/athletes/athlete-equipment-card.tsx` porque este fichero no
 * puede importar nada del repo; `cuestionario.test.ts` comprueba que son los
 * mismos.
 */

import { z } from "zod";

export const VERSION_CUESTIONARIO = 2 as const;

/* ── El consentimiento de datos de salud ─────────────────────────────────── */

/**
 * Quién responde de los datos. VACÍO A PROPÓSITO hasta que el dueño lo dé:
 * mientras lo esté, el entrenador no puede crear ni compartir enlaces
 * (`altaDisponible`) y `/alta/<código>` no enseña el formulario.
 */
export const RESPONSABLE_DE_LOS_DATOS = "";

/** La política de privacidad (página pública de la app del atleta). */
export const URL_PRIVACIDAD = "/privacidad";

/**
 * La versión del texto que se acepta: se guarda con cada alta
 * (`altas_pendientes.consentimiento_version`). Cambia el texto ⇒ cambia esto.
 */
export const CONSENTIMIENTO_VERSION = "salud-2026-10-20";

/** Por debajo de esta edad acepta su madre, padre o tutor. */
export const EDAD_MINIMA_SIN_TUTOR = 14;

export function altaDisponible(): boolean {
  return RESPONSABLE_DE_LOS_DATOS.trim() !== "";
}

/** El texto de la casilla, con o sin tutor. */
export function textoDelConsentimiento(conTutor: boolean): string {
  const quien = conTutor ? "Como su madre, padre o tutor, acepto" : "Acepto";
  const de = conTutor ? "sus" : "mis";
  return (
    `${quien} que ${RESPONSABLE_DE_LOS_DATOS || "…"} trate ${de} datos de salud ` +
    "(lesiones, pulso, peso, ciclo menstrual y notas de salud) solo para planificar los entrenos. " +
    "Se puede retirar en cualquier momento pidiéndoselo al entrenador."
  );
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
const horas = z.number().min(0, "Horas no válidas").max(40, "Máximo 40 h").nullable();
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

export const cuestionarioSchema = z
  .strictObject({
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
    // Disponibilidad
    available_days: dias.min(1, "Marca al menos un día"),
    weekly_hours_target: horas,
    min_weekly_hours: horas,
    max_weekly_hours: horas,
    includes_gym: z.boolean(),
    menstrual_cycle_tracking: z.boolean(),
    // Material
    pool_length_m: z.union([z.literal(25), z.literal(50)]).nullable(),
    pool_days: dias,
    material: z.array(z.enum(MATERIAL)).refine(sinRepetidos),
    material_gym: z.array(z.enum(MATERIAL_GYM)).refine(sinRepetidos),
    material_notas: textoOpcional(500),
    // Nivel y referencias («si lo sabes»)
    umbrales: z.strictObject({
      ftp_watts: entero(50, 700, "FTP entre 50 y 700 W").nullable(),
      threshold_hr: entero(80, 220, "Pulso umbral entre 80 y 220").nullable(),
      max_hr: entero(100, 240, "Pulso máximo entre 100 y 240").nullable(),
      threshold_pace_s_per_km: entero(120, 720, "Ritmo entre 2:00 y 12:00 /km").nullable(),
      css_swim_s_per_100m: entero(50, 300, "Ritmo entre 0:50 y 5:00 /100 m").nullable(),
    }),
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
  })
  .superRefine((c, ctx) => {
    const { weekly_hours_target: t, min_weekly_hours: min, max_weekly_hours: max } = c;
    if (min != null && max != null && min > max) {
      ctx.addIssue({ code: "custom", path: ["max_weekly_hours"], message: "El máximo va por encima del mínimo" });
    }
    if (t != null && ((min != null && t < min) || (max != null && t > max))) {
      ctx.addIssue({ code: "custom", path: ["weekly_hours_target"], message: "Las horas normales van entre el mínimo y el máximo" });
    }
    const { threshold_hr: umbral, max_hr: maxima } = c.umbrales;
    if (umbral != null && maxima != null && umbral >= maxima) {
      ctx.addIssue({ code: "custom", path: ["umbrales", "max_hr"], message: "El máximo va por encima del umbral" });
    }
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
  });

export type Cuestionario = z.infer<typeof cuestionarioSchema>;
export type LesionDelCuestionario = Cuestionario["lesiones"][number];

/** El envío entero: el cuestionario + la casilla de datos de salud, obligatoria. */
export const envioAltaSchema = z.strictObject({
  codigo: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]{8,32}$/u, "Código no válido"),
  datos: cuestionarioSchema,
  consentimiento: z.literal(true, "Marca la casilla para enviar"),
  version_consentimiento: z.literal(CONSENTIMIENTO_VERSION),
});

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
    weekly_hours_target: null,
    min_weekly_hours: null,
    max_weekly_hours: null,
    includes_gym: false,
    menstrual_cycle_tracking: false,
    pool_length_m: null,
    pool_days: [],
    material: [],
    material_gym: [],
    material_notas: null,
    umbrales: { ftp_watts: null, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
    anos: { natacion: null, ciclismo: null, carrera: null },
    marcas: null,
    reloj: null,
    plataformas: [],
    intervals_icu_athlete_id: null,
    lesiones: [],
    salud_notas: null,
  };
}

/** Lee un `datos` guardado: el cuestionario o `null` si no cuadra con el esquema. */
export function leerCuestionario(datos: unknown): Cuestionario | null {
  const r = cuestionarioSchema.safeParse(datos);
  return r.success ? r.data : null;
}

/** El primer error, con la ruta del campo (para llevar el foco a él). */
export function primerError(error: z.ZodError): { campo: string; mensaje: string } {
  const i = error.issues[0];
  return { campo: (i?.path ?? []).join("."), mensaje: i?.message ?? "Revisa los datos" };
}

/* ── Ritmos: «4:30» ↔ 270 s ───────────────────────────────────────────────── */

/**
 * «4:30», «4.30», «4,30», «4'30» o «430» → 270; «» → null; lo demás → NaN (lo
 * rechaza el esquema). El teclado numérico del iPhone no tiene «:», así que
 * vale cualquier separador o ninguno (los dos últimos dígitos son segundos).
 */
export function minSegASegundos(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  const m = /^(\d{1,2})[:.,'’](\d{2})$/u.exec(t) ?? /^(\d{1,2})(\d{2})$/u.exec(t);
  if (!m || Number(m[2]) > 59) return Number.NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 270 → «4:30». */
export function segundosAMinSeg(s: number | null): string {
  if (s == null || !Number.isFinite(s)) return "";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}
