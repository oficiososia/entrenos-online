/**
 * gym-screen.ts — La capa PURA de Biblioteca > Gimnasio.
 *
 * Traduce lo que el motor de fuerza ya sabe a lo que la pantalla enseña. No
 * decide nada de doctrina: pregunta a `buildStrengthSession` y a
 * `strengthPhaseShape` (lib/strength/session-plan.ts) y traduce el resultado.
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE
 * ---------------------------------------------------------------------------
 * La pantalla de hoy es una lista de 39 tarjetas que solo contesta «como se
 * llama esto». Un entrenador abre el catalogo de gimnasio para otra cosa:
 * «para esta fase y con este material, ¿que entra, que no, y con que dosis?».
 *
 * Las dos columnas nuevas —PAPEL y DOSIS— no son invento de la pantalla: son
 * `buildStrengthSession` ensenado. Ese motor existe desde 2026-08-07, compone
 * la sesion entera (un ejercicio por patron, por fase, filtrando por material)
 * y tiene UN SOLO llamante, en periodizacion. En biblioteca no se ve.
 *
 * ---------------------------------------------------------------------------
 * LAS DOS POBLACIONES, Y POR QUE SE ENSENAN LAS DOS
 * ---------------------------------------------------------------------------
 * «Cuantos ejercicios sirven a fuerza maxima» tiene TRES respuestas distintas
 * y ninguna es la respuesta:
 *
 *   · los que LLEVAN la fase entre sus `phases`            (22 en mxs)
 *   · los que el motor puede ELEGIR solo (P1-P2 + material) (16 en mxs)
 *   · los que la sesion COLOCA de verdad                    (4 en mxs)
 *
 * Ensenar una sola es exactamente como nace un dato parcial servido como el
 * dato. `contarPoblaciones` devuelve las tres y la pantalla pinta las tres.
 *
 * ---------------------------------------------------------------------------
 * LO QUE ESTE MODULO NO HACE
 * ---------------------------------------------------------------------------
 * · No inventa dosis. Solo repite la que el motor produce. Para un SUPLENTE
 *   (el que ocuparia la casilla si el elegido no estuviera) se copia la dosis
 *   del elegido UNICAMENTE cuando comparten regimen — porque entonces es
 *   literalmente la misma casilla del motor, no una estimacion. Con regimen
 *   distinto se dice que la dosis cambia y no se pinta ningun numero.
 * · No convierte a kilos. `pct_1rm` es un porcentaje de un 1RM que la app no
 *   guarda en ninguna parte: no hay tabla, ni columna, ni migracion. Medido el
 *   2026-08-26.
 * · No escribe. Todo aqui es lectura.
 */

import {
  STRENGTH_CATALOG,
  STRENGTH_PATTERNS,
  STRENGTH_PHASES,
  type StrengthEquipment,
  type StrengthPattern,
  type StrengthPhase,
  type StrengthPriority,
  type StrengthRegimen,
} from "./catalog";
import {
  buildStrengthSessionPlan,
  strengthPhaseShape,
  type StrengthSessionItem,
} from "./session-plan";
import { STRENGTH_LADDER, formatStrengthRest } from "../periodization/strength-volume";

/* -------------------------------------------------------------------------- */
/* La fila que llega de la base                                                */
/* -------------------------------------------------------------------------- */

/**
 * Lo que devuelve `listGymExercises`. Deliberadamente laxo en `pattern`,
 * `regimen` y `phases`: son `text` en la base y nada garantiza que un valor
 * nuevo no aparezca ahi antes que en el tipo. Un valor desconocido se trata
 * como desconocido, no se fuerza.
 */
export interface GymExerciseRowLike {
  id: number;
  code: string;
  name: string;
  pattern: string;
  priority: number;
  equipment: string;
  regimen: StrengthRegimen;
  phases: string[];
  note: string | null;
  media_url: string | null;
}

