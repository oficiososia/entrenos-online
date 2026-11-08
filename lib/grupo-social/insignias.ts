// ESPEJO en entrenos-atleta/lib/grupo-social/insignias.ts. Desde el 8-nov-2026 el ORIGINAL es el de Nexo (cabecera allí); esta copia es idéntica salvo esta línea (lo vigila espejo-nexo.test.ts) y la usa el cron que otorga.
/**
 * LAS INSIGNIAS del grupo: dada la serie de un atleta (semanas y meses de SU
 * plan, sus récords de distancia y lo que ya ganó), decide qué insignias
 * NUEVAS le tocan y con qué periodo. Y su catálogo con el nombre y la frase
 * que se leen en pantalla.
 *
 * Las reglas son las de la spec (`docs/specs/grupo-social/PLAN.md`
 * §Insignias), con los umbrales de `parametros.ts`:
 *  - «Semana cumplida» = ≥ 80 % de lo planificado hecho, con al menos 2
 *    sesiones planificadas. Solo semanas CERRADAS (su domingo ya pasó).
 *  - Una semana sin plan (menos del mínimo) NO rompe la racha ni cuenta. Con
 *    plan y sin cumplir, la ROMPE, haya lesión o no: las insignias NO miran
 *    lesiones (20261102210000; como la racha del ranking, que no puede
 *    delatarlas). La base ni siquiera las manda.
 *  - «Meta del grupo» la decide la BASE (`meta_alcanzada` de cada semana: el
 *    grupo llegó a su meta Y el atleta comparte sus entrenos); aquí solo se
 *    exige que él cumpliera su semana. Su detalle no lleva cifras del grupo.
 *  - Rachas y «agua constante» se dan al llegar a su número; el agua, en cada
 *    múltiplo (4, 8, 12… semanas seguidas). Su PERIODO es la semana en que
 *    EMPEZÓ la racha («2026-W45»; el agua, con su múltiplo: «2026-W45+8») y
 *    un umbral ya ganado en esa misma racha no se repite aunque el cron solo
 *    vea las últimas 60 semanas.
 *  - «Primera distancia» y «Desnivel» miran UNA sola actividad (su distancia
 *    total o su desnivel positivo, de intervals.icu sin Strava): nada sabe
 *    de continuidad dentro de ella (las paradas cuentan). Natación: 1 a 10
 *    km; bici 100/150/200; desnivel carrera y bici. Un hito que se cruzó
 *    ANTES de `inicioInsignias` no se otorga (sin histórico).
 *  - Lo que acaba antes de `inicioInsignias` no se otorga (el histórico no se
 *    reparte de golpe la primera noche).
 *
 * Los datos los da la base: `grupo_estadisticas_para_insignias` (el cron del
 * entrenador, con secreto) o `grupo_mis_estadisticas_para_insignias` (el
 * propio atleta, solo lectura). Otorgar es SOLO del cron
 * (`grupo_otorgar_insignias`): el atleta no puede darse insignias a sí mismo.
 * PURO; lo prueba `insignias.test.ts`.
 */

import { PARAMETROS_GRUPO_SOCIAL, type ParametrosGrupoSocial } from "@/lib/grupo-social/parametros";
import {
  CLAVES_DE_LOGRO,
  evaluarLogros,
  esTipoDeLogro,
  tituloDeLogro,
  type ClaveDeLogro,
  type LogroDeBase,
} from "@/lib/grupo-social/logros";
import {
  claveSemana,
  domingoDe,
  mesCerrado,
  semanaCerrada,
  ultimoDiaDelMes,
} from "@/lib/grupo-social/semana";

export const CLAVES_INSIGNIA = [
  "semana_cumplida",
  "racha_4",
  "racha_8",
  "racha_12",
  "racha_26",
  "mes_constante",
  "vuelta",
  "agua_constante",
  "meta_del_grupo",
  "primera_distancia",
  "mes_record",
  "desnivel",
  // Logros (8-nov-2026; los decide `logros.ts`):
  ...CLAVES_DE_LOGRO,
] as const;

export type ClaveInsignia = (typeof CLAVES_INSIGNIA)[number];

