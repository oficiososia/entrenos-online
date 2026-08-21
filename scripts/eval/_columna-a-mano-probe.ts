/**
 * «HAZME UNA COLUMNA MÁS» — la dosis la escribe él, comprobado de punta a punta.
 *
 * *«Y si yo luego entreno y le digo "oye, pues hazme una columna más", que la
 * haga.»* (él, 2026-08-21)
 *
 * `dosisExtra` existía en el motor desde el principio y admite cuatro dosis,
 * pero **la pantalla nunca lo rellenaba**: él solo podía pulsar una flecha
 * arriba o abajo y el volumen lo elegía `dosisVecina`. Este guion comprueba el
 * camino nuevo (`modo: "columna_a_mano"`) sin tocar el catálogo:
 *
 *   1. qué dosis propondría el motor por su cuenta (lo de antes);
 *   2. qué pasa cuando él escribe una dosis que SÍ vale;
 *   3. qué pasa con las que NO valen — que es la mitad que importa, porque
 *      «no se puede» sin el motivo es un dato parcial servido como si fuera el
 *      dato.
 *
 * SOLO LECTURA: llama a `planDeCrecimiento`, que por contrato no llama al
 * modelo ni escribe una fila. Ni siquiera gasta un token.
 *
 * ── Uso ─────────────────────────────────────────────────────────────────────
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.matriz3d.json \
 *     scripts/eval/_columna-a-mano-probe.ts [workoutId]
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { planDeCrecimiento } from "@/app/(app)/library/cell-matrix-write-actions";
import { proponerMatrizCelda } from "@/app/(app)/library/cell-matrix-actions";
import { dosisAMano, dosisDeColumnaNueva } from "@/lib/library/crecer-rejilla";
import { notacionDeVolumen } from "@/lib/workouts/cell-matrix";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Una celda de natación con sitio libre en la espina, si no se pasa una. */
async function celdaConSitio(): Promise<number> {
  const { data, error } = await db
    .from("workouts")
    .select("id, block_id, variation_index, workout_blocks!inner(disciplines!inner(code))")
    .not("variation_index", "is", null)
    .eq("workout_blocks.disciplines.code", "natacion")
    .order("block_id", { ascending: true })
    .range(0, 999);
  if (error) throw error;
  const porBloque = new Map<number, number[]>();
  for (const w of (data ?? []) as unknown as Array<{ id: number; block_id: number }>) {
    const g = porBloque.get(w.block_id) ?? [];
    g.push(w.id);
    porBloque.set(w.block_id, g);
  }
  for (const [, ids] of porBloque) {
    if (ids.length >= 3 && ids.length <= 8) return ids[0]!;
  }
  throw new Error("no hay ninguna celda de natación con sitio libre en la espina");
}

async function main() {
  const arg = Number(process.argv[2]);
  const workoutId = Number.isFinite(arg) && arg > 0 ? arg : await celdaConSitio();

  const vista = await proponerMatrizCelda({ workout_id: workoutId });
  if (!vista.ok) throw new Error(vista.error);
  if (!vista.data.matriz.medible) throw new Error(vista.data.matriz.motivo);
  const m = vista.data.matriz;
  const u = m.semilla.unidad;
  const c = vista.data.coordenada;

  console.log(
    `celda: ${c.disciplina} · ${c.zona} · ${c.objetivo} · N${c.nivel} · bloque ${c.blockId} ` +
      `(peldaño ${workoutId}, ${vista.data.peldanos} peldaños)`,
  );
  console.log(`columnas de hoy: ${m.esqueleto.volumes.map((v) => notacionDeVolumen(v, u)).join(" · ")}`);
  console.log(`grano de la celda: ${notacionDeVolumen(m.parametros.quantum.valor, u)}`);
  console.log(
    `techo del nivel: ${m.parametros.techoVolumen.valor === null ? "sin techo" : notacionDeVolumen(m.parametros.techoVolumen.valor, u)}`,
  );

  console.log("\n── 1. LO DE ANTES: la dosis la elige el motor ───────────────────────────");
  for (const sentido of ["arriba", "abajo"] as const) {
    const d = dosisDeColumnaNueva(m, sentido);
    console.log(
      `  hacia ${sentido}: ${d.cabe ? notacionDeVolumen(d.volume, u) : `no cabe — ${d.motivo}`}`,
    );
  }

  console.log("\n── 2. LO NUEVO: la dosis la escribe él ──────────────────────────────────");
  const grano = m.parametros.quantum.valor;
  const mayor = Math.max(...m.esqueleto.volumes);
  const buena = mayor + grano * 4;
  const candidatas = [
    buena, // debería entrar
    mayor, // ya es una columna
    mayor + Math.max(1, Math.round(grano / 2)), // no es múltiplo del grano
    -5, // no es una dosis
  ];
  const { aceptadas, rechazadas } = dosisAMano(m, candidatas);
  console.log(`  aceptadas: ${aceptadas.map((v) => notacionDeVolumen(v, u)).join(" · ") || "ninguna"}`);
  for (const r of rechazadas) {
    console.log(`  rechazada ${notacionDeVolumen(r.volumen, u)}: ${r.motivo}`);
  }

  console.log("\n── 3. EL PLAN de esa dosis, sin gastar un token ─────────────────────────");
  const plan = await planDeCrecimiento({ workout_id: workoutId, modo: "columna_a_mano", volumenes: [buena] });
  if (!plan.ok) {
    console.log(`  ✗ ${plan.error}`);
  } else {
    console.log(`  título: ${plan.data.titulo}`);
    console.log(`  casillas que se pedirían: ${plan.data.casillas.length}`);
    for (const x of plan.data.casillas) {
      console.log(`    fila ${String(x.fila).padStart(2)}: ${x.notacion}  (${notacionDeVolumen(x.volumen, u)})`);
    }
    for (const f of plan.data.fuera) console.log(`    fuera: ${f.motivo}`);
    for (const a of plan.data.avisosDeLaDosis) console.log(`    aviso: ${a}`);
    console.log(`  sitios libres en la espina: ${plan.data.plazasLibres} de ${plan.data.peldanosActuales + plan.data.plazasLibres}`);
  }

  console.log("\n── 4. UNA DOSIS QUE NO VALE: el motivo, no un «0 casillas» ──────────────");
  const malo = await planDeCrecimiento({ workout_id: workoutId, modo: "columna_a_mano", volumenes: [mayor] });
  console.log(`  ${malo.ok ? `(ha entrado: ${malo.data.titulo})` : `✗ ${malo.error}`}`);

  console.log("\nNo se ha escrito nada en el catálogo ni se ha llamado a ningún modelo.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
