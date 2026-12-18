/**
 * duplicar-huecos-escritura.ts — «Duplicar semana» del PLAN DEL GRUPO contra la
 * BD: la vista previa (solo lee), la escritura y su «Deshacer».
 *
 * La vista previa y la escritura llaman a la MISMA lectura y al MISMO plan
 * (`planDeDuplicarHuecos`, duplicar-huecos.ts): lo que se enseña es lo que se
 * escribe, y si al escribir el plan ya no da la huella que se enseñó (la
 * biblioteca o la semana cambiaron entre medias), no se escribe nada y se dice.
 * Ninguna regla vive aquí.
 *
 * Escribe en `group_plan_slots` y en nada más: los atletas no reciben nada
 * hasta «Aplicar», como cualquier hueco nuevo.
 *
 * La vista previa trae la TABLA de cada semana que recibe copias (una línea
 * por copia, `lineasDelDestino`; si sustituye, con lo que sale al lado) y, con
 * «Progresar», las escaleras de su selector, leídas con LA lectura del
 * selector (`cargarEscalerasParaElegir`, la misma del plan de un atleta). Lo que elige en ella (`elecciones`) viaja a la vista previa y a la
 * escritura; si al escribir una elección ya no es un peldaño de la escalera de
 * su hueco (la biblioteca cambió), no se escribe nada y se dice.
 *
 * ── ESCRIBIR Y DESHACER, EXACTOS ────────────────────────────────────────────
 * No hay transacción para las escrituras del grupo (no hay ninguna RPC del
 * grupo; todo va por PostgREST), así que se escribe en DOS sentencias, cada
 * una atómica por sí misma: las copias en UN insert y lo sustituido en UN
 * update (borrado en blando, sin tocar la revisión). Si el segundo falla, las
 * copias recién creadas (no han llegado a nadie) se BORRAN y todo queda como
 * estaba, sin revisiones de más. «Deshacer» borra las copias que nunca se
 * aplicaron (si alguna llegó ya a un atleta, se quita en blando para que el
 * siguiente «Aplicar» se la quite) y devuelve lo sustituido con su
 * `updated_at` de antes: tras duplicar y deshacer no queda nada «pendiente de
 * aplicar» ni ninguna revisión movida.
 *
 * ── «REVISAR CON IA» (2-nov-2026) ────────────────────────────────────────────
 * Con «Progresar», a petición (`revisarDuplicadoConIA`): la MISMA lectura y el
 * MISMO plan; el prompt del banco con la propuesta del código para la primera
 * semana destino (la N+1); el modelo la corrige y cada corrección se valida
 * (`correccionesDeLaIA`) antes de entrar como edición de la vista previa
 * (`ia: true`), así que lo que se enseña sigue siendo lo que se escribe. Si el
 * modelo falla o tarda, la vista previa se queda como la hizo el código y se
 * dice. Ninguna regla de la IA vive aquí: `lib/ai/progresion-semana-*.ts`.
 *
 * Solo lee columnas sueltas (sin embebidos): corre igual en Supabase y en el
 * Postgres en memoria de sus tests (`duplicar-huecos-escritura.test.ts`).
 * Lo llaman las server actions de `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`.
 */

import { MAX_SEMANAS_DUPLICAR } from "@/lib/periodization/duplicate-week";
import {
  cargarIndiceDelCatalogo,
  eleccionesPorSemana,
  type EleccionDeSesion,
} from "@/lib/periodization/duplicar-semanas";
import { cargarEscalerasParaElegir, claveDeLaEscalera } from "@/lib/periodization/escaleras-para-elegir";
import type { EscalerasParaElegir, LineaDeProyeccion } from "@/lib/periodization/proyectar-semana";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import { shiftIso, todayIso } from "@/lib/periodization/utils";
import { asegurarSemanas } from "@/lib/periodization/semanas-del-dueno-escritura";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import {
  candidatosDelTexto,
  edicionesPorSemana,
  eleccionesSiguenEnSuEscalera,
  enlacesDeLosTextos,
  filaDeHuecoNuevo,
  progresionDeTextosDelGrupo,
  lineasDelDestino,
  planDeDuplicarHuecos,
  progresionPorOrdenDelGrupo,
  seEligePeldano,
  semanasAnteriores,
  semanasQueLeeLaProgresion,
  semanasSiguientes,
  seriesDeLosTextos,
  type EdicionDeLaCopia,
  type EleccionesDelGrupo,
  type PlanDeDuplicado,
  type SemanaDelPlanDelGrupo,
} from "./duplicar-huecos";
import { esDescarga, tiposDeLasSemanasGuardadas } from "./estructura-del-plan";
import type { HuecoDelGrupo } from "./hueco";
import { esGruposSinActivar, type SupabaseLike } from "./pertenencia";
import { aHueco, cargarTraducciones, fichasDeEntrenos, leerHuecosDelGrupo } from "./plan-del-grupo-queries";
import { ritmoDelNado } from "./volumen-de-la-semana";
import { MENSAJE_PLAN_PENDIENTE, type Resultado } from "./plan-del-grupo-escritura";
import { frecuenciaDelGrupo, horasDelMapaDelGrupo, type HorasDelMapa } from "./volumen-de-la-semana-queries";
import type { FrecuenciaHabitual } from "./volumen-de-la-semana";
import { formaRepetida, funcionDeLaSerie, type FormaDelRepertorio } from "./forma-nueva";
import { repertorioDelGrupo } from "./forma-nueva-queries";
import { horasDeResistencia } from "@/lib/periodization/evaluar-progresion-semana";
import {
  SEMANAS_DE_HISTORIA,
  objetivoDeLaSemana,
  promptDeLaProgresion,
  type SemanaDelPrompt,
} from "@/lib/ai/progresion-semana-prompt";
import {
  correccionesDeLaIA,
  descartesPorMotivo,
  mensajeDeLaRevision,
  sesionDeLaCopia,
  sesionDelHueco,
  type CorreccionAceptada,
  type CorreccionDescartada,
  type MotivoDeDescarte,
} from "@/lib/ai/progresion-semana-revision";
import { sinLasDeIA } from "@/lib/ai/progresion-semana-ediciones";
import { pedirRevisionDeLaSemana, type LlamadaDelModelo } from "@/lib/ai/progresion-semana-modelo";
import type { CosteDeLlamada, RecordAiUsageInput } from "@/lib/ai/usage-recorder";
import { idDelModeloDe } from "@/lib/ai/model-config";
import { registrarPropuesta } from "@/lib/ai/retroalimentacion/registro-queries";
import { semanaDeLaRevision } from "@/lib/ai/retroalimentacion/entrada";