export type DeporteDeHito = "natacion" | "carrera" | "ciclismo";

/** Los deportes en que se sube (los únicos con insignia de desnivel). */
export type DeporteConDesnivel = "carrera" | "ciclismo";
export const DEPORTES_CON_DESNIVEL: readonly DeporteConDesnivel[] = ["carrera", "ciclismo"];

/** Una semana (lunes-domingo) de un atleta. */
export interface SemanaDeAtleta {
  /** Su lunes, «YYYY-MM-DD». */
  semana: string;
  /** Sesiones puestas en su plan esa semana (sin propuestas sin aceptar). */
  planificadas: number;
  /** De ellas, hechas. */
  hechas: number;
  /** Nados hechos de su plan. */
  nadosHechos: number;
  /** Segundos hechos (plan hecho + actividades sueltas, sin Strava). */
  segundosHechos: number;
  /**
   * ¿El grupo llegó esa semana a su meta común y él entra en el agregado
   * (comparte sus entrenos)? Lo calcula la base y SOLO lo recibe el cron; al
   * atleta le llega `null` (y entonces no se decide «meta del grupo»).
   */
  metaAlcanzada: boolean | null;
}

/** Un mes de un atleta. */
export interface MesDeAtleta {
  /** «YYYY-MM». */
  mes: string;
  segundos: number;
  planificadas: number;
  hechas: number;
}

/** Un récord de distancia: la primera vez que superó lo que había hecho antes en ese deporte. */
export interface RecordDeDistancia {
  deporte: DeporteDeHito;
  /** Día local, «YYYY-MM-DD». */
  dia: string;
  metros: number;
}

/**
 * Un récord de desnivel positivo de UNA salida: la primera vez que superó lo
 * que había subido antes en una sola actividad de ese deporte. `metros` es el
 * desnivel positivo (no la distancia). La base lo manda en `records` con
 * `deporte: "desnivel_carrera" | "desnivel_ciclismo"`.
 */
export interface RecordDeDesnivel {
  deporte: DeporteConDesnivel;
  /** Día local, «YYYY-MM-DD». */
  dia: string;
  metros: number;
}

export interface InsigniaYaGanada {
  clave: ClaveInsignia;
  periodo: string;
}

export interface EntradaInsignias {
  semanas: readonly SemanaDeAtleta[];
  meses: readonly MesDeAtleta[];
  records: readonly RecordDeDistancia[];
  /** Récords de desnivel por salida; sin ellos (base antigua), no hay insignias de desnivel. */
  desniveles?: readonly RecordDeDesnivel[];
  /** Hechos de las insignias de logros (salida larga, brick, días seguidos…); ver `logros.ts`. */
  logros?: readonly LogroDeBase[];
  ganadas: readonly InsigniaYaGanada[];
}

export interface InsigniaNueva {
  clave: ClaveInsignia;
  periodo: string;
  detalle: Record<string, number | string>;
}

export interface OpcionesInsignias {
  /** Hoy en Madrid («YYYY-MM-DD»). */
  hoy: string;
  /** Lo que acaba antes no se otorga. Por defecto, `inicioInsignias`. `null` = todo. */
  desde?: string | null;
  parametros?: ParametrosGrupoSocial;
}

// ---------------------------------------------------------------------------
// Las reglas de la semana
// ---------------------------------------------------------------------------

/** ¿La semana tiene plan suficiente para contar? */
export function tienePlan(s: Pick<SemanaDeAtleta, "planificadas">, p = PARAMETROS_GRUPO_SOCIAL): boolean {
  return s.planificadas >= p.minimoSesionesSemana;
}

/** Fracción hecha (0-1) o `null` sin plan. */
export function fraccionHecha(s: Pick<SemanaDeAtleta, "planificadas" | "hechas">): number | null {
  return s.planificadas > 0 ? Math.min(1, s.hechas / s.planificadas) : null;
}

/** «Semana cumplida»: ≥ 80 % con al menos 2 sesiones planificadas. */
export function semanaCumplida(s: Pick<SemanaDeAtleta, "planificadas" | "hechas">, p = PARAMETROS_GRUPO_SOCIAL): boolean {
  const f = fraccionHecha(s);
  return tienePlan(s, p) && f !== null && f >= p.semanaCumplida - 1e-9;
}

