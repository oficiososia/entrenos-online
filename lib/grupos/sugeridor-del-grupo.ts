/**
 * sugeridor-del-grupo.ts — el «＋» de un día del PLAN DEL GRUPO: qué poner
 * aquí, con el MISMO sugeridor que el plan de un atleta
 * (`lib/periodization/sugeridor-de-huecos.ts`, por reglas, sin LLM). No hay
 * un sugeridor nuevo: solo cambia de dónde sale el contexto.
 *
 *   · la semana y su sitio en el bloque: `cargarEstructuraDelPlan` sobre el
 *     plan del grupo (mismo cálculo que «Duplicar» y que el plan de un atleta);
 *   · lo de la semana pasada y lo de esta: los HUECOS del grupo (en vez de las
 *     filas de un atleta);
 *   · el nivel: el NIVEL DE REFERENCIA del grupo por disciplina, la mediana de
 *     los niveles de sus atletas (sin atletas con nivel, el 6 del motor). El
 *     hueco guarda la escalera y el peldaño; cada atleta lo recibirá a su
 *     nivel al aplicar, así que el nivel de referencia solo elige qué entreno
 *     ve el entrenador al ponerlo;
 *   · la casilla del MAPA del bloque (regla 0, el mapa manda): la del plan
 *     del grupo, con el mismo cargador que el atleta (`cargarCasillasDelBloque`);
 *   · la SEMANA TIPO del grupo (regla S: día de calidad y día de la larga),
 *     de las preferencias de su plan, que se editan en su pestaña Grupo
 *     (`cargarSemanaTipoDelDia`, el mismo cargador que el atleta) — la del
 *     MESOCICLO de la semana si tiene la suya (lib/grupos/por-mesociclo.ts);
 *   · sin Foto (el plan del grupo no tiene rejilla) y sin historial de
 *     decisiones (el registro es por atleta).
 * Devuelve además el menú del selector del diálogo (deporte → zona → tipo,
 * del mismo índice) y sus atletas con su nivel, para la tabla del peldaño.
 *
 * Lo llama `app/(app)/athletes/grupos/plan-del-grupo-actions.ts`.
 */

