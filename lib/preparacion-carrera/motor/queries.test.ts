import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  adultoDesde,
  leerBandeja,
  leerCatalogoDeProductos,
  leerEntornoDeLaCarrera,
  leerProductosPorId,
  leerPendientes,
  leerTablaDeProductos,
  leerSolicitudesDeMisAtletas,
  type FilaDeLaBandeja,
} from "./queries";
import { cuentasPorGrupo, esPendiente, estaEnElGrupo, filasDeLaBusqueda, filasDelGrupo, llegoALaPersona, pestanaDe, porEnviarPorCorreo, viaDeLaEntrega } from "./bandeja";

// La fase de la bandeja la prueba `ciclo.test.ts` (vive en `motor/ciclo.ts`); aquí, las pestañas.
describe("lo pendiente (D10)", () => {
  it("pendiente = lo que suman las pestañas «Por revisar» y «Solicitados»", () => {
    expect(esPendiente("solicitado")).toBe(true);
    expect(esPendiente("d7_por_revisar")).toBe(true);
    expect(esPendiente("generando")).toBe(true);
    expect(esPendiente("error")).toBe(true);
    expect(esPendiente("entregado")).toBe(false);
    expect(esPendiente("rechazado")).toBe(false);
  });
});

const fila = (id: string, fase: FilaDeLaBandeja["fase"], dias: number | null, tipo: FilaDeLaBandeja["tipo"] = "personal"): FilaDeLaBandeja => ({
  id,
  tipo,
  destinatario: { tipo: "atleta", nombre: id },
  origen: "nexo",
  carrera: { id: null, nombre: id, fecha: null, ciudad: null },
  dias,
  fase,
  abierta: null,
  vigente: null,
  enmiendas: 0,
  conflictos: 0,
  d7_modo: null,
  entregado_at: null,
  aprobacion: null,
  canales: [],
});

describe("las pestañas y el orden (§5.1)", () => {
  const filas = [fila("a", "borrador", 40), fila("b", "d7_por_revisar", 6), fila("c", "solicitado", 3), fila("d", "entregado", 2), fila("e", "borrador", 5), fila("g", "aprobado", 9, "guia"), fila("p", "borrador", -3)];

  it("«Por revisar» por días a la carrera dentro de cada fase; las pasadas al final", () => {
    expect(filasDelGrupo(filas, "por_revisar").map((f) => f.id)).toEqual(["b", "e", "a", "p"]);
  });

  it("cuentas por pestaña y guías aparte", () => {
    expect(cuentasPorGrupo(filas)).toMatchObject({ por_revisar: 4, solicitados: 1, aprobados: 1, entregados: 1, guias: 1, todo: 7 });
    expect(filasDelGrupo(filas, "guias").map((f) => f.id)).toEqual(["g"]);
  });
  it("QA 2.3: el buscador busca en TODAS las pestañas y cada fila sabe en cuál está", () => {
    const conNombre = [...filas, { ...fila("x", "entregado", 20), destinatario: { tipo: "atleta" as const, nombre: "Carla Retorno" } }];
    expect(filasDeLaBusqueda(conNombre, "por_revisar", "").map((f) => f.id)).toEqual(["b", "e", "a", "p"]);
    const halladas = filasDeLaBusqueda(conNombre, "por_revisar", "carla");
    expect(halladas.map((f) => f.id)).toEqual(["x"]);
    expect(estaEnElGrupo(halladas[0]!, "por_revisar")).toBe(false);
    expect(pestanaDe(halladas[0]!)).toBe("entregados");
    expect(pestanaDe(fila("r", "rechazado", 1))).toBe("todo");
    expect(estaEnElGrupo(fila("g", "aprobado", 9, "guia"), "guias")).toBe(true);
  });
});