/** Para la racha: una semana sin plan ni rompe ni cuenta. La lesión NO se mira. */
export function semanaNeutra(s: Pick<SemanaDeAtleta, "planificadas">, p = PARAMETROS_GRUPO_SOCIAL): boolean {
  return !tienePlan(s, p);
}

/**
 * La racha de semanas cumplidas que termina en la última semana de la lista
 * (se salta las neutras). Con `hoy`, cuenta como el RANKING de racha
 * (`private.grupo_rankings_calculo`): las semanas CERRADAS y la que está en
 * curso solo si ya está cumplida (si no, ni rompe ni cuenta). Sin `hoy`, todas
 * las de la lista como si estuvieran cerradas. La usa la vitrina («llevas 6, la
 * próxima es 8»).
 */
export function rachaActual(semanas: readonly SemanaDeAtleta[], p = PARAMETROS_GRUPO_SOCIAL, hoy?: string): number {
  const orden = [...semanas].sort((a, b) => a.semana.localeCompare(b.semana));
  let n = 0;
  for (let i = orden.length - 1; i >= 0; i--) {
    const s = orden[i]!;
    if (semanaNeutra(s, p)) continue;
    const cumplida = semanaCumplida(s, p);
    if (cumplida) n++;
    else if (hoy !== undefined && !semanaCerrada(s.semana, hoy)) continue; // en curso y aún sin cumplir
    else break;
  }
  return n;
}

// ---------------------------------------------------------------------------
// La evaluación
// ---------------------------------------------------------------------------

function mesesEntre(desde: string, hasta: string): number {
  const [a1, m1] = desde.split("-").map(Number);
  const [a2, m2] = hasta.split("-").map(Number);
  return (a2! - a1!) * 12 + (m2! - m1!);
}

const pct = (x: number) => Math.round(x * 100);

/**
 * Las insignias NUEVAS de un atleta (las que no estaban en `ganadas`), en
 * orden cronológico. No escribe nada: el cron las manda a
 * `grupo_otorgar_insignias`, que además ignora las repetidas.
 */