import { cargarEstructuraDelPlan, cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { pasosRelativosDesdeLaBase } from "@/lib/periodization/duplicate-week";
import {
  sugerirParaElHueco,
  type ContextoDelHueco,
  type SesionPuesta,
} from "@/lib/periodization/sugeridor-de-huecos";
import {
  adornarSugerencias,
  cargarCasillasDelBloque,
  cargarReglasDelDia,
  pedidosDeLaMiniSemanaDelDia,
  type PedidoDelDia,
  type SugerenciasParaPantalla,
} from "@/lib/periodization/sugeridor-de-huecos-datos";
import { shiftIso } from "@/lib/periodization/utils";
import type { MenuDeLaBiblioteca } from "@/lib/periodization/selector-del-hueco";
import { cargarMenuDeLaBiblioteca } from "@/lib/periodization/selector-del-hueco-datos";
import { nombreDelDia } from "./dia-del-hueco";
import type { HuecoDelGrupo } from "./hueco";
import type { SupabaseLike } from "./pertenencia";
import {
  aHueco,
  cargarTraducciones,
  leerHuecosDelGrupo,
  nivelesDeAtletas,
  titulosDeEntrenos,
} from "./plan-del-grupo-queries";

/** Mediana redondeada; vacía → `porDefecto`. PURA. */
export function nivelDeReferencia(niveles: readonly number[], porDefecto = 6): number {
  const v = niveles.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (v.length === 0) return porDefecto;
  const m = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[m]! : Math.round((v[m - 1]! + v[m]!) / 2);
}

/** Un hueco como «sesión puesta» para el sugeridor. PURA. */
export function huecoComoSesion(h: HuecoDelGrupo, titulo: string | null): SesionPuesta {
  const esFuerza = h.disciplina === "gimnasio" && h.workoutId == null;
  return {
    id: h.id,
    fecha: shiftIso(h.weekStart, h.dia - 1),
    disciplina: h.disciplina,
    workoutId: h.workoutId,
    zona: h.zona,
    esFuerza,
    titulo: titulo ?? h.titulo ?? "Entreno",
  };
}

export interface SugerenciasDelGrupo {
  porDisciplina: SugerenciasParaPantalla[];
  semana: {
    fase: string;
    weekInBlock: number;
    loadWeeksInBlock: number;
    /** Semanas del bloque; `null` si no se sabe. */
    weeksInBlock: number | null;
    deload: boolean;
    diaNombre: string;
  };
  /** Nivel de referencia por disciplina con el que se sugiere. */
  niveles: Record<string, number>;
  /** Huecos de la semana pasada (para «copiar» sugerencias de la regla (a)). */
  copiables: Record<string, { workoutId: number | null; titulo: string | null; disciplina: string }>;
  /** Deporte → zonas → tipos de su biblioteca (el selector); `null` = no se pudo leer. */
  menu: MenuDeLaBiblioteca | null;
  /** Lo que la mini semana del bloque dice de este día: con qué arranca «Pide un entreno». */
  pedidosDelDia: PedidoDelDia[];
  /** Sus atletas, por nombre de pila, con su nivel por disciplina: las filas del detalle del peldaño. */
  miembros: Array<{ nombre: string; niveles: Partial<Record<string, number>> }>;
}

export async function sugerenciasParaHuecoDelGrupo(
  supabase: SupabaseLike,
  args: { planId: string; grupoId: string; microcycleId: string; dia: number },
): Promise<{ ok: true; data: SugerenciasDelGrupo } | { ok: false; error: string }> {
  const estructura = await cargarEstructuraDelPlan(supabase, args.planId);
  if (!estructura) return { ok: false, error: "No he podido situar la semana en su bloque." };
  const ordenadas = estructura.semanas;
  const i = ordenadas.findIndex((s) => s.id === args.microcycleId);
  if (i < 0) return { ok: false, error: "Esa semana no es de este plan." };
  const esta = ordenadas[i]!;
  const anterior = i > 0 ? ordenadas[i - 1]! : null;
  const destino = estructura.destino(esta.id, anterior?.week_start ?? esta.week_start);
  if (!destino) return { ok: false, error: "No he podido situar la semana en su bloque." };

  const microIds = anterior ? [esta.id, anterior.id] : [esta.id];
  const [index, t, hRes, mRes, faseRes, mapaDelBloque, reglasDelDia] = await Promise.all([
    cargarIndiceDelCatalogo(supabase),
    cargarTraducciones(supabase),
    leerHuecosDelGrupo(supabase, (q) => q.in("microcycle_id", microIds).is("borrado_en", null)),
    supabase.from("athlete_group_members").select("athlete_id, athletes ( first_name )").eq("group_id", args.grupoId),
    supabase
      .from("microcycles")
      .select("mesocycles ( training_phases ( code, name ) )")
      .eq("id", esta.id)
      .maybeSingle(),
    cargarCasillasDelBloque(supabase, esta.mesocycle_id),
    // La mini semana del bloque de esta semana (regla M) o, si no la tiene, la
    // semana tipo del grupo (su pestaña Grupo): qué es este día (regla S).
    cargarReglasDelDia(supabase, args.planId, args.dia, esta.mesocycle_id),
  ]);
  if (index.length === 0) return { ok: false, error: "No he podido leer tu biblioteca." };
  if (hRes.error) return { ok: false, error: "No he podido leer los huecos del grupo." };

  const weekStartPorSemana = new Map(ordenadas.map((s) => [s.id, s.week_start] as const));
  const huecos = ((hRes.data ?? []) as Parameters<typeof aHueco>[0][])
    .map((r) => aHueco(r, weekStartPorSemana))
    .filter((h): h is HuecoDelGrupo => h != null);
  const titulos = await titulosDeEntrenos(supabase, huecos.flatMap((h) => (h.workoutId != null ? [h.workoutId] : [])));

  const filasMiembros = (mRes.data ?? []) as Array<{ athlete_id: string; athletes?: unknown }>;
  const ids = filasMiembros.map((m) => m.athlete_id);
  const nivelesPorAtleta = await nivelesDeAtletas(supabase, ids, t);
  const miembros = filasMiembros.map((m) => {
    const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name?: string | null } | null | undefined;
    return { nombre: a?.first_name?.trim() || "Atleta", niveles: nivelesPorAtleta.get(m.athlete_id) ?? {} };
  });
  const porDisciplina = new Map<string, number[]>();
  for (const m of miembros) {
    for (const [dc, n] of Object.entries(m.niveles)) {
      if (typeof n === "number") porDisciplina.set(dc, [...(porDisciplina.get(dc) ?? []), n]);
    }
  }
  const niveles: Record<string, number> = {};
  for (const d of ["natacion", "ciclismo", "carrera"]) niveles[d] = nivelDeReferencia(porDisciplina.get(d) ?? []);

  const sesion = (h: HuecoDelGrupo) => huecoComoSesion(h, h.workoutId != null ? (titulos.get(h.workoutId) ?? null) : null);
  const estaSemana = huecos.filter((h) => h.microcycleId === esta.id).map(sesion);
  const anteriorSemana = anterior ? huecos.filter((h) => h.microcycleId === anterior.id).map(sesion) : [];
  const fecha = shiftIso(esta.week_start, args.dia - 1);
  const mismoDiaAnterior = shiftIso(fecha, -7);

  const discIdPorCodigo = new Map(t.discIdPorCodigo);
  const zonaIdPorCodigo = new Map<string, number>();
  for (const r of index) {
    const dc = t.discCodigoPorId.get(r.disciplineId);
    if (dc && r.zoneCode) zonaIdPorCodigo.set(`${dc}|${r.zoneCode}`, r.zoneId);
  }
  const fase = (() => {
    const m = (faseRes.data as { mesocycles?: unknown } | null)?.mesocycles;
    const me = (Array.isArray(m) ? m[0] : m) as { training_phases?: unknown } | null;
    const tp = (Array.isArray(me?.training_phases) ? me?.training_phases[0] : me?.training_phases) as
      | { code?: string; name?: string }
      | null
      | undefined;
    return { code: tp?.code ?? "base", name: tp?.name ?? "Base" };
  })();

  const ctx: ContextoDelHueco = {
    fecha,
    diaNombre: nombreDelDia(args.dia),
    semana: {
      deload: destino.deload,
      phase: destino.phase,
      loadWeeksInBlock: destino.loadWeeksInBlock,
      weekInBlock: destino.weekInBlock,
      weeksInBlock: destino.weeksInBlock,
      pasosDesdeLaAnterior: anterior ? pasosRelativosDesdeLaBase(ordenadas, anterior.week_start, esta.week_start) : 0,
      mismoBloqueQueLaAnterior: anterior != null && anterior.mesocycle_id === esta.mesocycle_id,
      faseCodigo: fase.code,
      faseNombre: fase.name,
    },
    anteriorMismoDia: anteriorSemana.filter((s) => s.fecha === mismoDiaAnterior),
    anteriorSemana,
    estaSemana,
    rejilla: null,
    niveles,
    index,
    catalogo: {
      disciplinaIdPorCodigo: discIdPorCodigo,
      zonaIdPorCodigo,
      nivelIdPorN: t.levelIdByN,
      nivelNPorId: t.nByLevelId,
    },
    historial: new Map(),
    mapaDelBloque,
    semanaTipo: reglasDelDia.semanaTipo,
    miniSemanaDelDia: reglasDelDia.miniSemanaDelDia,
  };

  const crudas = sugerirParaElHueco(ctx);
  const [adornadas, menu] = await Promise.all([
    adornarSugerencias(supabase, ctx, crudas),
    // Del MISMO índice que acaba de usar el sugeridor: no se relee el catálogo.
    cargarMenuDeLaBiblioteca(supabase, index, t.discCodigoPorId),
  ]);
  const copiables: SugerenciasDelGrupo["copiables"] = {};
  for (const h of huecos.filter((x) => x.microcycleId === anterior?.id)) {
    copiables[h.id] = { workoutId: h.workoutId, titulo: h.titulo, disciplina: h.disciplina };
  }
  return {
    ok: true,
    data: {
      porDisciplina: adornadas,
      semana: {
        fase: fase.name,
        weekInBlock: destino.weekInBlock,
        loadWeeksInBlock: destino.loadWeeksInBlock,
        weeksInBlock: destino.weeksInBlock ?? null,
        deload: destino.deload,
        diaNombre: nombreDelDia(args.dia),
      },
      niveles,
      copiables,
      menu,
      pedidosDelDia: pedidosDeLaMiniSemanaDelDia(ctx.miniSemanaDelDia),
      miembros,
    },
  };
}
