/**
 * `componerSesionParaCopiar` con el MARCO EDITADO («Pide un entreno», 17-oct):
 * con `marco_editado`, la sesión es su antes + la principal de ESTE peldaño
 * (la de su nivel) + su después, en vez del marco calculado; sin él, todo como
 * siempre (el resto hasta la duración pedida, `relleno.ts`).
 *
 * Mocks: `requireUser` (coach fijo) y `createClient` (un Supabase falso que
 * solo responde al entreno y cuenta las lecturas de piezas).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ lecturas: [] as string[], descripcion: "" }));

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireUser: vi.fn(async () => ({ id: "coach-123" })) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from(tabla: string) {
      estado.lecturas.push(tabla);
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        maybeSingle: async () =>
          tabla === "workouts"
            ? {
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
                    disciplines: { code: "ciclismo" },
                    zones: { code: "Z4" },
                    athlete_levels: { n: 10 },
                  },
                },
                error: null,
              }
            : { data: null, error: null },
      };
      return q;
    },
  })),
}));

import { componerSesionParaCopiar } from "./copiar-sesion-actions";

const MARCO = { antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] };

beforeEach(() => {
  estado.lecturas = [];
  estado.descripcion = "3x6' PZ4 r=4' PZ1";
});

describe("componerSesionParaCopiar · el marco editado", () => {
  it("con `marco_editado`: lo de antes en el sitio del calentamiento, lo de después en el de la vuelta, sin resto aparte", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501, duracion_pedida_s: 7200, marco_editado: MARCO });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.calentamiento).toEqual({ laps: "30’ Z1-Z2\n15’ progresivo", description: "" });
    expect(r.data.vueltaALaCalma).toEqual({ laps: "30’ Z1-Z2\n10’ Z1", description: "" });
    expect(r.data.relleno).toBeNull();
    // Ni piezas del bloque ni hueco de referencia: manda lo suyo.
    expect(estado.lecturas).toEqual(["workouts"]);
  });

  it("la principal es la del peldaño de CADA fila (su nivel): el mismo marco alrededor de otra principal", async () => {
    estado.descripcion = "2x6' PZ4 r=4' PZ1";
    const r = await componerSesionParaCopiar({ workout_id: 502, duracion_pedida_s: 7200, marco_editado: MARCO });
    if (!r.ok) throw new Error(r.error);
    // El marco no lleva principal: la pone quien copia, con la descripción de su peldaño.
    expect(r.data.calentamiento?.laps).not.toContain("PZ4");
    expect(r.data.vueltaALaCalma?.laps).not.toContain("PZ4");
  });

  it("sin `marco_editado`: el calculado, con el resto hasta la duración pedida", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501, duracion_pedida_s: 7200 });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.relleno).not.toBeNull();
    expect(r.data.calentamiento?.laps).toMatch(/Z1-Z2/);
  });

  it("sin piezas en el bloque: va ESCRITO el respaldo de la doctrina, el mismo que cuenta la carga (26-oct)", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501, duracion_pedida_s: 7200 });
    if (!r.ok) throw new Error(r.error);
    // Resto delante, y el calentamiento de su doctrina; resto delante de la vuelta de 10′.
    const [restoAntes, calentamiento] = r.data.calentamiento!.laps.split("\n");
    expect(restoAntes).toMatch(/^\d+’ Z1-Z2$/);
    expect(calentamiento).toMatch(/^\d+’ progresivo$/);
    expect(r.data.vueltaALaCalma!.laps.split("\n")).toEqual([r.data.relleno!.despues, "10’ Z1"]);
    // El origen sigue diciendo la verdad: el bloque no tiene pieza.
    expect(r.data.origenCalentamiento).toBe("none");
  });

  it("un marco sin su forma no se acepta", async () => {
    const r = await componerSesionParaCopiar({ workout_id: 501, marco_editado: { antes: [""], despues: [] } });
    expect(r.ok).toBe(false);
  });
});