export function evaluarInsignias(entrada: EntradaInsignias, opciones: OpcionesInsignias): InsigniaNueva[] {
  const p = opciones.parametros ?? PARAMETROS_GRUPO_SOCIAL;
  const desde = opciones.desde === undefined ? p.inicioInsignias : opciones.desde;
  const hoy = opciones.hoy;
  const vale = (finDelPeriodo: string) => desde === null || finDelPeriodo >= desde;

  const ya = new Set(entrada.ganadas.map((g) => `${g.clave}|${g.periodo}`));
  const nuevas: Array<InsigniaNueva & { orden: string }> = [];
  const dar = (clave: ClaveInsignia, periodo: string, fin: string, detalle: InsigniaNueva["detalle"]) => {
    const k = `${clave}|${periodo}`;
    if (ya.has(k) || !vale(fin)) return;
    ya.add(k);
    nuevas.push({ clave, periodo, detalle, orden: fin });
  };

  // Solo semanas cerradas, en orden.
  const semanas = [...entrada.semanas]
    .filter((s) => semanaCerrada(s.semana, hoy))
    .sort((a, b) => a.semana.localeCompare(b.semana));

  // Rachas y agua: el PERIODO es la semana en que EMPEZÓ la racha (y el agua
  // lleva además su múltiplo: «2026-W45+8»). Las estadísticas llegan en una
  // ventana (60 semanas): si el periodo fuera la semana en que se llegó, al
  // correrse la ventana la misma racha contaría desde otro sitio y daría otra
  // vez el mismo umbral. Por eso tampoco se vuelve a dar un umbral ya ganado
  // en ESTA racha; y si la racha toca el principio de la ventana (pudo empezar
  // antes y no se ve), cualquier ganada de ese umbral cuenta como suya.
  const ganadaEnLaRacha = (clave: ClaveInsignia, inicio: string, hasta: string, truncada: boolean, multiplo?: number): boolean =>
    entrada.ganadas.some((g) => {
      if (g.clave !== clave) return false;
      if (multiplo !== undefined && !g.periodo.endsWith(`+${multiplo}`)) return false;
      const desdeG = inicioDelPeriodo(g.periodo);
      return desdeG <= hasta && (truncada || desdeG >= inicio);
    });

  let racha = 0;
  let rachaInicio = "";
  let rachaTruncada = true; // hasta ver una semana rota, pudo empezar antes de la ventana
  let agua = 0;
  let aguaInicio = "";
  let aguaTruncada = true;
  for (const s of semanas) {
    const fin = domingoDe(s.semana);
    const periodo = claveSemana(s.semana);
    const cumplida = semanaCumplida(s, p);

    if (cumplida) dar("semana_cumplida", periodo, fin, { pct: pct(fraccionHecha(s)!) });

    // Rachas: sin plan, neutra; con plan y sin cumplir, rota (haya lesión o no).
    if (!semanaNeutra(s, p)) {
      if (cumplida) {
        if (racha === 0) rachaInicio = periodo;
        racha++;
        if (p.rachas.includes(racha)) {
          const clave = `racha_${racha}` as ClaveInsignia;
          if ((CLAVES_INSIGNIA as readonly string[]).includes(clave) && !ganadaEnLaRacha(clave, rachaInicio, periodo, rachaTruncada)) {
            dar(clave, rachaInicio, fin, { semanas: racha });
          }
        }
      } else {
        racha = 0;
        rachaTruncada = false;
      }
    }

    // Agua constante: neutra sin ningún plan. La lesión no se mira.
    if (s.planificadas > 0) {
      if (s.nadosHechos >= p.aguaNadosPorSemana) {
        if (agua === 0) aguaInicio = periodo;
        agua++;
        if (agua % p.aguaSemanasSeguidas === 0 && !ganadaEnLaRacha("agua_constante", aguaInicio, periodo, aguaTruncada, agua)) {
          dar("agua_constante", `${aguaInicio}+${agua}`, fin, { semanas: agua });
        }
      } else {
        agua = 0;
        aguaTruncada = false;
      }
    }

    // Meta del grupo: el grupo llegó (y él comparte: lo dice la base) y él
    // cumplió. Sin cifras del grupo en el detalle.
    if (cumplida && s.metaAlcanzada === true) dar("meta_del_grupo", periodo, fin, {});
  }

  // Vuelta: ≥ 2 semanas bajas (< 30 % de su plan) y luego 2 cumplidas. Se
  // saltan las semanas sin plan. La lesión no se mira.
  const relevantes = semanas.filter((s) => tienePlan(s, p));
  const tipo = relevantes.map((s): "C" | "B" | "N" => {
    if (semanaCumplida(s, p)) return "C";
    const f = fraccionHecha(s);
    if (f !== null && f < p.vueltaBaja) return "B";
    return "N";
  });
  const nc = p.vueltaSemanasCumplidas;
  const nb = p.vueltaSemanasBajas;
  for (let i = nc + nb - 1; i < relevantes.length; i++) {
    let ok = true;
    for (let k = 0; k < nc && ok; k++) ok = tipo[i - k] === "C";
    for (let k = nc; k < nc + nb && ok; k++) ok = tipo[i - k] === "B";
    // Que sea JUSTO la vuelta: la semana anterior a las cumplidas es baja.
    if (ok) {
      const s = relevantes[i]!;
      dar("vuelta", claveSemana(s.semana), domingoDe(s.semana), { semanas_bajas: nb });
    }
  }

  // Meses: constante y récord.
  const meses = [...entrada.meses].sort((a, b) => a.mes.localeCompare(b.mes));
  const primerMesConDatos = meses.find((m) => m.segundos > 0)?.mes ?? null;
  let maxAnterior = 0;
  for (const m of meses) {
    const cerrado = mesCerrado(m.mes, hoy);
    const fin = ultimoDiaDelMes(m.mes);
    if (cerrado && m.planificadas >= p.minimoSesionesMes && m.hechas / m.planificadas >= p.mesConstante - 1e-9) {
      dar("mes_constante", m.mes, fin, { pct: pct(Math.min(1, m.hechas / m.planificadas)) });
    }
    if (
      cerrado &&
      primerMesConDatos !== null &&
      mesesEntre(primerMesConDatos, m.mes) >= p.mesRecordMinimoMeses &&
      m.segundos > maxAnterior
    ) {
      dar("mes_record", m.mes, fin, { segundos: Math.round(m.segundos) });
    }
    maxAnterior = Math.max(maxAnterior, m.segundos);
  }

  // Primera distancia: el primer récord que llega a cada hito.
  const records = [...entrada.records].sort((a, b) => a.dia.localeCompare(b.dia));
  for (const deporte of ["natacion", "carrera", "ciclismo"] as const) {
    for (const hito of p.hitos[deporte]) {
      const r = records.find((x) => x.deporte === deporte && x.metros >= hito && x.dia <= hoy);
      if (r) dar("primera_distancia", periodoDeDistancia(deporte, hito), r.dia, { deporte, metros: hito, dia: r.dia });
    }
  }

  // Desnivel: el primer récord que llega a cada hito, en una sola salida.
  const desniveles = [...(entrada.desniveles ?? [])].sort((a, b) => a.dia.localeCompare(b.dia));
  for (const deporte of DEPORTES_CON_DESNIVEL) {
    for (const hito of p.hitosDesnivel[deporte]) {
      const r = desniveles.find((x) => x.deporte === deporte && x.metros >= hito && x.dia <= hoy);
      if (r) dar("desnivel", periodoDeDesnivel(deporte, hito), r.dia, { deporte, metros: hito, dia: r.dia });
    }
  }

  evaluarLogros(entrada.logros ?? [], entrada.meses, hoy, dar as Parameters<typeof evaluarLogros>[3], p);

  return nuevas
    .sort((a, b) => a.orden.localeCompare(b.orden))
    .map(({ clave, periodo, detalle }) => ({ clave, periodo, detalle }));
}

