/**
 * reparto-del-hueco.ts — EL MODAL DEL HUECO del plan del grupo, en puro: el
 * BORRADOR que el entrenador edita (fecha, hora, título, deporte, zona,
 * duración, distancia, peldaño, fijado, notas), los CAMBIOS que hay que
 * guardar al pulsar «Guardar», y lo que le TOCA A CADA ATLETA del grupo con
 * ese borrador («ver a los niveles cómo les afecta»), en vivo mientras edita.
 *
 * Lo que le toca a cada uno NO se calcula aquí: es `resolverHueco` (hueco.ts),
 * la MISMA regla que usan «Aplicar» (aplicar-plan.ts, paso 4) y «Ver como»
 * (plan-del-grupo-queries.ts): el peldaño de la misma escalera en SU nivel de
 * la disciplina, o su nivel representativo si no lo tiene declarado
 * (`representativeLevelN`). La duración y la distancia que resultan son la
 * pedida del hueco si la hay (le llega igual a todos en `planned_duration_s` /
 * `planned_distance_m`), si no la del bloque del entreno que recibe: la misma
 * regla que `duracionDelHuecoPara` (semana-del-grupo.ts).
 *
 * Como en «Ver como», no entra el ajuste por la semana de descarga propia del
 * atleta (D7) ni el día que le toca: eso lo enseña la vista previa de
 * «Aplicar», que es la que lee los planes de cada uno.
 *
 * Los datos de niveles (`DatosDeNiveles`) los lee `reparto-del-hueco-queries.ts`
 * una vez al abrir el modal (la escalera de la familia en todos los niveles y
 * los niveles de los miembros): cambiar de peldaño, de duración o fijar no
 * vuelve a leer nada. Lo pinta `components/grupos/plan-del-grupo/modal-del-hueco.tsx`.
 */

import { representativeLevelN } from "@/lib/periodization/clone-level-adaptation";
import { shiftIso } from "@/lib/periodization/utils";

import { mismosAjustes, type AjustesPorNivel } from "./ajustes-por-nivel";
import { escaleraDe, resolverHueco, textoDeEscalera, type FilaDelIndice, type NivelesDelCatalogo } from "./hueco";

/* -------------------------------------------------------------------------- */
/* El borrador                                                                 */
/* -------------------------------------------------------------------------- */

/** Lo que se edita en el modal. */
export interface BorradorDelHueco {
  /** ISO del día del hueco. */
  fecha: string;
  /** «HH:MM» o null. */
  hora: string | null;
  /** El texto libre (sin entreno de la biblioteca), o null. */
  titulo: string | null;
  disciplina: string;
  zona: string | null;
  workoutId: number | null;
  familyId: string | null;
  peldano: number | null;
  nivelRef: number | null;
  fijado: boolean;
  duracionPedidaS: number | null;
  distanciaPedidaM: number | null;
  notas: string | null;
  carreraId: string | null;
  /** Lo corregido a un nivel concreto (`ajustes-por-nivel.ts`); null = ninguno. */
  ajustesPorNivel?: AjustesPorNivel | null;
  /** A quién le deja la técnica del grupo tal cual (`tecnica-por-atleta.ts`); null = a todos la suya. */
  tecnicaComoElGrupo?: readonly string[] | null;
}

/** Lo mínimo de un hueco para abrir su borrador (`HuecoVista` lo cumple). */
export interface HuecoParaBorrador {
  weekStart: string;
  dia: number;
  hora: string | null;
  titulo: string | null;
  disciplina: string;
  zona: string | null;
  workoutId: number | null;
  familyId: string | null;
  peldano: number | null;
  nivelRef: number | null;
  fijado: boolean;
  duracionPedidaS?: number | null;
  distanciaPedidaM?: number | null;
  notas: string | null;
  carreraId?: string | null;
  ajustesPorNivel?: AjustesPorNivel | null;
  tecnicaComoElGrupo?: readonly string[] | null;
}

