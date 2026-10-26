/**
 * injuries.ts — Ficha deportiva: LESIONES, MATERIAL y su vocabulario de
 * RESTRICCIONES compilable. Puro y testeado (sin `server-only`: lo importan
 * tanto las páginas de servidor como las cards de cliente).
 *
 * Diseño: `docs/specs/ficha-deportiva-adaptador/spec.md` §2 (modelo de datos),
 * §2.4 (vocabulario) y §3 (inyección + trazabilidad). La spec llamaba a este
 * módulo `constraints.ts`; se fusiona aquí con los tipos de lesión porque son
 * inseparables — una restricción SIN su lesión no se puede explicar, y la
 * trazabilidad ("sin series de carrera POR: lesión rodilla activa") es la
 * mitad del valor.
 *
 * EL ERROR QUE ESTE MÓDULO EVITA: capturar "no puede correr" como texto libre
 * y que ningún código lo entienda. Cada restricción es un código de una lista
 * CERRADA v1, con primitivas parametrizables (separador `:`) y efecto
 * declarado. El coach nunca ve los códigos: la UI le ofrece ALIAS en su idioma
 * ("Sin series de carrera") que COMPILAN a primitivas.
 *
 * ALCANCE. Aquí vive el vocabulario, el compilador y el validador
 * plan-vs-restricciones — ESO no cambia entre F0 y F1: es doctrina del coach,
 * no algo que este módulo decida. Lo que el motor determinista HACE con esto
 * ha pasado a F1 de forma INCREMENTAL, kind a kind (ver
 * `ENGINE_ENFORCED_RESTRICTION_KINDS` §7): `sin_disciplina`/`tope_zona` ya
 * recortan la elección de contenido (`assignCatalogWorkouts`) y `sin_fuerza`
 * ya vacía la fuerza (`assignStrengthSessions`); `tope_duracion` y
 * `tope_bloque` siguen en F0 (solo aviso). Por eso `computeRestrictionWarnings`
 * no se conforma con un `enforced: boolean` global: un motor honesto dice lo
 * que NO hace, y con F1 a medias eso significa decirlo KIND A KIND, no solo
 * plan a plan.
 */

import {
  cargaEnLaFecha,
  codigosDeLaCarga,
  type CargaEnLaFecha,
} from "@/lib/athletes/lesiones/carga-por-etapa";
import type { StrengthEquipment } from "@/lib/strength/catalog";
import { zoneNumber as zoneCodeNumber } from "@/lib/zones";
import {
  ETAPA_LABEL,
  etapaActual,
  etapaEnLaFecha,
  type Etapa,
  type InjuryStageRow,
  type Inicio,
  type ObjetivoDeGestion,
  type Tejido,
} from "@/lib/athletes/lesiones/etapas";

/* -------------------------------------------------------------------------- */
/* 1. Vocabulario de disciplinas y zonas                                      */
/* -------------------------------------------------------------------------- */

/** Disciplinas con restricción posible. Espejo de `disciplines.code`. */
export const RESTRICTION_DISCIPLINES = [
  "natacion",
  "ciclismo",
  "carrera",
] as const;

export type RestrictionDiscipline = (typeof RESTRICTION_DISCIPLINES)[number];

/** Etiqueta de coach por disciplina (misma que `INTENT_DISCIPLINE_META`). */
export const DISCIPLINE_LABEL: Record<RestrictionDiscipline, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
};

function isRestrictionDiscipline(v: string): v is RestrictionDiscipline {
  return (RESTRICTION_DISCIPLINES as readonly string[]).includes(v);
}

/** Zonas válidas para `tope_zona`. El proyecto usa Z1–Z8 (`zone_definitions`). */
const ZONE_RE = /^Z[1-8]$/;

/* -------------------------------------------------------------------------- */
/* 2. Ciclo de vida y zonas corporales                                        */
/* -------------------------------------------------------------------------- */

/**
 * Estados de una lesión (espejo del CHECK de `athlete_injuries.status`): la
 * etiqueta GRUESA, derivada de su etapa (`STATUS_DE_ETAPA`,
 * `lib/athletes/lesiones/etapas.ts`; la escribe solo `estadoDesdeEtapas`):
 *
 *  - `activa`        → etapa aguda o controlada.
 *  - `recuperandose` → etapa de vuelta progresiva. Desde el 22-oct-2026 NO
 *    degrada nada: rigen las restricciones de su etapa, y las que él quiera
 *    solo como aviso las marca en la etapa (`solo_aviso`).
 *  - `historica`     → alta: sin efecto en el motor; memoria del atleta.
 */
export const INJURY_STATUSES = ["activa", "recuperandose", "historica"] as const;
export type InjuryStatus = (typeof INJURY_STATUSES)[number];

export const INJURY_STATUS_LABEL: Record<InjuryStatus, string> = {
  activa: "Activa",
  recuperandose: "Recuperándose",
  historica: "Histórica",
};

