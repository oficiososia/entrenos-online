/**
 * FALLO 1 · Asignar la metodología DESPUÉS de crear el plan lo dejaba muerto.
 *
 * Medido en producción (2026-09-21, control A/B con el mismo atleta, las mismas
 * fechas y la misma metodología):
 *
 *   plan creado CON Cejuela en el paso 1   → 44 filas en microcycle_zone_targets
 *   plan creado sin, Cejuela asignada luego → 0 filas
 *
 * `createPeriodization` siembra los objetivos de zona en el mismo acto
 * (seedMicrocycleZoneTargets, gateado a `data.methodology_id`).
 * `updatePeriodization` escribía `methodology_id` y NO sembraba nada: la
 * cabecera decía "METODOLOGÍA Cejuela" y "Rellenar foto" contestaba «No hay
 * objetivos de zona (%). La periodización necesita una metodología con
 * plantilla de zonas…» — el mensaje le mandaba a hacer lo que acababa de hacer,
 * y el plan solo se podía borrar y rehacer.
 *
 * La pieza ya estaba construida (`reseedPlanZoneTargets`): aquí se prueba que
 * está CABLEADA, y que lo está con el guardarraíl correcto — solo cuando la
 * metodología CAMBIA, y nunca hacia `null`. Sin ese guardarraíl, cada "Guardar"
 * del formulario (renombrar, mover fechas) borraría y re-sembraría el % de
 * zona, llevándose por delante lo que dejó un recompute de diales.
 *
 * Estrategia calcada de los tests hermanos (template-actions.test.ts): mock de
 * getCurrentUser + cliente Supabase falso inyectado por @/lib/supabase/server;
 * `reseedPlanZoneTargets` mockeado — aquí se prueba la ORQUESTACIÓN de la
 * action, no el motor de siembra (que tiene su propio test en
 * lib/periodization/reseed-zone-targets.test.ts).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const PLAN_ID = "44444444-4444-4444-8444-444444444444";
const CEJUELA_ID = "77777777-7777-4777-8777-777777777777";
const OTRA_METODOLOGIA_ID = "88888888-8888-4888-8888-888888888888";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "coach-123" })),
}));

const { reseedMock } = vi.hoisted(() => ({ reseedMock: vi.fn() }));
vi.mock("@/lib/periodization/reseed-zone-targets", () => ({
  reseedPlanZoneTargets: (...args: unknown[]) => reseedMock(...args),
}));

interface Fx {
  /** `periodizations.methodology_id` ANTES de guardar. */
  methodologyBefore: string | null;
  /** Si es true, la lectura previa de methodology_id falla (RLS, timeout…). */
  readBeforeFails: boolean;
  /** UPDATEs registrados: lo que la action escribió de verdad. */
  updates: Array<Record<string, unknown>>;
}

