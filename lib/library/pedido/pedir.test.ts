/**
 * `proponer` («Proponer uno nuevo»): llama a la IA AUNQUE haya resultados, y le
 * manda como lista de lo que no puede repetir lo ya propuesto y lo encontrado.
 * La base y la IA, falsas: ninguna llamada real.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const buscarPedido = vi.fn();
vi.mock("./buscar-queries", () => ({
  buscarPedido: (...a: unknown[]) => buscarPedido(...a),
  objetivoDelPedido: () => "mantenimiento",
  NIVEL_DE_REFERENCIA: 10,
}));
const nivelesDeLaPropuesta = vi.fn(async () => ({ ok: true, data: [{ nivel: 10, texto: "6x4’ PZ4 r=2’ PZ1" }] as Array<{ nivel: number; texto: string | null }> }));
const nivelesDeLaEscalera = vi.fn(async (..._: unknown[]) => ({ ok: true, data: [] as Array<Array<{ nivel: number; texto: string | null }>> }));
vi.mock("./guardar", () => ({
  nivelesDeLaPropuesta: (...a: unknown[]) => (nivelesDeLaPropuesta as (...x: unknown[]) => unknown)(...a),
  nivelesDeLaEscalera: (...a: unknown[]) => nivelesDeLaEscalera(...a),
}));

import { EXCLUSIONES_MAXIMAS, exclusionesDelPedido, proponer } from "@/lib/library/pedido/pedir";
import type { EntradaDelPedido, ResultadoDelPedido } from "@/lib/ai/pedido-de-entreno";
import { verificarPrincipal } from "@/lib/library/pedido/verificar";

const SUYOS = [{ texto: "16x1’ PZ4 en llano. R’:1’PZ1", sinTotal: false }, { texto: "15x2’ PZ4 en llano. R’:1’PZ1", sinTotal: false }];

beforeEach(() => {
  vi.clearAllMocks();
  buscarPedido.mockResolvedValue({
    ok: true,
    data: { encontrados: SUYOS, porObjetivo: new Map([["mantenimiento", [{ workout_id: 1, variation_index: 1, texto: SUYOS[0]!.texto }]]]) },
  });
});

describe("exclusionesDelPedido", () => {
  it("lo ya propuesto primero, luego lo encontrado; sin repetidos ni vacíos, con tope", () => {
    expect(exclusionesDelPedido([{ texto: "a" }, { texto: " b " }, { texto: "" }], ["c", "a"])).toEqual(["c", "a", "b"]);
    const muchos = Array.from({ length: 50 }, (_, i) => ({ texto: `${i + 1}x1’Z4` }));
    expect(exclusionesDelPedido(muchos)).toHaveLength(EXCLUSIONES_MAXIMAS);
  });
});

describe("proponer", () => {
  it("con resultados SÍ llama, una vez, con lo encontrado y lo ya propuesto como exclusiones", async () => {
    const ia = vi.fn(
      async (_: EntradaDelPedido): Promise<ResultadoDelPedido> => ({
        ok: true,
        intentos: 1,
        costeUsd: 0.004,
        propuesta: {
          principal: "6x4’ PZ4 r=2’ PZ1",
          contexto: null,
          zonaDelResto: null,
          verificacion: { ok: true, violaciones: [], medida: {} as never, marco: null, duplicadoDe: null },
          escalera: null,
          violaciones: [],
          ok: true,
        },
      }),
    );
    const r = await proponer({} as never, { texto: "2 h bici series Z4", excluir: ["8x3’ PZ4 r=2’ PZ1"] }, { proponer: ia });
    expect(ia).toHaveBeenCalledTimes(1);
    expect(ia.mock.calls[0]![0].excluir).toEqual(["8x3’ PZ4 r=2’ PZ1", SUYOS[0]!.texto, SUYOS[1]!.texto]);
    expect(r.ok && r.data.tipo).toBe("propuesto");
    expect(r.ok && r.data.tipo === "propuesto" && r.data.propuesta.principal).toBe("6x4’ PZ4 r=2’ PZ1");
  });

  it("en el agua le pasa a la verificación el ritmo de la zona en N10 (las salidas); sin él, null", async () => {
    const ia = vi.fn(async (): Promise<ResultadoDelPedido> => ({ ok: false, propuesta: null, error: "x", intentos: 1, costeUsd: null }));
    buscarPedido.mockResolvedValueOnce({ ok: true, data: { encontrados: [], porObjetivo: new Map(), ritmoN10: 56 } });
    await proponer({} as never, { texto: "natación 3000 m Z6" }, { proponer: ia });
    expect((ia.mock.calls[0] as unknown as [EntradaDelPedido])[0].ritmoSegPor100).toBe(56);
    await proponer({} as never, { texto: "2 h bici series Z4" }, { proponer: ia });
    expect((ia.mock.calls[1] as unknown as [EntradaDelPedido])[0].ritmoSegPor100).toBeNull();
  });

  it("en el agua la técnica va en el calentamiento (pedido.tecnica), NO a la IA, y la propuesta lo dice; fuera del agua, nada", async () => {
    // La IA falsa devuelve su principal con la verificación de verdad (el marco sale del pedido que recibe).
    const ia = vi.fn(async (x: EntradaDelPedido): Promise<ResultadoDelPedido> => {
      const principal = x.pedido.disciplina === "natacion" ? "8x100Z2 PL TABLA" : "6x4’ PZ4 r=2’ PZ1";
      const verificacion = verificarPrincipal({ pedido: x.pedido, principal, contexto: null, nivel: x.nivel });
      return {
        ok: true,
        intentos: 1,
        costeUsd: null,
        propuesta: { principal, contexto: null, zonaDelResto: null, verificacion, escalera: null, violaciones: [], ok: true },
      };
    });
    const tecnica = { grupo: { nombre: "Máster", tecnica: { carencias: ["patada" as const], nota: null }, delMesociclo: true }, atleta: null };
    const bloqueDelHueco = { fase: "taper" as const, bloqueId: "m1", semana: 2 };
    const r = await proponer({} as never, { texto: "natación 3000 m Z2", tecnica, fecha: "2026-11-10", bloqueDelHueco }, { proponer: ia });
    const entrada = (ia.mock.calls[0] as unknown as [EntradaDelPedido])[0];
    // La IA no recibe la técnica: ni campo propio, ni en el prompt (pedido-de-entreno.natacion.test.ts).
    expect("tecnica" in entrada).toBe(false);
    // La fase del bloque del hueco (descarga → puesta a punto: la banda mínima) y la ventana del foco viajan en el pedido.
    const enElPedido = { carencias: ["patada"], semilla: "2026-11-10", fase: "puesta_a_punto", ventana: "m1:0" };
    expect(entrada.pedido.tecnica).toEqual(enElPedido);
    const p = r.ok ? r.data.propuesta : null;
    // Suave → técnica → activación.
    expect(p?.lineas.find((l) => /PROG 1-4/.test(l))).toMatch(/^\d+ Z1 \+ \d+x(25|50|100) \S+.* \+ 4x50 PROG 1-4$/);
    expect(p?.tecnica).toMatch(/^Técnica en el calentamiento: grupo Máster, este mesociclo \(Patada\) — [a-zñ]/);
    // El total no cambia: el calentamiento mide lo mismo.
    expect(p?.total).toBe(3000);
    // La búsqueda se hace con el mismo pedido (lo encontrado lleva el mismo calentamiento).
    expect((buscarPedido.mock.calls[0] as unknown as [unknown, { tecnica?: unknown }])[1].tecnica).toEqual(enElPedido);

    const b = await proponer({} as never, { texto: "2 h bici series Z4", tecnica, fecha: "2026-11-10" }, { proponer: ia });
    const deBici = (ia.mock.calls[1] as unknown as [EntradaDelPedido])[0];
    expect("tecnica" in deBici).toBe(false);
    expect(deBici.pedido.tecnica).toBeUndefined();
    expect(b.ok && b.data.propuesta && "tecnica" in b.data.propuesta).toBe(false);
  });

  it("sin técnica guardada (o solo una nota sin carencia que se lea), el calentamiento de siempre", async () => {
    const ia = vi.fn(async (x: EntradaDelPedido): Promise<ResultadoDelPedido> => {
      const verificacion = verificarPrincipal({ pedido: x.pedido, principal: "8x100Z2", contexto: null, nivel: x.nivel });
      return { ok: true, intentos: 1, costeUsd: null, propuesta: { principal: "8x100Z2", contexto: null, zonaDelResto: null, verificacion, escalera: null, violaciones: [], ok: true } };
    });
    const r = await proponer({} as never, { texto: "natación 3000 m Z2" }, { proponer: ia });
    expect(r.ok && r.data.propuesta?.lineas).toContain("1800 progresivo");
    const nota = { grupo: null, atleta: { nombre: "Ana", tecnica: { carencias: [], nota: "que disfrute" } } };
    const n = await proponer({} as never, { texto: "natación 3000 m Z2", tecnica: nota }, { proponer: ia });
    expect(n.ok && n.data.propuesta?.lineas).toContain("1800 progresivo");
    expect(n.ok && n.data.propuesta?.tecnica).toBe("Técnica: Ana");
  });

  it("si la IA falla sin propuesta, devuelve el motivo corto", async () => {
    const ia = vi.fn(async (): Promise<ResultadoDelPedido> => ({ ok: false, propuesta: null, error: "La IA no ha devuelto un entreno. Inténtalo de nuevo.", intentos: 1, costeUsd: null }));
    const r = await proponer({} as never, { texto: "2 h bici series Z4" }, { proponer: ia });
    expect(r.ok && r.data.tipo === "fallo" && r.data.error).toBe("La IA no ha devuelto un entreno. Inténtalo de nuevo.");
  });

  it("si la cadena no la baja a todos los niveles, vuelve como fallo con «sin derivar» (nunca la tabla vacía en silencio)", async () => {
    nivelesDeLaPropuesta.mockResolvedValueOnce({
      ok: true,
      data: [...Array.from({ length: 9 }, (_, i) => ({ nivel: i + 1, texto: null })), { nivel: 10, texto: "8x10’ PZ4 r=2’PZ2" }],
    });
    const ia = vi.fn(
      async (): Promise<ResultadoDelPedido> => ({
        ok: true,
        intentos: 1,
        costeUsd: 0.004,
        propuesta: {
          principal: "8x10’ PZ4 r=2’PZ2",
          contexto: null,
          zonaDelResto: null,
          verificacion: { ok: true, violaciones: [], medida: {} as never, marco: null, duplicadoDe: null },
          escalera: null,
          violaciones: [],
          ok: true,
        },
      }),
    );
    const r = await proponer({} as never, { texto: "2h30 bici series Z4" }, { proponer: ia });
    expect(r.ok && r.data.tipo).toBe("fallo");
    const p = r.ok ? r.data.propuesta : null;
    expect(p?.ok).toBe(false);
    expect(p?.violaciones.join()).toMatch(/sin derivar en N1–N9/);
  });

  it("con escalera, la tabla y «sin derivar» de CADA paso, no solo de la base", async () => {
    const baja = (t: string) => Array.from({ length: 10 }, (_, i) => ({ nivel: i + 1, texto: i === 9 ? t : `${t} N${i + 1}` }));
    const noBaja = (t: string) => [...Array.from({ length: 9 }, (_, i) => ({ nivel: i + 1, texto: null })), { nivel: 10, texto: t }];
    nivelesDeLaEscalera.mockResolvedValueOnce({ ok: true, data: [baja("2x4’"), baja("3x4’"), baja("4x4’"), noBaja("5x4’")] });
    const orden = [
      { papel: "descarga" as const, texto: "2x4’", volumen: 480, etiqueta: null },
      { papel: "base" as const, texto: "3x4’", volumen: 720, etiqueta: null },
      { papel: "carga" as const, texto: "4x4’", volumen: 960, etiqueta: "+1 rep" },
      { papel: "carga" as const, texto: "5x4’", volumen: 1200, etiqueta: "+1 rep" },
    ];
    const ia = vi.fn(
      async (): Promise<ResultadoDelPedido> => ({
        ok: true,
        intentos: 1,
        costeUsd: 0.004,
        propuesta: {
          principal: "3x4’",
          contexto: null,
          zonaDelResto: null,
          verificacion: { ok: true, violaciones: [], medida: {} as never, marco: null, duplicadoDe: null },
          escalera: { ok: true, violaciones: [], orden },
          violaciones: [],
          ok: true,
        },
      }),
    );
    const r = await proponer({} as never, { texto: "1h bici series Z4" }, { proponer: ia });
    expect(nivelesDeLaEscalera).toHaveBeenCalledWith(expect.anything(), expect.anything(), 10, ["2x4’", "3x4’", "4x4’", "5x4’"]);
    const p = r.ok ? r.data.propuesta : null;
    expect(p?.ok).toBe(false);
    expect(p?.violaciones).toEqual([expect.stringMatching(/^paso 3: sin derivar en N1–N9/)]);
    expect(p?.niveles).toEqual(baja("3x4’"));
    expect(p?.pasos.map((x) => x.niveles?.length)).toEqual([10, 10, 10, 10]);
  });
});
