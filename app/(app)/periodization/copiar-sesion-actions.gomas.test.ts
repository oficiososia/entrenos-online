/**
 * `componerSesionParaCopiar` y la línea de gomas de hombro (19-oct-2026): la
 * lleva la PRIMERA sesión de nado del día, delante del calentamiento; ni una
 * segunda, ni la bici, ni una fila sin `assignment_id`; y sin doble línea.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  disciplina: "natacion",
  descripcion: "4x100 c/1'30\"",
  primera: true,
  falla: false,
  lecturasDelDia: 0,
}));

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireUser: vi.fn(async () => ({ id: "coach-123" })) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from() {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        maybeSingle: async () => ({
          data: {
            id: 501,
            description: estado.descripcion,
            execution_notes: null,
            workout_blocks: {
              id: 1,
              default_warmup_session_id: null,
              default_cooldown_session_id: null,
              is_whole_workout: false,
              target_duration_seconds: null,
              target_volume_meters: null,
              disciplines: { code: estado.disciplina },
              zones: { code: "Z3" },
              athlete_levels: { n: 10 },
            },
          },
          error: null,
        }),
      };
      return q;
    },
  })),
}));
vi.mock("@/lib/publish/gomas-del-dia-queries", () => ({
  leerAsignacionesDelDia: vi.fn(async (_s: unknown, id: string) => {
    estado.lecturasDelDia++;
    if (estado.falla) return { ok: false, error: "timeout" };
    const yo = { id, scheduled_date: "2026-10-20", session: null, workout: { block: { disc_code: "natacion" } } };
    // Otro nado el mismo día que va ANTES (id menor) cuando `primera` es false.
    const otro = {
      id: "00000000-0000-4000-8000-000000000000",
      scheduled_date: "2026-10-20",
      session: null,
      workout: { block: { disc_code: "natacion" } },
    };
    return { ok: true, propia: yo, delDia: estado.primera ? [yo] : [yo, otro] };
  }),
}));

import { componerSesionParaCopiar } from "./copiar-sesion-actions";
import { textoDeLaLineaDeGomas } from "@/lib/publish/linea-de-gomas";

const ASIGNACION = "11111111-1111-4111-8111-111111111111";
const LINEA = textoDeLaLineaDeGomas();

beforeEach(() => {
  estado.disciplina = "natacion";
  estado.descripcion = "4x100 c/1'30\"";
  estado.primera = true;
  estado.falla = false;
  estado.lecturasDelDia = 0;
});

describe("componerSesionParaCopiar · gomas de hombro", () => {
  it("la primera sesión de nado del día lleva la línea delante del calentamiento", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501, assignment_id: ASIGNACION });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento?.laps).toBe(LINEA);
    expect(r.data.lineaDeGomas).toBe(LINEA);
  });

  it("la segunda sesión de nado del mismo día no la lleva", async () => {
    estado.primera = false;
    const r = await componerSesionParaCopiar({ workout_id: 501, assignment_id: ASIGNACION });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento).toBeNull();
    expect(r.data.lineaDeGomas ?? null).toBeNull();
  });

  it("la bici (o la carrera) no la lleva, y ni siquiera se lee el día", async () => {
    estado.disciplina = "ciclismo";
    const r = await componerSesionParaCopiar({ workout_id: 501, assignment_id: ASIGNACION });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.lineaDeGomas ?? null).toBeNull();
    expect(estado.lecturasDelDia).toBe(0);
  });

  it("sin `assignment_id` (biblioteca, «Pide un entreno») no hay día: sin línea", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501 });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.lineaDeGomas ?? null).toBeNull();
    expect(estado.lecturasDelDia).toBe(0);
  });

  it("con el marco que él editó: la línea va delante de su antes", async () => {
    const r = await componerSesionParaCopiar({
      workout_id: 501,
      assignment_id: ASIGNACION,
      marco_editado: { antes: ["400 Z1"], despues: [] },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento?.laps).toBe(`${LINEA}\n400 Z1`);
  });

  it("sin doble línea: si su marco ya trae las gomas, no se añade otra", async () => {
    const r = await componerSesionParaCopiar({
      workout_id: 501,
      assignment_id: ASIGNACION,
      marco_editado: { antes: ["Gomas 10'", "400 Z1"], despues: [] },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento?.laps).toBe("Gomas 10'\n400 Z1");
    expect(r.data.lineaDeGomas ?? null).toBeNull();
  });

  it("sin doble línea: si la principal ya empieza por gomas", async () => {
    estado.descripcion = "Gomas 10'\n4x100";
    const r = await componerSesionParaCopiar({ workout_id: 501, assignment_id: ASIGNACION });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento).toBeNull();
  });

  it("un fallo al leer el día NO se sirve como «no le toca»", async () => {
    estado.falla = true;
    const r = await componerSesionParaCopiar({ workout_id: 501, assignment_id: ASIGNACION });
    expect(r.ok).toBe(false);
  });
});

describe("componerSesionesParaPegar · el día ya en memoria", () => {
  it("con `primera_de_nado_del_dia` no lee el día: la línea va si es la primera, y no si no", async () => {
    const { componerSesionesParaPegar } = await import("./copiar-sesion-actions");
    const r = await componerSesionesParaPegar([
      { clave: "a", workout_id: 501, assignment_id: ASIGNACION, primera_de_nado_del_dia: true },
      { clave: "b", workout_id: 501, assignment_id: ASIGNACION, primera_de_nado_del_dia: false },
    ]);
    if (!r.ok) throw new Error(r.error);
    expect(estado.lecturasDelDia).toBe(0);
    const a = r.data.a!;
    const b = r.data.b!;
    if (!a.ok || !b.ok) throw new Error("no compuso");
    expect(a.data.lineaDeGomas).toBe(LINEA);
    expect(b.data.lineaDeGomas ?? null).toBeNull();
  });

  it("un fallo de una sesión no tumba las demás", async () => {
    const { componerSesionesParaPegar } = await import("./copiar-sesion-actions");
    estado.falla = true;
    const r = await componerSesionesParaPegar([
      { clave: "lee", workout_id: 501, assignment_id: ASIGNACION },
      { clave: "sabe", workout_id: 501, assignment_id: ASIGNACION, primera_de_nado_del_dia: true },
    ]);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.lee!.ok).toBe(false);
    expect(r.data.sabe!.ok).toBe(true);
  });
});