/** La semana ISO con que empieza un periodo de racha o agua («2026-W45» de «2026-W45+8»). */
function inicioDelPeriodo(periodo: string): string {
  return periodo.slice(0, 8);
}

/** El periodo de una «primera distancia»: «carrera-21100». */
export function periodoDeDistancia(deporte: DeporteDeHito, metros: number): string {
  return `${deporte}-${metros}`;
}

/** El periodo de una insignia de desnivel: «ciclismo-1000» (metros de desnivel positivo). */
export function periodoDeDesnivel(deporte: DeporteConDesnivel, metros: number): string {
  return `${deporte}-${metros}`;
}

/** Lo que falta para las próximas (la vitrina): racha, agua y el siguiente hito de cada deporte. */
export function proximas(
  entrada: EntradaInsignias,
  hoy: string,
  p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL,
): {
  racha: number;
  siguienteRacha: number | null;
  aguaSeguidas: number;
  siguienteHito: Record<DeporteDeHito, { mejor: number; hito: number } | null>;
  siguienteDesnivel: Record<DeporteConDesnivel, { mejor: number; hito: number } | null>;
} {
  const cerradas = [...entrada.semanas]
    .filter((s) => semanaCerrada(s.semana, hoy))
    .sort((a, b) => a.semana.localeCompare(b.semana));
  // La racha, como el ranking: cerradas + la actual solo si ya está cumplida.
  const racha = rachaActual(entrada.semanas, p, hoy);
  let agua = 0;
  for (let i = cerradas.length - 1; i >= 0; i--) {
    const s = cerradas[i]!;
    if (s.planificadas === 0) continue;
    if (s.nadosHechos >= p.aguaNadosPorSemana) agua++;
    else break;
  }
  const siguienteHito = {} as Record<DeporteDeHito, { mejor: number; hito: number } | null>;
  for (const d of ["natacion", "carrera", "ciclismo"] as const) {
    const mejor = Math.max(0, ...entrada.records.filter((r) => r.deporte === d).map((r) => r.metros));
    const hito = p.hitos[d].find((h) => h > mejor);
    siguienteHito[d] = hito === undefined ? null : { mejor, hito };
  }
  const siguienteDesnivel = {} as Record<DeporteConDesnivel, { mejor: number; hito: number } | null>;
  for (const d of DEPORTES_CON_DESNIVEL) {
    const mejor = Math.max(0, ...(entrada.desniveles ?? []).filter((r) => r.deporte === d).map((r) => r.metros));
    const hito = p.hitosDesnivel[d].find((h) => h > mejor);
    siguienteDesnivel[d] = hito === undefined ? null : { mejor, hito };
  }
  return { racha, siguienteRacha: p.rachas.find((n) => n > racha) ?? null, aguaSeguidas: agua, siguienteHito, siguienteDesnivel };
}