/** La escritura se niega: lo que se enseñó ya no es lo que se escribiría. */
export const MENSAJE_HA_CAMBIADO = "La semana o la biblioteca han cambiado, vuelve a revisar.";

export interface PeticionDeDuplicado {
  planId: string;
  /** La semana que se copia. */
  origenId: string;
  /** Cuántas semanas siguientes (1…MAX_SEMANAS_DUPLICAR). */
  cuantas: number;
  /** La segunda confirmación: sustituir los huecos que ya haya en el destino. */
  sustituir: boolean;
  /** «Progresar»: cada copia al peldaño que le toca a su semana (la política del entrenador). */
  progresar?: boolean;
  /** La huella de la vista previa (`PlanDeDuplicado.huella`): si el plan ya no la da, no se escribe. */
  huella?: string;
  /** Con «Progresar»: lo que eligió en la tabla, semana × hueco origen (sin «Progresar» no cuenta). */
  elecciones?: readonly EleccionDeSesion[];
  /** Lo que editó en la vista previa, semana × hueco origen (con o sin «Progresar»). */
  ediciones?: readonly EdicionDeLaCopia[];
  /**
   * Con «Progresar»: las horas del mapa del grupo que devolvió la primera
   * vista previa (`PrevisualizacionDeHuecos.horasDelMapa`). Sin ellas se leen
   * (lectura cara); `null` = el grupo no tiene objetivo de semana.
   */
  horasDelMapa?: HorasDelMapa | null;
  /** Igual: SU reparto en sesiones (lo planificado en TP); `null` = no hay corpus. */
  frecuenciaDelGrupo?: FrecuenciaHabitual | null;
  /** Igual: su repertorio de formas de series que hacen falta (forma-nueva-queries.ts). */
  repertorio?: FormaDelRepertorio[] | null;
  /** Hoy ISO (inyectable en tests). */
  hoy?: string;
  /**
   * SOLO tests: el catálogo ya leído. Sin él, con «Progresar» se lee de la BD.
   * `discIdPorCodigo`/`nByLevelId` (para enlazar los huecos de texto) y
   * `codigoDeFase` (`training_phases.id → code`), si faltan, también.
   */
  catalogo?: {
    index: readonly CatalogBlockRow[];
    levelIdByN: ReadonlyMap<number, number>;
    discIdPorCodigo?: ReadonlyMap<string, number>;
    nByLevelId?: ReadonlyMap<number, number>;
    codigoDeFase?: ReadonlyMap<number, string>;
  };
}

/** Un hueco sustituido, con lo que hace falta para devolverlo exacto. */
export interface HuecoSustituido {
  id: string;
  /** Su `updated_at` de antes de quitarlo. */
  actualizado: string | null;
}

function fallo(error: { code?: string; message?: string } | null | undefined, donde: string): { ok: false; error: string } {
  if (esGruposSinActivar(error)) return { ok: false, error: MENSAJE_PLAN_PENDIENTE };
  console.error(`[duplicar huecos] ${donde}`, error);
  return { ok: false, error: error?.message ?? "No se pudo leer el plan del grupo." };
}

interface Planificado {
  plan: PlanDeDuplicado;
  /** El grupo del plan (la retroalimentación lo guarda para borrar con el grupo). */
  grupoId: string;
  /** `updated_at` de cada hueco leído (para devolver lo sustituido exacto). */
  actualizadoDe: ReadonlyMap<string, string | null>;
  /** Los huecos VIVOS de la semana origen. */
  delOrigen: HuecoDelGrupo[];
  /** Con «Progresar»: la política (y la escalera de cada hueco) y sus elecciones. */
  progresion: ReturnType<typeof progresionPorOrdenDelGrupo> | null;
  elecciones: EleccionesDelGrupo;
  /** Con «Progresar»: las horas del mapa con las que se calculó el volumen (null = sin objetivo). */
  horasDelMapa: HorasDelMapa | null;
  frecuenciaDelGrupo: FrecuenciaHabitual | null;
  repertorio: FormaDelRepertorio[] | null;
  /** Las semanas del plan, la de origen y el tipo de cada una (CARGA, IMPACTO, REC…; para «Revisar con IA»). */
  semanas: SemanaDelPlanDelGrupo[];
  origen: SemanaDelPlanDelGrupo;
  tipoDe: ReadonlyMap<string, string | null>;
  /** Con «Progresar»: los huecos de las semanas anteriores que lee su serie, por semana. */
  historial: ReadonlyMap<string, HuecoDelGrupo[]>;
}

