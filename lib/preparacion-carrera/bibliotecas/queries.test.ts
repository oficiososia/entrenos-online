import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { BIBLIOTECA_DEL_SISTEMA } from "./biblioteca";
import {
  actualizarBiblioteca,
  anotarFirma,
  aprobarBiblioteca,
  asignarBibliotecaAlInforme,
  crearBiblioteca,
  leerBiblioteca,
  leerBibliotecaPorDefecto,
  leerBibliotecas,
  leerFirmaActiva,
  marcarPorDefecto,
  motivoDelFallo,
  retirarBiblioteca,
} from "./queries";

type Resultado = { data: unknown; error: { code?: string; message: string } | null };

/** Un cliente falso que apunta cada llamada y responde `resultado`. */
function cliente(resultado: Resultado) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "insert", "update", "maybeSingle", "single"]) {
    cadena[m] = (...a: unknown[]) => {
      llamadas.push([m, ...a]);
      return cadena;
    };
  }
  cadena.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resultado).then(ok, ko);
  const c = {
    from: (t: string) => (llamadas.push(["from", t]), cadena),
    rpc: (fn: string, args?: Record<string, unknown>) => (llamadas.push(["rpc", fn, args]), cadena),
  };
  return { llamadas, c };
}

const FILA = {
  id: "b1",
  coach_id: "c1",
  nombre: "Carga clásica",
  version: 3,
  estado: "aprobada",
  por_defecto: true,
  contenido: BIBLIOTECA_DEL_SISTEMA,
  firma_dn_nombre: null,
  firma_dn_colegio: null,
  firma_dn_numero: null,
  firma_dn_fecha: null,
  created_at: "2026-12-03T10:00:00Z",
  updated_at: "2026-12-03T10:00:00Z",
};
const SIN_TABLA = { code: "PGRST205", message: "Could not find the table 'public.bibliotecas_de_hidratos' in the schema cache" };

describe("leer", () => {
  it("la lista: sin el contenido, la por defecto primero, tipada", async () => {
    const { c, llamadas } = cliente({ data: [FILA], error: null });
    const r = await leerBibliotecas(c);
    expect(r).toEqual({
      ok: true,
      datos: [{ id: "b1", nombre: "Carga clásica", version: 3, estado: "aprobada", por_defecto: true, firma: null, created_at: FILA.created_at, updated_at: FILA.updated_at }],
    });
    expect(llamadas).toContainEqual(["from", "bibliotecas_de_hidratos"]);
    expect(llamadas.find((l) => l[0] === "select")![1]).not.toMatch(/contenido/);
    expect(llamadas).toContainEqual(["order", "por_defecto", { ascending: false }]);
  });

  it("sin la migración: «sin activar», nunca una lista vacía", async () => {
    const { c } = cliente({ data: null, error: SIN_TABLA });
    expect(await leerBibliotecas(c)).toEqual({ ok: false, sinActivar: true });
    expect(await leerBiblioteca(cliente({ data: null, error: { code: "42P01", message: 'relation "bibliotecas_de_hidratos" does not exist' } }).c, "b1")).toEqual({
      ok: false,
      sinActivar: true,
    });
    expect(await leerFirmaActiva(cliente({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }).c)).toEqual({ ok: false, sinActivar: true });
  });

  it("otro fallo no es «sin activar»", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await leerBibliotecas(cliente({ data: null, error: { code: "57014", message: "timeout" } }).c)).toEqual({ ok: false, sinActivar: false });
  });

  it("una, con su contenido y la firma entera; null si no es suya", async () => {
    const firmada = { ...FILA, firma_dn_nombre: "Laura", firma_dn_colegio: "CODINMA", firma_dn_numero: "1", firma_dn_fecha: "2026-11-30" };
    const r = await leerBiblioteca(cliente({ data: firmada, error: null }).c, "b1");
    expect(r).toMatchObject({ ok: true, datos: { coach_id: "c1", contenido: BIBLIOTECA_DEL_SISTEMA, firma: { nombre: "Laura", colegio: "CODINMA", numero: "1", fecha: "2026-11-30" } } });
    expect(await leerBiblioteca(cliente({ data: null, error: null }).c, "b9")).toEqual({ ok: true, datos: null });
  });

  it("la por defecto: aprobada y, desde el servidor, del entrenador que se pide", async () => {
    const { c, llamadas } = cliente({ data: FILA, error: null });
    await leerBibliotecaPorDefecto(c, "c1");
    expect(llamadas).toEqual(expect.arrayContaining([["eq", "por_defecto", true], ["eq", "estado", "aprobada"], ["eq", "coach_id", "c1"]]));
  });

  it("el interruptor de la firma", async () => {
    expect(await leerFirmaActiva(cliente({ data: false, error: null }).c)).toEqual({ ok: true, datos: false });
    expect(await leerFirmaActiva(cliente({ data: true, error: null }).c)).toEqual({ ok: true, datos: true });
  });
});

