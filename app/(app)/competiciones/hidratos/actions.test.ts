/**
 * Las actions de `/competiciones/hidratos` son FINAS: validan con `validarBiblioteca` (con el
 * catálogo como lista negra) y escriben con `bibliotecas/queries.ts`. Aquí: lo que no vale no
 * se escribe; editar el contenido de una aprobada la devuelve a borrador (decisión del dueño);
 * el buscador encuentra «arroz» (y «platano» sin tilde) y, sin la migración 53, «sin activar».
 * La sesión, la base y las consultas, de mentira.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BIBLIOTECA_DEL_SISTEMA } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import type { BibliotecaGuardada } from "@/lib/preparacion-carrera/bibliotecas/queries";

const q = vi.hoisted(() => ({
  leerBiblioteca: vi.fn(),
  actualizarBiblioteca: vi.fn(),
  volverABorrador: vi.fn(),
  aprobarBiblioteca: vi.fn(),
  crearBiblioteca: vi.fn(),
  retirarBiblioteca: vi.fn(),
  marcarPorDefecto: vi.fn(),
  anotarFirma: vi.fn(),
}));
const base = vi.hoisted(() => ({ from: vi.fn() }));
const productos = vi.hoisted(() => ({ leer: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => base) }));
vi.mock("@/lib/preparacion-carrera/motor/queries", () => ({ leerTablaDeProductos: (...a: unknown[]) => productos.leer(...a) }));
vi.mock("@/lib/preparacion-carrera/bibliotecas/queries", () => q);

import { aprobarBibliotecaAction, buscarAlimentosAction, crearBibliotecaAction, guardarBibliotecaAction } from "./actions";

const ID = "00000000-0000-4000-8000-0000000000b1";
const guardada = (o: Partial<BibliotecaGuardada> = {}): BibliotecaGuardada => ({
  id: ID,
  coach_id: "coach",
  nombre: "Ideas de Borja",
  version: 3,
  estado: "aprobada",
  por_defecto: true,
  firma: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
  contenido: structuredClone(BIBLIOTECA_DEL_SISTEMA),
  ...o,
});
const otroContenido = () => {
  const b = structuredClone(BIBLIOTECA_DEL_SISTEMA);
  b.plantillas.cena = [["arroz", "pan"]];
  return b;
};

beforeEach(() => {
  vi.clearAllMocks();
  productos.leer.mockResolvedValue({ ok: true, datos: [{ marca: "HSN", nombre: "Evogel (Limón)" }] });
});

describe("guardar", () => {
  it("otro contenido en una aprobada: se guarda y vuelve a borrador", async () => {
    q.leerBiblioteca.mockResolvedValue({ ok: true, datos: guardada() });
    q.actualizarBiblioteca.mockResolvedValue({ ok: true, datos: guardada({ version: 4 }) });
    q.volverABorrador.mockResolvedValue({ ok: true, datos: guardada({ version: 4, estado: "borrador", por_defecto: false }) });
    const r = await guardarBibliotecaAction(ID, { nombre: "Ideas de Borja", contenido: otroContenido() });
    expect(r).toMatchObject({ ok: true, datos: { estado: "borrador", version: 4 } });
    expect(q.actualizarBiblioteca).toHaveBeenCalledWith(base, ID, expect.objectContaining({ contenido: otroContenido() }));
    expect(q.volverABorrador).toHaveBeenCalledWith(base, ID);
  });

  it("solo el nombre: sigue aprobada y no manda el contenido", async () => {
    q.leerBiblioteca.mockResolvedValue({ ok: true, datos: guardada() });
    q.actualizarBiblioteca.mockResolvedValue({ ok: true, datos: guardada({ nombre: "Otra" }) });
    await guardarBibliotecaAction(ID, { nombre: "Otra", contenido: structuredClone(BIBLIOTECA_DEL_SISTEMA) });
    expect(q.actualizarBiblioteca).toHaveBeenCalledWith(base, ID, { nombre: "Otra" });
    expect(q.volverABorrador).not.toHaveBeenCalled();
  });

  it("lo que no vale no se escribe: «menú», kcal o un producto del catálogo", async () => {
    q.leerBiblioteca.mockResolvedValue({ ok: true, datos: guardada({ estado: "borrador" }) });
    for (const texto of ["{x} g de pasta del menú", "{x} g de arroz (kcal)", "{x} g de evogel"]) {
      const b = structuredClone(BIBLIOTECA_DEL_SISTEMA);
      b.alimentos[0] = { ...b.alimentos[0]!, texto };
      const r = await guardarBibliotecaAction(ID, { nombre: "x", contenido: b });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toBe("no_valida");
    }
    expect(q.actualizarBiblioteca).not.toHaveBeenCalled();
  });

  it("una retirada no se edita; sin la migración, «sin activar»", async () => {
    q.leerBiblioteca.mockResolvedValueOnce({ ok: true, datos: guardada({ estado: "retirada" }) });
    expect(await guardarBibliotecaAction(ID, { nombre: "x", contenido: otroContenido() })).toEqual({ ok: false, motivo: "no_valida" });
    q.leerBiblioteca.mockResolvedValueOnce({ ok: false, sinActivar: true });
    expect(await guardarBibliotecaAction(ID, { nombre: "x", contenido: otroContenido() })).toEqual({ ok: false, motivo: "sin_activar" });
    expect(q.actualizarBiblioteca).not.toHaveBeenCalled();
  });
});

describe("crear y aprobar", () => {
  it("nueva: copia validada de la del sistema", async () => {
    q.crearBiblioteca.mockResolvedValue({ ok: true, datos: guardada({ estado: "borrador", version: 1 }) });
    expect(await crearBibliotecaAction("Nueva")).toEqual({ ok: true, datos: ID });
    expect(q.crearBiblioteca).toHaveBeenCalledWith(base, { nombre: "Nueva", contenido: BIBLIOTECA_DEL_SISTEMA });
  });

  it("aprobar vuelve a validar lo guardado", async () => {
    const malo = structuredClone(BIBLIOTECA_DEL_SISTEMA);
    malo.alimentos[0] = { ...malo.alimentos[0]!, texto: "{x} g de arroz de tu dieta" };
    q.leerBiblioteca.mockResolvedValue({ ok: true, datos: guardada({ estado: "borrador", contenido: malo }) });
    const r = await aprobarBibliotecaAction(ID);
    expect(r.ok).toBe(false);
    expect(q.aprobarBiblioteca).not.toHaveBeenCalled();
  });
});

describe("buscar alimentos (USDA)", () => {
  /** Una consulta de mentira que recuerda el filtro y devuelve `respuesta`. */
  function consulta(respuesta: { data: unknown; error: unknown }) {
    const filtros: string[] = [];
    const c = {
      select: () => c,
      or: (f: string) => (filtros.push(f), c),
      order: () => c,
      limit: () => Promise.resolve(respuesta),
    };
    base.from.mockReturnValue(c);
    return filtros;
  }

  it("«arroz» encuentra el arroz (no «Barritas») y los gramos los calcula el código", async () => {
    const filtros = consulta({
      data: [
        { fdc_id: 2, conjunto: "SR Legacy 2018-04", nombre_es: "Pan de arroz", nombre_en: "Rice bread", categoria: "panaderia", hidratos_100: "40.10", fibra_alta: false, unidad: "g" },
        { fdc_id: 1, conjunto: "SR Legacy 2018-04", nombre_es: "Arroz blanco, crudo", nombre_en: "Rice, white, raw", categoria: "cereal", hidratos_100: "78.90", fibra_alta: false, unidad: "g" },
      ],
      error: null,
    });
    const r = await buscarAlimentosAction("arroz");
    expect(base.from).toHaveBeenCalledWith("alimentos_de_referencia");
    expect(filtros).toEqual(["nombre_es.ilike.%_rr_z%,nombre_en.ilike.%arroz%"]);
    expect(r.ok && r.alimentos.map((f) => [f.nombre_es, f.hidratos_100])).toEqual([
      ["Arroz blanco, crudo", 78.9],
      ["Pan de arroz", 40.1],
    ]);
  });

  it("sin tilde y por el nombre en inglés", async () => {
    consulta({ data: [{ fdc_id: 3, conjunto: "SR Legacy 2018-04", nombre_es: "Plátano, crudo", nombre_en: "Bananas, raw", categoria: "fruta", hidratos_100: 20.2, fibra_alta: false, unidad: "g" }], error: null });
    expect((await buscarAlimentosAction("platano")).ok && true).toBe(true);
    const r = await buscarAlimentosAction("banana");
    expect(r.ok && r.alimentos[0]?.nombre_es).toBe("Plátano, crudo");
  });

  it("sin la tabla (migración 53): «sin activar», nunca una lista vacía", async () => {
    consulta({ data: null, error: { code: "42P01", message: 'relation "alimentos_de_referencia" does not exist' } });
    expect(await buscarAlimentosAction("arroz")).toEqual({ ok: false, sinActivar: true });
  });

  it("menos de dos letras: no pregunta a la base", async () => {
    expect(await buscarAlimentosAction(" a ")).toEqual({ ok: true, alimentos: [] });
    expect(base.from).not.toHaveBeenCalled();
  });
});