/** Lee lo justo y calcula el plan. La comparten la vista previa y la escritura. */
async function leerYPlanificar(supabase: SupabaseLike, p: PeticionDeDuplicado, asegurado = false): Promise<Resultado<Planificado>> {
  if (!Number.isInteger(p.cuantas) || p.cuantas < 1 || p.cuantas > MAX_SEMANAS_DUPLICAR) {
    return { ok: false, error: `Elige entre 1 y ${MAX_SEMANAS_DUPLICAR} semanas.` };
  }
  const { data: plan, error: pErr } = await supabase
    .from("periodizations")
    .select("id, group_id")
    .eq("id", p.planId)
    .maybeSingle();
  if (pErr) return fallo(pErr, "leer el plan");
  const grupoId = (plan as { group_id: string | null } | null)?.group_id ?? null;
  if (!grupoId) return { ok: false, error: "Ese plan no es de un grupo." };

  const { data: mesos, error: mErr } = await supabase
    .from("mesocycles")
    .select("id, phase_id, order_index")
    .eq("periodization_id", p.planId);
  if (mErr) return fallo(mErr, "leer los bloques");
  const bloques = (mesos ?? []) as Array<{ id: string; phase_id: number; order_index: number }>;
  const { data: micros, error: sErr } = bloques.length
    ? await supabase
        .from("microcycles")
        .select("id, mesocycle_id, week_start, microcycle_type")
        .in("mesocycle_id", bloques.map((m) => m.id))
    : { data: [], error: null };
  if (sErr) return fallo(sErr, "leer las semanas");
  const filas = ((micros ?? []) as Array<{ id: string; mesocycle_id: string; week_start: string; microcycle_type: string | null }>)
    .map((m) => ({ ...m, microcycle_type: m.microcycle_type ?? null }))
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
  // La descarga de cada semana, la MISMA que pinta su cabecera (`leerEstructura`).
  const tipos = tiposDeLasSemanasGuardadas(bloques, filas, null);
  // Con «Progresar», la fase de cada bloque: lo que sube un rodaje largo de texto.
  let codigoDeFase: ReadonlyMap<number, string> | null = null;
  if (p.progresar) {
    if (p.catalogo?.codigoDeFase) codigoDeFase = p.catalogo.codigoDeFase;
    else {
      const { data: fases, error: fErr } = await supabase.from("training_phases").select("id, code");
      if (fErr) return fallo(fErr, "leer las fases");
      codigoDeFase = new Map(((fases ?? []) as Array<{ id: number; code: string }>).map((f) => [f.id, f.code] as const));
    }
  }
  const faseDelBloque = new Map(bloques.map((b) => [b.id, b.phase_id] as const));
  const semanas: SemanaDelPlanDelGrupo[] = filas.map((m, i) => ({
    id: m.id,
    weekStart: m.week_start,
    microcycleType: m.microcycle_type,
    mesocycleId: m.mesocycle_id,
    descarga: esDescarga(tipos[i]),
    ...(codigoDeFase
      ? { fase: planPhaseFromTrainingPhaseCode(codigoDeFase.get(faseDelBloque.get(m.mesocycle_id) ?? -1)) }
      : {}),
  }));

  const origen = semanas.find((s) => s.id === p.origenId);
  if (!origen) return { ok: false, error: "Esa semana no es de este plan." };
  // LA TEMPORADA CONTINUA (23-oct-2026): las N semanas siguientes que aún no
  // existen se crean solas, vacías y sin bloque (`asegurarSemanas`, el único
  // camino), y se vuelve a leer. Las que nacen en OTRO contenedor (la
  // temporada siguiente) no son de este plan: no reciben copia.
  if (!asegurado) {
    const hay = new Set(semanas.map((s) => s.weekStart));
    const faltan = Array.from({ length: Math.floor(p.cuantas) }, (_, k) => shiftIso(origen.weekStart, 7 * (k + 1))).filter((l) => !hay.has(l));
    if (faltan.length > 0) {
      const r = await asegurarSemanas(supabase, { tipo: "grupo", id: grupoId }, faltan);
      if (!r.ok) return r;
      if (r.data.creadas > 0) return leerYPlanificar(supabase, p, true);
    }
  }
  const destinos = semanasSiguientes(semanas, origen.id, p.cuantas);
  if (destinos.length === 0) return { ok: false, error: "No hay semanas después de esta en el plan." };

  const ids = [origen.id, ...destinos.map((d) => d.id)];
  const hRes = await leerHuecosDelGrupo(supabase, (q) => q.in("microcycle_id", ids).is("borrado_en", null));
  if (hRes.error) return fallo(hRes.error, "leer los huecos");
  const crudos = (hRes.data ?? []) as Array<Parameters<typeof aHueco>[0] & { updated_at?: string | null }>;
  const weekStartPorSemana = new Map(semanas.map((s) => [s.id, s.weekStart] as const));
  const huecos = crudos.map((r) => aHueco(r, weekStartPorSemana)).filter((h): h is HuecoDelGrupo => h != null && !h.borrado);
  const delOrigen = huecos.filter((h) => h.microcycleId === origen.id);
  if (delOrigen.length === 0) return { ok: false, error: "Esta semana no tiene huecos que duplicar." };
  const existentes = new Map<string, HuecoDelGrupo[]>();
  for (const h of huecos) {
    if (h.microcycleId === origen.id) continue;
    existentes.set(h.microcycleId, [...(existentes.get(h.microcycleId) ?? []), h]);
  }

  // Los cambios individuales VIVOS en los huecos destino: los de quien sigue
  // en el grupo (los de quien salió ya son suyos y no cuentan, como en la ficha).
  const cambios = new Map<string, number>();
  const enDestino = huecos.filter((h) => h.microcycleId !== origen.id).map((h) => h.id);
  if (enDestino.length > 0) {
    const [mRes, oRes] = await Promise.all([
      supabase.from("athlete_group_members").select("athlete_id").eq("group_id", grupoId),
      supabase.from("group_slot_overrides").select("athlete_id, slot_id").in("slot_id", enDestino),
    ]);
    if (mRes.error) return fallo(mRes.error, "leer quién está en el grupo");
    if (oRes.error) return fallo(oRes.error, "leer los cambios individuales");
    const miembros = new Set(((mRes.data ?? []) as Array<{ athlete_id: string }>).map((m) => m.athlete_id));
    for (const o of (oRes.data ?? []) as Array<{ athlete_id: string; slot_id: string }>) {
      if (miembros.has(o.athlete_id)) cambios.set(o.slot_id, (cambios.get(o.slot_id) ?? 0) + 1);
    }
  }

  let progresion: ReturnType<typeof progresionPorOrdenDelGrupo> | null = null;
  let progresarTexto: ReturnType<typeof progresionDeTextosDelGrupo> | undefined;
  let horasDelMapa: HorasDelMapa | null = null;
  let frecuencia: FrecuenciaHabitual | null = null;
  let repertorio: FormaDelRepertorio[] | null = null;
  let formas: { repertorio: readonly FormaDelRepertorio[]; series: ReadonlyMap<string, readonly string[]> } | undefined;
  let duracionDe: ((workoutId: number) => number | null) | undefined;
  const elecciones: EleccionesDelGrupo = p.progresar ? eleccionesPorSemana(p.elecciones) : new Map();
  const historial = new Map<string, HuecoDelGrupo[]>();
  if (p.progresar) {
    let index = p.catalogo?.index;
    let levelIdByN = p.catalogo?.levelIdByN;
    let discIdPorCodigo = p.catalogo?.discIdPorCodigo;
    let nByLevelId = p.catalogo?.nByLevelId;
    if (!index || !levelIdByN || !discIdPorCodigo || !nByLevelId) {
      const [i, t] = await Promise.all([index ? Promise.resolve(index) : cargarIndiceDelCatalogo(supabase), cargarTraducciones(supabase)]);
      index = i;
      levelIdByN ??= t.levelIdByN;
      discIdPorCodigo ??= t.discIdPorCodigo;
      nByLevelId ??= t.nByLevelId;
    }
    if (index.length === 0) return { ok: false, error: "No he podido leer tu biblioteca para progresar." };
    progresion = progresionPorOrdenDelGrupo({ index, levelIdByN, semanas, origen, elecciones });

    // Los huecos de TEXTO: ¿casan con un peldaño suyo? Se lee la notación de
    // los candidatos (los suyos de su disciplina y zona) con LA lectura del selector.
    const candidatos = new Set<number>();
    for (const h of delOrigen) for (const r of candidatosDelTexto(h, index, discIdPorCodigo)?.filas ?? []) candidatos.add(r.workoutId);
    let textos = new Map<number, string>();
    if (candidatos.size > 0) {
      const leido = await cargarEscalerasParaElegir(supabase, [], candidatos);
      if (!leido.ok) return leido;
      textos = leido.data.textos;
    }
    const enlaces = enlacesDeLosTextos({ huecos: delOrigen, index, textos, discIdPorCodigo, nByLevelId });

    // SU SERIE: los huecos de las semanas anteriores del plan (sin las de
    // descarga), con los que cada texto busca cómo lo venía progresando él; y la
    // base y el impacto del bloque anterior de un destino que empieza bloque.
    const anteriores = semanasQueLeeLaProgresion(semanas, origen, destinos);
    if (anteriores.length > 0) {
      const aRes = await leerHuecosDelGrupo(supabase, (q) => q.in("microcycle_id", anteriores.map((s) => s.id)).is("borrado_en", null));
      if (aRes.error) return fallo(aRes.error, "leer las semanas anteriores");
      for (const r of (aRes.data ?? []) as Array<Parameters<typeof aHueco>[0]>) {
        const h = aHueco(r, weekStartPorSemana);
        if (h && !h.borrado) historial.set(h.microcycleId, [...(historial.get(h.microcycleId) ?? []), h]);
      }
    }
    progresarTexto = progresionDeTextosDelGrupo({ semanas, origen, enlaces, progresion, huecosDelOrigen: delOrigen, historial });

    // OTRA FORMA: las series que repiten forma, y su repertorio de esas disciplinas y zonas.
    const series = seriesDeLosTextos({ semanas, origen, huecosDelOrigen: delOrigen, historial });
    const repetidas = delOrigen.filter((h) => formaRepetida(series.get(h.id) ?? []));
    const funciones = repetidas.flatMap((h) => {
      const f = h.titulo ? funcionDeLaSerie(h.titulo, h.disciplina, undefined, h.distanciaPedidaM ?? null) : null;
      return f ? [`${h.disciplina}|${f.zona}`] : [];
    });
    if (funciones.length > 0) {
      const leido = p.repertorio !== undefined ? p.repertorio : await repertorioDelGrupo(supabase, grupoId, new Set(repetidas.map((h) => h.disciplina)), origen.weekStart);
      // Solo lo de esas disciplinas y zonas: es lo que viaja al diálogo y vuelve.
      repertorio = (leido ?? []).filter((x) => funciones.includes(`${x.disciplina}|${x.funcion.zona}`));
      formas = { repertorio, series };
    }

    // EL VOLUMEN DE LA SEMANA: las horas del mapa del grupo (las de la primera vista previa, si llegan).
    const hoy = p.hoy ?? todayIso();
    [horasDelMapa, frecuencia] = await Promise.all([
      p.horasDelMapa !== undefined ? p.horasDelMapa : horasDelMapaDelGrupo(supabase, grupoId, p.planId, hoy),
      p.frecuenciaDelGrupo !== undefined ? p.frecuenciaDelGrupo : frecuenciaDelGrupo(supabase, grupoId, origen.weekStart),
    ]);
    // Lo que dura un entreno de la biblioteca: el de su bloque; un nado (en
    // metros), a su ritmo de esa semana (`ritmoDelNado`). Los de su escalera
    // también: la copia puede llevar otro peldaño.
    const ids = new Set<number>();
    for (const h of delOrigen) {
      if (h.workoutId != null) ids.add(h.workoutId);
      for (const r of progresion.escaleraDelHueco(h)) ids.add(r.workoutId);
    }
    const fichas = horasDelMapa ? await fichasDeEntrenos(supabase, [...ids]) : new Map();
    const duraciones = new Map(index.map((r) => [r.workoutId, r.targetDurationS ?? null] as const));
    const ritmo = ritmoDelNado(delOrigen);
    duracionDe = (id) => {
      const f = fichas.get(id);
      return f?.duracionS ?? duraciones.get(id) ?? (f?.metros ? Math.round(f.metros * ritmo) : null);
    };
  }
  const horasOrigen = horasDelMapa?.[origen.weekStart];
  const volumen =
    horasDelMapa && horasOrigen
      ? {
          horasOrigen,
          horasPorSemana: new Map(destinos.flatMap((d) => (horasDelMapa![d.weekStart] ? [[d.id, horasDelMapa![d.weekStart]!] as const] : []))),
          duracionDe,
          frecuencia,
        }
      : undefined;

  return {
    ok: true,
    data: {
      plan: planDeDuplicarHuecos({
        origen,
        huecosDelOrigen: delOrigen,
        destinos,
        existentes,
        hoy: p.hoy ?? todayIso(),
        sustituir: p.sustituir === true,
        cambios,
        elegirPeldano: progresion?.elegirPeldano,
        referenciaEnPeldano: progresion?.referenciaEnPeldano,
        progresarTexto,
        ediciones: edicionesPorSemana(p.ediciones),
        volumen,
        formas,
      }),
      grupoId,
      actualizadoDe: new Map(crudos.map((r) => [r.id, r.updated_at ?? null] as const)),
      delOrigen,
      progresion,
      elecciones,
      horasDelMapa,
      frecuenciaDelGrupo: frecuencia,
      repertorio,
      semanas,
      origen,
      tipoDe: new Map(filas.map((m, i) => [m.id, tipos[i] ?? null] as const)),
      historial,
    },
  };
}