describe("QA 3.4: las peticiones de Nexo, para rellenar «Lanzar»", () => {
  it("solo las de Nexo con respuestas válidas", async () => {
    const filtros: string[] = [];
    const consulta = {
      select: () => consulta,
      eq: (c: string, v: string) => (filtros.push(`${c}=${v}`), consulta),
      not: (c: string) => (filtros.push(`${c} no nulo`), consulta),
      then: (ok: (r: unknown) => void) =>
        ok({
          data: [
            { athlete_id: "a1", catalogo_id: "c1", solicitud: { objetivo: "terminar", tiempo_objetivo_min: 210 } },
            { athlete_id: "a2", catalogo_id: "c1", solicitud: { objetivo: "ganar" } },
            { athlete_id: "a3", catalogo_id: "c2", solicitud: {} },
          ],
          error: null,
        }),
    };
    const r = await leerSolicitudesDeMisAtletas({ from: () => consulta } as never);
    expect(filtros).toEqual(["origen=nexo", "athlete_id no nulo", "solicitud no nulo"]);
    expect(r).toEqual({ ok: true, datos: [{ athleteId: "a1", catalogoId: "c1", respuestas: { objetivo: "terminar", tiempo_objetivo_min: 210 } }] });
  });
});

describe("adultoDesde", () => {
  it("cuenta los años cumplidos", () => {
    expect(adultoDesde("2008-11-28", "2026-11-28")).toBe(true);
    expect(adultoDesde("2008-11-29", "2026-11-28")).toBe(false);
    expect(adultoDesde(null)).toBeNull();
  });
});

function cliente(porTabla: Record<string, { data: unknown; error: { code?: string; message: string } | null }>) {
  const llamadas: Array<[string, ...unknown[]]> = [];
  return {
    llamadas,
    c: {
      from: (t: string) => {
        llamadas.push(["from", t]);
        const cadena: Record<string, unknown> = {};
        for (const m of ["select", "eq", "in", "is", "order", "limit", "not", "gte"]) {
          cadena[m] = (...a: unknown[]) => {
            llamadas.push([m, ...a]);
            return cadena;
          };
        }
        cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve(porTabla[t] ?? { data: [], error: null }).then(ok);
        return cadena;
      },
    },
  };
}