// ---------------------------------------------------------------------------
// El catálogo (lo que se lee en pantalla)
// ---------------------------------------------------------------------------

export interface FichaDeInsignia {
  nombre: string;
  descripcion: string;
}

const porcentaje = (x: number) => `${Math.round(x * 100)} %`;

export function catalogoDeInsignias(p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL): Record<ClaveInsignia, FichaDeInsignia> {
  return {
    semana_cumplida: {
      nombre: "Semana cumplida",
      descripcion: `Hiciste al menos el ${porcentaje(p.semanaCumplida)} de tu semana.`,
    },
    racha_4: { nombre: "4 semanas seguidas", descripcion: "Cuatro semanas cumplidas sin cortar la racha." },
    racha_8: { nombre: "8 semanas seguidas", descripcion: "Dos meses cumpliendo tu plan." },
    racha_12: { nombre: "12 semanas seguidas", descripcion: "Un trimestre entero de constancia." },
    racha_26: { nombre: "26 semanas seguidas", descripcion: "Medio año cumpliendo tu plan." },
    mes_constante: {
      nombre: "Mes constante",
      descripcion: `Hiciste al menos el ${porcentaje(p.mesConstante)} de tu plan del mes.`,
    },
    vuelta: {
      nombre: "La vuelta",
      descripcion: "Volviste a cumplir tu plan después de unas semanas difíciles.",
    },
    agua_constante: {
      nombre: "Agua constante",
      descripcion: `${p.aguaNadosPorSemana} nados por semana durante ${p.aguaSemanasSeguidas} semanas seguidas.`,
    },
    meta_del_grupo: {
      nombre: "Meta del grupo",
      descripcion: "El grupo llegó a su meta de la semana y tú cumpliste la tuya.",
    },
    primera_distancia: {
      nombre: "Primera distancia",
      descripcion: "Una distancia que no habías hecho nunca, en una sola sesión (la distancia total de la actividad).",
    },
    mes_record: { nombre: "Mes récord", descripcion: "Tu mes con más horas de entreno." },
    desnivel: {
      nombre: "Desnivel",
      descripcion: "Un desnivel positivo que no habías subido nunca en una sola salida, corriendo o en bici.",
    },
    salida_larga: { nombre: "Salida larga", descripcion: "Tiempo seguido en una sola actividad (parones incluidos), sin más límite que tu reloj." },
    gran_fondo: {
      nombre: "Gran fondo",
      descripcion: `Una salida en bici de ${p.logros.granFondo.distanciaM / 1000} km con ${p.logros.granFondo.desnivelM} m de desnivel positivo, las dos a la vez.`,
    },
    brick: { nombre: "Brick", descripcion: "Bici y carrera el mismo día, al menos 30 minutos de cada una." },
    triatleta: { nombre: "Semana de triatleta", descripcion: "Nado, bici y carrera en la misma semana." },
    aniversario: { nombre: "Aniversario", descripcion: "Años desde que entrenas con tu entrenador." },
    sesiones: { nombre: "Sesiones hechas", descripcion: "Sesiones de tu plan hechas, en total." },
    horario: { nombre: "Alba y noche", descripcion: "Días entrenando antes de las 7:00 (alba) o a partir de las 21:00 (noche)." },
    racha_dias: { nombre: "Días seguidos", descripcion: "Días consecutivos con alguna actividad. Descansar también forma parte del plan: no la busques a toda costa." },
    animador: { nombre: "Animador", descripcion: "Aplausos y comentarios que has dado a tus compañeros del grupo." },
    km_anio: { nombre: "Kilómetros del año", descripcion: "Kilómetros acumulados en el año natural, por deporte." },
    desnivel_mes: { nombre: "Desnivel del mes", descripcion: "Desnivel positivo acumulado en un mes natural, corriendo o en bici." },
  };
}