/** La vista previa: el plan y, con «Progresar», la tabla del bloque. */
export interface PrevisualizacionDeHuecos extends PlanDeDuplicado {
  /** Por semana destino (`microcycleId`), lo que enseña su tabla. Vacío sin «Progresar». */
  lineas: Record<string, LineaDeProyeccion[]>;
  /** Las escaleras de sus selectores, por clave (`LineaDeProyeccion.escalera`). */
  escaleras: EscalerasParaElegir;
  /** Con «Progresar»: las horas del mapa leídas (el diálogo las devuelve en las siguientes peticiones). */
  horasDelMapa?: HorasDelMapa | null;
  frecuenciaDelGrupo?: FrecuenciaHabitual | null;
  repertorio?: FormaDelRepertorio[] | null;
}

/** Lo que haría «Duplicar», sin escribir nada. */
export async function previsualizarDuplicadoDeHuecos(
  supabase: SupabaseLike,
  p: PeticionDeDuplicado,
): Promise<Resultado<PrevisualizacionDeHuecos>> {
  const r = await leerYPlanificar(supabase, p);
  if (!r.ok) return r;
  return vistaDelPlan(supabase, r.data);
}

/** La vista previa de un plan ya calculado: su tabla y sus escaleras. */
async function vistaDelPlan(supabase: SupabaseLike, planificado: Planificado): Promise<Resultado<PrevisualizacionDeHuecos>> {
  const { plan, progresion, delOrigen, horasDelMapa, frecuenciaDelGrupo: frecuencia, repertorio } = planificado;

  // La escalera de cada hueco que se elige (la MISMA que recorre la política)
  // y el texto de lo que va sin selector (un fijado enseña su entreno).
  const claveDe = new Map<string, string | null>();
  const escaleras: CatalogBlockRow[][] = [];
  for (const h of delOrigen) {
    // Sin «Progresar» no hay selector: la tabla enseña lo que se copia, y se edita igual.
    const escalera = progresion && seEligePeldano(h) ? progresion.escaleraDelHueco(h) : [];
    claveDe.set(h.id, claveDeLaEscalera(escalera));
    if (escalera.length > 0) escaleras.push(escalera);
  }
  // Y el texto de lo que se sustituye: la fila de su copia lo enseña al lado.
  const otros = plan.destinos.flatMap((d) =>
    [...d.nuevos, ...(d.fuera ?? []), ...(d.sustituidos ?? [])].flatMap((n) => (n.workoutId != null ? [n.workoutId] : [])),
  );
  const leido = await cargarEscalerasParaElegir(supabase, escaleras, otros);
  if (!leido.ok) return leido;
  const lineas: Record<string, LineaDeProyeccion[]> = {};
  for (const d of plan.destinos) {
    // Una semana «ocupada» (sin «Sustituir») se queda como está: sin filas.
    if (d.nuevos.length === 0 && (d.fuera ?? []).length === 0) continue;
    lineas[d.microcycleId] = lineasDelDestino(d, (id) => claveDe.get(id) ?? null, leido.data.textos);
  }
  return { ok: true, data: { ...plan, lineas, escaleras: leido.data.escaleras, ...(progresion ? { horasDelMapa, frecuenciaDelGrupo: frecuencia, repertorio } : {}) } };
}