/** El borrador de un hueco tal como está guardado. PURA. */
export function borradorDeHueco(h: HuecoParaBorrador): BorradorDelHueco {
  return {
    fecha: shiftIso(h.weekStart, h.dia - 1),
    hora: h.hora ? h.hora.slice(0, 5) : null,
    titulo: h.titulo,
    disciplina: h.disciplina,
    zona: h.zona,
    workoutId: h.workoutId,
    familyId: h.familyId,
    peldano: h.peldano,
    nivelRef: h.nivelRef,
    fijado: h.fijado,
    duracionPedidaS: h.duracionPedidaS ?? null,
    distanciaPedidaM: h.distanciaPedidaM ?? null,
    notas: h.notas,
    carreraId: h.carreraId ?? null,
    ajustesPorNivel: h.ajustesPorNivel ?? null,
    tecnicaComoElGrupo: h.tecnicaComoElGrupo ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Lo que se guarda                                                            */
/* -------------------------------------------------------------------------- */

/** Los cambios de un hueco, con la forma de `cambiarHuecoAction`. */
export interface CambiosDelBorrador {
  dia?: number;
  microcycleId?: string;
  hora?: string | null;
  workoutId?: number;
  /** Deja de ser de la biblioteca: queda como texto libre con `titulo`. */
  sinEntreno?: true;
  titulo?: string | null;
  disciplina?: string;
  zona?: string | null;
  fijado?: boolean;
  notas?: string | null;
  carreraId?: string | null;
  duracionPedidaS?: number | null;
  distanciaPedidaM?: number | null;
  /** Lo corregido por nivel (null = quitar todos). */
  ajustesPorNivel?: AjustesPorNivel | null;
  /** A quién se le deja la técnica del grupo (null = a todos la suya). */
  tecnicaComoElGrupo?: string[] | null;
}

/** Una semana del plan: su id y su lunes. */
export interface SemanaDelPlan {
  id: string;
  weekStart: string;
}

/** La semana del plan y el día (1 = lunes … 7 = domingo) de una fecha; null si el plan no tiene esa semana. PURA. */
export function semanaYDiaDeFecha(
  fecha: string,
  semanas: readonly SemanaDelPlan[],
): { microcycleId: string; dia: number } | null {
  for (const s of semanas) {
    const dias = Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${s.weekStart}T00:00:00Z`)) / 86_400_000);
    if (dias >= 0 && dias <= 6) return { microcycleId: s.id, dia: dias + 1 };
  }
  return null;
}

function limpio(t: string | null | undefined): string | null {
  const v = (t ?? "").trim();
  return v ? v : null;
}

/**
 * Lo que cambió entre lo guardado y el borrador, listo para `cambiarHuecoAction`.
 * Solo lleva lo que cambió: un «Guardar» sin cambios no sube la revisión (y no
 * reemplaza nada a nadie al «Aplicar»). PURA.
 */
export function cambiosDelBorrador(
  original: BorradorDelHueco,
  b: BorradorDelHueco,
  semanas: readonly SemanaDelPlan[],
): { ok: true; cambios: CambiosDelBorrador; hay: boolean } | { ok: false; error: string } {
  const c: CambiosDelBorrador = {};
  if (b.fecha !== original.fecha) {
    const donde = semanaYDiaDeFecha(b.fecha, semanas);
    if (!donde) return { ok: false, error: "Esa fecha no está en el plan del grupo." };
    const antes = semanaYDiaDeFecha(original.fecha, semanas);
    if (!antes || antes.microcycleId !== donde.microcycleId) c.microcycleId = donde.microcycleId;
    if (!antes || antes.dia !== donde.dia) c.dia = donde.dia;
  }
  if ((b.hora ?? null) !== (original.hora ?? null)) c.hora = b.hora || null;

  const titulo = limpio(b.titulo);
  if (b.workoutId == null) {
    if (!titulo) return { ok: false, error: "Escribe qué es el entreno." };
    if (original.workoutId != null) {
      c.sinEntreno = true;
      c.titulo = titulo;
    } else if (titulo !== limpio(original.titulo)) {
      c.titulo = titulo;
    }
    if (b.disciplina !== original.disciplina) c.disciplina = b.disciplina;
    if ((b.zona ?? null) !== (original.zona ?? null)) c.zona = b.zona;
  } else {
    if (b.workoutId !== original.workoutId) c.workoutId = b.workoutId;
    if (b.fijado !== original.fijado) c.fijado = b.fijado;
  }
  const notas = limpio(b.notas);
  if (notas !== limpio(original.notas)) c.notas = notas;
  if ((b.carreraId ?? null) !== (original.carreraId ?? null)) c.carreraId = b.carreraId;
  if ((b.duracionPedidaS ?? null) !== (original.duracionPedidaS ?? null)) c.duracionPedidaS = b.duracionPedidaS;
  if ((b.distanciaPedidaM ?? null) !== (original.distanciaPedidaM ?? null)) c.distanciaPedidaM = b.distanciaPedidaM;
  if (!mismosAjustes(original.ajustesPorNivel, b.ajustesPorNivel)) c.ajustesPorNivel = b.ajustesPorNivel ?? null;
  const ids = (x: readonly string[] | null | undefined) => [...new Set(x ?? [])].sort().join(",");
  if (ids(original.tecnicaComoElGrupo) !== ids(b.tecnicaComoElGrupo)) c.tecnicaComoElGrupo = b.tecnicaComoElGrupo?.length ? [...b.tecnicaComoElGrupo] : null;
  return { ok: true, cambios: c, hay: Object.keys(c).length > 0 };
}

/* -------------------------------------------------------------------------- */
/* Lo que le toca a cada atleta                                                */
/* -------------------------------------------------------------------------- */

/** Lo que se pinta de un entreno de la escalera (la notación y la medida de su bloque). */
export interface FichaDelPeldano {
  titulo: string | null;
  duracionS: number | null;
  metros: number | null;
}

/** Un miembro del grupo con sus niveles por disciplina. */
export interface MiembroConNiveles {
  athleteId: string;
  nombre: string;
  /** Código de disciplina → N (sin entrada = no declarado). */
  niveles: Partial<Record<string, number>>;
}

/**
 * Su técnica en un nado del grupo, ya adaptada en el servidor (`tecnica-por-atleta.ts`
 * pesa demasiado para el navegador: lo calcula `reparto-del-hueco-queries.ts` al
 * abrir el modal): el nado con sus ejercicios y lo que cambia, en palabras.
 */
export interface TecnicaDeLaFila {
  texto: string;
  /** «PMD → PUÑOS (agarre / codo caído)». */
  cambios: string;
}

/**
 * Lo que hace falta para repartir el hueco, serializable (viaja por la action):
 * la escalera de la familia del hueco en TODOS los niveles (y el entreno de
 * referencia), sus fichas, las traducciones de nivel y los miembros.
 */
export interface DatosDeNiveles {
  /** El índice del catálogo recortado a la familia (y al entreno de referencia). */
  indice: FilaDelIndice[];
  /** `athlete_levels`: [n, id]. */
  niveles: Array<[number, number]>;
  fichas: Record<number, FichaDelPeldano>;
  miembros: MiembroConNiveles[];
  /**
   * Por atleta, su técnica en cada nado que le puede tocar en este hueco (clave:
   * el texto del nado del grupo). Ausente o sin entrada = el nado del grupo tal cual.
   */
  tecnicas?: Record<string, Record<string, TecnicaDeLaFila>>;
}

/**
 * Lo que `resolverHueco` lee del índice para un hueco con el entreno
 * `workoutId`: esa fila y la escalera de su familia en todos los niveles. PURA.
 */
export function indiceDelHueco(index: readonly FilaDelIndice[], workoutId: number | null): FilaDelIndice[] {
  const ref = workoutId != null ? index.find((r) => r.workoutId === workoutId) : undefined;
  return ref
    ? index.filter(
        (r) =>
          r.workoutId === ref.workoutId ||
          // Una alternativa colgada trae las de los otros niveles; una de la escalera, su familia.
          (ref.colgadaDe != null ? r.colgadaDe === ref.colgadaDe : ref.familyId != null && r.familyId === ref.familyId && r.colgadaDe == null),
      )
    : [];
}

/** Las traducciones de nivel de los datos, como las pide `resolverHueco`. PURA. */
export function nivelesDelCatalogo(d: Pick<DatosDeNiveles, "niveles">): NivelesDelCatalogo {
  return {
    levelIdByN: new Map(d.niveles.map(([n, id]) => [n, id] as const)),
    nByLevelId: new Map(d.niveles.map(([n, id]) => [id, n] as const)),
  };
}

/** Una fila de la tabla de niveles. */
export interface FilaDelReparto {
  athleteId: string;
  nombre: string;
  /** El nivel con el que se resuelve (el declarado o el representativo). */
  nivel: number;
  /** false = no tiene nivel declarado en esa disciplina: se usa el representativo. */
  declarado: boolean;
  workoutId: number | null;
  /** La notación del entreno que recibe, o el texto libre. */
  sesion: string;
  /** «peldaño 3/8 · N5», «fijado», o null. */
  peldano: string | null;
  duracionS: number | null;
  metros: number | null;
  /** Lo que hay que decir de su resolución (sin equivalente, escalera corta…). */
  nota: string | null;
  /** Hueco «solo para los que van a X» y no va: no le llega. */
  noLeLlega: boolean;
  /** Lo que recibe sale de un ajuste de SU nivel (`ajustesPorNivel`). */
  ajustado: boolean;
  /**
   * Su técnica en un nado (`tecnica-por-atleta.ts`): los ejercicios cambiados a
   * su carencia y el nado del grupo; `comoElGrupo` = el entrenador se lo dejó
   * como el grupo (`sesion` es entonces la del grupo). null = nada que adaptar.
   */
  tecnica: { cambios: string; comoElGrupo: boolean; sesionDelGrupo: string } | null;
}

/**
 * Lo que le toca a cada miembro con el borrador: la MISMA resolución que
 * «Aplicar» y «Ver como» (`resolverHueco`). `van` = carreraId → ids de quien
 * va (las carreras del plan del grupo). PURA.
 */
export function repartoDelHueco(
  b: BorradorDelHueco,
  datos: DatosDeNiveles,
  van: ReadonlyMap<string, readonly string[]> = new Map(),
): FilaDelReparto[] {
  const niveles = nivelesDelCatalogo(datos);
  const titulo = limpio(b.titulo);
  return datos.miembros.map((m) => {
    const declarado = m.niveles[b.disciplina];
    const porDefecto = representativeLevelN(m.niveles);
    const r = resolverHueco({
      hueco: {
        workoutId: b.workoutId,
        titulo,
        fijado: b.fijado,
        familyId: b.familyId,
        peldano: b.peldano,
        nivelRef: b.nivelRef,
        ajustesPorNivel: b.ajustesPorNivel,
      },
      index: datos.indice,
      niveles,
      nivelDelAtleta: declarado ?? null,
      nivelPorDefecto: porDefecto,
    });
    const ficha = r.workoutId != null ? datos.fichas[r.workoutId] : undefined;
    const noLeLlega = b.carreraId != null && !(van.get(b.carreraId) ?? []).includes(m.athleteId);
    const sesionDelGrupo = r.workoutId != null ? (ficha?.titulo ?? titulo ?? `Entreno ${r.workoutId}`) : (r.titulo ?? titulo ?? "—");
    const suya = b.disciplina === "natacion" ? (datos.tecnicas?.[m.athleteId]?.[sesionDelGrupo] ?? null) : null;
    const tecnica = suya ? { ...suya, comoElGrupo: (b.tecnicaComoElGrupo ?? []).includes(m.athleteId) } : null;
    return {
      athleteId: m.athleteId,
      nombre: m.nombre,
      nivel: declarado ?? porDefecto,
      declarado: declarado != null,
      workoutId: r.workoutId,
      sesion: tecnica && !tecnica.comoElGrupo ? tecnica.texto : sesionDelGrupo,
      peldano: r.motivo === "fijado" ? "fijado" : textoDeEscalera(r.peldano, r.totalPeldanos, r.nivel),
      duracionS: r.duracionS ?? b.duracionPedidaS ?? ficha?.duracionS ?? null,
      metros: r.distanciaM ?? b.distanciaPedidaM ?? ficha?.metros ?? null,
      nota: noLeLlega ? "No va a esa carrera." : r.nota,
      noLeLlega,
      ajustado: r.motivo === "ajuste_nivel" || r.duracionS != null || r.distanciaM != null,
      tecnica: tecnica ? { cambios: tecnica.cambios, comoElGrupo: tecnica.comoElGrupo, sesionDelGrupo } : null,
    };
  });
}


/** Un peldaño de la escalera del hueco, para elegirlo en el modal. */
export interface PeldanoDeLaEscalera {
  peldano: number;
  workoutId: number;
  titulo: string | null;
  duracionS: number | null;
  metros: number | null;
}

/**
 * Los peldaños de la escalera del hueco en su nivel de referencia (los que el
 * grupo ve), en orden. Vacío si el hueco no tiene familia o el nivel no está. PURA.
 */
export function peldanosDelHueco(
  b: Pick<BorradorDelHueco, "familyId" | "nivelRef">,
  datos: DatosDeNiveles,
): PeldanoDeLaEscalera[] {
  if (!b.familyId || b.nivelRef == null) return [];
  const levelId = nivelesDelCatalogo(datos).levelIdByN.get(b.nivelRef);
  if (levelId == null) return [];
  return escaleraDe(datos.indice, b.familyId, levelId).map((r, i) => {
    const f = datos.fichas[r.workoutId];
    return {
      peldano: i + 1,
      workoutId: r.workoutId,
      titulo: f?.titulo ?? null,
      duracionS: f?.duracionS ?? r.targetDurationS ?? null,
      metros: f?.metros ?? null,
    };
  });
}

/**
 * Los peldaños de la escalera del hueco en el nivel `n` (los que se le pueden
 * dar a ESE nivel en su ajuste), en orden. Vacío si el hueco no es de una
 * escalera o ese nivel no la tiene. PURA.
 */
export function peldanosDelNivel(
  b: Pick<BorradorDelHueco, "familyId" | "workoutId">,
  datos: DatosDeNiveles,
  n: number,
): PeldanoDeLaEscalera[] {
  const familyId = b.familyId ?? (b.workoutId != null ? (datos.indice.find((r) => r.workoutId === b.workoutId)?.familyId ?? null) : null);
  if (!familyId) return [];
  return peldanosDelHueco({ familyId, nivelRef: n }, datos);
}
