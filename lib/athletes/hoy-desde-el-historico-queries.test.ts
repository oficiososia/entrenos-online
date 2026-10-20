/**
 * El relleno de hoy: lee lo de hoy, decide y escribe SOLO por los caminos de la
 * tarjeta (`guardarUmbral`, `guardarFc` en solo-vacios), sin recalcular el TSS.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { guardarUmbral, guardarFtpSoloVatios, guardarFc } = vi.hoisted(() => ({
  guardarUmbral: vi.fn(),
  guardarFtpSoloVatios: vi.fn(),
  guardarFc: vi.fn(),
}));
vi.mock("./guardar-umbral-core", () => ({ guardarUmbral, guardarFtpSoloVatios }));
vi.mock("./guardar-fc-core", () => ({ guardarFc }));

const { rellenarHoyDesdeElHistorico } = await import("./hoy-desde-el-historico-queries");

const ATLETA = "11111111-1111-4111-8111-111111111111";
const TSS = { estado: "sin_cambio", motivo: "x" } as const;

const TEMPORADA = {
  desde: "2025-11-01",
  valores: { ftp_watts: 250, threshold_pace_s_per_km: 255, css_swim_s_per_100m: 90, threshold_hr: 165, max_hr: 190 },
  respaldo: {},
};

function bd(hoy: {
  umbrales?: Array<{ discipline_id: number; threshold_pace_seconds: number | null; threshold_cycling_decimal: number | null }>;
  fisio?: Record<string, number | null> | null;
  peso?: number | null;
  error?: string;
}) {
  const error = hoy.error ? { message: hoy.error } : null;
  const resp = (data: unknown) => {
    const api: Promise<{ data: unknown; error: unknown }> & { eq?: () => unknown; maybeSingle?: () => unknown } = Promise.resolve({ data, error });
    api.eq = () => api;
    api.maybeSingle = () => Promise.resolve({ data, error });
    return api;
  };
  return {
    from(tabla: string) {
      return {
        select: () =>
          tabla === "athlete_thresholds"
            ? resp(hoy.umbrales ?? [])
            : tabla === "athlete_physiology"
              ? resp(hoy.fisio ?? null)
              : resp({ body_weight_kg: hoy.peso ?? null }),
      };
    },
  } as never;
}

beforeEach(() => {
  guardarUmbral.mockReset().mockResolvedValue({ ok: true, tss: TSS });
  guardarFtpSoloVatios.mockReset().mockResolvedValue({ ok: true, tss: TSS });
  guardarFc.mockReset().mockResolvedValue({ ok: true });
});

describe("rellenarHoyDesdeElHistorico", () => {
  it("hoy vacío: rellena las tres disciplinas y la FC con la última temporada, sin recalcular el TSS", async () => {
    const r = await rellenarHoyDesdeElHistorico(bd({ peso: 70 }), ATLETA, "coach-1", [TEMPORADA]);
    expect(r).toEqual({ ok: true, temporada: "25/26", rellenado: ["natación", "carrera", "bici", "FC"], avisos: [] });
    expect(guardarUmbral).toHaveBeenCalledTimes(3);
    expect(guardarUmbral).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        athleteId: ATLETA,
        disciplineId: 1,
        thresholdPaceSeconds: 90,
        userId: "coach-1",
        recalcular: false,
        notes: expect.stringContaining("Del histórico 25/26"),
      }),
    );
    expect(guardarFc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ modo: "solo-vacios", recalcular: false, valores: { thresholdHr: 165, maxHr: 190 } }),
    );
    expect(guardarFtpSoloVatios).not.toHaveBeenCalled();
  });

  it("hoy con valor: no se escribe nada", async () => {
    const r = await rellenarHoyDesdeElHistorico(
      bd({
        umbrales: [
          { discipline_id: 1, threshold_pace_seconds: 95, threshold_cycling_decimal: null },
          { discipline_id: 2, threshold_pace_seconds: null, threshold_cycling_decimal: 3.2 },
          { discipline_id: 3, threshold_pace_seconds: 240, threshold_cycling_decimal: null },
        ],
        fisio: { ftp_watts: 224, css_swim_s_per_100m: 95, threshold_pace_s_per_km: 240, threshold_hr: 170, max_hr: 195 },
        peso: 70,
      }),
      ATLETA,
      "coach-1",
      [TEMPORADA],
    );
    expect(r).toEqual({ ok: true, temporada: "25/26", rellenado: [], avisos: [] });
    expect(guardarUmbral).not.toHaveBeenCalled();
    expect(guardarFtpSoloVatios).not.toHaveBeenCalled();
    expect(guardarFc).not.toHaveBeenCalled();
  });

  it("sin temporadas: nada, ni siquiera lee", async () => {
    const r = await rellenarHoyDesdeElHistorico(bd({ error: "no debería leer" }), ATLETA, "coach-1", []);
    expect(r).toEqual({ ok: true, temporada: null, rellenado: [], avisos: [] });
    expect(guardarUmbral).not.toHaveBeenCalled();
  });

  it("sin peso: la bici va solo al espejo del TSS, en vatios", async () => {
    await rellenarHoyDesdeElHistorico(bd({ peso: null }), ATLETA, "coach-1", [TEMPORADA]);
    expect(guardarFtpSoloVatios).toHaveBeenCalledWith(expect.anything(), { athleteId: ATLETA, watts: 250, userId: "coach-1", recalcular: false });
    expect(guardarUmbral).toHaveBeenCalledTimes(2);
  });

  it("un guardado que falla se dice como aviso y no frena el resto", async () => {
    guardarUmbral.mockResolvedValueOnce({ ok: false, error: "No hemos podido guardar el umbral." });
    const r = await rellenarHoyDesdeElHistorico(bd({ peso: 70 }), ATLETA, "coach-1", [TEMPORADA]);
    expect(r).toMatchObject({ ok: true, rellenado: ["carrera", "bici", "FC"], avisos: ["natación: No hemos podido guardar el umbral."] });
  });

  it("si no puede leer lo de hoy: error dicho y no escribe", async () => {
    const r = await rellenarHoyDesdeElHistorico(bd({ error: "boom" }), ATLETA, "coach-1", [TEMPORADA]);
    expect(r.ok).toBe(false);
    expect(guardarUmbral).not.toHaveBeenCalled();
  });
});
