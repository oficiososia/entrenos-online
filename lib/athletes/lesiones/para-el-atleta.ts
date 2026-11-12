/**
 * para-el-atleta.ts — LO QUE EL ATLETA VE DE SU LESIÓN en su app (tarjeta «Tu
 * lesión», propuesta gestion-de-lesiones §7.1, decisión 12a): zona y lado, la
 * etapa en palabras, qué no puede hacer (las restricciones duras de la etapa,
 * habladas de TÚ), qué conviene evitar (las de solo aviso), cuándo se prevé el
 * paso siguiente («si va bien»), su criterio de paso, el TÍTULO de la lesión
 * (decisión del entrenador del 24-oct) y la NOTA PARA EL ATLETA. Nunca
 * `notes` (son del entrenador): ni siquiera entran aquí.
 *
 * PURO y SIN IMPORTS a propósito: la app del atleta tiene una copia idéntica
 * (`entrenos-atleta/lib/lesiones/para-el-atleta.ts`, vigilada por su
 * `npm run espejo:check`). Por eso repite las etiquetas de zonas, lados y
 * etapas y la elección de la etapa actual; `para-el-atleta.test.ts` comprueba
 * que son las MISMAS que `lib/athletes/injuries.ts` y `etapas.ts` (un
 * concepto, un sitio: el original es aquel; esto es su espejo).
 *
 * Lo usa la app del atleta (su página de inicio y la sesión: si tiene una
 * lesión que no es de alta, se le pide el dolor). `periodosDeLesion` (los
 * tramos por etapa) lo usan las DOS apps: la banda del PMC y la marca de la
 * tabla de volúmenes de la pestaña Carga, y la PMC del atleta.
 */

/** Lo que devuelve `fn_mis_lesiones()` (migraciones 20261024130000 y 20261024190000): sin `notes`. */
export interface MiLesion {
  id: string;
  body_zone: string;
  side: string | null;
  status: string;
  tejido: string | null;
  started_on: string | null;
  alta_prevista: string | null;
  etapa_actual_id: string | null;
  nota_para_atleta: string | null;
  /** El título que puso el entrenador; ausente con la función de antes de 20261024190000. */
  title?: string | null;
  /** Cuándo dijo «Me he recuperado» (20261112100000); ausente sin esa migración. */
  recuperacion_pedida_en?: string | null;
  /** El último «Aún no» de su entrenador (20261112100000). */
  recuperacion_rechazada_en?: string | null;
  /** Para «Alta confirmada»: el día del alta. */
  resolved_on?: string | null;
}

/** Lo que el atleta lee de cada etapa (`injury_stages`). */
export interface MiEtapa {
  id: string;
  injury_id: string;
  orden: number;
  etapa: string;
  inicio_previsto: string | null;
  inicio_real: string | null;
  restrictions: readonly string[];
  solo_aviso: readonly string[];
  criterio_paso: string | null;
}