describe("las lecturas", () => {
  it("sin la migración del motor, «sin activar» (nunca «no hay nada»)", async () => {
    const { c } = cliente({ informes_carrera: { data: null, error: { code: "42703", message: 'column informes_carrera.coach_id does not exist' } } });
    expect(await leerBandeja(c, "2026-11-28")).toEqual({ ok: false, sinActivar: true });
    expect(await leerPendientes(c)).toBeNull();
  });

  it("la bandeja une expediente, versiones, enmiendas, carrera y atleta; solo lee", async () => {
    const { c, llamadas } = cliente({
      informes_carrera: {
        data: [{ id: "i1", athlete_id: "a1", catalogo_id: "k1", estado: "pendiente", version: 1, version_borrador: 2, tipo: "personal", origen: "nexo", solicitado_at: "2026-11-27T10:00:00Z", entradas: {} }],
        error: null,
      },
      informes_carrera_versiones: { data: [{ informe_id: "i1", n: 2, estado: "en_revision", motivo: "solicitud" }], error: null },
      informes_carrera_enmiendas: { data: [{ informe_id: "i1", conflicto_en: 2 }, { informe_id: "i1", conflicto_en: null }], error: null },
      athletes: { data: [{ id: "a1", first_name: "Ana", last_name: "R." }], error: null },
      carreras_catalogo: { data: [{ id: "k1", nombre: "Maratón de Sevilla", fecha: "2026-12-04", ciudad: "Sevilla" }], error: null },
    });
    const r = await leerBandeja(c, "2026-11-28");
    expect(r).toMatchObject({ ok: true, datos: [{ id: "i1", fase: "en_revision", abierta: 2, enmiendas: 2, conflictos: 1, dias: 6, destinatario: { nombre: "Ana R." }, carrera: { nombre: "Maratón de Sevilla" } }] });
    expect(llamadas.some(([m]) => ["insert", "update", "delete", "upsert", "rpc"].includes(m))).toBe(false);
  });

  it("QA 29-nov: el canal de lo entregado sigue la regla de `informe_entregar` (Nexo sin avisos SÍ llegó; correo sin proveedor, no)", async () => {
    expect(llegoALaPersona("nexo", "sin_suscripcion")).toBe(true);
    expect(llegoALaPersona("nexo", "fallo")).toBe(true);
    expect(llegoALaPersona("pdf", "ok")).toBe(true);
    expect(llegoALaPersona("correo", "sin_proveedor")).toBe(false);
    expect(llegoALaPersona("correo", "ok")).toBe(true);

    const { c } = cliente({
      informes_carrera: { data: [{ id: "i1", athlete_id: "a1", estado: "listo", version: 1, tipo: "personal", entregado_at: "2026-11-29T12:00:00Z", entradas: {} }], error: null },
      informes_carrera_versiones: { data: [{ informe_id: "i1", n: 1, estado: "entregada", motivo: "solicitud", aprobacion: "manual" }], error: null },
      informes_carrera_enmiendas: { data: [], error: null },
      informes_carrera_entregas: { data: [{ informe_id: "i1", version_n: 1, canal: "nexo", resultado: "sin_suscripcion" }], error: null },
      athletes: { data: [{ id: "a1", first_name: "Carla", last_name: "R." }], error: null },
    });
    const r = await leerBandeja(c, "2026-11-29");
    expect(r).toMatchObject({ ok: true, datos: [{ id: "i1", fase: "entregado", canales: ["nexo"] }] });
  });

  it("migración 44: «Marcar como enviado por correo» llega y sale en «Entregados» como «Correo (lo envió el entrenador)»", async () => {
    expect(llegoALaPersona("correo", "enviado_por_entrenador")).toBe(true);
    expect(viaDeLaEntrega("correo", "enviado_por_entrenador")).toBe("correo_del_entrenador");
    expect(viaDeLaEntrega("correo", "ok")).toBe("correo");
    expect(viaDeLaEntrega("pdf", "ok")).toBe("pdf");

    const { c } = cliente({
      informes_carrera: { data: [{ id: "g1", athlete_id: null, coach_id: "c1", catalogo_id: "k1", estado: "listo", version: 1, tipo: "guia", entregado_at: "2026-12-01T12:00:00Z", entradas: {} }], error: null },
      informes_carrera_versiones: { data: [{ informe_id: "g1", n: 1, estado: "entregada", motivo: "solicitud", aprobacion: "manual" }], error: null },
      informes_carrera_enmiendas: { data: [], error: null },
      informes_carrera_entregas: { data: [{ informe_id: "g1", version_n: 1, canal: "correo", resultado: "enviado_por_entrenador" }], error: null },
      carreras_catalogo: { data: [{ id: "k1", nombre: "Maratón de Sevilla", fecha: "2026-12-04", ciudad: "Sevilla" }], error: null },
    });
    const r = await leerBandeja(c, "2026-12-01");
    expect(r).toMatchObject({ ok: true, datos: [{ id: "g1", fase: "entregado", canales: ["correo_del_entrenador"] }] });
    if (!r.ok) throw new Error("bandeja");
    expect(porEnviarPorCorreo(r.datos[0]!)).toBe(false);
  });

  it("«por enviar»: aprobado y por correo (una petición o una guía) hasta que lo marca; un atleta o un externo, no", () => {
    // Una petición pública ya no va por correo (migración 41): «En su enlace».
    expect(porEnviarPorCorreo({ fase: "aprobado", tipo: "personal", destinatario: { tipo: "peticion", nombre: "x" } })).toBe(false);
    expect(porEnviarPorCorreo({ fase: "aprobado", tipo: "guia", destinatario: { tipo: "guia", nombre: "x" } })).toBe(true);
    expect(porEnviarPorCorreo({ fase: "entregado", tipo: "personal", destinatario: { tipo: "peticion", nombre: "x" } })).toBe(false);
    expect(porEnviarPorCorreo({ fase: "aprobado", tipo: "personal", destinatario: { tipo: "atleta", nombre: "x" } })).toBe(false);
    expect(porEnviarPorCorreo({ fase: "aprobado", tipo: "personal", destinatario: { tipo: "externo", nombre: "x" } })).toBe(false);
  });

  it("QA 29-nov (qa2-10): tres borradores y una petición = 4 en el menú = «Por revisar 3» + «Solicitados 1»", async () => {
    const datos = {
      informes_carrera: {
        data: [
          { id: "carla", estado: "pendiente", version_borrador: 1, solicitado_at: "2026-11-29T11:51:00Z", entradas: {} },
          { id: "externo", estado: "pendiente", version_borrador: 1, solicitado_at: "2026-11-29T11:52:00Z", entradas: {} },
          { id: "mallorca", estado: "pendiente", version_borrador: 1, solicitado_at: "2026-11-29T11:53:00Z", tipo: "guia", entradas: {} },
          { id: "valencia", estado: "pendiente", solicitado_at: "2026-11-29T10:00:00Z", tipo: "guia", entradas: {} },
        ],
        error: null,
      },
      informes_carrera_versiones: {
        data: ["carla", "externo", "mallorca"].map((id) => ({ informe_id: id, n: 1, estado: "borrador", motivo: "solicitud" })),
        error: null,
      },
    };
    const bandeja = await leerBandeja(cliente(datos).c, "2026-11-29");
    const cuentas = cuentasPorGrupo(bandeja.ok ? bandeja.datos : []);
    expect(cuentas).toMatchObject({ por_revisar: 3, solicitados: 1 });
    expect(await leerPendientes(cliente(datos).c)).toBe(4);
  });

  it("el contador cuenta lo abierto y las peticiones sin atender", async () => {
    const { c } = cliente({
      informes_carrera: {
        data: [
          { id: "1", estado: "pendiente", version_borrador: 1 },
          { id: "2", estado: "pendiente", solicitado_at: "2026-11-27T10:00:00Z" },
          { id: "3", estado: "listo", solicitado_at: "2026-11-01T10:00:00Z", entregado_at: "2026-11-02T10:00:00Z" },
          { id: "4", estado: "pendiente", solicitado_at: "2026-11-27T10:00:00Z", rechazado_at: "2026-11-27T11:00:00Z" },
        ],
        error: null,
      },
      informes_carrera_versiones: { data: [{ informe_id: "1", n: 1, estado: "borrador", motivo: "solicitud" }], error: null },
    });
    expect(await leerPendientes(c)).toBe(2);
  });

  it("el contador del menú y la bandeja cuentan lo mismo (un error con otra versión más nueva no cuenta como error)", async () => {
    const datos = {
      informes_carrera: {
        data: [
          // v2 falló, v3 se entregó: no espera nada (antes, `version_borrador` en la 2 lo contaba).
          { id: "e", estado: "listo", version: 3, version_borrador: 2, solicitado_at: "2026-11-01T10:00:00Z", entregado_at: "2026-11-03T10:00:00Z", entradas: {} },
          // v1 falló y v2 se descartó a mano: no es «Error»; sin nada entregado, vuelve a «Solicitado».
          { id: "d", estado: "pendiente", version_borrador: 1, entradas: {} },
          // v1 falló y v2 está entregada y vigente.
          { id: "f", estado: "listo", version: 2, version_borrador: 1, entregado_at: "2026-11-04T10:00:00Z", entradas: {} },
          // Generando: está en «Por revisar».
          { id: "g", estado: "pendiente", version_borrador: 1, solicitado_at: "2026-11-27T10:00:00Z", entradas: {} },
          // Lanzado por el entrenador, sin versión aún: «Solicitado».
          { id: "s", estado: "pendiente", entradas: {} },
          // La última falló: «Error».
          { id: "x", estado: "pendiente", version_borrador: 1, entradas: {} },
        ],
        error: null,
      },
      informes_carrera_versiones: {
        data: [
          { informe_id: "e", n: 1, estado: "sustituida", motivo: "solicitud" },
          { informe_id: "e", n: 2, estado: "error", motivo: "regenerar" },
          { informe_id: "e", n: 3, estado: "entregada", motivo: "regenerar", aprobacion: "manual" },
          { informe_id: "f", n: 1, estado: "error", motivo: "solicitud" },
          { informe_id: "f", n: 2, estado: "entregada", motivo: "regenerar", aprobacion: "manual" },
          { informe_id: "d", n: 1, estado: "error", motivo: "solicitud" },
          { informe_id: "d", n: 2, estado: "descartada", motivo: "regenerar" },
          { informe_id: "g", n: 1, estado: "generando", motivo: "solicitud" },
          { informe_id: "x", n: 1, estado: "error", motivo: "solicitud" },
        ],
        error: null,
      },
    };
    const bandeja = await leerBandeja(cliente(datos).c, "2026-11-28");
    expect(bandeja.ok).toBe(true);
    const filas = bandeja.ok ? bandeja.datos : [];
    expect(Object.fromEntries(filas.map((f) => [f.id, f.fase]))).toEqual({ e: "entregado", f: "entregado", d: "solicitado", g: "generando", s: "solicitado", x: "error" });
    const cuentas = cuentasPorGrupo(filas);
    expect(await leerPendientes(cliente(datos).c)).toBe(cuentas.por_revisar + cuentas.solicitados);
    expect(await leerPendientes(cliente(datos).c)).toBe(4);
  });
});