describe("escribir", () => {
  it("crear: solo nombre (recortado) y contenido; coach_id lo pone la base", async () => {
    const { c, llamadas } = cliente({ data: { ...FILA, estado: "borrador", version: 1 }, error: null });
    const r = await crearBiblioteca(c, { nombre: "  Carga clásica ", contenido: BIBLIOTECA_DEL_SISTEMA });
    expect(r).toMatchObject({ ok: true, datos: { estado: "borrador", version: 1 } });
    expect(llamadas).toContainEqual(["insert", { nombre: "Carga clásica", contenido: BIBLIOTECA_DEL_SISTEMA }]);
  });

  it("un nombre vacío o de más de 80 no llega a la base", async () => {
    const { c, llamadas } = cliente({ data: FILA, error: null });
    expect(await crearBiblioteca(c, { nombre: "   ", contenido: BIBLIOTECA_DEL_SISTEMA })).toEqual({ ok: false, sinActivar: false, motivo: "no_valida" });
    expect(await actualizarBiblioteca(c, "b1", { nombre: "x".repeat(81) })).toMatchObject({ motivo: "no_valida" });
    expect(await actualizarBiblioteca(c, "b1", {})).toMatchObject({ motivo: "no_valida" });
    expect(llamadas).toEqual([]);
  });

  it("actualizar, aprobar y retirar: un update de SU fila; sin fila (la RLS), «no encontrada»", async () => {
    const a = cliente({ data: FILA, error: null });
    await actualizarBiblioteca(a.c, "b1", { contenido: BIBLIOTECA_DEL_SISTEMA });
    expect(a.llamadas).toContainEqual(["update", { contenido: BIBLIOTECA_DEL_SISTEMA }]);
    expect(a.llamadas).toContainEqual(["eq", "id", "b1"]);
    const b = cliente({ data: FILA, error: null });
    await aprobarBiblioteca(b.c, "b1");
    expect(b.llamadas).toContainEqual(["update", { estado: "aprobada" }]);
    const r = cliente({ data: null, error: null });
    expect(await retirarBiblioteca(r.c, "de-otro")).toEqual({ ok: false, sinActivar: false, motivo: "no_encontrada" });
    expect(r.llamadas).toContainEqual(["update", { estado: "retirada" }]);
  });

  it("los fallos de la base, con su motivo", async () => {
    expect(await aprobarBiblioteca(cliente({ data: null, error: { code: "23514", message: 'violates check constraint "bibliotecas_de_hidratos_aprobada_con_contenido"' } }).c, "b1")).toEqual({
      ok: false,
      sinActivar: false,
      motivo: "no_valida",
    });
    expect(await crearBiblioteca(cliente({ data: null, error: SIN_TABLA }).c, { nombre: "x", contenido: BIBLIOTECA_DEL_SISTEMA })).toEqual({
      ok: false,
      sinActivar: true,
      motivo: "sin_activar",
    });
    expect(motivoDelFallo({ code: "42501", message: "biblioteca_hidratos: firma_no_activa" })).toBe("firma_no_activa");
    expect(motivoDelFallo({ code: "22023", message: "biblioteca_hidratos_por_defecto: no_aprobada" })).toBe("no_aprobada");
    expect(motivoDelFallo({ code: "42501", message: "biblioteca_hidratos_por_defecto: no_es_tuyo" })).toBe("no_es_tuya");
    expect(motivoDelFallo({ code: "54000", message: "biblioteca_hidratos: demasiadas" })).toBe("demasiadas");
    expect(motivoDelFallo({ code: "22023", message: "informe_biblioteca: no_valida" })).toBe("no_valida");
  });

  it("la por defecto y la del informe, por RPC (null las quita)", async () => {
    const d = cliente({ data: "b1", error: null });
    expect(await marcarPorDefecto(d.c, "b1")).toEqual({ ok: true, datos: "b1" });
    expect(d.llamadas).toContainEqual(["rpc", "biblioteca_hidratos_por_defecto", { p_biblioteca: "b1" }]);
    expect(await marcarPorDefecto(cliente({ data: null, error: null }).c, null)).toEqual({ ok: true, datos: null });
    const i = cliente({ data: null, error: null });
    expect(await asignarBibliotecaAlInforme(i.c, "i1", null)).toEqual({ ok: true, datos: null });
    expect(i.llamadas).toContainEqual(["rpc", "informe_biblioteca_asignar", { p_informe: "i1", p_biblioteca: null }]);
  });

  it("la firma: entera y recortada; a medias no llega; null la quita", async () => {
    const f = cliente({ data: FILA, error: null });
    await anotarFirma(f.c, "b1", { nombre: " Laura ", colegio: "CODINMA", numero: "AND-1", fecha: "2026-11-30" });
    expect(f.llamadas).toContainEqual(["update", { firma_dn_nombre: "Laura", firma_dn_colegio: "CODINMA", firma_dn_numero: "AND-1", firma_dn_fecha: "2026-11-30" }]);
    const m = cliente({ data: FILA, error: null });
    expect(await anotarFirma(m.c, "b1", { nombre: "Laura", colegio: "", numero: "1", fecha: "2026-11-30" })).toMatchObject({ motivo: "no_valida" });
    expect(m.llamadas).toEqual([]);
    const q = cliente({ data: FILA, error: null });
    await anotarFirma(q.c, "b1", null);
    expect(q.llamadas).toContainEqual(["update", { firma_dn_nombre: null, firma_dn_colegio: null, firma_dn_numero: null, firma_dn_fecha: null }]);
  });
});