export const ZONA_DEL_CUERPO: Readonly<Record<string, string>> = {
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

export const LADO: Readonly<Record<string, string>> = {
  izq: "Izquierdo",
  der: "Derecho",
  bilateral: "Bilateral",
};

export const ETAPA_EN_PALABRAS: Readonly<Record<string, string>> = {
  aguda: "Aguda",
  controlada: "Controlada",
  vuelta: "Vuelta progresiva",
  alta: "Alta",
};

const DEPORTE: Readonly<Record<string, string>> = { natacion: "nadar", ciclismo: "bici", carrera: "correr" };
const DEPORTE_NOMBRE: Readonly<Record<string, string>> = { natacion: "Natación", ciclismo: "Bici", carrera: "Carrera" };

/** Una restricción hablada al atleta, de TÚ. `null` = código que no se entiende (no se enseña). */
export function restriccionParaElAtleta(code: string): string | null {
  const c = code.trim();
  if (c === "sin_fuerza") return "Nada de gimnasio";
  if (c === "sin_cuestas") return "Sin cuestas";
  if (c === "solo_rodillo") return "Bici solo en rodillo";
  const p = c.split(":");
  if (p[0] === "sin" && p.length === 2 && DEPORTE[p[1]!]) {
    return p[1] === "ciclismo" ? "Nada de bici" : `Nada de ${DEPORTE[p[1]!]}`;
  }
  if (p[0] === "tope_zona" && p.length === 3 && DEPORTE_NOMBRE[p[1]!] && /^Z[1-8]$/.test(p[2]!)) {
    return `${DEPORTE_NOMBRE[p[1]!]}: nada por encima de ${p[2]}`;
  }
  if (p[0] === "tope_duracion" && p.length === 3 && DEPORTE_NOMBRE[p[1]!] && /^[1-9][0-9]{0,3}$/.test(p[2]!)) {
    return `${DEPORTE_NOMBRE[p[1]!]}: ${p[2]} min como máximo`;
  }
  if (p[0] === "tope_bloque" && p.length === 3 && DEPORTE_NOMBRE[p[1]!] && /^[1-9][0-9]{0,3}$/.test(p[2]!)) {
    return `${DEPORTE_NOMBRE[p[1]!]}: tramos seguidos de ${p[2]} min como máximo`;
  }
  if (p[0] === "evitar" && p.length >= 2) {
    const t = p.slice(1).join(":").trim();
    return t ? `Evita: ${t}` : null;
  }
  return null;
}

function ordenadas<T extends { orden: number }>(xs: readonly T[]): T[] {
  return [...xs].sort((a, b) => a.orden - b.orden);
}

/** La etapa actual: la marcada; si no, la última empezada; si no, la primera (la regla de `etapaActual`). */
export function miEtapaActual(l: Pick<MiLesion, "etapa_actual_id">, etapas: readonly MiEtapa[]): MiEtapa | null {
  const es = ordenadas(etapas);
  if (es.length === 0) return null;
  const marcada = l.etapa_actual_id ? es.find((s) => s.id === l.etapa_actual_id) : undefined;
  if (marcada) return marcada;
  const empezadas = es.filter((s) => s.inicio_real != null);
  return empezadas[empezadas.length - 1] ?? es[0]!;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function fechaCorta(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1] ?? ""}`.trim();
}

export interface TarjetaDeLesion {
  id: string;
  /** «Rodilla derecha». */
  zona: string;
  /** «Tendinopatía rotuliana»; null = sin título. */
  titulo: string | null;
  /** «Vuelta progresiva». */
  etapa: string | null;
  /** Lo que no puedes hacer. */
  noPuedes: string[];
  /** Lo que conviene evitar (solo aviso). */
  mejorEvita: string[];
  /** «Si va bien, Vuelta progresiva a partir del 10 nov» / «Si va bien, alta a partir del 10 nov». */
  siVaBien: string | null;
  criterio: string | null;
  nota: string | null;
  /** Mientras no es de alta se le pide el dolor en cada sesión (decisión 9b). */
  pideDolor: boolean;
  /**
   * «Me he recuperado» (decisión del 12-nov): `pedida` = lo dijo y espera a su
   * entrenador; `aun_no` = su entrenador dijo «Aún no» y puede volver a
   * pedirlo; `null` = nada. La lesión sigue abierta en los tres casos.
   */
  recuperacion: "pedida" | "aun_no" | null;
}

const ZONAS_FEMENINAS = new Set(["rodilla", "clavicula", "cadera", "espalda_lumbar", "muneca", "costillas", "otra"]);
const ZONAS_EN_PLURAL = new Set(["costillas", "isquios"]);

function zonaYLadoParaElAtleta(l: Pick<MiLesion, "body_zone" | "side">): string {
  const z = ZONA_DEL_CUERPO[l.body_zone] ?? l.body_zone;
  if (!l.side) return z;
  // «Rodilla derecha», «Hombro izquierdo», «Costillas derechas»: el lado concuerda con la zona.
  const lado = LADO[l.side]?.toLowerCase();
  if (!lado) return z;
  if (l.side === "bilateral") return `${z} (${lado})`;
  const forma = ZONAS_FEMENINAS.has(l.body_zone) ? lado.replace(/o$/, "a") : lado;
  return `${z} ${ZONAS_EN_PLURAL.has(l.body_zone) ? `${forma}s` : forma}`;
}

/** La tarjeta de UNA lesión. `null` = de alta: no se enseña. PURA. */
export function tarjetaDeLesion(l: MiLesion, etapas: readonly MiEtapa[], hoy: string): TarjetaDeLesion | null {
  if (l.status === "historica") return null;
  const suyas = etapas.filter((e) => e.injury_id === l.id);
  const actual = miEtapaActual(l, suyas);
  if (actual?.etapa === "alta") return null;
  const aviso = new Set(actual?.solo_aviso ?? []);
  const noPuedes: string[] = [];
  const mejorEvita: string[] = [];
  for (const code of actual?.restrictions ?? []) {
    const t = restriccionParaElAtleta(code);
    if (!t) continue;
    // Lo que él marcó solo como aviso, y «Evita: …», se dicen como consejo; lo demás, como prohibido.
    const duro = !aviso.has(code) && !code.startsWith("evitar:");
    (duro ? noPuedes : mejorEvita).push(t);
  }
  const es = ordenadas(suyas);
  const sig = actual ? es[es.findIndex((s) => s.id === actual.id) + 1] : undefined;
  let siVaBien: string | null = null;
  const inicioSig = sig ? (sig.inicio_real ?? sig.inicio_previsto) : null;
  if (sig && inicioSig && inicioSig > hoy) {
    siVaBien = sig.etapa === "alta" ? `Si va bien, alta a partir del ${fechaCorta(inicioSig)}` : `Si va bien, ${ETAPA_EN_PALABRAS[sig.etapa] ?? sig.etapa} a partir del ${fechaCorta(inicioSig)}`;
  } else if (!sig && l.alta_prevista && l.alta_prevista > hoy) {
    siVaBien = `Si va bien, alta a partir del ${fechaCorta(l.alta_prevista)}`;
  }
  return {
    id: l.id,
    zona: zonaYLadoParaElAtleta(l),
    titulo: l.title?.trim() || null,
    etapa: actual ? (ETAPA_EN_PALABRAS[actual.etapa] ?? actual.etapa) : null,
    noPuedes,
    mejorEvita,
    siVaBien,
    criterio: actual?.criterio_paso?.trim() || null,
    nota: l.nota_para_atleta?.trim() || null,
    pideDolor: true,
    recuperacion: l.recuperacion_pedida_en ? "pedida" : l.recuperacion_rechazada_en ? "aun_no" : null,
  };
}

/** Las tarjetas de sus lesiones que no son de alta, la más reciente primero. PURA. */
export function tarjetasDeLesiones(ls: readonly MiLesion[], etapas: readonly MiEtapa[], hoy: string): TarjetaDeLesion[] {
  return ls.map((l) => tarjetaDeLesion(l, etapas, hoy)).filter((t): t is TarjetaDeLesion => t != null);
}

/** Días que se enseña «Alta confirmada» tras el alta de una lesión que él dio por recuperada. */
export const DIAS_DE_ALTA_CONFIRMADA = 7;

/**
 * Las altas recientes de lesiones que ÉL dio por recuperadas: «Alta confirmada
 * · 12 nov» durante `DIAS_DE_ALTA_CONFIRMADA` días, para que la tarjeta no
 * desaparezca sin más. PURA.
 */
export function altasConfirmadas(ls: readonly MiLesion[], hoy: string): { id: string; zona: string; texto: string }[] {
  const desde = diaAntes(hoy, DIAS_DE_ALTA_CONFIRMADA - 1);
  return ls
    .filter((l) => l.status === "historica" && l.recuperacion_pedida_en && l.resolved_on && l.resolved_on >= desde && l.resolved_on <= hoy)
    .map((l) => ({ id: l.id, zona: zonaYLadoParaElAtleta(l), texto: `Alta confirmada · ${fechaCorta(l.resolved_on!)}` }));
}

/* -------------------------------------------------------------------------- */
/* El dolor que apunta (decisión 9b)                                           */
/* -------------------------------------------------------------------------- */

/** Una fila de `injury_reports` tal como la lee el atleta. */
export interface MiReporte {
  assignment_id: string | null;
  /** A qué lesión va (para el resumen semanal de cada una); ausente en lecturas viejas. */
  injury_id?: string | null;
  fecha: string;
  tipo: "sesion" | "manana_siguiente";
  dolor: number | null;
  como_siempre: boolean | null;
}

function diaAntes(iso: string, dias = 1): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Las sesiones de AYER en las que apuntó dolor y aún no ha dicho cómo se ha
 * levantado: hoy se le pregunta «¿Esta mañana, como siempre?». PURA.
 */
export function sesionesParaLaMananaSiguiente(reportes: readonly MiReporte[], hoy: string): string[] {
  const ayer = diaAntes(hoy);
  const yaDicho = new Set(reportes.filter((r) => r.tipo === "manana_siguiente" && r.assignment_id).map((r) => r.assignment_id!));
  return [
    ...new Set(
      reportes
        .filter((r) => r.tipo === "sesion" && r.fecha === ayer && r.assignment_id && !yaDicho.has(r.assignment_id))
        .map((r) => r.assignment_id!),
    ),
  ];
}

/* -------------------------------------------------------------------------- */
/* Sus periodos, para la vista Carga (las dos apps)                            */
/* -------------------------------------------------------------------------- */

/** Un tramo de una lesión en una etapa: la banda del PMC y la marca de la tabla de volúmenes. */
export interface PeriodoDeLesion {
  injuryId: string;
  /** «Tobillo izquierdo». */
  zona: string;
  /** El código de la etapa (`aguda`, `controlada`, `vuelta`). */
  etapa: string;
  /** «Vuelta progresiva». */
  etapaEnPalabras: string;
  desde: string;
  /** Último día; `null` = sigue (activa hoy). */
  hasta: string | null;
}

/**
 * Los tramos VIVIDOS de sus lesiones (hasta hoy), uno por etapa que no es el
 * alta: empieza en el inicio de la etapa y acaba la víspera de la siguiente;
 * la última que ha empezado sigue abierta (`hasta: null`) salvo que la lesión
 * esté de alta (`resolved_on`). Lo previsto que no ha empezado no se pinta.
 * PURA (la usan la pestaña Carga del entrenador y la PMC del atleta).
 */
export function periodosDeLesion(
  ls: ReadonlyArray<Pick<MiLesion, "id" | "body_zone" | "side" | "status"> & { resolved_on?: string | null }>,
  etapas: readonly MiEtapa[],
  hoy: string,
): PeriodoDeLesion[] {
  const out: PeriodoDeLesion[] = [];
  for (const l of ls) {
    const empezadas = ordenadas(etapas.filter((e) => e.injury_id === l.id))
      .map((e) => ({ e, inicio: e.inicio_real ?? e.inicio_previsto }))
      .filter((x): x is { e: MiEtapa; inicio: string } => x.inicio != null && x.inicio <= hoy);
    empezadas.forEach(({ e, inicio }, i) => {
      if (e.etapa === "alta") return;
      const sig = empezadas[i + 1];
      const hasta = sig ? diaAntes(sig.inicio) : l.status === "historica" ? (l.resolved_on ?? inicio) : null;
      if (hasta != null && hasta < inicio) return;
      out.push({
        injuryId: l.id,
        zona: zonaYLadoParaElAtleta(l),
        etapa: e.etapa,
        etapaEnPalabras: ETAPA_EN_PALABRAS[e.etapa] ?? e.etapa,
        desde: inicio,
        hasta,
      });
    });
  }
  return out.sort((a, b) => a.desde.localeCompare(b.desde));
}

/** El tramo que cubre un día (el más reciente si se pisan); `null` = ninguno. PURA. */
export function periodoDelDia(periodos: readonly PeriodoDeLesion[], fecha: string): PeriodoDeLesion | null {
  let r: PeriodoDeLesion | null = null;
  for (const p of periodos) if (p.desde <= fecha && (p.hasta == null || fecha <= p.hasta)) r = p;
  return r;
}

/** Los tramos que tocan un periodo [desde, hasta] (una semana, un mes). PURA. */
export function periodosEntre(periodos: readonly PeriodoDeLesion[], desde: string, hasta: string): PeriodoDeLesion[] {
  return periodos.filter((p) => p.desde <= hasta && (p.hasta == null || p.hasta >= desde));
}
