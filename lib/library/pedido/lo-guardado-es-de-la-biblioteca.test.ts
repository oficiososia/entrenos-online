// @vitest-environment node
/**
 * LO QUE «PIDE UN ENTRENO» GUARDA ES UN PELDAÑO COMO CUALQUIER OTRO (el
 * entrenador, 16-oct): contra Postgres en memoria con las migraciones reales.
 *
 *  · UN MODELO: la fila que guarda una propuesta CORREGIDA (escalera y paso
 *    suelto) llena las MISMAS columnas que un peldaño que él escribe a mano
 *    (`escribirSemillaDelPlan`, la puerta del panel «Escribir un entreno»).
 *    Solo difieren, a propósito, `source` (aprobado / escrito) y
 *    `execution_notes` (el contexto, aparte).
 *  · EL MISMO LECTOR: lo guardado es la principal que lee `leerEntreno`, en la
 *    notación en que la biblioteca la escribe.
 *  · SE EXPORTA: esa fila, puesta en una asignación, sale por la copia a
 *    TrainingPeaks (`workoutToTrainingPeaks`) y por la publicación a
 *    intervals.icu (`assignmentToIcuEvent` → `.zwo`) con sus duraciones y sus
 *    zonas.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });

import type { PGlite } from "@electric-sql/pglite";

import { clienteDe } from "@/lib/periodization/mapa-temporada/bd-pglite";
import { COACH, catalogoEnMemoria } from "@/lib/library/bd-catalogo-pglite";
import { escribirSemillaDelPlan } from "@/lib/library/generar-diez-niveles";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { assignmentToIcuEvent } from "@/lib/publish/icu-payload";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import type { AssignmentRow } from "@/lib/periodization/queries";
import { workoutToTrainingPeaks } from "@/lib/workouts/trainingpeaks-format";
import { origenDelPaso } from "./editar-propuesta";
import { guardarPropuesta } from "./guardar";

type Cliente = Parameters<typeof guardarPropuesta>[0];
const cliente = (db: PGlite) => clienteDe(db) as unknown as Cliente;

const GENERICO = { discipline_code: "ciclismo" as const, zone_code: "Z4", objective_code: "desarrollo_generico" };

/** Lo que propuso la IA (con sus comillas curvas) y lo que él dejó en la pantalla. */
const DE_LA_IA = ["6x3’Z4 r=2’Z1", "8x3’Z4 r=2’Z1"];
const CORREGIDO = ["6x3’Z4 r=2’Z1", "3x5’ PZ4 r=2’ PZ2"];

type Fila = Record<string, unknown> & { id: number; description: string; source: string; structure: unknown; execution_notes: string | null };

async function fila(db: PGlite, id: number): Promise<Fila> {
  const r = await db.query<Fila>(`select * from public.workouts where id = $1`, [id]);
  return r.rows[0]!;
}

/** Las columnas que una fila deja llenas (sin las que son de identidad o de tiempo). */
function llenas(f: Fila): string[] {
  return Object.entries(f)
    .filter(([k, v]) => !["id", "created_at", "metrics_computed_at"].includes(k) && v != null)
    .map(([k]) => k)
    .sort();
}

/** Una asignación de esa fila, como la lee el plan (la misma forma que `icu-payload.test.ts`). */
function asignacion(f: Fila): AssignmentRow {
  return {
    id: "a-1",
    microcycle_id: "mc-1",
    scheduled_date: "2026-10-19",
    scheduled_time: null,
    workout_id: f.id,
    session_id: null,
    custom_description: null,
    status: "planned",
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    session: null,
    workout: {
      id: f.id,
      description: f.description,
      variation_index: f.variation_index,
      structure: f.structure,
      block: {
        id: f.block_id,
        target_duration_seconds: null,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: null,
        default_cooldown_session_id: null,
        disc_code: "ciclismo",
        zone_code: "Z4",
        obj_code: "desarrollo_generico",
        obj_name: "Desarrollo",
        level_n: 10,
      },
    },
  } as unknown as AssignmentRow;
}