let fx: Fx;

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      let kind: "select" | "update" = "select";
      let updateValues: Record<string, unknown> | null = null;

      function resolve(): { data: unknown; error: unknown } {
        if (table !== "periodizations") return { data: [], error: null };
        if (kind === "update") {
          fixture.updates.push(updateValues ?? {});
          return { data: [{ id: PLAN_ID }], error: null };
        }
        if (fixture.readBeforeFails) {
          return { data: null, error: { code: "42501", message: "permission denied" } };
        }
        return { data: { methodology_id: fixture.methodologyBefore }, error: null };
      }

      const api = {
        select() {
          return api;
        },
        update(values: Record<string, unknown>) {
          kind = "update";
          updateValues = values;
          return api;
        },
        eq() {
          return api;
        },
        async maybeSingle() {
          return resolve();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

/* -------------------------------------------------------------------------- */
/* Import under test                                                          */
/* -------------------------------------------------------------------------- */

import { updatePeriodization } from "./actions";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/** El formulario de «Editar periodización» tal cual lo manda el diálogo. */
function form(methodologyId: string | null): FormData {
  const fd = new FormData();
  fd.set("name", "Plan de prueba");
  fd.set("start_date", "2027-01-04");
  fd.set("end_date", "2027-02-28");
  fd.set("notes", "");
  fd.set("preferences_text", "");
  // El combobox manda "__none__" para "Sin metodología" (ver
  // periodizationUpdateSchema).
  fd.set("methodology_id", methodologyId ?? "__none__");
  return fd;
}

beforeEach(() => {
  fx = { methodologyBefore: null, readBeforeFails: false, updates: [] };
  reseedMock.mockReset();
  reseedMock.mockResolvedValue({
    ok: true,
    reseeded: 44,
    overridesPreserved: 0,
    band: "long",
  });
});

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe("updatePeriodization — asignar metodología a un plan YA creado siembra sus objetivos de zona", () => {
  it("EL FALLO: «Sin metodología» → Cejuela re-siembra el % por zona (sin esto, «Rellenar foto» dice que asigne la metodología que acaba de asignar)", async () => {
    fx.methodologyBefore = null;

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    expect(res.ok).toBe(true);
    // El UPDATE escribió la metodología…
    expect(fx.updates.at(-1)?.methodology_id).toBe(CEJUELA_ID);
    // …y, lo que faltaba, sembró los objetivos de zona de ese plan.
    expect(reseedMock).toHaveBeenCalledTimes(1);
    expect(reseedMock.mock.calls[0]?.[1]).toBe(PLAN_ID);
  });

  it("cambiar DE metodología (Cejuela → otra) también re-siembra: el % viejo es de la plantilla vieja", async () => {
    fx.methodologyBefore = CEJUELA_ID;

    const res = await updatePeriodization(PLAN_ID, form(OTRA_METODOLOGIA_ID));

    expect(res.ok).toBe(true);
    expect(reseedMock).toHaveBeenCalledTimes(1);
  });

  it("GUARDARRAÍL: guardar sin tocar la metodología NO re-siembra (un rename no puede borrar el recompute de diales)", async () => {
    fx.methodologyBefore = CEJUELA_ID;

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    expect(res.ok).toBe(true);
    expect(reseedMock).not.toHaveBeenCalled();
  });

  it("GUARDARRAÍL: quitar la metodología (→ «Sin metodología») NO re-siembra — no hay plantilla con la que sembrar", async () => {
    fx.methodologyBefore = CEJUELA_ID;

    const res = await updatePeriodization(PLAN_ID, form(null));

    expect(res.ok).toBe(true);
    expect(fx.updates.at(-1)?.methodology_id).toBeNull();
    expect(reseedMock).not.toHaveBeenCalled();
  });

  it("plan sin semanas todavía (sin_microciclos): se guarda sin avisos — no hay nada que sembrar ni avería que contar", async () => {
    fx.methodologyBefore = null;
    reseedMock.mockResolvedValue({
      ok: false,
      reason: "sin_microciclos",
      reseeded: 0,
      overridesPreserved: 0,
      band: "all",
      error: "El plan no tiene microciclos.",
    });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    expect(res).toEqual({ ok: true });
    errSpy.mockRestore();
  });

  it("la siembra falla de verdad → la metodología queda guardada pero el coach SE ENTERA (warning), no un {ok:true} mudo", async () => {
    fx.methodologyBefore = null;
    reseedMock.mockResolvedValue({
      ok: false,
      reason: "sin_plantillas",
      reseeded: 0,
      overridesPreserved: 0,
      band: "all",
      error: "La metodología del plan no tiene plantillas de zona (methodology_zone_templates); no se ha borrado nada.",
    });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    expect(res.ok).toBe(true);
    expect(res.ok && res.warning).toMatch(/no hemos podido repartir el % por zona/iu);
    expect(res.ok && res.warning).toMatch(/plantillas de zona/u);
    errSpy.mockRestore();
  });

  it("la re-siembra lanza → el plan sigue guardado y el aviso lo dice; no se propaga el throw", async () => {
    fx.methodologyBefore = null;
    reseedMock.mockRejectedValue(new Error("boom"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    expect(res.ok).toBe(true);
    expect(res.ok && res.warning).toMatch(/no hemos podido repartir el % por zona/iu);
    errSpy.mockRestore();
  });

  it("si no se puede leer la metodología previa, NO se re-siembra a ciegas (borrar y sembrar sin saber qué había es peor)", async () => {
    fx.readBeforeFails = true;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await updatePeriodization(PLAN_ID, form(CEJUELA_ID));

    // La edición SÍ se guarda: la lectura previa es un dato para decidir un
    // paso secundario, no un requisito para editar el plan.
    expect(res.ok).toBe(true);
    expect(fx.updates.at(-1)?.methodology_id).toBe(CEJUELA_ID);
    expect(reseedMock).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