/* -------------------------------------------------------------------------- */
/* «Revisar con IA»                                                            */
/* -------------------------------------------------------------------------- */

export interface RevisionConIA {
  /** «corregida» = entró alguna corrección; «sin_cambios» = el modelo contestó y nada cambia; «fallo» = no contestó (o no se pudo leer). */
  estado: "corregida" | "sin_cambios" | "fallo";
  /** Lo que se le dice, en una frase llana (en «fallo», que la vista previa es la del código). */
  mensaje: string;
  /** La semana destino revisada (la N+1, `microcycles.id`). */
  semana: string;
  /**
   * Las ediciones con las que sigue el diálogo: las suyas y las de la IA
   * (`ia: true`). Van en las siguientes vistas previas y en la escritura.
   */
  ediciones: EdicionDeLaCopia[];
  aceptadas: CorreccionAceptada[];
  descartadas: CorreccionDescartada[];
  descartesPorMotivo: Partial<Record<MotivoDeDescarte, number>>;
  /** La vista previa con esas ediciones: lo que se escribe. En «fallo», la del código. */
  vista: PrevisualizacionDeHuecos;
  /** Lo que costó la llamada (null = no se pudo medir). */
  coste: CosteDeLlamada | null;
  /** Solo «corregida»: su fila en la retroalimentación (null sin registro). Viaja hasta «Duplicar»/«Deshacer IA». */
  decisionId?: string | null;
}