/* -------------------------------------------------------------------------- */
/* Prioridad -> lo que SIGNIFICA                                               */
/* -------------------------------------------------------------------------- */

/**
 * `P1 · nucleo` en pantalla es codigo de maquina: el numero va delante de la
 * palabra que lo explica, y lo que de verdad importa —quien elige— no se dice
 * en ningun sitio. Aqui se dice.
 */
export const GYM_QUIEN_ELIGE: Record<
  number,
  { corto: string; largo: string; autoPrescribible: boolean }
> = {
  1: {
    corto: "El motor lo elige",
    largo: "Núcleo de la doctrina: el motor lo coge primero cuando el patrón le toca.",
    autoPrescribible: true,
  },
  2: {
    corto: "El motor lo elige",
    largo: "Complemento habitual: el motor lo coge si el de arriba no está disponible.",
    autoPrescribible: true,
  },
  3: {
    corto: "Solo si lo pones tú",
    largo:
      "Accesorio: está en el catálogo pero el motor no lo prescribe solo. Entra a mano, desde la sesión.",
    autoPrescribible: false,
  },
};

export function quienElige(priority: number) {
  return GYM_QUIEN_ELIGE[priority] ?? {
    corto: "Sin clasificar",
    largo: `Prioridad ${priority}: no está en el vocabulario del catálogo (1, 2 o 3).`,
    autoPrescribible: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Las fotos que NO son del ejercicio                                          */
/* -------------------------------------------------------------------------- */

/**
 * Las 6 que `scripts/seed-strength-media.ts:22-32` (archivo 2026-10-11-scripts-versionados) marca como ANALOGAS: «no
 * son la foto exacta, son el vecino mas parecido del dataset». El script exige
 * `--include-analogs` mas el OK explicito del entrenador; estan las 6 en la
 * base, luego se corrio con ese flag. En pantalla no las distingue nada.
 *
 * `mirada` = si alguien las ha comparado a ojo contra el ejercicio, y con que
 * resultado. Solo dos lo estan.
 */
export interface FotoPorConfirmar {
  /** Que ensena la foto de verdad. */
  real: string;
  /** En que se diferencia del ejercicio del catalogo. */
  diferencia: string;
  mirada: "no-mirada" | "parece-fiel" | "no-sirve";
}

export const GYM_FOTOS_POR_CONFIRMAR: Readonly<Record<string, FotoPorConfirmar>> = {
  sentadilla_bulgara: {
    real: "Split squat con mancuernas",
    diferencia:
      "Mirada en vivo el 2026-08-21: el pie trasero SÍ está en el banco. El aviso del seed era conservador.",
    mirada: "parece-fiel",
  },
  peso_muerto_una_pierna: {
    real: "Peso muerto a una pierna con kettlebell",
    diferencia: "El mismo movimiento con kettlebell en vez de mancuerna. Sin mirar a ojo.",
    mirada: "no-mirada",
  },
  curl_femoral_nordico: {
    real: "Glute-ham raise natural",
    diferencia: "GHR asistido, no el nórdico puro. Sin mirar a ojo.",
    mirada: "no-mirada",
  },
  cmj: {
    real: "Jump squat, y en la posición de abajo",
    diferencia:
      "No hay salto: la foto enseña a alguien parado en el fondo de una sentadilla. Para un ejercicio cuyo aviso dice «máxima intención en cada salto», enseña justo lo contrario. Mirada en vivo el 2026-08-21.",
    mirada: "no-sirve",
  },
  plancha_lateral: {
    real: "Side bridge",
    diferencia: "Mismo movimiento, otro nombre — el análogo más fiel de los seis. Sin mirar a ojo.",
    mirada: "no-mirada",
  },
  rotacion_externa_hombro: {
    real: "Rotación externa genérica",
    diferencia: "Rotación externa sin especificar el material. Sin mirar a ojo.",
    mirada: "no-mirada",
  },
};

/**
 * Los 3 que se dejaron SIN foto a proposito: no habia ninguna fiel en la fuente
 * y se prefirio el hueco a una que enganara (`seed-strength-media.ts` (archivo 2026-10-11-scripts-versionados)).
 */
export const GYM_SIN_FOTO_A_PROPOSITO: Readonly<Record<string, string>> = {
  skipping_alto: "No había ninguna fiel en free-exercise-db.",
  tiron_gomas_nado: "No hay ningún tirón de nado con gomas en free-exercise-db.",
  bird_dog: "No había ninguna fiel en free-exercise-db.",
};

/**
 * Procedencia de la media del catálogo. Se enseña en la ficha.
 *
 * Las fotos sembradas salen de free-exercise-db, cuyo README avisa desde el
 * 16-dic-2026 de que sus imágenes NO son de dominio público (se recopilaron de
 * la web): son provisionales y hay que cambiarlas por media propia o con
 * licencia (ver `entrenos-archivo/2026-12-21-videos-ejercicios`).
 */
export const GYM_MEDIA_PROCEDENCIA =
  "Las fotos que venían puestas son provisionales: salen de una base pública sin licencia clara para usarlas aquí. Cámbialas por tu propio vídeo (o por uno de los bucles con licencia que te hemos preparado). Lo que subas es público: cualquiera con el enlace lo ve.";

/* -------------------------------------------------------------------------- */
/* PAPEL — que hace este ejercicio en la fase que estas mirando                */
/* -------------------------------------------------------------------------- */

export type MotivoNoEntra =
  /** El ejercicio no declara esta fase en su columna `phases`. */
  | "fase-no-declarada"
  /** La declara, pero la FORMA de la fase no llena su patron. Nunca se coloca. */
  | "patron-fuera-de-la-fase"
  /** El material del atleta no lo permite. */
  | "material"
  /** Es P3: el motor no lo prescribe solo. */
  | "no-auto";

export type Papel =
  | { kind: "principal" }
  | { kind: "accesorio" }
  /** Serviria para esta casilla, pero hay otro por delante. `puesto` es 2, 3… */
  | { kind: "suplente"; puesto: number }
  | { kind: "no-entra"; motivo: MotivoNoEntra };

export interface DosisVista {
  /** `4 × 5 · 80 % 1RM · R 2m30`, o `3 × 45 s · R 1m`. */
  texto: string;
  /** `null` cuando el régimen no lleva carga. «Sin %» y «0 %» no son lo mismo. */
  pct1rm: number | null;
  /**
   * `true` = es la dosis que el motor produce para ESTA fila.
   * `false` = es la de la casilla que ocuparía (mismo patrón, mismo régimen).
   */
  esLaSuya: boolean;
}

export interface FilaGimnasio {
  ex: GymExerciseRowLike;
  papel: Papel;
  /** `null` si no entra, o si el régimen del suplente cambia la dosis. */
  dosis: DosisVista | null;
  /** Solo cuando el régimen del suplente difiere del elegido: qué cambia. */
  dosisDistintaPorRegimen: boolean;
  fotoPorConfirmar: FotoPorConfirmar | null;
  sinFotoAProposito: string | null;
  /** Sin `media_url` y sin estar en la lista de huecos deliberados. */
  sinFotoSinExplicar: boolean;
  /**
   * `true` cuando este accesorio sale con MÁS %1RM que el principal de la
   * misma sesión. No es una opinión: es lo que el motor produce hoy.
   */
  masPesadoQueElPrincipal: boolean;
}

export interface GrupoGimnasio {
  pattern: string;
  /** `true` si la FORMA de la fase pide este patrón. */
  laFaseLoPide: boolean;
  /** Cuántos puede elegir el motor aquí, en esta fase y con este material. */
  elegibles: number;
  /** Cuántos coloca la sesión (0 o 1: se coge UNO por patrón). */
  coloca: number;
  filas: FilaGimnasio[];
}

export interface Poblaciones {
  /** Llevan la fase entre sus `phases`. Todas las prioridades. */
  llevanLaFase: number;
  /** El motor puede elegirlos: P1-P2 y el material lo permite. */
  elegibles: number;
  /** Los que la sesión coloca de verdad. */
  coloca: number;
  /** Total de filas leídas. */
  total: number;
}

export interface VistaGimnasioOpts {
  phase: StrengthPhase;
  /** Peldaño de la escalera medida (= semana del mesociclo, 0-based). */
  stepIndex: number;
  /** Sesión dentro de la semana. Rota el principal rodilla↔cadera. */
  sessionIndexInWeek?: number;
  /** Material del atleta. Ausente = sin restricción (lo que asume el motor). */
  availableEquipment?: readonly StrengthEquipment[];
}

export interface VistaGimnasio {
  grupos: GrupoGimnasio[];
  poblaciones: Poblaciones;
  /** La sesión que el motor compone con estos parámetros. */
  sesion: StrengthSessionItem[];
  /** Título a su manera: `4 x 6 (12) ~75% 1RM. R:25"/3m00`. */
  titulo: string;
  /** Descripción a su manera: `Trabajo en circuito: Cargada, Press de banca, …`. */
  descripcion: string;
  /** Patrones que la fase pide, en orden. */
  patronesDeLaFase: readonly StrengthPattern[];
  /** Patrones que la fase pide y NO puede llenar. El hallazgo de conversión. */
  patronesSinLlenar: StrengthPattern[];
  /** El peldaño de la escalera que aplica a esta semana. */
  peldano: { sets: number; reps: number; pct1rm: number; restS: number; texto: string };
  /** Banda doctrinal de %1RM de la fase para los accesorios. */
  bandaAccesorios: { min: number; max: number } | null;
}

/** `4 × 5 · 80 % 1RM · R 2m30` — la notación de la pantalla, no la del histórico. */
export function textoDeDosis(item: {
  sets: number;
  reps: number | null;
  durationS: number | null;
  pct1rm: number | null;
  restS: number;
}): string {
  const descanso = `R ${formatStrengthRest(item.restS)}`;
  if (item.durationS != null) return `${item.sets} × ${item.durationS} s · ${descanso}`;
  const carga = item.pct1rm != null ? ` · ${item.pct1rm} % 1RM` : "";
  return `${item.sets} × ${item.reps}${carga} · ${descanso}`;
}

function materialOk(
  equipment: string,
  disponible: readonly StrengthEquipment[] | undefined,
): boolean {
  if (disponible == null) return true;
  if (equipment === "ninguno") return true;
  return (disponible as readonly string[]).includes(equipment);
}

/**
 * Compone la vista entera. Determinista y pura: los mismos parámetros dan
 * siempre la misma tabla, igual que el motor.
 *
 * El orden de los grupos es el de `STRENGTH_PATTERNS`, salvo que los patrones
 * que la fase PIDE van primero y en el orden en que la fase los coloca — que
 * es el orden en que el entrenador los ve en la sesión.
 */
export function componerVistaGimnasio(
  rows: readonly GymExerciseRowLike[],
  opts: VistaGimnasioOpts,
): VistaGimnasio {
  const { phase, stepIndex, sessionIndexInWeek = 0, availableEquipment } = opts;
  const shape = strengthPhaseShape(phase);

  const plan = buildStrengthSessionPlan(phase, {
    stepIndex,
    sessionIndexInWeek,
    ...(availableEquipment != null ? { availableEquipment } : {}),
  });
  const sesion = plan.items;
  const colocadosPorCodigo = new Map(sesion.map((i) => [i.exerciseCode, i]));
  const principal = sesion.find((i) => i.principal);
  const pctPrincipal = principal?.pct1rm ?? null;

  // El patron de cada colocado, para saber que casilla ocupa cada uno.
  const patronDeCodigo = new Map(STRENGTH_CATALOG.map((e) => [e.code, e.pattern as string]));
  const colocadoPorPatron = new Map<string, StrengthSessionItem>();
  for (const item of sesion) {
    const pat = patronDeCodigo.get(item.exerciseCode);
    if (pat != null) colocadoPorPatron.set(pat, item);
  }

  const patronesPedidos = new Set<string>(shape.patterns);

  // Orden de patrones: primero los que la fase pide (en su orden), luego el resto.
  const restoPatrones = STRENGTH_PATTERNS.filter((p) => !patronesPedidos.has(p));
  const patronesDesconocidos = [
    ...new Set(rows.map((r) => r.pattern).filter((p) => !STRENGTH_PATTERNS.includes(p as StrengthPattern))),
  ];
  const ordenPatrones: string[] = [...shape.patterns, ...restoPatrones, ...patronesDesconocidos];

  const grupos: GrupoGimnasio[] = [];
  let llevanLaFase = 0;
  let elegiblesTotal = 0;

  for (const pattern of ordenPatrones) {
    const delPatron = rows.filter((r) => r.pattern === pattern);
    if (delPatron.length === 0) continue;

    const laFaseLoPide = patronesPedidos.has(pattern);
    const colocado = colocadoPorPatron.get(pattern);

    // Los que el motor podria elegir aqui, en el orden en que los mira:
    // prioridad ascendente, y a igual prioridad el orden del catalogo.
    const elegibles = delPatron
      .filter(
        (r) =>
          r.phases.includes(phase) &&
          r.priority <= 2 &&
          materialOk(r.equipment, availableEquipment),
      )
      .sort((a, b) => a.priority - b.priority || indiceEnCatalogo(a.code) - indiceEnCatalogo(b.code));

    llevanLaFase += delPatron.filter((r) => r.phases.includes(phase)).length;
    elegiblesTotal += elegibles.length;

    // Solo hay suplentes donde hay casilla. Si la FORMA de la fase no pide este
    // patron, no es que estos esperen su turno: es que su turno no llega nunca,
    // por bien clasificados que esten. Confundir las dos cosas es justo el
    // hallazgo que esta pantalla existe para ensenar (traccion en fuerza
    // maxima: 2 elegibles, 0 colocados, para siempre).
    const suplentes = laFaseLoPide
      ? elegibles.filter((r) => r.code !== colocado?.exerciseCode)
      : [];

    const filas: FilaGimnasio[] = delPatron.map((ex) => {
      const item = colocadosPorCodigo.get(ex.code);
      let papel: Papel;
      let dosis: DosisVista | null = null;
      let dosisDistintaPorRegimen = false;

      if (item != null) {
        papel = item.principal ? { kind: "principal" } : { kind: "accesorio" };
        dosis = { texto: textoDeDosis(item), pct1rm: item.pct1rm, esLaSuya: true };
      } else {
        const puesto = suplentes.findIndex((s) => s.code === ex.code);
        if (puesto >= 0) {
          papel = { kind: "suplente", puesto: puesto + 2 };
          // La dosis del suplente SOLO se copia cuando es literalmente la misma
          // casilla del motor: mismo patron y mismo regimen. Con otro regimen
          // el motor da otra cosa y aqui no se adivina.
          if (colocado != null && ex.regimen === colocado.regimen) {
            dosis = { texto: textoDeDosis(colocado), pct1rm: colocado.pct1rm, esLaSuya: false };
          } else {
            dosisDistintaPorRegimen = true;
          }
        } else {
          papel = { kind: "no-entra", motivo: motivoDeNoEntrar(ex, phase, laFaseLoPide, availableEquipment) };
        }
      }

      const foto = GYM_FOTOS_POR_CONFIRMAR[ex.code] ?? null;
      const hueco = GYM_SIN_FOTO_A_PROPOSITO[ex.code] ?? null;

      return {
        ex,
        papel,
        dosis,
        dosisDistintaPorRegimen,
        fotoPorConfirmar: ex.media_url != null && foto != null ? foto : null,
        sinFotoAProposito: ex.media_url == null ? hueco : null,
        sinFotoSinExplicar: ex.media_url == null && hueco == null,
        masPesadoQueElPrincipal:
          item != null &&
          !item.principal &&
          item.pct1rm != null &&
          pctPrincipal != null &&
          item.pct1rm > pctPrincipal,
      };
    });

    // Dentro del grupo, el orden es el del MOTOR, no el alfabetico de la
    // consulta: el que coloca arriba, detras los suplentes en el orden en que
    // los miraria, y al final los que no entran. Con el orden de la consulta
    // los suplentes salian 2.ª, 4.ª, 3.ª y la columna dejaba de leerse.
    filas.sort((a, b) => rangoDeFila(a) - rangoDeFila(b) || a.ex.name.localeCompare(b.ex.name, "es"));

    grupos.push({
      pattern,
      laFaseLoPide,
      elegibles: elegibles.length,
      coloca: colocado != null ? 1 : 0,
      filas,
    });
  }

  const patronesSinLlenar = shape.patterns.filter((p) => !colocadoPorPatron.has(p));

  const rung = STRENGTH_LADDER[
    Math.min(STRENGTH_LADDER.length - 1, Math.max(0, Math.floor(stepIndex)))
  ]!;

  return {
    grupos,
    poblaciones: {
      llevanLaFase,
      elegibles: elegiblesTotal,
      coloca: sesion.length,
      total: rows.length,
    },
    sesion,
    titulo: plan.title,
    descripcion: plan.description,
    patronesDeLaFase: shape.patterns,
    patronesSinLlenar: [...patronesSinLlenar],
    peldano: {
      sets: rung.sets,
      reps: rung.reps,
      pct1rm: rung.pct1rm,
      restS: rung.restS,
      texto: textoDeDosis({
        sets: rung.sets,
        reps: rung.reps,
        durationS: null,
        pct1rm: rung.pct1rm,
        restS: rung.restS,
      }),
    },
    bandaAccesorios: shape.accessoryPct,
  };
}

/**
 * Orden de lectura dentro de un patron: el elegido, los suplentes por su
 * puesto, y al final los que no entran (agrupados por motivo, del mas
 * accionable —le falta la fase— al menos).
 */
function rangoDeFila(f: FilaGimnasio): number {
  switch (f.papel.kind) {
    case "principal":
      return 0;
    case "accesorio":
      return 1;
    case "suplente":
      return f.papel.puesto; // 2, 3, 4…
    case "no-entra":
      return 1000 + MOTIVO_ORDEN[f.papel.motivo];
  }
}

const MOTIVO_ORDEN: Record<MotivoNoEntra, number> = {
  "patron-fuera-de-la-fase": 0,
  material: 1,
  "no-auto": 2,
  "fase-no-declarada": 3,
};

const ORDEN_CATALOGO = new Map(STRENGTH_CATALOG.map((e, i) => [e.code, i]));
function indiceEnCatalogo(code: string): number {
  return ORDEN_CATALOGO.get(code) ?? Number.MAX_SAFE_INTEGER;
}

function motivoDeNoEntrar(
  ex: GymExerciseRowLike,
  phase: StrengthPhase,
  laFaseLoPide: boolean,
  disponible: readonly StrengthEquipment[] | undefined,
): MotivoNoEntra {
  if (!ex.phases.includes(phase)) return "fase-no-declarada";
  if (!laFaseLoPide) return "patron-fuera-de-la-fase";
  if (!materialOk(ex.equipment, disponible)) return "material";
  return "no-auto";
}

export function textoDelMotivo(
  motivo: MotivoNoEntra,
  patternLabel: string,
  faseLabel: string,
): string {
  switch (motivo) {
    case "fase-no-declarada":
      return `No declara «${faseLabel}» entre sus fases.`;
    case "patron-fuera-de-la-fase":
      return `Lleva «${faseLabel}» entre sus fases, pero esta fase no llena ${patternLabel.toLowerCase()}: el motor no lo coloca nunca.`;
    case "material":
      return "El material que has puesto no lo permite.";
    case "no-auto":
      return "Es accesorio (P3): el motor no lo prescribe solo. Ponlo tú si lo quieres.";
  }
}

/* -------------------------------------------------------------------------- */
/* La rejilla fase × patron                                                    */
/* -------------------------------------------------------------------------- */

export interface CasillaCobertura {
  pattern: StrengthPattern;
  phase: StrengthPhase;
  /** Cuántos puede elegir el motor (P1-P2 + material). */
  elegibles: number;
  /** Cuántos llevan la fase, de cualquier prioridad. */
  llevanLaFase: number;
  /** `true` si la forma de la fase pide este patrón. */
  laFaseLoPide: boolean;
  /** `true` si la fase lo pide y no hay ninguno elegible: hueco real. */
  hueco: boolean;
}

export interface Cobertura {
  casillas: CasillaCobertura[];
  /** Por fase: cuántos patrones pide y cuántos llena. */
  porFase: Record<StrengthPhase, { pide: number; llena: number; sinLlenar: StrengthPattern[] }>;
  /** Patrones que ninguna fase llena nunca. Los 3 de natación en seco, hoy. */
  patronesQueNadieColoca: StrengthPattern[];
}

export function calcularCobertura(
  rows: readonly GymExerciseRowLike[],
  availableEquipment?: readonly StrengthEquipment[],
): Cobertura {
  const casillas: CasillaCobertura[] = [];
  const porFase = {} as Cobertura["porFase"];
  const colocadoAlgunaVez = new Set<string>();

  for (const phase of STRENGTH_PHASES) {
    const shape = strengthPhaseShape(phase);
    const pedidos = new Set<string>(shape.patterns);
    const sinLlenar: StrengthPattern[] = [];

    for (const pattern of STRENGTH_PATTERNS) {
      const delPatron = rows.filter((r) => r.pattern === pattern);
      const elegibles = delPatron.filter(
        (r) =>
          r.phases.includes(phase) && r.priority <= 2 && materialOk(r.equipment, availableEquipment),
      ).length;
      const llevanLaFase = delPatron.filter((r) => r.phases.includes(phase)).length;
      const laFaseLoPide = pedidos.has(pattern);
      const hueco = laFaseLoPide && elegibles === 0;
      if (hueco) sinLlenar.push(pattern);
      if (laFaseLoPide && elegibles > 0) colocadoAlgunaVez.add(pattern);
      casillas.push({ pattern, phase, elegibles, llevanLaFase, laFaseLoPide, hueco });
    }

    porFase[phase] = {
      pide: shape.patterns.length,
      llena: shape.patterns.length - sinLlenar.length,
      sinLlenar,
    };
  }

  return {
    casillas,
    porFase,
    patronesQueNadieColoca: STRENGTH_PATTERNS.filter((p) => !colocadoAlgunaVez.has(p)),
  };
}

/* -------------------------------------------------------------------------- */
/* Lo que la base dice y el codigo no (o al reves)                             */
/* -------------------------------------------------------------------------- */

export type CampoDivergente = "name" | "note" | "regimen" | "pattern" | "priority" | "phases";

export interface Divergencia {
  code: string;
  campo: CampoDivergente;
  enLaBase: string;
  enElCodigo: string;
}

/**
 * Compara las filas de la base contra `lib/strength/catalog.ts`, que es la
 * fuente del seed.
 *
 * Dos cosas distintas caen aqui y la pantalla las separa:
 *   · lo que TU editaste desde la pantalla y el seed volveria a pisar
 *     (`on conflict (code) do update set name, note, regimen` — la migracion
 *     20260807065810 lo hace literalmente),
 *   · lo que se corrigio en el codigo y todavia no esta en la base.
 *
 * Que ambos casos produzcan la misma divergencia es exactamente la razon de
 * ensenarla: hoy nada avisa de ninguno de los dos.
 */
export function divergenciasConElCodigo(rows: readonly GymExerciseRowLike[]): Divergencia[] {
  const porCode = new Map(STRENGTH_CATALOG.map((e) => [e.code, e]));
  const out: Divergencia[] = [];
  for (const r of rows) {
    const e = porCode.get(r.code);
    if (!e) continue; // fila que no esta en el codigo: no es una divergencia de campo
    if (r.name !== e.name) out.push({ code: r.code, campo: "name", enLaBase: r.name, enElCodigo: e.name });
    const notaCodigo = e.note ?? "";
    if ((r.note ?? "") !== notaCodigo)
      out.push({ code: r.code, campo: "note", enLaBase: r.note ?? "—", enElCodigo: notaCodigo || "—" });
    if (r.regimen !== e.regimen)
      out.push({ code: r.code, campo: "regimen", enLaBase: r.regimen, enElCodigo: e.regimen });
    if (r.pattern !== e.pattern)
      out.push({ code: r.code, campo: "pattern", enLaBase: r.pattern, enElCodigo: e.pattern });
    if (r.priority !== e.priority)
      out.push({
        code: r.code,
        campo: "priority",
        enLaBase: String(r.priority),
        enElCodigo: String(e.priority),
      });
    const fb = [...r.phases].sort().join(", ");
    const fc = [...e.phases].sort().join(", ");
    if (fb !== fc) out.push({ code: r.code, campo: "phases", enLaBase: fb, enElCodigo: fc });
  }
  return out;
}

/** Filas de la base cuyo `code` no está en el catálogo del código. */
export function codigosSoloEnLaBase(rows: readonly GymExerciseRowLike[]): string[] {
  const enCodigo = new Set(STRENGTH_CATALOG.map((e) => e.code));
  return rows.filter((r) => !enCodigo.has(r.code)).map((r) => r.code);
}

/** Ejercicios del código que no están en la base. */
export function codigosSoloEnElCodigo(rows: readonly GymExerciseRowLike[]): string[] {
  const enBase = new Set(rows.map((r) => r.code));
  return STRENGTH_CATALOG.filter((e) => !enBase.has(e.code)).map((e) => e.code);
}

/* -------------------------------------------------------------------------- */
/* Utilidades de conteo para la cabecera                                       */
/* -------------------------------------------------------------------------- */

export interface ResumenCatalogo {
  total: number;
  conMedia: number;
  porConfirmar: number;
  sinFotoExplicada: number;
  sinFotoSinExplicar: number;
  /** Cuántos NO puede elegir el motor por su cuenta en ninguna fase (P3). */
  soloAMano: number;
  autoPrescribibles: number;
  conNota: number;
}

export function resumirCatalogo(rows: readonly GymExerciseRowLike[]): ResumenCatalogo {
  const conMedia = rows.filter((r) => r.media_url != null).length;
  return {
    total: rows.length,
    conMedia,
    porConfirmar: rows.filter((r) => r.media_url != null && GYM_FOTOS_POR_CONFIRMAR[r.code] != null)
      .length,
    sinFotoExplicada: rows.filter(
      (r) => r.media_url == null && GYM_SIN_FOTO_A_PROPOSITO[r.code] != null,
    ).length,
    sinFotoSinExplicar: rows.filter(
      (r) => r.media_url == null && GYM_SIN_FOTO_A_PROPOSITO[r.code] == null,
    ).length,
    soloAMano: rows.filter((r) => r.priority > 2).length,
    autoPrescribibles: rows.filter((r) => r.priority <= 2).length,
    conNota: rows.filter((r) => r.note != null && r.note.trim() !== "").length,
  };
}

export type { StrengthPattern, StrengthPhase, StrengthPriority, StrengthRegimen };
