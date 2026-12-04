/**
 * (55) Las programadas en la app del entrenador: leerlas (tolerante sin la 55),
 * «Detener», la fase «programada» en «Por revisar» con su hora, y la ruta
 * firmada del barrido.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FASE, seEntregaALas } from "@/components/competiciones/etiquetas";

import { firmarVencidas } from "../firma-al-recibir";
import { conLasProgramadas, cuentasPorGrupo, esPendiente, GRUPO_DE_LA_FASE } from "./bandeja";
import { detenerEntrega, leerProgramadas } from "./programadas";
import type { FilaDeLaBandeja } from "./queries";

const cliente = (data: unknown, error: { code?: string; message: string } | null = null) => ({ rpc: vi.fn(async () => ({ data, error })) });

describe("leerProgramadas", () => {
  it("por expediente; lo que no tiene forma, fuera; sin la 55, vacío y sin ruido", async () => {
    const m = await leerProgramadas(cliente([{ informe_id: "i1", n: 1, entregar_a: "2026-12-03T13:30:00Z" }, { informe_id: "i2" }]));
    expect([...m]).toEqual([["i1", { n: 1, entregar_a: "2026-12-03T13:30:00Z" }]]);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await leerProgramadas(cliente(null, { code: "PGRST202", message: "no existe" }))).size).toBe(0);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("detenerEntrega", () => {
  it("detenida / ya entregada; sin la 55, lo dice", async () => {
    expect(await detenerEntrega(cliente("detenida"), "i")).toEqual({ ok: true, datos: "detenida" });
    expect(await detenerEntrega(cliente("ya_entregada"), "i")).toEqual({ ok: true, datos: "ya_entregada" });
    expect(await detenerEntrega(cliente(null, { code: "42883", message: "x" }), "i")).toMatchObject({ ok: false, sinActivar: true });
    expect(await detenerEntrega(cliente(null, { code: "42501", message: "informe_quien: no_es_tuyo" }), "i")).toMatchObject({ ok: false, error: "Ese informe no es tuyo." });
  });
});

describe("la fase «programada»", () => {
  const fila = (o: Partial<FilaDeLaBandeja> = {}): FilaDeLaBandeja =>
    ({ id: "i1", tipo: "personal", fase: "borrador", abierta: 1, vigente: null, dias: 40, enmiendas: 0, conflictos: 0, d7_modo: null, entregado_at: null, aprobacion: null, canales: [], origen: "publica", destinatario: { tipo: "peticion", nombre: "Petición" }, carrera: { id: null, nombre: "X", fecha: null, ciudad: null }, ...o }) as FilaDeLaBandeja;

  it("un borrador de la versión programada pasa a «programada», con la hora, en «Por revisar» (pendiente)", () => {
    const [f] = conLasProgramadas([fila()], new Map([["i1", { n: 1, entregar_a: "2026-12-03T13:30:00Z" }]]));
    expect(f).toMatchObject({ fase: "programada", entregar_a: "2026-12-03T13:30:00Z" });
    expect(GRUPO_DE_LA_FASE.programada).toBe("por_revisar");
    expect(esPendiente("programada")).toBe(true);
    expect(cuentasPorGrupo([f!]).por_revisar).toBe(1);
    expect(seEntregaALas("2026-12-03T13:30:00Z", new Date("2026-12-03T10:00:00Z"))).toBe("Se entrega a las 14:30");
    expect(seEntregaALas("2026-12-04T08:10:00Z", new Date("2026-12-03T10:00:00Z"))).toBe("Se entrega el 4 dic a las 09:10");
    expect(FASE.programada).toBe("Se entrega sola");
  });

  it("si el entrenador abrió otra versión encima, o no es borrador, manda lo suyo", () => {
    const p = new Map([["i1", { n: 1, entregar_a: "2026-12-03T13:30:00Z" }]]);
    expect(conLasProgramadas([fila({ abierta: 2 })], p)[0]!.fase).toBe("borrador");
    expect(conLasProgramadas([fila({ fase: "en_revision" })], p)[0]!.fase).toBe("en_revision");
    expect(conLasProgramadas([fila()], new Map())[0]!.fase).toBe("borrador");
  });
});

describe("la ruta POST /api/preparar-carrera/vencidas", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("sin secreto, 503; sin firma o mala, 401 y nada; con la buena, barre", async () => {
    vi.resetModules();
    const barrer = vi.fn(async () => ({ entregadas: 2, enviados: 1, fallidos: 0 }));
    vi.doMock("@/lib/preparacion-carrera/motor/avisos-listo", () => ({ barrerYAvisar: barrer, dependenciasDelBarrido: () => ({}) }));
    vi.doMock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({}) }));
    vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", "");
    let { POST } = await import("@/app/api/preparar-carrera/vencidas/route");
    expect((await POST(new Request("https://x/api/preparar-carrera/vencidas", { method: "POST" }))).status).toBe(503);
    vi.resetModules();
    vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", "s".repeat(32));
    ({ POST } = await import("@/app/api/preparar-carrera/vencidas/route"));
    const pedir = (firma: string | null) => POST(new Request("https://x/api/preparar-carrera/vencidas", { method: "POST", headers: firma ? { "x-preparar-firma": firma } : {} }));
    expect((await pedir(null)).status).toBe(401);
    expect((await pedir(firmarVencidas("otro-secreto-de-32-caracteres!!", Date.now()))).status).toBe(401);
    expect(barrer).not.toHaveBeenCalled();
    const r = await pedir(firmarVencidas("s".repeat(32), Date.now()));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, entregadas: 2, enviados: 1, fallidos: 0 });
  });
});