/** Lo que se inyecta en los tests (nunca se llama a un modelo de verdad en ellos). */
export interface DependenciasDeLaRevision {
  llamar?: LlamadaDelModelo;
  registrar?: (input: RecordAiUsageInput) => Promise<CosteDeLlamada | null>;
  timeoutMs?: number;
}

const tipoDeLaSemana = (t: string | null | undefined) => (t ?? "CARGA").trim().toUpperCase() || "CARGA";
const porDiaYOrden = <T extends { dia: number; orden: number }>(xs: readonly T[]) => [...xs].sort((a, b) => a.dia - b.dia || a.orden - b.orden);

/**
 * «Revisar con IA»: la propuesta del código para la primera semana destino
 * (la N+1), corregida por el modelo con la doctrina del entrenador. Cada
 * corrección se valida antes de enseñarla; las buenas entran como ediciones
 * (`ia: true`) y la vista previa se recalcula con ellas. Las ediciones de IA
 * que traiga la petición se descartan antes (se revisa otra vez desde el
 * código y lo suyo). Si el modelo falla o tarda, `estado: "fallo"` y la vista
 * previa del código.
 */
export async function revisarDuplicadoConIA(
  supabase: SupabaseLike,
  p: PeticionDeDuplicado,
  deps: DependenciasDeLaRevision = {},
): Promise<Resultado<RevisionConIA>> {
  if (!p.progresar) return { ok: false, error: "«Revisar con IA» va con «Progresar»." };
  const base: PeticionDeDuplicado = { ...p, ediciones: sinLasDeIA(p.ediciones), huella: undefined };
  const r = await leerYPlanificar(supabase, base);
  if (!r.ok) return r;
  const planificado = r.data;
  const { plan, delOrigen, origen, semanas, tipoDe, historial, horasDelMapa } = planificado;
  const destino = plan.destinos[0];
  if (!destino || destino.nuevos.length === 0) {
    return { ok: false, error: "La semana siguiente no recibe copias: no hay nada que revisar." };
  }
  const semanaDestino = semanas.find((s) => s.id === destino.microcycleId)!;

  // El texto de lo que va por la biblioteca (origen, su historia y las copias).
  const anteriores = semanasAnteriores(semanas, origen, SEMANAS_DE_HISTORIA).reverse();
  const ids = new Set<number>();
  const quedan = destino.conservadosDeLaVista ?? [];
  for (const h of [...delOrigen, ...anteriores.flatMap((s) => historial.get(s.id) ?? []), ...destino.nuevos, ...quedan]) {
    if (h.workoutId != null) ids.add(h.workoutId);
  }
  let textos = new Map<number, string>();
  if (ids.size > 0) {
    const leido = await cargarEscalerasParaElegir(supabase, [], ids);
    if (!leido.ok) return leido;
    textos = leido.data.textos;
  }
  const textoDe = (id: number) => textos.get(id);

  const semanaDelPrompt = (s: SemanaDelPlanDelGrupo, huecos: readonly HuecoDelGrupo[]): SemanaDelPrompt => {
    const sesiones = porDiaYOrden(huecos).flatMap((h) => sesionDelHueco(h, textoDe) ?? []);
    return { lunes: s.weekStart, tipo: tipoDeLaSemana(tipoDe.get(s.id)), horasResistencia: horasDeResistencia(sesiones), sesiones };
  };
  const n = semanaDelPrompt(origen, delOrigen);
  const tipoS = tipoDeLaSemana(tipoDe.get(semanaDestino.id));
  // Una semana que nació sola, sin bloque (la temporada continua), sigue el de la N.
  const mismoBloque = semanaDestino.mesocycleId == null || semanaDestino.mesocycleId === origen.mesocycleId;
  const objetivo = objetivoDeLaSemana({
    sesionesDeN: n.sesiones,
    mapaN: horasDelMapa?.[origen.weekStart],
    mapaS: horasDelMapa?.[semanaDestino.weekStart],
    tipoN: n.tipo,
    tipoS,
    mismoBloque,
    // La primera semana de un bloque nuevo: el mismo punto medio que puso el motor.
    puntoMedio: destino.volumen?.puntoMedio ?? null,
  });
  const entradaDelPrompt = {
    historia: anteriores.map((s) => semanaDelPrompt(s, historial.get(s.id) ?? [])),
    n,
    siguiente: { lunes: semanaDestino.weekStart, tipo: tipoS, mismoBloque, objetivo },
  };
  const copias = porDiaYOrden(destino.nuevos).flatMap((x) => sesionDeLaCopia(x, textoDe) ?? []);
  // Las que se quedan por cambios individuales: el modelo las ve (cuentan para las horas) y no las toca.
  const fijas = porDiaYOrden(quedan).flatMap((h) => sesionDelHueco(h, textoDe) ?? []);
  const prompt = promptDeLaProgresion(entradaDelPrompt, copias, fijas);

  const respuesta = await pedirRevisionDeLaSemana(prompt, { ...deps, supabase });
  const sinCambios = async (estado: "sin_cambios" | "fallo", mensaje: string, extra?: Pick<RevisionConIA, "descartadas">): Promise<Resultado<RevisionConIA>> => {
    const vista = await vistaDelPlan(supabase, planificado);
    if (!vista.ok) return vista;
    const descartadas = extra?.descartadas ?? [];
    return {
      ok: true as const,
      data: {
        estado,
        mensaje,
        semana: destino.microcycleId,
        ediciones: [...(base.ediciones ?? [])],
        aceptadas: [],
        descartadas,
        descartesPorMotivo: descartesPorMotivo(descartadas),
        vista: vista.data,
        coste: respuesta.coste,
      },
    };
  };
  if (!respuesta.ok) return sinCambios("fallo", respuesta.error);

  const c = correccionesDeLaIA({
    semana: destino.microcycleId,
    copias: destino.nuevos,
    huecosDelOrigen: delOrigen,
    // Lo que conteste sobre una sesión fijada no es una corrección: ni entra ni cuenta como descarte.
    propuestas: respuesta.sesiones.filter((s) => !quedan.some((h) => h.dia === s.dia && h.disciplina === s.disciplina)),
    // Los pasos desde su base, los mismos con los que el código midió sus copias (0 en un bloque nuevo).
    pasos: destino.pasosDesdeLaBase ?? 1,
    textoDe,
  });
  if (c.ediciones.length === 0) return sinCambios("sin_cambios", mensajeDeLaRevision(c), c);

  // Lo que entra, por el mismo camino que sus ediciones: vista previa == escritura.
  const ediciones = [...(base.ediciones ?? []), ...c.ediciones];
  const conIA = await leerYPlanificar(supabase, {
    ...base,
    ediciones,
    horasDelMapa: planificado.horasDelMapa,
    frecuenciaDelGrupo: planificado.frecuenciaDelGrupo,
    repertorio: planificado.repertorio,
  });
  if (!conIA.ok) return conIA;
  const vista = await vistaDelPlan(supabase, conIA.data);
  if (!vista.ok) return vista;
  // Retroalimentación (fase 1): lo que la IA corrigió de la semana, con la
  // entrada del MISMO constructor de prompt (el banco vuelve a preguntar con
  // ella). Sin nombres: son las sesiones del grupo. Nunca lanza.
  const decisionId = await registrarPropuesta(supabase, {
    punto: "revision_semana",
    tarea: "week_progression_review",
    modelo: deps.llamar ? null : idDelModeloDe("week_progression_review"),
    grupo_id: planificado.grupoId,
    entrada: { plan_id: p.planId, semana: destino.microcycleId, prompt: entradaDelPrompt, copias, fijas },
    propuesto: semanaDeLaRevision(c.ediciones, c.aceptadas),
  });
  return {
    ok: true,
    data: {
      decisionId,
      estado: "corregida",
      mensaje: mensajeDeLaRevision(c),
      semana: destino.microcycleId,
      ediciones,
      aceptadas: c.aceptadas,
      descartadas: c.descartadas,
      descartesPorMotivo: descartesPorMotivo(c.descartadas),
      vista: vista.data,
      coste: respuesta.coste,
    },
  };
}