/** Zonas corporales, vocabulario cerrado v1 (espejo del CHECK de BD). */
export const BODY_ZONES = [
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
export type BodyZone = (typeof BODY_ZONES)[number];

export const BODY_ZONE_LABEL: Record<BodyZone, string> = {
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

export const INJURY_SIDES = ["izq", "der", "bilateral"] as const;
export type InjurySide = (typeof INJURY_SIDES)[number];

export const INJURY_SIDE_LABEL: Record<InjurySide, string> = {
  izq: "Izquierdo",
  der: "Derecho",
  bilateral: "Bilateral",
};

export const INJURY_SEVERITIES = ["leve", "moderada", "grave"] as const;
export type InjurySeverity = (typeof INJURY_SEVERITIES)[number];

export const INJURY_SEVERITY_LABEL: Record<InjurySeverity, string> = {
  leve: "Leve",
  moderada: "Moderada",
  grave: "Grave",
};

/**
 * Fila de `athlete_injuries` con sus ETAPAS (`injury_stages`). Las
 * restricciones viven en las etapas: lo que rige en una fecha es lo de la
 * etapa de esa fecha (`restriccionesQueRigen`).
 */
export interface AthleteInjuryRow {
  id: string;
  athlete_id: string;
  body_zone: BodyZone;
  side: InjurySide | null;
  status: InjuryStatus;
  severity: InjurySeverity | null;
  title: string | null;
  notes: string | null;
  started_on: string | null;
  resolved_on: string | null;
  source: "coach" | "athlete";
  created_at: string;
  updated_at: string;
  /** El plan de gestión (§3.3). `null` = sin decir. */
  tejido?: Tejido | null;
  inicio?: Inicio | null;
  /** «Cómo la llevamos». `null` = SIN PLAN DE GESTIÓN (decisión 2: conflicto en la vista previa). */
  objetivo_gestion?: ObjetivoDeGestion | null;
  etapa_actual_id?: string | null;
  alta_prevista?: string | null;
  nota_para_atleta?: string | null;
  etapas: InjuryStageRow[];
}

/** Cuándo se pregunta: la fecha de la sesión y la de hoy (para no pasar de etapa sola). */
export interface CuandoRige {
  fecha: string;
  hoy: string;
}

/**
 * La etapa que rige: la de `cuando.fecha` (prevista si es futura) o, sin
 * fecha, la etapa actual. `null` = la lesión no rige (sin etapas, aún no ha
 * empezado o está de alta).
 */
export function etapaQueRige(
  injury: Pick<AthleteInjuryRow, "etapas" | "etapa_actual_id">,
  cuando?: CuandoRige,
): InjuryStageRow | null {
  const l = { etapas: injury.etapas ?? [], etapa_actual_id: injury.etapa_actual_id ?? null };
  const s = cuando ? etapaEnLaFecha(l, cuando.fecha, cuando.hoy) : etapaActual(l);
  return s && s.etapa !== "alta" ? s : null;
}

/**
 * Los códigos que rigen (los de su etapa) y cuáles de ellos son solo aviso.
 * Con fecha (`cuando`), además, los que pone la CARGA DE LA ETAPA aunque él no
 * haya escrito restricciones (`codigosDeLaCarga`, carga-por-etapa.ts: sin
 * carrera en aguda, tope de zona mientras la vuelta sube) y el factor de
 * volumen de esa semana (`carga`). Gana el más restrictivo al componer.
 */
export function restriccionesQueRigen(
  injury: Pick<AthleteInjuryRow, "etapas" | "etapa_actual_id" | "status"> & Partial<Pick<AthleteInjuryRow, "id" | "body_zone" | "tejido">>,
  cuando?: CuandoRige,
): { etapa: InjuryStageRow | null; codes: string[]; soloAviso: Set<string>; carga: CargaEnLaFecha | null; deLaCarga: Set<string> } {
  const nada = { etapa: null, codes: [], soloAviso: new Set<string>(), carga: null, deLaCarga: new Set<string>() };
  // De alta HOY: sin fecha no rige nada; con fecha, tampoco (el alta no se deshace sola).
  if (injury.status === "historica") return nada;
  const etapa = etapaQueRige(injury, cuando);
  if (!etapa) return nada;
  const suyos = Array.isArray(etapa.restrictions) ? etapa.restrictions : [];
  const carga =
    cuando && injury.id && injury.body_zone
      ? cargaEnLaFecha({ ...injury, id: injury.id, body_zone: injury.body_zone }, cuando.fecha, cuando.hoy)
      : null;
  const deLaCarga = new Set(codigosDeLaCarga(carga).filter((c) => !suyos.includes(c)));
  return {
    etapa,
    codes: [...suyos, ...deLaCarga],
    soloAviso: new Set(etapa.solo_aviso ?? []),
    carga,
    deLaCarga,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Material y entorno (`athletes.equipment_profile`)                        */
/* -------------------------------------------------------------------------- */

/**
 * Claves v1 de `athletes.equipment_profile` (todas opcionales). Documentado en
 * `docs/bd/JSONB_SCHEMAS.md`.
 *
 * `pool_days` es la de efecto MECÁNICO en F1 (el nado solo cae en días de
 * piscina). El resto es contexto para el Adaptador y los copilotos. El LARGO de
 * la piscina NO es una clave de aquí: vive en la columna `athletes.pool_length_m`
 * (`lib/athletes/piscina-natacion.ts`), la única fuente.
 */
export interface EquipmentProfile {
  /** Tiene rodillo/turbo (puede hacer bici indoor). */
  rodillo?: boolean;
  /** Puede salir a carretera. */
  bici_exterior?: boolean;
  potenciometro?: boolean;
  pulsometro?: boolean;
  /** Cinta de correr (treadmill). */
  cinta?: boolean;
  /** Días ISO (1=lunes…7=domingo) con acceso a piscina. Ausente = todos. */
  pool_days?: number[];
  /** `false` = vive en llano, sin cuestas reales disponibles. */
  entorno_cuestas?: boolean;
  /** Días ISO de gimnasio (afina `athletes.includes_gym`, que sigue siendo el flag). */
  gym_dias?: number[];

  /* ---- Material de gimnasio (v3, GYM_EQUIPMENT_FLAGS) --------------------- *
   * Cada clave 1:1 con un valor de `StrengthEquipment` (todos menos `ninguno`,
   * peso corporal, que SIEMPRE está disponible y por eso no es flag). El motor
   * de fuerza filtra el catálogo con ellos: sin barra no prescribe sentadilla
   * trasera, con solo mancuernas prescribe goblet. Perfil sin NINGÚN material
   * de gym declarado = sin restricción (gimnasio completo, no romper las 149
   * asignaciones existentes — ver `availableGymEquipment`). */
  barra?: boolean;
  mancuernas?: boolean;
  /** Máquinas guiadas (prensa de piernas, gemelo sentado). */
  maquina?: boolean;
  polea?: boolean;
  /** Bandas elásticas. */
  gomas?: boolean;
  /** Cajón pliométrico. */
  cajon?: boolean;
  comba?: boolean;
  /** Barra de dominadas. */
  barra_fija?: boolean;
  /** Rueda abdominal. */
  rueda?: boolean;
}

/** Claves booleanas del perfil de material, con su etiqueta de coach. */
export const EQUIPMENT_FLAGS: ReadonlyArray<{
  key: "rodillo" | "bici_exterior" | "potenciometro" | "pulsometro" | "cinta" | "entorno_cuestas";
  label: string;
  hint: string;
}> = [
  { key: "rodillo", label: "Rodillo", hint: "Puede hacer bici indoor." },
  { key: "bici_exterior", label: "Bici en carretera", hint: "Puede salir a rodar fuera." },
  { key: "potenciometro", label: "Potenciómetro", hint: "Mide vatios en bici." },
  { key: "pulsometro", label: "Pulsómetro", hint: "Mide frecuencia cardiaca." },
  { key: "cinta", label: "Cinta de correr", hint: "Puede correr bajo techo." },
  { key: "entorno_cuestas", label: "Cuestas cerca", hint: "Tiene desnivel real disponible." },
];

/**
 * Material de GIMNASIO — 9 flags 1:1 con `StrengthEquipment` (decisión E de
 * spec-v3, «9 flags directos»). SEPARADO de `EQUIPMENT_FLAGS` (material de
 * resistencia, semántica distinta): el motor de fuerza filtra el catálogo con
 * estos, la resistencia no los mira. `ninguno` (peso corporal) NO es flag —
 * siempre está disponible.
 *
 * `key` es del tipo `StrengthEquipment` para que `availableGymEquipment` pueda
 * mapear la clave marcada directamente al vocabulario del catálogo sin tabla
 * intermedia.
 */
export const GYM_EQUIPMENT_FLAGS: ReadonlyArray<{
  key: Exclude<StrengthEquipment, "ninguno">;
  label: string;
  hint: string;
}> = [
  { key: "barra", label: "Barra + discos", hint: "Sentadilla, peso muerto, press con barra." },
  { key: "mancuernas", label: "Mancuernas", hint: "Goblet, búlgara, remo, press con mancuernas." },
  { key: "maquina", label: "Máquinas", hint: "Prensa de piernas, gemelo sentado." },
  { key: "polea", label: "Poleas", hint: "Jalón al pecho, pallof." },
  { key: "gomas", label: "Gomas / bandas", hint: "Trabajo de nado en seco, prevención de hombro." },
  { key: "cajon", label: "Cajón", hint: "Pliometría: salto al cajón, drop jump." },
  { key: "comba", label: "Comba", hint: "Pliometría de tobillo, carga baja." },
  { key: "barra_fija", label: "Barra de dominadas", hint: "Dominadas (lastrables)." },
  { key: "rueda", label: "Rueda abdominal", hint: "Core en régimen de reps." },
];

/**
 * Deriva la lista de material de gym disponible a partir del perfil, en el
 * vocabulario de `StrengthEquipment` que consume `buildStrengthSession`.
 *
 * DECISIÓN C (spec-v3 §6, recomendada): perfil sin NINGÚN material de gym
 * declarado devuelve `undefined` = SIN restricción (el motor asume gimnasio
 * completo, comportamiento actual). Así no se vacían de golpe las 149
 * asignaciones existentes al regenerar: un atleta sin material declarado se
 * comporta hoy exactamente como si tuviera todo.
 *
 * Cuando hay al menos un flag marcado, `ninguno` (peso corporal) SIEMPRE entra:
 * los ejercicios de peso corporal no dependen de material y no deben caerse por
 * declarar el resto.
 */
export function availableGymEquipment(
  profile: EquipmentProfile,
): StrengthEquipment[] | undefined {
  const flags = GYM_EQUIPMENT_FLAGS.filter(({ key }) => profile[key] === true).map((f) => f.key);
  if (flags.length === 0) return undefined;
  return ["ninguno", ...flags];
}

/**
 * Normaliza y valida un `equipment_profile` venido de la BD o de un formulario.
 * Descarta claves desconocidas y valores fuera de dominio en vez de lanzar: el
 * JSONB es opaco y una clave basura no debe romper la ficha del atleta.
 * Devuelve `{}` si no hay nada válido.
 */
export function parseEquipmentProfile(raw: unknown): EquipmentProfile {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: EquipmentProfile = {};

  for (const { key } of EQUIPMENT_FLAGS) {
    if (typeof src[key] === "boolean") out[key] = src[key] as boolean;
  }

  for (const { key } of GYM_EQUIPMENT_FLAGS) {
    if (typeof src[key] === "boolean") out[key] = src[key] as boolean;
  }

  const days = (value: unknown): number[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const clean = [
      ...new Set(
        value
          .map((d) => (typeof d === "number" ? d : Number(d)))
          .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
      ),
    ].sort((a, b) => a - b);
    return clean.length > 0 ? clean : undefined;
  };

  const pool = days(src.pool_days);
  if (pool) out.pool_days = pool;
  const gym = days(src.gym_dias);
  if (gym) out.gym_dias = gym;

  return out;
}

/* -------------------------------------------------------------------------- */
/* 4. Vocabulario de restricciones (§2.4)                                      */
/* -------------------------------------------------------------------------- */

/**
 * Familias de primitivas. Las DURAS se pueden imponer mecánicamente con las
 * columnas que YA existen (es lo que hará F1); las SOLO-AVISO no, porque el
 * catálogo todavía no tiene el dato (terreno) o porque son texto libre.
 * `solo_rodillo` es DURA desde el 24-oct-2026: se impone al publicar.
 */
export type RestrictionKind =
  | "sin_disciplina"
  | "tope_zona"
  | "tope_duracion"
  | "tope_bloque"
  | "sin_fuerza"
  | "sin_cuestas"
  | "solo_rodillo"
  | "evitar";

/** Restricción ya parseada desde su código. */
export type ParsedRestriction =
  | { kind: "sin_disciplina"; code: string; hard: true; discipline: RestrictionDiscipline }
  | { kind: "tope_zona"; code: string; hard: true; discipline: RestrictionDiscipline; zone: string }
  | { kind: "tope_duracion"; code: string; hard: true; discipline: RestrictionDiscipline; minutes: number }
  | { kind: "tope_bloque"; code: string; hard: true; discipline: RestrictionDiscipline; minutes: number }
  | { kind: "sin_fuerza"; code: string; hard: true }
  | { kind: "sin_cuestas"; code: string; hard: false }
  /**
   * La bici SOLO en rodillo (24-oct-2026, validado por el entrenador con la
   * clavícula): DURA. La bici no se quita; sale marcada «En rodillo» al reloj
   * (`lib/athletes/lesiones/en-rodillo.ts`). Solo afecta a ciclismo.
   */
  | { kind: "solo_rodillo"; code: string; hard: true }
  | { kind: "evitar"; code: string; hard: false; text: string };

/** Tope de caracteres del cajón libre `evitar:<texto>` (espejo del CHECK de BD). */
export const EVITAR_MAX_LEN = 80;

/**
 * Parsea UN código del vocabulario. `null` si no pertenece a la lista cerrada
 * v1 — mismo criterio que `fn_injury_restriction_code_valid` en la BD (si
 * tocas uno, toca el otro; el test fija los dos).
 */
export function parseRestrictionCode(raw: string): ParsedRestriction | null {
  const code = raw.trim();
  if (code.length === 0) return null;

  if (code === "sin_fuerza") return { kind: "sin_fuerza", code, hard: true };
  if (code === "sin_cuestas") return { kind: "sin_cuestas", code, hard: false };
  if (code === "solo_rodillo") return { kind: "solo_rodillo", code, hard: true };

  const parts = code.split(":");

  if (parts[0] === "sin" && parts.length === 2 && isRestrictionDiscipline(parts[1])) {
    return { kind: "sin_disciplina", code, hard: true, discipline: parts[1] };
  }

  if (parts[0] === "tope_zona" && parts.length === 3 && isRestrictionDiscipline(parts[1]) && ZONE_RE.test(parts[2])) {
    return { kind: "tope_zona", code, hard: true, discipline: parts[1], zone: parts[2] };
  }

  if (
    (parts[0] === "tope_duracion" || parts[0] === "tope_bloque") &&
    parts.length === 3 &&
    isRestrictionDiscipline(parts[1]) &&
    /^[1-9][0-9]{0,3}$/.test(parts[2])
  ) {
    const minutes = Number(parts[2]);
    return parts[0] === "tope_duracion"
      ? { kind: "tope_duracion", code, hard: true, discipline: parts[1], minutes }
      : { kind: "tope_bloque", code, hard: true, discipline: parts[1], minutes };
  }

  if (parts[0] === "evitar" && parts.length >= 2) {
    // El texto puede llevar `:` dentro; se re-junta todo lo que va detrás.
    const text = parts.slice(1).join(":").trim();
    if (text.length === 0 || text.length > EVITAR_MAX_LEN) return null;
    if (/[\r\n]/.test(text)) return null;
    return { kind: "evitar", code: `evitar:${text}`, hard: false, text };
  }

  return null;
}

/** True si el código pertenece al vocabulario cerrado v1. */
export function isValidRestrictionCode(code: string): boolean {
  return parseRestrictionCode(code) !== null;
}

/** Etiqueta humana de una restricción. El coach NUNCA ve el código crudo. */
export function restrictionLabel(code: string): string {
  const r = parseRestrictionCode(code);
  if (!r) return code;
  switch (r.kind) {
    case "sin_disciplina":
      return r.discipline === "carrera"
        ? "Sin carrera (sin impacto)"
        : `Sin ${DISCIPLINE_LABEL[r.discipline].toLowerCase()}`;
    case "tope_zona":
      return `${DISCIPLINE_LABEL[r.discipline]}: nada por encima de ${r.zone}`;
    case "tope_duracion":
      return `${DISCIPLINE_LABEL[r.discipline]}: sesiones de ${r.minutes} min como máximo`;
    case "tope_bloque":
      return `${DISCIPLINE_LABEL[r.discipline]}: bloques continuos de ${r.minutes} min como máximo`;
    case "sin_fuerza":
      return "Sin gimnasio";
    case "sin_cuestas":
      return "Sin cuestas";
    case "solo_rodillo":
      return "Solo rodillo (sin salir a carretera)";
    case "evitar":
      return `Evitar: ${r.text}`;
  }
}

/** True si la restricción es DURA (imponible mecánicamente en F1). */
export function isHardRestriction(code: string): boolean {
  return parseRestrictionCode(code)?.hard === true;
}

/* -------------------------------------------------------------------------- */
/* 5. Alias en lenguaje de coach → primitivas                                  */
/* -------------------------------------------------------------------------- */

/**
 * Minutos de bloque continuo del alias "Sin series largas de carrera".
 *
 * Es un PARÁMETRO de doctrina, no una constante del código: el criterio de
 * fascitis ("correr sí, pero a intervalos") depende del caso. Vive aquí con
 * nombre para poder cambiarlo en un sitio — y para que el coach pueda escribir
 * otro tope a mano con el constructor de restricciones de la UI.
 */
export const ALIAS_LONG_BOUT_CAP_MIN = 8;

/** Zona a la que topa el alias "Sin series de carrera" (Z2 = aeróbico suave). */
export const ALIAS_NO_RUN_INTERVALS_ZONE = "Z2";

export interface CoachRestrictionAlias {
  /** Id estable del alias (NO se persiste: se persisten sus `codes`). */
  id: string;
  /** Lo que lee el coach. */
  label: string;
  /** Qué implica, en su idioma. */
  hint: string;
  /** Primitivas a las que compila. */
  codes: string[];
}

/**
 * Alias que ofrece la UI. Son atajos, no un vocabulario paralelo: se compilan
 * a primitivas ANTES de guardar, así que en BD solo hay primitivas y el motor
 * no tiene que conocer los alias.
 *
 * "Solo suave esta semana" NO está aquí a propósito (spec §2.4): eso es un
 * ajuste de PLAN (modo descarga / edición), no una restricción DURABLE de la
 * ficha, y empujarlo aquí duplicaría caminos.
 */
export const COACH_RESTRICTION_ALIASES: readonly CoachRestrictionAlias[] = [
  {
    id: "sin_impacto",
    label: "Sin impacto",
    hint: "Nada de correr. Puede nadar y pedalear.",
    codes: ["sin:carrera"],
  },
  {
    id: "sin_series_carrera",
    label: "Sin series de carrera",
    hint: `Carrera solo en rodaje suave (hasta ${ALIAS_NO_RUN_INTERVALS_ZONE}).`,
    codes: [`tope_zona:carrera:${ALIAS_NO_RUN_INTERVALS_ZONE}`],
  },
  {
    id: "sin_series_largas_carrera",
    label: "Sin series largas de carrera",
    hint: `Correr sí, pero a intervalos: bloques continuos de ${ALIAS_LONG_BOUT_CAP_MIN} min como máximo.`,
    codes: [`tope_bloque:carrera:${ALIAS_LONG_BOUT_CAP_MIN}`],
  },
  {
    id: "sin_natacion",
    label: "Sin natación",
    hint: "Fuera el agua (hombro, oído, herida…).",
    codes: ["sin:natacion"],
  },
  {
    id: "sin_bici",
    label: "Sin bici",
    hint: "Nada de pedalear.",
    codes: ["sin:ciclismo"],
  },
  {
    id: "sin_gimnasio",
    label: "Sin gimnasio",
    hint: "No se asignan sesiones de fuerza.",
    codes: ["sin_fuerza"],
  },
  {
    id: "sin_cuestas",
    label: "Sin cuestas",
    hint: "Todavía no se puede imponer (el catálogo no etiqueta terreno): se avisa.",
    codes: ["sin_cuestas"],
  },
  {
    id: "solo_rodillo",
    label: "Solo rodillo",
    hint: "Bici sí, pero sin salir a carretera: la sesión se mantiene y sale «En rodillo» en el reloj.",
    codes: ["solo_rodillo"],
  },
];

export interface CompileRestrictionsResult {
  /** Primitivas válidas, deduplicadas y en orden estable. */
  codes: string[];
  /** Entradas descartadas, con su motivo (mensaje de coach). */
  rejected: Array<{ input: string; reason: string }>;
}

/**
 * Compila una lista mixta de ALIAS y códigos crudos a primitivas del
 * vocabulario v1. Es la única puerta de entrada a `injury_stages
 * .restrictions`: la UI y las server actions llaman aquí, así que en BD nunca
 * baja un alias ni un código inventado.
 *
 * Deduplica y ordena de forma estable (por código) para que dos ediciones que
 * dicen lo mismo produzcan la MISMA fila — si no, el audit y los avisos
 * cambiarían sin que cambie nada real.
 */
export function compileRestrictions(input: readonly string[]): CompileRestrictionsResult {
  const aliasById = new Map(COACH_RESTRICTION_ALIASES.map((a) => [a.id, a]));
  const codes = new Set<string>();
  const rejected: Array<{ input: string; reason: string }> = [];

  for (const raw of input) {
    const entry = (raw ?? "").trim();
    if (entry.length === 0) continue;

    const alias = aliasById.get(entry);
    if (alias) {
      for (const c of alias.codes) codes.add(c);
      continue;
    }

    const parsed = parseRestrictionCode(entry);
    if (parsed) {
      // Se guarda el código NORMALIZADO (parseRestrictionCode recorta
      // espacios en `evitar:`), no el crudo.
      codes.add(parsed.code);
      continue;
    }

    rejected.push({
      input: entry,
      reason: `"${entry}" no es una restricción reconocida.`,
    });
  }

  return { codes: [...codes].sort(), rejected };
}

/* -------------------------------------------------------------------------- */
/* 6. EngineConstraints — lo que el motor consumirá (F1)                       */
/* -------------------------------------------------------------------------- */

/** Procedencia de una restricción: de QUÉ lesión salió (trazabilidad §3.3). */
export interface RestrictionProvenance {
  injuryId: string;
  /** Etiqueta de la LESIÓN: "lesión rodilla activa («Tendinopatía rotuliana», desde 12 jul)". */
  label: string;
}

/** Una restricción que el motor NO puede imponer todavía (o que él quiere solo como aviso). */
export interface AdviceOnlyRestriction {
  code: string;
  injuryId: string;
  /** Etiqueta de la RESTRICCIÓN ("Sin cuestas"). */
  label: string;
  /** Por qué es solo aviso: el catálogo no tiene el dato, o él la marcó solo como aviso en esa etapa. */
  reason: "sin_dato_en_catalogo" | "solo_aviso_en_la_etapa" | "motor_no_lo_impone_aun";
}

/** Lesión que aporta restricciones, con lo justo para redactar el aviso. */
export interface AppliedInjury {
  injuryId: string;
  status: InjuryStatus;
  /** La etapa que rige. */
  etapa: Etapa | null;
  /** "lesión rodilla aguda («Tendinopatía rotuliana», desde 12 jul)". */
  label: string;
  /** Códigos EN VIGOR de esa lesión (los de su etapa menos los que son solo aviso), ya parseados. */
  restrictions: ParsedRestriction[];
}

/**
 * Contrato que el motor recibirá por parámetro (mismo patrón que
 * `levelByDiscipline` en `AssignCatalogOptions`): estructuras planas y puras,
 * una sola query por generación en el loader (`injuries-queries.ts`).
 *
 * Entran las restricciones de la ETAPA que rige (en una fecha, o la actual);
 * las que él marcó solo como aviso en esa etapa van a `adviceOnly`, y las de
 * una lesión de alta no entran en absoluto. Ya no hay degradación por estado.
 */
export interface EngineConstraints {
  /** `sin:<disc>` — disciplinas prohibidas. */
  excludedDisciplines: Set<RestrictionDiscipline>;
  /** `tope_zona` — el MÁS restrictivo si hay varias lesiones sobre la misma disciplina. */
  zoneCapByDiscipline: Map<RestrictionDiscipline, string>;
  /** `tope_duracion` en SEGUNDOS (el motor habla segundos: `target_duration_seconds`). */
  durationCapS: Map<RestrictionDiscipline, number>;
  /** `tope_bloque` en SEGUNDOS (`workouts.longest_bout`). */
  continuousBoutCapS: Map<RestrictionDiscipline, number>;
  /**
   * Fracción del volumen planificado que se hace en esa disciplina por la
   * CARGA DE LA ETAPA (`carga-por-etapa.ts`; solo con fecha). Gana la más baja.
   * Ausente = el 100 %.
   */
  volumeFactorByDiscipline: Map<RestrictionDiscipline, { factor: number; injuryId: string }>;
  /** `sin_fuerza` — `assign-strength-sessions.ts` no asigna. */
  noStrength: boolean;
  /**
   * `solo_rodillo` — la bici se mantiene pero SOLO en rodillo: al reloj sale
   * `indoor` y con la línea «En rodillo» (`lib/athletes/lesiones/en-rodillo.ts`).
   * Si `sin:ciclismo` también rige, gana la exclusión.
   */
  bikeIndoorOnly: boolean;
  /** `equipment_profile.pool_days`. `null` = sin restricción de piscina. */
  poolDays: number[] | null;
  /** Lo que el motor NO impone: se avisa y viaja al Adaptador como contexto. */
  adviceOnly: AdviceOnlyRestriction[];
  /** Restricción (código) → lesión de la que sale. */
  provenance: Map<string, RestrictionProvenance>;
  /** Lesiones que aportaron algo, para redactar los avisos agrupados por lesión. */
  appliedInjuries: AppliedInjury[];
}

const MONTHS_SHORT = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];

/** "2026-07-12" → "12 jul". Devuelve `null` si la fecha no es una ISO válida. */
function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const month = MONTHS_SHORT[Number(m[2]) - 1];
  if (!month) return null;
  return `${Number(m[3])} ${month}`;
}

/** Zonas de género femenino: el lado concuerda («clavícula derecha»). Espejo de `para-el-atleta.ts`. */
const ZONAS_FEMENINAS = new Set(["rodilla", "clavicula", "cadera", "espalda_lumbar", "muneca", "costillas", "otra"]);
/** Zonas en plural: «costillas derechas», «isquios derechos». */
const ZONAS_EN_PLURAL = new Set(["costillas", "isquios"]);

/**
 * El lado de una zona CONCORDADO con su género y número, en minúsculas:
 * «derecha» para la clavícula, «derechos» para los isquios. `bilateral` no
 * concuerda. UN sitio: lo usan `zonaYLado` y la ficha del alta.
 */
export function ladoConcordado(bodyZone: string, side: InjurySide): string {
  const lado = INJURY_SIDE_LABEL[side].toLowerCase();
  if (side === "bilateral") return lado;
  const forma = ZONAS_FEMENINAS.has(bodyZone) ? lado.replace(/o$/, "a") : lado;
  return ZONAS_EN_PLURAL.has(bodyZone) ? `${forma}s` : forma;
}

/** «rodilla derecha»: la zona y el lado concordado, en minúsculas. */
export function zonaYLado(injury: Pick<AthleteInjuryRow, "body_zone" | "side">): string {
  const zone = (BODY_ZONE_LABEL[injury.body_zone] ?? injury.body_zone).toLowerCase();
  const side = injury.side ? ` ${ladoConcordado(injury.body_zone, injury.side)}` : "";
  return `${zone}${side}`;
}

/**
 * Etiqueta de una lesión tal y como aparece en los avisos:
 * `lesión rodilla aguda («Tendinopatía rotuliana», desde 12 jul)`. El estado
 * es la ETAPA que rige (o la actual); sin etapas, el estado grueso.
 */
export function injuryLabel(injury: AthleteInjuryRow, etapa?: Etapa | null): string {
  const e =
    etapa ?? etapaActual({ etapas: injury.etapas ?? [], etapa_actual_id: injury.etapa_actual_id ?? null })?.etapa ?? null;
  const estado = e ? ETAPA_LABEL[e].toLowerCase() : injury.status === "recuperandose" ? "en recuperación" : injury.status;
  const detalle: string[] = [];
  if (injury.title) detalle.push(`«${injury.title}»`);
  const desde = formatShortDate(injury.started_on);
  if (desde) detalle.push(`desde ${desde}`);
  const suffix = detalle.length > 0 ? ` (${detalle.join(", ")})` : "";
  return `lesión ${zonaYLado(injury)} ${estado}${suffix}`;
}

/**
 * Compila las lesiones EN VIGOR + el material del atleta en el contrato que
 * consumirá el motor. Pura y determinista.
 *
 * Reglas:
 *  - Rige la ETAPA de cada lesión: la de `cuando.fecha` (prevista si es
 *    futura; `etapaEnLaFecha`) o, sin `cuando`, la actual. Una lesión de alta,
 *    sin etapas o que aún no ha empezado no aporta nada.
 *  - Las restricciones duras de esa etapa van a los mapas; las que él marcó
 *    solo como aviso en la etapa y las que el catálogo no puede imponer, a
 *    `adviceOnly`. NO hay degradación por estado: la vuelta progresiva impone
 *    sus topes (propuesta gestion-de-lesiones §3.1, H2).
 *  - Con varias lesiones sobre la misma disciplina gana SIEMPRE la más
 *    restrictiva (zona más baja, duración/bloque menor): dos lesiones no se
 *    cancelan entre sí.
 */
export function parseRestrictions(
  injuries: readonly AthleteInjuryRow[],
  equipment: EquipmentProfile | null | undefined,
  cuando?: CuandoRige,
): EngineConstraints {
  const out: EngineConstraints = {
    excludedDisciplines: new Set(),
    zoneCapByDiscipline: new Map(),
    durationCapS: new Map(),
    continuousBoutCapS: new Map(),
    volumeFactorByDiscipline: new Map(),
    noStrength: false,
    bikeIndoorOnly: false,
    poolDays: null,
    adviceOnly: [],
    provenance: new Map(),
    appliedInjuries: [],
  };

  for (const injury of injuries) {
    const rige = restriccionesQueRigen(injury, cuando);
    if (!rige.etapa) continue;

    const label = injuryLabel(injury, rige.etapa.etapa);
    if (rige.carga && rige.carga.factor > 0) {
      for (const d of rige.carga.disciplinas) {
        const prev = out.volumeFactorByDiscipline.get(d);
        if (!prev || rige.carga.factor < prev.factor) out.volumeFactorByDiscipline.set(d, { factor: rige.carga.factor, injuryId: injury.id });
      }
    }
    const parsed: ParsedRestriction[] = [];
    for (const raw of rige.codes) {
      const r = parseRestrictionCode(raw);
      // Un código no reconocido (vocabulario ampliado y BD por delante del
      // deploy, o fila tocada a mano) se IGNORA en vez de romper la
      // generación: el aviso de la lesión seguirá saliendo con el resto.
      if (r) parsed.push(r);
    }
    if (parsed.length === 0) continue;

    out.appliedInjuries.push({
      injuryId: injury.id,
      status: injury.status,
      etapa: rige.etapa.etapa,
      label,
      restrictions: parsed.filter((r) => !rige.soloAviso.has(r.code)),
    });

    for (const r of parsed) {
      out.provenance.set(r.code, { injuryId: injury.id, label });

      // Solo aviso en esta etapa: él lo quiere recordado, no impuesto.
      if (rige.soloAviso.has(r.code)) {
        out.adviceOnly.push({
          code: r.code,
          injuryId: injury.id,
          label: restrictionLabel(r.code),
          reason: "solo_aviso_en_la_etapa",
        });
        continue;
      }

      if (!r.hard) {
        out.adviceOnly.push({
          code: r.code,
          injuryId: injury.id,
          label: restrictionLabel(r.code),
          reason: "sin_dato_en_catalogo",
        });
        continue;
      }

      switch (r.kind) {
        case "sin_disciplina":
          out.excludedDisciplines.add(r.discipline);
          break;
        case "tope_zona": {
          const prev = out.zoneCapByDiscipline.get(r.discipline);
          // Gana la zona MÁS BAJA (más restrictiva).
          if (!prev || zoneNumber(r.zone) < zoneNumber(prev)) {
            out.zoneCapByDiscipline.set(r.discipline, r.zone);
          }
          break;
        }
        case "tope_duracion": {
          const seconds = r.minutes * 60;
          const prev = out.durationCapS.get(r.discipline);
          if (prev == null || seconds < prev) out.durationCapS.set(r.discipline, seconds);
          break;
        }
        case "tope_bloque": {
          const seconds = r.minutes * 60;
          const prev = out.continuousBoutCapS.get(r.discipline);
          if (prev == null || seconds < prev) out.continuousBoutCapS.set(r.discipline, seconds);
          break;
        }
        case "sin_fuerza":
          out.noStrength = true;
          break;
        case "solo_rodillo":
          out.bikeIndoorOnly = true;
          break;
      }
    }
  }

  const eq = parseEquipmentProfile(equipment ?? {});
  if (eq.pool_days && eq.pool_days.length > 0 && eq.pool_days.length < 7) {
    out.poolDays = eq.pool_days;
  }

  return out;
}

/**
 * "Z3" → 3. `Infinity` si no es una zona reconocible (no puede ganar el "más
 * restrictivo"). Lee el código con `zoneCodeNumber` de `@/lib/zones` (fuente
 * única): antes hacía `replace(/\D/g, "")`, que CONCATENA los dígitos y le
 * daba 35 a un rango "Z3-Z5" — un cap así no ganaba nunca el mínimo, así que
 * el rango se ignoraba en silencio como tope por lesión.
 */
function zoneNumber(zone: string): number {
  return zoneCodeNumber(zone) ?? Number.POSITIVE_INFINITY;
}

/** True si la ficha no impone NADA (ni lesiones vigentes ni material acotado). */
export function isEmptyConstraints(c: EngineConstraints): boolean {
  return (
    c.excludedDisciplines.size === 0 &&
    c.zoneCapByDiscipline.size === 0 &&
    c.durationCapS.size === 0 &&
    c.continuousBoutCapS.size === 0 &&
    c.volumeFactorByDiscipline.size === 0 &&
    !c.noStrength &&
    !c.bikeIndoorOnly &&
    c.poolDays == null &&
    c.adviceOnly.length === 0
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Validador plan-vs-restricciones → avisos (§3.3)                          */
/* -------------------------------------------------------------------------- */

/**
 * Aviso del canal `plan_warnings` (misma forma que `PlanWarning` de
 * `lib/periodization/plan-warnings.ts` — estructural, para no arrastrar el
 * módulo del motor a los bundles de cliente).
 *
 * Códigos nuevos de la ficha:
 *  - `restriccion_lesion`     — restricciones DURAS aplicadas, con procedencia.
 *  - `restriccion_material`   — pool_days/entorno aplicados.
 *  - `restriccion_solo_aviso` — lo que el motor NO puede imponer y lo DICE.
 *  - `restriccion_conflicto`  — restricción imposible de honrar.
 */
export interface RestrictionWarning {
  code: string;
  message: string;
}

export const RESTRICTION_WARNING_CODES = {
  lesion: "restriccion_lesion",
  material: "restriccion_material",
  soloAviso: "restriccion_solo_aviso",
  conflicto: "restriccion_conflicto",
} as const;

/**
 * Kinds de restricción DURA que el motor determinista YA impone
 * mecánicamente (F1, enchufado de forma INCREMENTAL — no de golpe):
 *
 *  - `sin_disciplina` y `tope_zona`: `assignCatalogWorkouts`
 *    (lib/periodization/assign-catalog-workouts.ts) filtra la elección de
 *    contenido — las celdas de una disciplina excluida se quitan de la
 *    rejilla ANTES del scheduler, y `resolveOrGenerate` recibe un
 *    `maxZoneNumber` que impide servir por encima del tope (degrada a la
 *    zona permitida más alta; si no hay contenido ni ahí, hueco marcado, no
 *    inventado).
 *  - `sin_fuerza`: `assignStrengthSessions`
 *    (lib/periodization/assign-strength-sessions.ts) no crea sesiones de
 *    fuerza nuevas mientras la lesión esté activa.
 *
 * Deliberadamente AUSENTES de este set (siguen siendo F0 · solo aviso):
 *
 *  - `tope_duracion`: el ÚNICO sitio donde el motor ya dimensiona una
 *    sesión hoy es la LARGA de la semana (`resolveLongDurationOverride`);
 *    imponer el tope en CADA sesión de la disciplina exige escribir un
 *    `planned_duration_s` explícito en filas que hoy no lo llevan — una
 *    decisión de alcance que este cambio deja explícitamente sin tomar en
 *    vez de imponerla a medias y mentir sobre "ya la impongo".
 *  - `tope_bloque`: filtrar candidatos por `workouts.longest_bout` no tiene
 *    el eje de "zona vecina" del que sí dispone `tope_zona` — qué hacer
 *    cuando NINGÚN candidato de la zona cumple el tope (¿degradar de zona
 *    también? ¿servir el menos malo?) es una decisión de contenido, no de
 *    fontanería, y se deja para que la tome el coach.
 *
 *  - `solo_rodillo` (24-oct-2026): la bici NO se quita (el motor la deja
 *    como está) y la publicación al reloj la marca `indoor` con la línea
 *    «En rodillo» (`lib/athletes/lesiones/en-rodillo.ts`, que llama
 *    `app/(app)/periodization/publish-icu-actions.ts`). Imponerla es eso.
 *
 * `sin_cuestas`/`evitar` no están aquí porque nunca fueron "duras" (`hard:
 * false` en el vocabulario, §4) — el catálogo no tiene terreno como dato, así
 * que siguen siendo solo-aviso pase lo que pase con este set.
 */
export const ENGINE_ENFORCED_RESTRICTION_KINDS: ReadonlySet<RestrictionKind> = new Set([
  "sin_disciplina",
  "tope_zona",
  "sin_fuerza",
  "solo_rodillo",
]);

const EMPTY_RESTRICTION_KIND_SET: ReadonlySet<RestrictionKind> = new Set();

export interface RestrictionWarningsInput {
  constraints: EngineConstraints;
  /** `athletes.available_days` (1=lunes…7=domingo). `null` = todos. */
  availableDays?: number[] | null;
  /**
   * ¿El motor YA impone los filtros duros?
   *
   * F0 = `false`: el motor no ha cambiado, así que TODA restricción se reporta
   * como `restriccion_solo_aviso` — decir "no llevas series por la rodilla"
   * cuando el plan sí las lleva sería mentir. F1 = `true`: las duras pasan a
   * `restriccion_lesion` / `restriccion_material` y solo quedan en solo-aviso
   * las que el catálogo aún no permite imponer.
   */
  enforced: boolean;
  /**
   * Cuando `enforced=true`, qué KINDS de restricción DURA impone de verdad
   * el motor. Ausente = `ENGINE_ENFORCED_RESTRICTION_KINDS` (el estado REAL
   * del motor hoy). Existe porque F1 se ha enchufado de forma incremental:
   * un kind AUSENTE de este set degrada a `restriccion_solo_aviso` aunque
   * `enforced=true` — el flag global no basta por sí solo para no mentir
   * sobre kinds que el motor todavía no aplica (`tope_duracion`,
   * `tope_bloque`). Parámetro pensado sobre todo para tests: los callers de
   * producción deben dejarlo en su default.
   */
  enforcedKinds?: ReadonlySet<RestrictionKind>;
}

/**
 * Computa los avisos de restricciones del plan. Puro y determinista.
 *
 * Un aviso que siempre salta no informa (`lib/coaching/principles.ts`): sin
 * lesiones vigentes ni material acotado devuelve `[]`, y los mensajes se
 * agregan por CÓDIGO (uno por code — `plan_warnings` tiene UNIQUE
 * (periodization_id, code)) en vez de uno por lesión.
 */
export function computeRestrictionWarnings(
  input: RestrictionWarningsInput,
): RestrictionWarning[] {
  const { constraints: c, enforced } = input;
  const out: RestrictionWarning[] = [];
  // `enforced=false` ⇒ ningún kind se trata como impuesto (F0 completo). Con
  // `enforced=true`, el default es "lo que el motor YA impone hoy" — nunca
  // "todo lo que el vocabulario marca `hard`", que es justo la mentira que
  // este parámetro existe para evitar.
  const enforcedKinds = enforced
    ? (input.enforcedKinds ?? ENGINE_ENFORCED_RESTRICTION_KINDS)
    : EMPTY_RESTRICTION_KIND_SET;

  // ---- CONFLICTOS: se calculan igual en F0 y F1, porque no dependen de que
  // el motor imponga nada — son incoherencias de la propia ficha.
  const conflicts: string[] = [];

  const availableDays =
    Array.isArray(input.availableDays) && input.availableDays.length > 0
      ? input.availableDays
      : null;

  const swimExcluded = c.excludedDisciplines.has("natacion");
  if (c.poolDays && availableDays && !swimExcluded) {
    const cruce = c.poolDays.filter((d) => availableDays.includes(d));
    if (cruce.length === 0) {
      conflicts.push(
        `los días de piscina de la ficha (${formatDays(c.poolDays)}) no coinciden con ningún día entrenable del atleta (${formatDays(availableDays)}): el nado no se puede colocar`,
      );
    }
  }

  if (c.excludedDisciplines.size >= RESTRICTION_DISCIPLINES.length) {
    conflicts.push(
      "las tres disciplinas están excluidas por lesión: no queda nada que planificar",
    );
  }

  if (conflicts.length > 0) {
    out.push({
      code: RESTRICTION_WARNING_CODES.conflicto,
      message: `Hay restricciones de la ficha del atleta que NO se pueden honrar: ${conflicts.join("; ")}. El motor genera lo que puede y te lo dice en vez de callarlo: ajusta los días disponibles del atleta, su material, o la restricción de la lesión.`,
    });
  }

  // ---- RESTRICCIONES DURAS: cada una de cada lesión cae en un bando según
  // `enforcedKinds.has(r.kind)` — `applied` es lo que el motor YA impone
  // (F1, → restriccion_lesion); `notEnforced` sigue siendo solo-aviso (F0,
  // → restriccion_solo_aviso), sea porque `enforced=false` del todo o porque
  // ESE kind concreto (p.ej. tope_duracion) todavía no está enchufado.
  const hardByInjury = c.appliedInjuries
    .map((i) => ({
      injury: i,
      applied: i.restrictions.filter((r) => r.hard && enforcedKinds.has(r.kind)),
      notEnforced: i.restrictions.filter((r) => r.hard && !enforcedKinds.has(r.kind)),
    }))
    .filter((x) => x.applied.length > 0 || x.notEnforced.length > 0);

  const appliedByInjury = hardByInjury.filter((x) => x.applied.length > 0);
  if (appliedByInjury.length > 0) {
    const detalle = appliedByInjury
      .map(
        ({ injury, applied }) =>
          `${applied.map((r) => restrictionLabel(r.code)).join(" + ")} por: ${injury.label}`,
      )
      .join("; ");
    out.push({
      code: RESTRICTION_WARNING_CODES.lesion,
      message: `Este plan está recortado por la ficha del atleta: ${detalle}. Afecta a todas las semanas generadas desde hoy. Si la lesión ya no manda, pásala de etapa en la ficha y vuelve a generar.`,
    });
  }

  if (enforced && c.poolDays) {
    out.push({
      code: RESTRICTION_WARNING_CODES.material,
      message: `El nado solo se coloca ${formatDays(c.poolDays)} (días de piscina de la ficha del atleta). Si eso ha dejado alguna semana sin el nado que tocaba, amplía sus días de piscina o sus días entrenables.`,
    });
  }

  // ---- SOLO AVISO: lo que el motor NO impone. En F0 es TODO; en F1, solo lo
  // que el catálogo todavía no permite (terreno), lo que él marcó solo
  // como aviso en la etapa, y los kinds concretos que `enforcedKinds` deja fuera
  // (hoy: tope_duracion, tope_bloque — ver ENGINE_ENFORCED_RESTRICTION_KINDS).
  const soloAviso: string[] = [];

  for (const { injury, notEnforced } of hardByInjury) {
    if (notEnforced.length === 0) continue;
    soloAviso.push(
      `${notEnforced.map((r) => restrictionLabel(r.code)).join(" + ")} (${injury.label})`,
    );
  }
  if (!enforced && c.poolDays) {
    soloAviso.push(`nado solo ${formatDays(c.poolDays)} (días de piscina de la ficha)`);
  }

  // Agrupadas por etiqueta para no repetir "Sin cuestas" cinco veces si el
  // coach la puso en cinco lesiones.
  const advice = new Map<string, AdviceOnlyRestriction>();
  for (const a of c.adviceOnly) {
    if (!advice.has(a.code)) advice.set(a.code, a);
  }
  for (const a of advice.values()) {
    const porque =
      a.reason === "solo_aviso_en_la_etapa"
        ? "lo marcaste solo como aviso en esta etapa, así que se recuerda pero no se impone"
        : "el catálogo todavía no etiqueta ese dato (terreno)";
    const origen = c.provenance.get(a.code);
    soloAviso.push(`${a.label}${origen ? ` (${origen.label})` : ""} — ${porque}`);
  }

  if (soloAviso.length > 0) {
    const cola = enforced
      ? "Revisa esas sesiones a mano: el motor no puede garantizarlas todavía."
      : "El motor TODAVÍA no las impone (la ficha se acaba de estrenar: por ahora captura y avisa), así que revisa a mano las sesiones afectadas.";
    out.push({
      code: RESTRICTION_WARNING_CODES.soloAviso,
      message: `Restricciones de la ficha del atleta que este plan NO garantiza: ${soloAviso.join("; ")}. ${cola}`,
    });
  }

  return out;
}

const DAY_LABELS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** [2,4,6] → "martes, jueves y sábado". */
export function formatDays(days: readonly number[]): string {
  const names = [...days]
    .sort((a, b) => a - b)
    .map((d) => DAY_LABELS[d - 1])
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return "—";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/* -------------------------------------------------------------------------- */
/* 8. Resumen legible para prompts (copilotos y Adaptador)                     */
/* -------------------------------------------------------------------------- */

/**
 * Resumen en lenguaje natural de las lesiones EN VIGOR y el material, para
 * inyectar en el `profileBlock` del alta conversacional y en el contexto del
 * agente de planificación (F0 de la spec: "el coach captura y TODO el sistema
 * ya lo VE"). Cadena vacía si no hay nada que decir — un bloque de prompt
 * vacío es peor que ninguno.
 */
export function describeFichaForPrompt(
  injuries: readonly AthleteInjuryRow[],
  equipment: EquipmentProfile | null | undefined,
  /** Largo de la piscina (`athletes.pool_length_m`); `null`/ausente = no dicho. */
  piscinaM?: number | null,
): string {
  const lines: string[] = [];

  const vigentes = injuries.filter((i) => i.status !== "historica");
  for (const injury of vigentes) {
    // Las de su etapa ACTUAL (el prompt habla del atleta de hoy).
    const rige = restriccionesQueRigen(injury);
    const restrictions = rige.codes
      .map((c) => `${restrictionLabel(c)}${rige.soloAviso.has(c) ? " (solo aviso)" : ""}`)
      .filter(Boolean);
    const efecto =
      restrictions.length > 0
        ? ` → ${restrictions.join("; ")}`
        : " → sin restricciones declaradas";
    const nota = injury.notes ? ` Nota: ${injury.notes}` : "";
    lines.push(`- ${capitalize(injuryLabel(injury))}${efecto}.${nota}`);
  }

  const historicas = injuries.filter((i) => i.status === "historica");
  if (historicas.length > 0) {
    const zonas = [...new Set(historicas.map((i) => BODY_ZONE_LABEL[i.body_zone] ?? i.body_zone))];
    lines.push(
      `- Historial de lesiones (ya resueltas, solo para calibrar prudencia): ${zonas.join(", ")}.`,
    );
  }

  const eq = parseEquipmentProfile(equipment ?? {});
  const material: string[] = [];
  for (const { key, label } of EQUIPMENT_FLAGS) {
    const v = eq[key];
    if (typeof v === "boolean") material.push(`${label}: ${v ? "sí" : "no"}`);
  }
  // Solo el material de gym DECLARADO como presente viaja al prompt: listar los
  // 9 con "no" en cada atleta inflaría el bloque sin aportar (a diferencia del
  // material de resistencia, donde "no rodillo" sí condiciona el plan de bici).
  const gym = GYM_EQUIPMENT_FLAGS.filter(({ key }) => eq[key] === true).map((f) => f.label);
  if (gym.length > 0) material.push(`Gimnasio (material): ${gym.join(", ")}`);
  if (eq.pool_days) material.push(`Piscina: ${formatDays(eq.pool_days)}`);
  if (piscinaM) material.push(`Largo de piscina: ${piscinaM} m`);
  if (eq.gym_dias) material.push(`Gimnasio: ${formatDays(eq.gym_dias)}`);
  if (material.length > 0) lines.push(`- Material y entorno: ${material.join(" · ")}.`);

  if (lines.length === 0) return "";
  return `Ficha deportiva (lesiones y material):\n${lines.join("\n")}`;
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
}
