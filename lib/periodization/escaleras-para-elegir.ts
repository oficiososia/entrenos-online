/**
 * escaleras-para-elegir.ts — LA lectura de lo que ofrece el selector de peldaño
 * de «Duplicar semana»: los peldaños de cada nivel en SU orden, con su texto y
 * la marca «máquina», y dónde escribir otro de ese nivel (el panel de la
 * biblioteca). Una sola, para cualquier dueño: no sabe si las filas de la
 * tabla son sesiones de un atleta o huecos de un grupo; recibe las escaleras
 * ya decididas por quien proyecta y devuelve `EscalerasParaElegir`
 * (proyectar-semana.ts), lo que pinta `TablaDePeldanos`
 * (components/periodization/tabla-de-peldanos.tsx).
 *
 * Lo llaman el resumen del duplicado del atleta (`previsualizarDuplicado`,
 * duplicar-semanas.ts) y el del grupo (`previsualizarDuplicadoDeHuecos`,
 * lib/grupos/duplicar-huecos-escritura.ts). Lecturas acotadas a los ids que
 * salen; si una falla, falla y lo dice: un selector sin textos sería «la
 * consulta falló» pintado como «no hay nada».
 */

import { esDeMaquina } from "@/lib/library/version-lineage";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import { claveDelNivel } from "./progresion-por-orden";
import type { CoordenadaDelNivel, EscalerasParaElegir } from "./proyectar-semana";
import type { CatalogBlockRow } from "./resolve-catalog-workout";

interface SupabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

const DISCIPLINAS_DE_LA_REJILLA = new Set<CoordenadaDelNivel["disciplina"]>(["natacion", "ciclismo", "carrera"]);
const OBJETIVOS_DE_LA_REJILLA = new Set(SCAFFOLD_OBJECTIVES.map((o) => o.code));

/**
 * La clave de una escalera en `EscalerasParaElegir`: la de su nivel
 * (`claveDelNivel` de su primer peldaño). `null` = vacía o sin nivel.
 */
export function claveDeLaEscalera(escalera: readonly CatalogBlockRow[]): string | null {
  const muestra = escalera[0];
  return muestra ? claveDelNivel(muestra) : null;
}

/**
 * Lee el texto y la procedencia de cada peldaño de `escaleras` (ya en SU
 * orden) y de `otrosIds` (entrenos sin selector cuyo texto también se enseña),
 * y dónde se escribiría otro de cada nivel.
 */
export async function cargarEscalerasParaElegir(
  supabase: SupabaseLike,
  escaleras: Iterable<readonly CatalogBlockRow[]>,
  otrosIds: Iterable<number> = [],
): Promise<
  { ok: true; data: { escaleras: EscalerasParaElegir; textos: Map<number, string> } } | { ok: false; error: string }
> {
  const porClave = new Map<string, readonly CatalogBlockRow[]>();
  const ids = new Set<number>(otrosIds);
  for (const escalera of escaleras) {
    const clave = claveDeLaEscalera(escalera);
    if (clave == null || porClave.has(clave)) continue;
    porClave.set(clave, escalera);
    for (const r of escalera) ids.add(r.workoutId);
  }
  if (ids.size === 0) return { ok: true, data: { escaleras: {}, textos: new Map() } };

  const [workouts, disciplinas, objetivos, niveles, bloques] = await Promise.all([
    supabase.from("workouts").select("id, description, source").in("id", [...ids]),
    supabase.from("disciplines").select("id, code"),
    supabase.from("objectives").select("id, code"),
    supabase.from("athlete_levels").select("id, n"),
    // La medida de cada peldaño (la de su nivel, `workouts.block_id`, como en la semana): solo adorna
    // la tarjeta; si no se lee, va sin ella.
    supabase
      .from("workout_blocks")
      .select("id, target_duration_seconds, target_volume_meters")
      .in("id", [...new Set([...porClave.values()].flat().flatMap((r) => (r.blockId != null ? [r.blockId] : [])))]),
  ]);
  const fallo = [workouts, disciplinas, objetivos, niveles].find((r) => r.error);
  if (fallo) {
    console.error("[escaleras para elegir] leer los peldaños", fallo.error);
    return { ok: false, error: "No he podido leer tus peldaños de esos niveles." };
  }

  const textos = new Map<number, string>();
  const maquina = new Map<number, boolean>();
  for (const w of (workouts.data ?? []) as Array<{ id: number; description: string | null; source: string | null }>) {
    textos.set(w.id, (w.description ?? "").trim());
    // «Máquina»: la misma marca que la progresión automática no recorre.
    maquina.set(w.id, esDeMaquina(w.source));
  }
  const medidaDelNivel = new Map<number, { duracionS: number | null; distanciaM: number | null }>();
  for (const b of (bloques.error ? [] : (bloques.data ?? [])) as Array<{
    id: number;
    target_duration_seconds: number | null;
    target_volume_meters: number | null;
  }>) {
    medidaDelNivel.set(b.id, { duracionS: b.target_duration_seconds ?? null, distanciaM: b.target_volume_meters ?? null });
  }
  const codigoDisciplina = new Map(
    ((disciplinas.data ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code]),
  );
  const codigoObjetivo = new Map(
    ((objetivos.data ?? []) as Array<{ id: number; code: string }>).map((o) => [o.id, o.code]),
  );
  const numeroNivel = new Map(((niveles.data ?? []) as Array<{ id: number; n: number }>).map((l) => [l.id, l.n]));

  const out: EscalerasParaElegir = {};
  for (const [clave, escalera] of porClave) {
    const muestra = escalera[0]!;
    const disciplina = codigoDisciplina.get(muestra.disciplineId) as CoordenadaDelNivel["disciplina"] | undefined;
    const objetivo = codigoObjetivo.get(muestra.objectiveId);
    const nivel = numeroNivel.get(muestra.levelId);
    const coordenada: CoordenadaDelNivel | null =
      disciplina &&
      DISCIPLINAS_DE_LA_REJILLA.has(disciplina) &&
      objetivo &&
      OBJETIVOS_DE_LA_REJILLA.has(objetivo) &&
      muestra.zoneCode &&
      typeof nivel === "number" &&
      nivel >= 1 &&
      nivel <= 10
        ? { disciplina, zona: muestra.zoneCode, objetivo, nivel, blockId: muestra.blockId ?? null }
        : null;
    out[clave] = {
      peldanos: escalera.map((r) => ({
        workoutId: r.workoutId,
        indice: r.variationIndex ?? 0,
        texto: textos.get(r.workoutId) ?? "",
        maquina: maquina.get(r.workoutId) ?? true,
        ...(r.blockId != null ? medidaDelNivel.get(r.blockId) : undefined),
      })),
      coordenada,
    };
  }
  return { ok: true, data: { escaleras: out, textos } };
}