export interface DuplicadoHecho {
  plan: PlanDeDuplicado;
  /** Ids de los huecos creados (para «Deshacer»). */
  creados: string[];
  /** Los huecos que se quitaron al sustituir, con su `updated_at` de antes (para «Deshacer»). */
  quitados: HuecoSustituido[];
}

/**
 * Duplica: escribe EXACTAMENTE el plan de la vista previa (si llega su
 * `huella` y el plan ya no la da, no escribe nada). Las copias en un insert y
 * lo sustituido en un update; si el update falla, las copias se borran.
 */
export async function duplicarHuecos(supabase: SupabaseLike, p: PeticionDeDuplicado): Promise<Resultado<DuplicadoHecho>> {
  const r = await leerYPlanificar(supabase, p);
  if (!r.ok) return r;
  const { plan, actualizadoDe, progresion, elecciones, delOrigen } = r.data;
  // Lo que eligió tiene que seguir siendo un peldaño de la escalera de su hueco.
  if (progresion && !eleccionesSiguenEnSuEscalera(elecciones, delOrigen, progresion.escaleraDelHueco)) {
    return { ok: false, error: MENSAJE_HA_CAMBIADO };
  }
  if (p.huella != null && p.huella !== plan.huella) return { ok: false, error: MENSAJE_HA_CAMBIADO };
  const filas = plan.destinos.flatMap((d) => d.nuevos.map((h) => filaDeHuecoNuevo(p.planId, h)));
  const aQuitar = plan.destinos.flatMap((d) => d.aQuitar);
  if (filas.length === 0) return { ok: true, data: { plan, creados: [], quitados: [] } };

  const { data, error } = await supabase.from("group_plan_slots").insert(filas).select("id");
  if (error || !data) return fallo(error, "crear las copias");
  const creados = (data as Array<{ id: string }>).map((x) => x.id);
  if (aQuitar.length === 0) return { ok: true, data: { plan, creados, quitados: [] } };

  const ahora = new Date().toISOString();
  const q = await supabase
    .from("group_plan_slots")
    .update({ borrado_en: ahora, updated_at: ahora })
    .eq("periodization_id", p.planId)
    .in("id", aQuitar)
    .is("borrado_en", null)
    .select("id");
  if (q.error) {
    const b = await supabase.from("group_plan_slots").delete().in("id", creados);
    if (b.error) console.error("[duplicar huecos] borrar las copias tras el fallo", b.error);
    return fallo(q.error, "quitar lo sustituido");
  }
  // Solo los que quitó ESTE update (otro pudo quitar alguno entre medias).
  const quitados = ((q.data ?? []) as Array<{ id: string }>).map((x) => ({ id: x.id, actualizado: actualizadoDe.get(x.id) ?? null }));
  return { ok: true, data: { plan, creados, quitados } };
}

