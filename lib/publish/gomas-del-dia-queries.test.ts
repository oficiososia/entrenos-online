/**
 * `leerAsignacionesDelDia`: las del mismo microciclo y día, con la disciplina
 * de su entreno o sesión, para decidir la línea de gomas. Un fallo de lectura
 * NO se sirve como «no hay más nados».
 */
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { leerAsignacionesDelDia } from "@/lib/publish/gomas-del-dia-queries";
import { lineaDeGomasDelDia, textoDeLaLineaDeGomas } from "@/lib/publish/linea-de-gomas";

type Resp = { data: unknown; error: { message: string } | null };

/** Un Supabase falso: una respuesta por tabla (y por orden de llamada a `workout_assignments`). */
function falso(respuestas: { asignaciones: Resp[]; workouts?: Resp; sesiones?: Resp }): SupabaseClient {
  const colaAsig = [...respuestas.asignaciones];
  return {
    from(tabla: string) {
      const resp = (): Resp =>
        tabla === "workout_assignments"
          ? colaAsig.shift()!
          : tabla === "workouts"
            ? (respuestas.workouts ?? { data: [], error: null })
            : (respuestas.sesiones ?? { data: [], error: null });
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => resp(),
        then: (ok: (r: Resp) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resp()).then(ok, ko),
      };
      return q;
    },
  } as unknown as SupabaseClient;
}

const FILAS = [
  { id: "a2", scheduled_date: "2026-10-20", scheduled_time: "18:00:00", status: "planned", workout_id: 2, session_id: null },
  { id: "a1", scheduled_date: "2026-10-20", scheduled_time: "07:00:00", status: "planned", workout_id: 1, session_id: null },
  { id: "a3", scheduled_date: "2026-10-20", scheduled_time: null, status: "planned", workout_id: null, session_id: "s1" },
];

describe("leerAsignacionesDelDia", () => {
  it("devuelve las del día con su disciplina, y la propia entre ellas", async () => {
    const supabase = falso({
      asignaciones: [
        { data: { microcycle_id: "mc", scheduled_date: "2026-10-20" }, error: null },
        { data: FILAS, error: null },
      ],
      workouts: {
        data: [
          { id: 1, workout_blocks: { disciplines: { code: "natacion" } } },
          { id: 2, workout_blocks: [{ disciplines: [{ code: "ciclismo" }] }] },
        ],
        error: null,
      },
      sesiones: { data: [{ id: "s1", disciplines: { code: "natacion" } }], error: null },
    });
    const r = await leerAsignacionesDelDia(supabase, "a1");
    if (!r.ok) throw new Error(r.error);
    expect(r.delDia).toHaveLength(3);
    expect(r.propia.id).toBe("a1");
    // El nado de las 07:00 es el primero del día: lleva la línea; el otro nado (sesión, sin hora) no.
    expect(lineaDeGomasDelDia(r.propia, r.delDia)).toBe(textoDeLaLineaDeGomas());
    const sesionDeNado = r.delDia.find((a) => a.id === "a3")!;
    expect(lineaDeGomasDelDia(sesionDeNado, r.delDia)).toBeNull();
    const bici = r.delDia.find((a) => a.id === "a2")!;
    expect(lineaDeGomasDelDia(bici, r.delDia)).toBeNull();
  });

  it("lleva el estado: con el nado de las 07:00 saltado, la línea pasa a la sesión de nado siguiente", async () => {
    const filas = FILAS.map((f) => (f.id === "a1" ? { ...f, status: "skipped" } : f));
    const supabase = falso({
      asignaciones: [
        { data: { microcycle_id: "mc", scheduled_date: "2026-10-20" }, error: null },
        { data: filas, error: null },
      ],
      workouts: {
        data: [
          { id: 1, workout_blocks: { disciplines: { code: "natacion" } } },
          { id: 2, workout_blocks: [{ disciplines: [{ code: "ciclismo" }] }] },
        ],
        error: null,
      },
      sesiones: { data: [{ id: "s1", disciplines: { code: "natacion" } }], error: null },
    });
    const r = await leerAsignacionesDelDia(supabase, "a3");
    if (!r.ok) throw new Error(r.error);
    expect(lineaDeGomasDelDia(r.propia, r.delDia)).toBe(textoDeLaLineaDeGomas());
  });

  it("un fallo de lectura se devuelve como error, no como «no hay más nados»", async () => {
    const supabase = falso({
      asignaciones: [
        { data: { microcycle_id: "mc", scheduled_date: "2026-10-20" }, error: null },
        { data: null, error: { message: "statement timeout" } },
      ],
    });
    const r = await leerAsignacionesDelDia(supabase, "a1");
    expect(r).toEqual({ ok: false, error: "statement timeout" });
  });

  it("una asignación que no existe (o la RLS oculta) es error", async () => {
    const r = await leerAsignacionesDelDia(falso({ asignaciones: [{ data: null, error: null }] }), "nada");
    expect(r.ok).toBe(false);
  });
});