describe("lo que guarda «Pide un entreno», corregido", () => {
  it("es un peldaño como uno escrito a mano, en su notación, y sale igual a TrainingPeaks y a intervals.icu", async () => {
    const db = await catalogoEnMemoria(true);
    await db.exec(`
      insert into public.zones values (24, 'Z4', 2) on conflict do nothing;
      insert into public.objectives values (90, 'desarrollo_generico') on conflict do nothing;
    `);

    // A mano: la puerta del panel «Escribir un entreno» (destino «nuevo»).
    const aMano = await escribirSemillaDelPlan(cliente(db), COACH, GENERICO, 10, "4x6’ PZ4 r=3’ PZ1", "coach_authored");
    expect(aMano.ok ? "ok" : aMano.error).toBe("ok");
    if (!aMano.ok) return;

    // «Pide un entreno»: la escalera corregida (descarga intacta, base corregida) y un paso suelto corregido.
    const origenes = CORREGIDO.map((t, i) => origenDelPaso(leerEntreno(DE_LA_IA[i]!, "ciclismo").estado === "uno" ? (leerEntreno(DE_LA_IA[i]!, "ciclismo") as { principal: string }).principal : DE_LA_IA[i]!, t));
    expect(origenes).toEqual(["coach_approved", "coach_authored"]);
    const escalera = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: CORREGIDO, origenes, contexto: "en llano", bajar: false });
    expect(escalera.ok).toBe(true);
    if (!escalera.ok) return;
    const suelto = await guardarPropuesta(cliente(db), COACH, { coord: GENERICO, nivel: 10, pasos: ["5x4’ PZ4 r=2’ PZ2"], origenes: ["coach_authored"], contexto: null, bajar: false });
    expect(suelto.ok).toBe(true);
    if (!suelto.ok) return;

    const mano = await fila(db, aMano.data.workout_id);
    const descarga = await fila(db, escalera.data.escritos[0]!.workout_id);
    const base = await fila(db, escalera.data.escritos[1]!.workout_id);
    const uno = await fila(db, suelto.data.escritos[0]!.workout_id);

    // ── EL MISMO LECTOR: se guarda lo que lee `leerEntreno`, en la notación de la biblioteca.
    expect(base.description).toBe("3x5' PZ4 r=2' PZ2");
    expect(descarga.description).toBe("6x3'Z4 r=2'Z1");
    expect(mano.description).toBe("4x6' PZ4 r=3' PZ1");

    // ── UN MODELO: las mismas columnas llenas que el escrito a mano…
    const deMano = llenas(mano);
    expect(llenas(uno)).toEqual(deMano);
    // …salvo el contexto, que va aparte (a propósito).
    expect(llenas(base)).toEqual([...deMano, "execution_notes"].sort());
    expect(llenas(descarga)).toEqual([...deMano, "execution_notes"].sort());
    for (const f of [base, descarga, uno]) {
      expect(f.block_id).toBe(mano.block_id);
      expect(f.structure_status).toBe(mano.structure_status);
      expect(f.measure_unit).toBe(mano.measure_unit);
      expect(f.peldano_locked).toBe(false);
      expect(f.parent_workout_id).toBeNull();
      expect(esDelEntrenador(f.source)).toBe(true);
    }
    // Lo distinto a propósito: de quién es.
    expect([mano.source, descarga.source, base.source, uno.source]).toEqual(["coach_authored", "coach_approved", "coach_authored", "coach_authored"]);
    expect(base.execution_notes).toBe("en llano");
    // Las métricas de la fila (lo que la rejilla y la búsqueda leen), calculadas igual.
    expect(Number(base.zone_amount)).toBe(15 * 60);
    expect(Number(mano.zone_amount)).toBe(24 * 60);

    // ── TRAININGPEAKS: «lo que se copia» del principal (laps + descripción).
    const tp = workoutToTrainingPeaks(base.structure, base.description, "ciclismo", { contexto: base.execution_notes });
    expect(tp.description).toBe("3x5' PZ4 r=2' PZ2");
    expect(tp.laps).toMatch(/3x/);
    expect(tp.laps).toMatch(/5'.*Z4/);
    expect(tp.laps).toMatch(/2'.*Z2/);
    expect(tp.laps.split("\n").at(-1)).toBe("en llano");
    const tpMano = workoutToTrainingPeaks(mano.structure, mano.description, "ciclismo");
    expect(tpMano.laps).toMatch(/6'.*Z4/);

    // ── INTERVALS.ICU: el evento con su `.zwo` y su duración.
    const ev = assignmentToIcuEvent(asignacion(base), null, { medir: medirNotacion });
    expect(ev).not.toBeNull();
    expect(ev!.type).toBe("Ride");
    expect(ev!.description).toContain("3x5' PZ4 r=2' PZ2");
    expect(ev!.moving_time).toBe(3 * (5 + 2) * 60);
    const zwo = Buffer.from(ev!.file_contents_base64!, "base64").toString("utf8");
    expect(zwo).toMatch(/<IntervalsT[^>]*Repeat="3"[^>]*OnDuration="300"[^>]*OffDuration="120"/);
    const evMano = assignmentToIcuEvent(asignacion(mano), null, { medir: medirNotacion });
    expect(evMano!.moving_time).toBe(4 * (6 + 3) * 60);
  });
});