/**
 * «Deshacer» del duplicado: borra las copias que nunca llegaron a nadie (las
 * que ya se aplicaron se quitan en blando: el siguiente «Aplicar» se las
 * quita a los atletas) y devuelve lo sustituido tal como estaba.
 */
export async function deshacerDuplicadoDeHuecos(
  supabase: SupabaseLike,
  d: { planId: string; creados: readonly string[]; quitados: readonly HuecoSustituido[] },
): Promise<Resultado<{ quitadas: number; devueltos: number }>> {
  const todos = [...d.creados, ...d.quitados.map((q) => q.id)];
  if (todos.length === 0) return { ok: true, data: { quitadas: 0, devueltos: 0 } };
  // Solo huecos de ESTE plan: los ids vienen del cliente.
  const { data, error } = await supabase.from("group_plan_slots").select("id").eq("periodization_id", d.planId).in("id", todos);
  if (error) return fallo(error, "leer los huecos a deshacer");
  const delPlan = new Set(((data ?? []) as Array<{ id: string }>).map((x) => x.id));
  const copias = d.creados.filter((id) => delPlan.has(id));

  // ¿Alguna copia llegó ya a un atleta (fila suya, o un cambio individual)?
  const aplicadas = new Set<string>();
  if (copias.length > 0) {
    const [aRes, oRes] = await Promise.all([
      supabase.from("workout_assignments").select("group_slot_id").in("group_slot_id", copias),
      supabase.from("group_slot_overrides").select("slot_id").in("slot_id", copias),
    ]);
    if (aRes.error) return fallo(aRes.error, "comprobar si las copias se aplicaron");
    if (oRes.error) return fallo(oRes.error, "comprobar si las copias se aplicaron");
    for (const x of (aRes.data ?? []) as Array<{ group_slot_id: string | null }>) if (x.group_slot_id) aplicadas.add(x.group_slot_id);
    for (const x of (oRes.data ?? []) as Array<{ slot_id: string }>) aplicadas.add(x.slot_id);
  }
  const nuncaAplicadas = copias.filter((id) => !aplicadas.has(id));
  const ahora = new Date().toISOString();
  if (nuncaAplicadas.length > 0) {
    const b = await supabase.from("group_plan_slots").delete().eq("periodization_id", d.planId).in("id", nuncaAplicadas);
    if (b.error) return fallo(b.error, "borrar las copias");
  }
  if (aplicadas.size > 0) {
    const b = await supabase
      .from("group_plan_slots")
      .update({ borrado_en: ahora, updated_at: ahora })
      .eq("periodization_id", d.planId)
      .in("id", [...aplicadas])
      .is("borrado_en", null);
    if (b.error) return fallo(b.error, "quitar las copias ya aplicadas");
  }

  // Lo sustituido vuelve como estaba: sin tocar su revisión (no se movió al
  // quitarlo) y con su `updated_at` de antes, salvo que ya se hubiera aplicado
  // algo entre medias (entonces «Aplicar» tiene trabajo: queda pendiente).
  let devueltos = 0;
  for (const q of d.quitados) {
    if (!delPlan.has(q.id)) continue;
    const u = await supabase
      .from("group_plan_slots")
      .update({ borrado_en: null, updated_at: aplicadas.size > 0 || !q.actualizado ? ahora : q.actualizado })
      .eq("id", q.id)
      .eq("periodization_id", d.planId)
      .not("borrado_en", "is", null);
    if (u.error) return fallo(u.error, "devolver lo sustituido");
    devueltos += 1;
  }
  return { ok: true, data: { quitadas: copias.length, devueltos } };
}
