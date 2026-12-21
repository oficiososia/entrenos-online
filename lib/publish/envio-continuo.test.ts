import { describe, expect, it, vi } from "vitest";

import type { IcuEvent } from "@/lib/publish/icu-payload";
import { pasadaDelReloj, relojDelPlan, type Preparado, type PuertosDelCron, type PuertosDelPlan } from "./envio-continuo";

const ev = (id: string, dia: string, description = "Z2"): IcuEvent => ({
  category: "WORKOUT",
  external_id: id,
  start_date_local: `${dia}T00:00:00`,
  type: "Run",
  name: "Rodaje",
  description,
});

// Lunes 21-dic-2026, horizonte 2: del 21 dic al 3 ene. La cola llega al 17 ene.
const HOY = "2026-12-21";

function puertosDelPlan(over: Partial<PuertosDelPlan> = {}) {
  const p = {
    componer: vi.fn(async () => ({
      ok: true as const,
      events: [ev("ayer", "2026-12-20"), ev("a", "2026-12-21"), ev("b", "2026-12-23"), ev("c", "2026-12-30"), ev("lejos", "2027-01-10")],
      fallidas: 0,
    })),
    leer: vi.fn(async () => ({
      ok: true as const,
      eventos: [
        { external_id: "a", name: "Rodaje", description: "Z2" },
        { external_id: "b", name: "Rodaje", description: "Z3" },
      ],
    })),
    publicar: vi.fn(async () => ({ ok: true as const })),
    preparar: vi.fn(async () => undefined),
    ...over,
  };
  return p;
}

describe("relojDelPlan (con sesión)", () => {
  it("sin enviar: lee, dice hasta dónde está y no publica nada", async () => {
    const p = puertosDelPlan();
    const r = await relojDelPlan(p, { hoy: HOY, semanas: null });
    expect(r).toMatchObject({ ok: true, frase: "En el reloj hasta el 22 dic", porEnviar: 2, enviadas: 0 });
    expect(p.publicar).not.toHaveBeenCalled();
    expect(p.componer).toHaveBeenCalledWith(4);
    expect(p.leer).toHaveBeenCalledWith({ desde: HOY, hasta: "2027-01-03" });
  });

  it("la cola recibe de hoy en adelante (nunca lo de ayer) y sabe qué ya está allí", async () => {
    const p = puertosDelPlan();
    await relojDelPlan(p, { hoy: HOY, semanas: 2 });
    const [events, v, enIcu] = vi.mocked(p.preparar).mock.calls[0]!;
    expect(events.map((e: IcuEvent) => e.external_id)).toEqual(["a", "b", "c", "lejos"]);
    expect(v).toEqual({ desde: HOY, hasta: "2027-01-17" });
    expect([...enIcu]).toEqual(["a"]);
  });

  it("enviar: manda solo lo que falta o cambió, del horizonte", async () => {
    const p = puertosDelPlan();
    const r = await relojDelPlan(p, { hoy: HOY, semanas: 2, enviar: true });
    expect(vi.mocked(p.publicar).mock.calls[0]![0]!.map((e: IcuEvent) => e.external_id)).toEqual(["b", "c"]);
    expect(r).toMatchObject({ ok: true, enviadas: 2, porEnviar: 0, frase: "En el reloj hasta el 3 ene" });
  });

  it("un brick cuenta como UNA sesión, no por tramos", async () => {
    const A = "11111111-1111-4111-8111-111111111111";
    const p = puertosDelPlan({
      componer: vi.fn(async () => ({
        ok: true as const,
        events: [ev(`eo-${A}-t1`, "2026-12-23"), ev(`eo-${A}-t2`, "2026-12-23"), ev("c", "2026-12-30")],
        fallidas: 0,
      })),
      leer: vi.fn(async () => ({ ok: true as const, eventos: [] })),
    });
    expect(await relojDelPlan(p, { hoy: HOY, semanas: 2 })).toMatchObject({ porEnviar: 2 });
    expect(await relojDelPlan(p, { hoy: HOY, semanas: 2, enviar: true })).toMatchObject({ enviadas: 2, porEnviar: 0 });
  });

  it("si intervals.icu falla, lo dice", async () => {
    const p = puertosDelPlan({ leer: vi.fn(async () => ({ ok: false as const, message: "403" })) });
    expect(await relojDelPlan(p, { hoy: HOY, semanas: 2 })).toEqual({ ok: false, message: "403" });
  });

  it("una sesión que no se pudo componer corta el «hasta»: no dice que está en el reloj", async () => {
    // Todo lo compuesto ya está allí, pero la del 22 dic no se pudo componer.
    const p = puertosDelPlan({
      componer: vi.fn(async () => ({
        ok: true as const,
        events: [ev("a", "2026-12-21"), ev("c", "2026-12-30")],
        fallidas: 1,
        diasFallidos: ["2026-12-22"],
      })),
      leer: vi.fn(async () => ({
        ok: true as const,
        eventos: [
          { external_id: "a", name: "Rodaje", description: "Z2" },
          { external_id: "c", name: "Rodaje", description: "Z2" },
        ],
      })),
    });
    const r = await relojDelPlan(p, { hoy: HOY, semanas: 2 });
    expect(r).toMatchObject({ ok: true, frase: "En el reloj hasta el 21 dic", porEnviar: 0, fallidas: 1 });
  });

  it("una de hoy que no se pudo componer: «Sin enviar»", async () => {
    const p = puertosDelPlan({
      componer: vi.fn(async () => ({ ok: true as const, events: [], fallidas: 1, diasFallidos: [HOY] })),
    });
    const r = await relojDelPlan(p, { hoy: HOY, semanas: 2 });
    expect(r).toMatchObject({ ok: true, frase: "Sin enviar", fallidas: 1 });
  });

  it("sin sesiones en el horizonte no pregunta a intervals.icu", async () => {
    const p = puertosDelPlan({ componer: vi.fn(async () => ({ ok: true as const, events: [], fallidas: 0 })) });
    const r = await relojDelPlan(p, { hoy: HOY, semanas: 2 });
    expect(r).toMatchObject({ ok: true, frase: "Nada que enviar" });
    expect(p.leer).not.toHaveBeenCalled();
  });
});

