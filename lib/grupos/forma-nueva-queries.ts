/**
 * forma-nueva-queries.ts — SU REPERTORIO de formas de series para el plan del
 * grupo: lo que él planificó en TrainingPeaks a los atletas del grupo
 * (`corpus_sesiones`, deduplicado por texto), medido (`medirForma`,
 * forma-nueva.ts): solo las series, con su zona principal y su volumen en
 * zona. Es la fuente de «otra forma» en «Duplicar y progresar» y de las
 * «Alternativas» de carrera y bici del modal del hueco.
 *
 * La biblioteca no entra aquí para los huecos de TEXTO (lo de TP es la sesión
 * entera; un peldaño es solo la principal y dejaría la sesión sin su
 * calentamiento): los huecos de la biblioteca ya eligen entre sus peldaños.
 *
 * Lectura cara (cientos de sesiones que leer y medir): la vista previa la hace
 * una vez y el diálogo devuelve lo leído (`PeticionDeDuplicado.repertorio`).
 *
 * Lo llaman `duplicar-huecos-escritura.ts` y `alternativas-del-hueco-queries.ts`.
 */

import "server-only";

import { shiftIso } from "@/lib/periodization/utils";

import { medirForma, type FormaDelRepertorio } from "./forma-nueva";
import type { SupabaseLike } from "./pertenencia";

/** ⚠️ PARÁMETRO — cuántas semanas de lo que planificó en TP forman su repertorio (dos temporadas). */
export const SEMANAS_DE_REPERTORIO = 104;

const DISCIPLINA_TP: Readonly<Record<string, string>> = { Run: "carrera", Bike: "ciclismo", Swim: "natacion" };

function normalizar(t: string): string {
  return t.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Las series de su repertorio en `disciplinas`, deduplicadas por texto. Vacío
 * si no hay corpus (los atletas de prueba) o la lectura falla.
 */
export async function repertorioDelGrupo(
  supabase: SupabaseLike,
  grupoId: string,
  disciplinas: ReadonlySet<string>,
  hasta: string,
): Promise<FormaDelRepertorio[]> {
  try {
    if (disciplinas.size === 0) return [];
    const { data: miembros } = await supabase.from("athlete_group_members").select("athlete_id").eq("group_id", grupoId);
    const ids = ((miembros ?? []) as Array<{ athlete_id: string }>).map((m) => m.athlete_id);
    if (ids.length === 0) return [];
    const { data: perfiles } = await supabase.from("corpus_identidad").select("perfil_id").in("athlete_id", ids);
    const perfilIds = ((perfiles ?? []) as Array<{ perfil_id: string | null }>).flatMap((p) => (p.perfil_id ? [p.perfil_id] : []));
    if (perfilIds.length === 0) return [];
    const tipos = Object.entries(DISCIPLINA_TP)
      .filter(([, d]) => disciplinas.has(d))
      .map(([t]) => t);
    const desde = shiftIso(hasta, -7 * SEMANAS_DE_REPERTORIO);
    type Fila = { descripcion: string | null; tipo: string | null; duracion_planificada_h: number | string | null; distancia_planificada_m: number | string | null };
    const filas: Fila[] = [];
    // De 1.000 en 1.000: PostgREST corta ahí y `.limit()` no lo levanta.
    for (let d = 0; d < 30_000; d += 1000) {
      const { data, error } = await supabase
        .from("corpus_sesiones")
        .select("descripcion, tipo, duracion_planificada_h, distancia_planificada_m")
        .in("perfil_id", perfilIds)
        .in("tipo", tipos)
        .gte("workout_day", desde)
        .lt("workout_day", hasta)
        .order("workout_day", { ascending: false })
        .order("huella", { ascending: true })
        .range(d, d + 999);
      if (error) return [];
      const tanda = (data ?? []) as Fila[];
      filas.push(...tanda);
      if (tanda.length < 1000) break;
    }
    const vistos = new Set<string>();
    const out: FormaDelRepertorio[] = [];
    for (const f of filas) {
      const texto = (f.descripcion ?? "").trim();
      const disciplina = DISCIPLINA_TP[f.tipo ?? ""];
      if (!texto || !disciplina) continue;
      const k = `${disciplina}|${normalizar(texto)}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      const h = f.duracion_planificada_h != null ? Number(f.duracion_planificada_h) : null;
      const m = f.distancia_planificada_m != null ? Number(f.distancia_planificada_m) : null;
      const forma = medirForma({
        clave: `c:${out.length}`,
        origen: "corpus",
        disciplina,
        texto,
        duracionS: h && h > 0 ? Math.round(h * 3600) : null,
        distanciaM: m && m > 0 ? Math.round(m) : null,
        workoutId: null,
      });
      if (forma) out.push(forma);
    }
    return out;
  } catch (e) {
    console.error("[forma nueva] su repertorio", e);
    return [];
  }
}