describe("el entorno de la carrera (público: también el cron)", () => {
  it("el entorno: filas tipadas; sin la tabla, «sin activar»", async () => {
    const fila = { tipo: "hotel", nombre: "Hotel", lat: 37.4, lon: -6, distancia_m: 200, referencia: "salida", datos: {} };
    const hecho = (resultado: unknown) => {
      const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => q, limit: async () => resultado };
      return { from: () => q };
    };
    expect(await leerEntornoDeLaCarrera(hecho({ data: [fila, { tipo: "bar" }], error: null }), "x")).toMatchObject({ ok: true, datos: [{ nombre: "Hotel" }] });
    expect(await leerEntornoDeLaCarrera(hecho({ data: null, error: { code: "PGRST205", message: "Could not find the table" } }), "x")).toEqual({ ok: false, sinActivar: true });
  });

  it("el entorno: la última carga de cada tipo y, si hay filas desde la salida, sin las de la sede", async () => {
    const f = (nombre: string, actualizado_at: string, referencia: string) => ({ tipo: "hotel", nombre, lat: 37.4, lon: -6, distancia_m: 200, referencia, actualizado_at, datos: {} });
    const q: Record<string, unknown> = { select: () => q, eq: () => q, order: () => q };
    q.limit = async () => ({
      data: [f("Viejo desde la sede", "2026-11-20T10:00:00+00:00", "sede"), f("Nuevo", "2026-11-28T10:00:00+00:00", "salida"), f("Nuevo sede", "2026-11-28T10:00:00+00:00", "sede")],
      error: null,
    });
    const r = await leerEntornoDeLaCarrera({ from: () => q }, "x");
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.datos.map((l) => l.nombre)).toEqual(["Nuevo"]);
  });
});