const NOMBRE_DEPORTE: Record<DeporteDeHito, string> = {
  natacion: "nadando",
  carrera: "corriendo",
  ciclismo: "en bici",
};

function km(metros: number): string {
  const k = metros / 1000;
  return Number.isInteger(k) ? String(k) : k.toLocaleString("es-ES", { maximumFractionDigits: 1 });
}

const NOMBRE_DEPORTE_DESNIVEL: Record<DeporteConDesnivel, string> = { carrera: "corriendo", ciclismo: "en bici" };

/**
 * El título de una insignia ganada, para el feed y la vitrina:
 * «8 semanas seguidas», «Primeros 21,1 km corriendo», «+1000 m de desnivel en bici», «Mes récord».
 */
export function tituloDeInsignia(clave: ClaveInsignia, periodo: string, p: ParametrosGrupoSocial = PARAMETROS_GRUPO_SOCIAL): string {
  if (clave === "primera_distancia") {
    const [deporte, metros] = periodo.split("-");
    const d = deporte as DeporteDeHito;
    const m = Number(metros);
    if (NOMBRE_DEPORTE[d] && Number.isFinite(m)) return `Primeros ${km(m)} km ${NOMBRE_DEPORTE[d]}`;
  }
  if ((CLAVES_DE_LOGRO as readonly string[]).includes(clave)) {
    const t = tituloDeLogro(clave as ClaveDeLogro, periodo);
    if (t) return t;
  }
  if (clave === "desnivel") {
    const [deporte, metros] = periodo.split("-");
    const d = deporte as DeporteConDesnivel;
    const m = Number(metros);
    if (NOMBRE_DEPORTE_DESNIVEL[d] && Number.isFinite(m) && m > 0) return `+${m} m de desnivel ${NOMBRE_DEPORTE_DESNIVEL[d]}`;
  }
  return catalogoDeInsignias(p)[clave]?.nombre ?? "Insignia";
}

/**
 * Los `records` que manda la base, separados: distancia por deporte (los tres
 * de siempre), récords de desnivel por salida («desnivel_carrera» /
 * «desnivel_ciclismo») y hechos de logros (`logros.ts`). Lo que no encaja se
 * descarta. El ÚNICO sitio que lo traduce: lo usan la vitrina de Nexo y el cron.
 */
export function separarRecords(crudos: readonly unknown[]): {
  records: RecordDeDistancia[];
  desniveles: RecordDeDesnivel[];
  logros: LogroDeBase[];
} {
  const out = { records: [] as RecordDeDistancia[], desniveles: [] as RecordDeDesnivel[], logros: [] as LogroDeBase[] };
  const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  for (const c of crudos) {
    if (!c || typeof c !== "object") continue;
    const r = c as Record<string, unknown>;
    const tipo = typeof r.deporte === "string" ? r.deporte : "";
    const dia = typeof r.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.dia) ? r.dia : "";
    if (!dia) continue;
    if (tipo === "natacion" || tipo === "carrera" || tipo === "ciclismo") out.records.push({ deporte: tipo, dia, metros: num(r.metros) });
    else if (tipo === "desnivel_carrera" || tipo === "desnivel_ciclismo") {
      out.desniveles.push({ deporte: tipo === "desnivel_carrera" ? "carrera" : "ciclismo", dia, metros: num(r.metros) });
    } else if (esTipoDeLogro(tipo)) {
      out.logros.push({ tipo, dia, valor: num(r.metros), ...(r.extra == null ? {} : { extra: num(r.extra) }) });
    }
  }
  return out;
}

/** ¿Es una clave del catálogo? (lo que devuelve la base se valida antes de pintarlo) */
export function esClaveInsignia(x: unknown): x is ClaveInsignia {
  return typeof x === "string" && (CLAVES_INSIGNIA as readonly string[]).includes(x);
}