const fila = (plan: string, id: string, fecha: string, preparado = "2026-12-20T10:00:00+00:00"): Preparado => ({
  periodization_id: plan,
  icu_athlete_id: `i-${plan}`,
  external_id: id,
  fecha,
  evento: ev(id, fecha),
  preparado_en: preparado,
});

function puertosDelCron(filas: Preparado[], over: Partial<PuertosDelCron> = {}) {
  return {
    porEnviar: vi.fn(async () => ({ ok: true as const, filas })),
    publicar: vi.fn(async () => ({ ok: true as const })),
    apuntarEnviados: vi.fn(async () => undefined),
    ...over,
  };
}

describe("pasadaDelReloj (cron)", () => {
  it("manda plan a plan y apunta lo mandado con el último preparado", async () => {
    const p = puertosDelCron([
      fila("p1", "a", "2026-12-21"),
      fila("p1", "b", "2026-12-22", "2026-12-20T11:00:00+00:00"),
      fila("p2", "c", "2026-12-22"),
    ]);
    const r = await pasadaDelReloj(p, { hoy: HOY });
    expect(r).toMatchObject({ ok: true, aplazados: 0 });
    expect(p.publicar).toHaveBeenCalledTimes(2);
    expect(vi.mocked(p.publicar).mock.calls[0]![0]).toBe("i-p1");
    expect(p.apuntarEnviados).toHaveBeenCalledWith("p1", ["a", "b"], "2026-12-20T11:00:00+00:00");
  });

  it("nunca manda nada de antes de hoy", async () => {
    const p = puertosDelCron([fila("p1", "viejo", "2026-12-20")]);
    await pasadaDelReloj(p, { hoy: HOY });
    expect(p.publicar).not.toHaveBeenCalled();
  });

  it("un plan que falla no tumba a los demás ni se apunta", async () => {
    const p = puertosDelCron([fila("p1", "a", "2026-12-21"), fila("p2", "b", "2026-12-21")], {
      publicar: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, message: "403" })
        .mockResolvedValueOnce({ ok: true }),
    });
    const r = await pasadaDelReloj(p, { hoy: HOY });
    expect(r.ok && r.planes).toEqual([
      { periodizationId: "p1", enviadas: 0, ok: false, mensaje: "403" },
      { periodizationId: "p2", enviadas: 1, ok: true },
    ]);
    expect(p.apuntarEnviados).toHaveBeenCalledTimes(1);
  });

  it("respeta los límites de la pasada", async () => {
    const p = puertosDelCron([fila("p1", "a", "2026-12-21"), fila("p2", "b", "2026-12-21"), fila("p3", "c", "2026-12-21")]);
    const r = await pasadaDelReloj(p, { hoy: HOY, limiteEventos: 50, limitePlanes: 2 });
    expect(p.porEnviar).toHaveBeenCalledWith(HOY, 50);
    expect(p.publicar).toHaveBeenCalledTimes(2);
    expect(r.ok && r.aplazados).toBe(1);
  });
});