describe("el catálogo de productos (NUTRICION-TOMAS §1.1)", () => {
  const ficha = (id: string, o: Record<string, unknown> = {}) => ({
    id,
    clave: "gel",
    marca: "Marca",
    nombre: "Gel",
    tipo: "gel",
    hidratos_g: "25.0",
    cafeina_mg: 0,
    sodio_mg: 20,
    sodio_origen: "etiqueta",
    verificado: true,
    fuente_url: "https://ejemplo.org",
    verificado_at: "2026-11-29",
    activo: true,
    ...o,
  });
  const A = "00000000-0000-4000-8000-000000000001";

  it("por id: sin ids no pregunta; con ids, UNA consulta `in` (sin repetir, en minúsculas) y los numeric de texto pasan a número", async () => {
    const vacio = cliente({});
    expect(await leerProductosPorId(vacio.c, [])).toEqual({ ok: true, datos: [] });
    expect(vacio.llamadas).toEqual([]);
    const { c, llamadas } = cliente({ productos_nutricion: { data: [ficha(A), { id: "roto" }], error: null } });
    const r = await leerProductosPorId(c, [A, A.toUpperCase()]);
    expect(r).toMatchObject({ ok: true, datos: [{ id: A, hidratos_g: 25 }] });
    expect(llamadas.filter((l) => l[0] === "from")).toEqual([["from", "productos_nutricion"]]);
    expect(llamadas.find((l) => l[0] === "in")).toEqual(["in", "id", [A]]);
  });

  it("el de los selectores: solo los activos, por marca y nombre; sin la tabla, «sin activar»", async () => {
    const { c, llamadas } = cliente({ productos_nutricion: { data: [ficha(A), ficha("00000000-0000-4000-8000-000000000002", { activo: false })], error: null } });
    const r = await leerCatalogoDeProductos(c);
    expect(r.ok && r.datos.map((p) => p.id)).toEqual([A]);
    expect(llamadas).toContainEqual(["eq", "activo", true]);
    expect(await leerCatalogoDeProductos(cliente({ productos_nutricion: { data: null, error: { code: "PGRST205", message: "Could not find the table" } } }).c)).toEqual({ ok: false, sinActivar: true });
  });

  it("pide las columnas de la variante; sin la migración de las variantes (42703), repite sin ellas y no se queda sin catálogo", async () => {
    const pedidas: string[] = [];
    const c = {
      from: () => {
        let columnas = "";
        const cadena: Record<string, unknown> = {};
        for (const m of ["eq", "in", "order", "limit"]) cadena[m] = () => cadena;
        cadena.select = (x: string) => {
          columnas = x;
          pedidas.push(x);
          return cadena;
        };
        cadena.then = (ok: (v: unknown) => unknown) =>
          Promise.resolve(
            columnas.includes("sabores")
              ? { data: null, error: { code: "42703", message: "column productos_nutricion.producto does not exist" } }
              : { data: [ficha(A)], error: null },
          ).then(ok);
        return cadena;
      },
    };
    const r = await leerCatalogoDeProductos(c);
    expect(r.ok && r.datos.map((p) => [p.id, p.producto, p.sabores])).toEqual([[A, null, []]]);
    expect(pedidas).toHaveLength(2);
    expect(pedidas[0]).toContain("producto, sabor, sabores, color");
    expect(pedidas[1]).not.toContain("sabores");
  });

  it("la tabla completa: también las inactivas, con la variante", async () => {
    const { c, llamadas } = cliente({
      productos_nutricion: { data: [ficha(A, { producto: "Liquid Gel", sabor: null, sabores: ["naranja", "limón"], color: "#f28c28" }), ficha("00000000-0000-4000-8000-000000000002", { activo: false })], error: null },
    });
    const r = await leerTablaDeProductos(c);
    expect(r.ok && r.datos.map((p) => [p.producto, p.sabores, p.activo])).toEqual([
      ["Liquid Gel", ["naranja", "limón"], true],
      [null, [], false],
    ]);
    expect(llamadas.some((l) => l[0] === "eq")).toBe(false);
  });
});
