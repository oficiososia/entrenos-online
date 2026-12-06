import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { catalogoDesdeJson } from "./catalogo-desde-json";
import ENTORNO from "./entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "./entorno-del-informe";
import { claseDe } from "./estrategia-avituallamientos";
import { horariosQueSeVen, nombreVisibleDelEntrenador, puntosDelMapaDe } from "./guia-carrera";
import { guiaParaLaApp } from "./guia-de-la-version";
import { htmlDeLaGuiaEnLaApp } from "./guia-html";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import {
  desnivelDePortada,
  enElOrdenDeLaGuia,
  enlaceDeCorreo,
  enlaceDeWhatsapp,
  estructuraAprobadaDe,
  estructuraDelBorradorDe,
  MARCA_DEL_BORRADOR,
  guiaDeLaCarrera,
  HOJAS_DE_LA_GUIA,
  HOJAS_NUMERADAS,
  marcaDelEntrenador,
  normasEnOtraHoja,
  perfilDeLaRuta,
  productosDeLaOrganizacion,
  renglonesDelMaterial,
  RENGLONES_DE_LA_HOJA_DE_MATERIAL,
  vueltasEnTexto,
  type EstructuraDeLaGuia,
  type ExpedienteDeLaGuia,
  type LectorDeHorario,
  type OpcionesDeLaGuia,
  type VersionDeLaGuia,
} from "./guia-carrera";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "./modelo";
import { prepararPorReglas, usaPrevision } from "./motor/preparar";
import { diasEnTexto } from "./motor/redaccion";
import { posicionDeLectura } from "./motor/secciones";
import type { AltimetriaDelTramo } from "./perfil/altimetria";
import { codificarTrazado } from "./mapa/trazado";

/*
 * LA GUÍA PINTA LA ESTRUCTURA DEL MOTOR (MOTOR-UNICO.md §2.5, D7): aquí la
 * estructura la hace el motor POR REGLAS con los datos de muestra (Sevilla
 * 2027: catálogo y logística reales, lugares inventados), como la haría
 * Competiciones, y el expediente es simulado (sin base). Las plantillas, los
 * rasgos y los marcadores se prueban en `motor/redaccion.test.ts`.
 */

function sevilla(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const lugares = (): LugarDelEntorno[] => (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

const HOY = "2026-11-28";
const estructura = (o: { hoy?: string; prevision?: ClimaDelInforme | null; entorno?: LugarDelEntorno[] } = {}): EstructuraDeLaGuia =>
  prepararPorReglas({ carrera: sevilla(), alcance: "generico", respuestas: {}, adulto: null, prevision: o.prevision ?? null, entorno: o.entorno ?? lugares(), hoy: o.hoy ?? HOY });

/** Un lector de horarios de mentira: abre los sábados y cierra los domingos. */
const lector: LectorDeHorario = (_t, fecha) =>
  new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0
    ? { estado: "cerrado", franjas: [], salvoFestivo: false }
    : { estado: "abierto", franjas: ["09:00–21:30"], salvoFestivo: false };

const OPCIONES: OpcionesDeLaGuia = {
  hoy: HOY,
  ruta: null,
  abiertoEn: lector,
  entrenador: { nombre: "Club de Prueba", whatsapp: "+34 600 000 000", correo: "hola@ejemplo.es" },
};

describe("guiaDeLaCarrera: pinta la estructura genérica del motor (Sevilla 2027)", () => {
  const s = estructura();
  const g = guiaDeLaCarrera(s, OPCIONES);

  it("la portada sale de la foto de la carrera; «faltan» cuenta desde el día en que se pinta", () => {
    expect(g.carrera.nombre).toBe("Zurich Maratón de Sevilla");
    expect(g.carrera.distancia_texto).toBe("42,195 km");
    expect(g.portada.map((d) => d.icono)).toEqual(["distancia", "reloj", "avituallamiento", "corredores"]);
    expect(guiaDeLaCarrera(s, { ...OPCIONES, cuentaAtras: true }).dias_que_faltan).toBe(85);
    expect(guiaDeLaCarrera(s, { ...OPCIONES, hoy: "2027-02-14", cuentaAtras: true }).dias_que_faltan).toBe(7);
  });

  it("sin cifras personales: ni hidratos, ni bandas, ni cafeína en el día D", () => {
    expect(s.cifras.hidratos_g_h).toBeNull();
    expect(s.cifras.plan).toBeNull();
    expect(g.dia_d?.filas.some((f) => f.clave === "cafeina")).toBe(false);
    expect(g.dia_d?.filas.map((f) => f.clave)).toContain("salida");
    expect(JSON.stringify({ textos: g.textos, comer: g.comer_y_beber, dia: g.dia_d })).not.toMatch(/g\/h|g\/kg|mg\b|banda/);
  });

  it("los textos son los de las secciones, con las cifras ya puestas y sin frases prohibidas", () => {
    const prueba = s.secciones.find((x) => x.clave === "prueba")!.texto;
    expect(prueba.startsWith(g.textos.carrera.entradilla)).toBe(true);
    expect(g.textos.carrera.parrafos.length).toBeGreaterThan(0);
    expect(g.textos.frases).toHaveLength(3);
    expect(JSON.stringify(g.textos)).not.toMatch(/\{\{|\}\}/);
    for (const t of [g.textos.portada.titular, g.textos.carrera.entradilla, ...g.textos.carrera.parrafos, g.textos.tiempo, g.textos.cierre]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false })).toEqual([]);
    }
  });

  it("el tiempo: lo típico a más de 15 días (lo que cubre entera la previsión por horas); la previsión, solo si la estructura la trae, «a N días» de cuando se consultó", () => {
    expect(usaPrevision("2027-02-21", HOY)).toBe(false);
    expect(g.tiempo.origen).not.toBe("prevision");
    const clima: ClimaDelInforme = { origen: "prevision", aire_max_c: 19, aire_min_c: 9, agua_c: null, humedad_pct: 60, viento_kmh: 10, wbgt_c: 15, consultado_at: "2027-02-16T07:00:00Z", fuente: null };
    const conPrevision = guiaDeLaCarrera(estructura({ hoy: "2027-02-16", prevision: clima }), { ...OPCIONES, hoy: "2027-02-18", cuentaAtras: true });
    expect(conPrevision.tiempo.origen).toBe("prevision");
    expect(conPrevision.tiempo.dias_hasta).toBe(5);
    expect(conPrevision.dias_que_faltan).toBe(3);
  });

  it("sin previsión, por qué: aún lejos (con el horizonte de los parámetros) o dentro y sin ella; con previsión, ninguno", () => {
    expect(g.tiempo.horizonte_dias).toBe(15);
    expect(g.tiempo.sin_prevision).toBe("lejos");
    const dentro = guiaDeLaCarrera(estructura({ hoy: "2027-02-11" }), { ...OPCIONES, hoy: "2027-02-11" });
    expect(dentro.tiempo.origen).not.toBe("prevision");
    expect(dentro.tiempo.sin_prevision).toBe("sin_consultar");
    const clima: ClimaDelInforme = { origen: "prevision", aire_max_c: 19, aire_min_c: 9, agua_c: null, humedad_pct: 60, viento_kmh: 10, wbgt_c: 15, consultado_at: "2027-02-11T07:00:00Z", fuente: null };
    expect(guiaDeLaCarrera(estructura({ hoy: "2027-02-11", prevision: clima }), { ...OPCIONES, hoy: "2027-02-11" }).tiempo.sin_prevision).toBeNull();
  });

  it("avituallamientos por km, con lo que da cada uno y dónde hay geles", () => {
    const puestos = g.avituallamientos[0]!.puestos;
    expect(puestos[0]!.km).toBe(5);
    expect(puestos.find((p) => p.km === 20)!.clases).toEqual(expect.arrayContaining(["agua", "gel", "solido"]));
    expect(g.comer_y_beber.geles_km).toContain(20);
  });

  it("comer y beber: la ventana del desayuno sale del día D (R4: una hora, no una cantidad)", () => {
    expect(g.comer_y_beber.desayuno).toEqual({ desde: "05:30", hasta: "06:00" });
    expect(g.comer_y_beber.corta).toBe(false);
  });

  it("alrededores del entorno GUARDADO en la versión, numerados, con apertura del día antes y del día D", () => {
    expect(g.alrededores?.supermercados[0]).toMatchObject({ dia_antes: "09:00–21:30", dia_d: "cerrado" });
    expect(g.mapa[0]!.clase).toBe("salida");
    expect(g.mapa.filter((p) => p.n !== null).map((p) => p.n)).toEqual(g.mapa.filter((p) => p.n !== null).map((_, i) => i + 1));
    expect(guiaDeLaCarrera(s, { ...OPCIONES, abiertoEn: null }).alrededores?.supermercados[0]!.dia_d).toBe("sin horario en OSM");
    expect(guiaDeLaCarrera(estructura({ entorno: [] }), OPCIONES).alrededores).toBeNull();
  });

  it("sin horario en OSM no se pinta nada de horario; si falta uno, va el otro (dueño, 6-dic)", () => {
    expect(horariosQueSeVen({ dia_antes: "sin horario en OSM", dia_d: "sin horario en OSM" })).toEqual([]);
    expect(horariosQueSeVen({ dia_antes: "09:00–22:00", dia_d: "sin horario en OSM" })).toEqual([{ dia: "vispera", texto: "09:00–22:00" }]);
    expect(horariosQueSeVen({ dia_antes: "sin horario en OSM", dia_d: "cerrado" })).toEqual([{ dia: "dia_d", texto: "cerrado" }]);
    expect(horariosQueSeVen({ dia_antes: "sin fecha", dia_d: "sin fecha" })).toEqual([]);
    expect(horariosQueSeVen({ dia_antes: "09:00–21:30", dia_d: "cerrado" }).map((x) => x.dia)).toEqual(["vispera", "dia_d"]);
  });

  it("los mapas de los alrededores: en móvil cada hoja con los números de SU lista, y la salida en los dos", () => {
    const todos = puntosDelMapaDe(g.mapa, "todos");
    const alrededores = puntosDelMapaDe(g.mapa, "alrededores");
    const compra = puntosDelMapaDe(g.mapa, "compra");
    expect(todos).toEqual(g.mapa);
    expect(alrededores.some((p) => p.clase === "salida") && compra.some((p) => p.clase === "salida")).toBe(true);
    expect(compra.some((p) => p.clase === "meta")).toBe(false);
    expect(new Set(alrededores.filter((p) => p.n !== null).map((p) => p.clase))).toEqual(new Set(["hotel", "estacion"].filter((c) => g.mapa.some((p) => p.clase === c))));
    expect(new Set(compra.filter((p) => p.n !== null).map((p) => p.clase))).toEqual(new Set(["supermercado", "farmacia", "urgencias"].filter((c) => g.mapa.some((p) => p.clase === c))));
    // Entre las dos, cada número una vez.
    const n = [...alrededores, ...compra].map((p) => p.n).filter((x) => x !== null).sort((a, b) => a! - b!);
    expect(n).toEqual(todos.map((p) => p.n).filter((x) => x !== null).sort((a, b) => a! - b!));
  });

  it("la marca es del pintado: dos marcas, la misma estructura", () => {
    const otra = guiaDeLaCarrera(s, { ...OPCIONES, entrenador: { nombre: "Otro Club", whatsapp: null, correo: null } });
    expect(otra.textos).toEqual(g.textos);
    expect(otra.contacto).toMatchObject({ entrenador: "Otro Club", whatsapp_url: null, correo_url: null });
    expect(g.contacto.whatsapp_url).toMatch(/^https:\/\/wa\.me\/34600000000\?text=/);
    expect(g.contacto.correo_url).toMatch(/^mailto:hola@ejemplo\.es\?subject=/);
  });

  it("sin ocultas ni nota: todas las hojas con su número, sin huecos", () => {
    expect(g.ocultas).toEqual([]);
    expect(g.nota).toBeNull();
    expect(Object.values(g.numeros)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("guiaDeLaCarrera: lo que cambió el entrenador (enmiendas ya aplicadas en el `final`)", () => {
  const base = estructura();
  const editada: EstructuraDeLaGuia = {
    ...base,
    secciones: [
      { clave: "nota", titulo: "Nota de tu entrenador", texto: "Nos vemos en la salida.", fuentes: [], origen: "entrenador", visible: true },
      ...base.secciones.map((x) =>
        x.clave === "logistica" || x.clave === "material" ? { ...x, visible: false } : x.clave === "prueba" ? { ...x, texto: "Una entradilla del entrenador.\n\nSu párrafo.", origen: "entrenador" as const } : x,
      ),
    ],
  };
  const g = guiaDeLaCarrera(editada, OPCIONES);

  it("su texto manda, partido en las piezas de la hoja", () => {
    expect(g.textos.carrera).toEqual({ entradilla: "Una entradilla del entrenador.", parrafos: ["Su párrafo."] });
  });

  it("la nota sale; lo oculto no (la logística se va; el material deja la normativa y su hoja)", () => {
    expect(g.nota).toBe("Nos vemos en la salida.");
    expect(g.ocultas).toEqual(["logistica", "material"]);
    expect(g.textos.logistica).toBe("");
    expect(g.numeros.logistica).toBe(0);
    // Mejora 10: el material antes del día de la carrera (el orden canónico).
    expect(g.numeros.material).toBe(6);
    expect(g.numeros.dia_d).toBe(7);
    expect(g.normativa.length).toBeGreaterThan(0);
  });

  it("una nota oculta no sale", () => {
    const sinNota = guiaDeLaCarrera({ ...editada, secciones: editada.secciones.map((x) => (x.clave === "nota" ? { ...x, visible: false } : x)) }, OPCIONES);
    expect(sinNota.nota).toBeNull();
  });

  it("si la foto trae las notas y el sello, la ficha los usa", () => {
    const foto = { ...base.entradas.carrera!, notas: ["Salida: 08:30 (oleada 1)"], sello: "World Athletics Elite Label (2026)" };
    const con = guiaDeLaCarrera({ ...base, entradas: { ...base.entradas, carrera: foto } }, OPCIONES);
    expect(con.carrera.nota_salida).toBe("08:30 (oleada 1)");
    expect(con.carrera.sello).toBe("World Athletics Elite Label (2026)");
    expect(g.carrera.nota_salida).toBeNull();
  });
});

describe("estructuraAprobadaDe: qué se pinta de un expediente simulado (D7: solo lo aprobado)", () => {
  const s = estructura();
  const final = { ...s, entradas_ia: {}, cambios: null } as unknown as Record<string, unknown>;
  const conTitular = (t: string) => ({ ...final, secciones: s.secciones.map((x) => (x.clave === "portada" ? { ...x, texto: t } : x)) });
  const guia: ExpedienteDeLaGuia = { tipo: "guia", estado: "pendiente", version: 0, entradas: null, cifras: null, secciones: null };
  const v = (n: number, estado: string, f: Record<string, unknown> | null): VersionDeLaGuia => ({ n, estado, final: f });

  it("la última aprobada (sin entregar) manda sobre la entregada; un borrador nunca", () => {
    const r = estructuraAprobadaDe({ ...guia, estado: "listo" }, [v(1, "entregada", conTitular("Vieja")), v(2, "aprobada", conTitular("Nueva")), v(3, "borrador", null)]);
    expect(r).toMatchObject({ ok: true, n: 2, de: "version", entregada: false });
    if (r.ok) expect(guiaDeLaCarrera(r.estructura, OPCIONES).textos.portada.titular).toBe("Nueva");
  });

  it("solo la entregada: esa", () => {
    expect(estructuraAprobadaDe({ ...guia, estado: "listo" }, [v(1, "entregada", final), v(2, "descartada", null)])).toMatchObject({ ok: true, n: 1, entregada: true });
  });

  it("sin versiones con `final` pero entregada en la fila: la fila", () => {
    const fila: ExpedienteDeLaGuia = { tipo: "guia", estado: "listo", version: 4, entradas: s.entradas, cifras: s.cifras, secciones: s.secciones };
    expect(estructuraAprobadaDe(fila, [])).toMatchObject({ ok: true, n: 4, de: "fila", entregada: true });
  });

  it("nada aprobado, un informe personal o un final que no es genérico: no se pinta", () => {
    expect(estructuraAprobadaDe(guia, [v(1, "borrador", null), v(2, "en_revision", null)])).toEqual({ ok: false, motivo: "sin_aprobar" });
    expect(estructuraAprobadaDe({ ...guia, tipo: "personal" }, [v(1, "aprobada", final)])).toEqual({ ok: false, motivo: "no_es_guia" });
    const personal = { ...final, entradas: { ...s.entradas, alcance: "personal" } };
    expect(estructuraAprobadaDe(guia, [v(1, "aprobada", personal)])).toEqual({ ok: false, motivo: "no_es_generica" });
    expect(estructuraAprobadaDe(guia, [v(1, "aprobada", { entradas: {} })])).toEqual({ ok: false, motivo: "sin_aprobar" });
  });
});

describe("estructuraDelBorradorDe (`generar.ts --borrador`): un borrador nunca se pinta sin «no repartir»", () => {
  const s = estructura();
  const contenido = { entradas: s.entradas, cifras: s.cifras, secciones: s.secciones };
  const guia = { tipo: "guia" as const };

  it("el borrador abierto (borrador o en revisión) sale con su estructura y SIEMPRE con la marca", () => {
    for (const estado of ["borrador", "en_revision"]) {
      const r = estructuraDelBorradorDe(guia, { n: 3, estado, ...contenido });
      expect(r).toMatchObject({ ok: true, n: 3, marca: MARCA_DEL_BORRADOR });
      if (r.ok) {
        expect(r.marca).toContain("no repartir");
        expect(r.marca).toContain("sin aprobar");
      }
    }
  });

  it("sin borrador con contenido (generando, error, aprobada), un personal o no genérico: no hay nada que pintar", () => {
    expect(estructuraDelBorradorDe(guia, null)).toEqual({ ok: false, motivo: "sin_borrador" });
    for (const estado of ["generando", "error", "aprobada", "entregada"]) {
      expect(estructuraDelBorradorDe(guia, { n: 1, estado, ...contenido })).toEqual({ ok: false, motivo: "sin_borrador" });
    }
    expect(estructuraDelBorradorDe(guia, { n: 1, estado: "borrador", entradas: null, cifras: null, secciones: null })).toEqual({ ok: false, motivo: "sin_borrador" });
    expect(estructuraDelBorradorDe({ tipo: "personal" }, { n: 1, estado: "borrador", ...contenido })).toEqual({ ok: false, motivo: "no_es_guia" });
    const personal = { ...contenido, entradas: { ...s.entradas, alcance: "personal" } };
    expect(estructuraDelBorradorDe(guia, { n: 1, estado: "borrador", ...personal })).toEqual({ ok: false, motivo: "no_es_generica" });
  });

  it("generar.ts pinta el borrador con la marca que devuelve, no con otra ni sin ella", () => {
    const fuente = readFileSync(join(process.cwd(), "scripts", "guia-carrera", "generar.ts"), "utf8");
    const rama = fuente.slice(fuente.indexOf('if (informe && bandera("borrador"))'), fuente.indexOf("} else if (informe)"));
    expect(rama).toContain("leerGuiaEnBorrador(");
    expect(rama).toContain("marcaDePrueba = b.marca;");
  });
});

describe("marcaDelEntrenador", () => {
  const args = { nombre: "Club de los argumentos", whatsapp: " +34600000000 ", correo: "" };
  it("el nombre: el de los argumentos (`--entrenador`) manda; si no, el de su formulario; si no, el de su perfil", () => {
    expect(marcaDelEntrenador({ display_name: "Borja" }, args)).toEqual({ nombre: "Club de los argumentos", whatsapp: "+34600000000", correo: null });
    expect(marcaDelEntrenador({ display_name: "Entrenador de prueba", nombre_del_formulario: "Borja Langarica Gines" }, { ...args, nombre: " Borja Langarica " }).nombre).toBe("Borja Langarica");
    expect(marcaDelEntrenador({ display_name: "Entrenador de prueba", nombre_del_formulario: " Borja Langarica Gines " }, { ...args, nombre: null }).nombre).toBe("Borja Langarica Gines");
    expect(marcaDelEntrenador({ display_name: "Borja", nombre_del_formulario: "  " }, { ...args, nombre: "" }).nombre).toBe("Borja");
    expect(marcaDelEntrenador({ display_name: "  " }, args).nombre).toBe("Club de los argumentos");
    expect(marcaDelEntrenador(null, { nombre: null, whatsapp: null, correo: null })).toEqual({ nombre: null, whatsapp: null, correo: null });
  });
});

describe("piezas", () => {
  it("claseDe", () => {
    expect(["agua", "isotónica", "geles con cafeína", "plátano", "orejones", "esponjas"].map(claseDe)).toEqual(["agua", "isotonica", "gel", "solido", "solido", "otro"]);
  });

  it("diasEnTexto", () => {
    expect(diasEnTexto(["2027-02-20", "2027-02-19"])).toBe("19 y 20 de febrero");
    expect(diasEnTexto(["2027-02-28", "2027-03-01"])).toBe("28 de febrero y 1 de marzo");
    expect(diasEnTexto([])).toBeNull();
  });

  it("enlaces: números y correos mal escritos no dan botón", () => {
    expect(enlaceDeWhatsapp("123", "X")).toBeNull();
    expect(enlaceDeCorreo("no-es-correo", "X")).toBeNull();
  });

  it("perfil del GPX con el método de Mis rutas", () => {
    const ruta = Array.from({ length: 400 }, (_, i) => ({ lat: 37 + i * 0.0001, lon: -6, ele: 10 + 20 * Math.sin(i / 40) }));
    const { perfil } = perfilDeLaRuta(ruta);
    expect(perfil!.distancia_km).toBeGreaterThan(4);
    expect(perfil!.subida_m).toBeGreaterThan(20);
    expect(perfilDeLaRuta(null)).toEqual({ perfil: null });
  });
});

describe("el orden de la guía, en UN sitio (QA 29-nov: la tabla de la revisión iba en otro)", () => {
  it("las hojas numeradas salen de HOJAS_DE_LA_GUIA, en su orden", () => {
    expect(HOJAS_NUMERADAS).toEqual(HOJAS_DE_LA_GUIA.filter((h) => h.numerada).map((h) => h.hoja));
    expect(HOJAS_NUMERADAS.slice(0, 3)).toEqual(["carrera", "tiempo", "recorrido"]);
  });

  it("las numeradas, en el ORDEN CANÓNICO (`CLAVES_DE_SECCION`, mejora 10): el mismo del plan de Nexo y del A4", () => {
    const secciones = HOJAS_DE_LA_GUIA.filter((h) => h.numerada).map((h) => h.seccion);
    expect(secciones.map(posicionDeLectura)).toEqual([...secciones.map(posicionDeLectura)].sort((x, y) => x - y));
  });

  it("la tabla de secciones, en el orden de la guía: el tiempo justo tras la carrera y antes del recorrido", () => {
    const s = estructura();
    const claves = enElOrdenDeLaGuia(s.secciones).map((x) => x.clave);
    expect(claves.indexOf("prueba")).toBeLessThan(claves.indexOf("tiempo"));
    expect(claves.indexOf("tiempo")).toBeLessThan(claves.indexOf("recorrido"));
    expect(claves.indexOf("nutricion")).toBeLessThan(claves.indexOf("logistica"));
    expect(claves[0]).toBe("portada");
    expect(claves.at(-1)).toBe("cierre");
    expect([...claves].sort()).toEqual(s.secciones.map((x) => x.clave).sort());
    // Una clave que la guía no pinta va al final, sin perderse.
    expect(enElOrdenDeLaGuia([{ clave: "resumen" }, { clave: "cierre" }, { clave: "portada" }]).map((x) => x.clave)).toEqual(["portada", "cierre", "resumen"]);
  });

  it("los números de las hojas siguen ese orden (01 la carrera, 02 el tiempo, 03 el recorrido)", () => {
    const g = guiaDeLaCarrera(estructura(), OPCIONES);
    expect([g.numeros.carrera, g.numeros.tiempo, g.numeros.recorrido]).toEqual([1, 2, 3]);
  });
});

describe("la ficha de «La carrera», tramo a tramo (QA 29-nov: Mallorca, «llano» con +800 m en la bici)", () => {
  const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
  const delFichero = (fichero: string, clave: string, edicion: number): EntradaDelCatalogo => {
    const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, fichero), "utf8")), edicion, fichero).filas.find((x) => x.clave === clave)!;
    const { origen: _o, origen_detalle: _d, ...resto } = f;
    void [_o, _d];
    return { ...resto, id: "", lat: null, lon: null, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
  };
  const guiaDe = (c: EntradaDelCatalogo) => guiaDeLaCarrera(prepararPorReglas({ carrera: c, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: HOY }), OPCIONES);

  it("IRONMAN 70.3 Mallorca: cada tramo con su distancia y SU terreno", () => {
    const g = guiaDe(delFichero("triatlones-2027.json", "im703-mallorca", 2027));
    expect(g.carrera.tramos).toEqual([
      { tramo: "natacion", distancia_km: 1.9, terreno: null, desnivel_m: null, vueltas: null, detalle: "en el mar" },
      { tramo: "bici", distancia_km: 90, terreno: "+800 m · con desnivel", desnivel_m: 800, vueltas: "1 vuelta", detalle: "sin drafting" },
      { tramo: "carrera", distancia_km: 21.1, terreno: "Llano, según la organización", desnivel_m: null, vueltas: "3 vueltas", detalle: null },
    ]);
  });

  it("la altimetría del catálogo manda en la ficha", () => {
    const alt: AltimetriaDelTramo = {
      subida_m: 1400,
      bajada_m: 1400,
      min_m: null,
      max_m: null,
      distancia_km: 90,
      puntos: [],
      vueltas: 1,
      calculado: null,
      contraste: null,
      procedencia: { fuente: "oficial", track_fuente: null, track_url: null, cifras_url: null, cita: null, dem: null, recogido_at: "2026-11-29", nota: null },
    };
    const g = guiaDeLaCarrera(
      prepararPorReglas({ carrera: delFichero("triatlones-2027.json", "im703-mallorca", 2027), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: HOY }),
      { ...OPCIONES, altimetria: { bici: alt } },
    );
    expect(g.carrera.tramos.find((t) => t.tramo === "bici")!.terreno).toBe("+1400 m · con desnivel");
  });

  it("maratón de Valencia: un tramo, la carrera a pie, llana", () => {
    const g = guiaDe(delFichero("valencia-2026.json", "maraton-valencia", 2026));
    expect(g.carrera.tramos).toEqual([{ tramo: "carrera", distancia_km: 42.195, terreno: "Llano, según la organización", desnivel_m: null, vueltas: null, detalle: null }]);
  });

  it("vueltasEnTexto entiende lo que publican", () => {
    expect(vueltasEnTexto(3)).toBe("3 vueltas");
    expect(vueltasEnTexto("three-loop")).toBe("3 vueltas");
    expect(vueltasEnTexto("single lap")).toBe("1 vuelta");
    expect(vueltasEnTexto("2 vueltas al circuito")).toBe("2 vueltas");
    expect(vueltasEnTexto("circuito urbano")).toBeNull();
    expect(vueltasEnTexto(null)).toBeNull();
  });
});

describe("la hoja del material cabe: con una lista larga, las normas siguen en otra (QA 29-nov, Mallorca)", () => {
  const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
  const mallorca = (): EntradaDelCatalogo => {
    const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, "triatlones-2027.json"), "utf8")), 2027, "t").filas.find((x) => x.clave === "im703-mallorca")!;
    const { origen: _o, origen_detalle: _d, ...resto } = f;
    void [_o, _d];
    return { ...resto, id: "", lat: null, lon: null, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
  };

  it("triatlón con bolsas: en el móvil y en A4 no cabe con las normas → dos hojas", () => {
    const g = guiaDeLaCarrera(prepararPorReglas({ carrera: mallorca(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: HOY }), OPCIONES);
    expect(g.material!.grupos.flatMap((x) => x.items).length).toBeGreaterThanOrEqual(15);
    expect(normasEnOtraHoja(g, "movil")).toBe(true);
    expect(normasEnOtraHoja(g, "a4")).toBe(true);
  });

  it("maratón (Sevilla): cabe en una", () => {
    const g = guiaDeLaCarrera(estructura(), OPCIONES);
    expect(renglonesDelMaterial(g, "movil")).toBeLessThanOrEqual(RENGLONES_DE_LA_HOJA_DE_MATERIAL.movil);
    expect(normasEnOtraHoja(g, "movil")).toBe(false);
    expect(normasEnOtraHoja(g, "a4")).toBe(false);
  });

  it("con la lista oculta, solo quedan las normas: una hoja", () => {
    const s = prepararPorReglas({ carrera: mallorca(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: HOY });
    const oculta = { ...s, secciones: s.secciones.map((x) => (x.clave === "material" ? { ...x, visible: false } : x)) };
    expect(normasEnOtraHoja(guiaDeLaCarrera(oculta, OPCIONES), "movil")).toBe(false);
  });
});

describe("el desnivel de la portada: el del tramo que manda, nunca el de otro (QA 29-nov: Mallorca «+47 m»)", () => {
  const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
  const delFichero = (fichero: string, clave: string, edicion: number): EntradaDelCatalogo => {
    const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, fichero), "utf8")), edicion, fichero).filas.find((x) => x.clave === clave)!;
    const { origen: _o, origen_detalle: _d, ...resto } = f;
    void [_o, _d];
    return { ...resto, id: "", lat: null, lon: null, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
  };
  const guiaDe = (c: EntradaDelCatalogo, o: Partial<OpcionesDeLaGuia> = {}) =>
    guiaDeLaCarrera(prepararPorReglas({ carrera: c, alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: HOY }), { ...OPCIONES, ...o });
  const tramo = (subida: number, km: number): AltimetriaDelTramo => ({
    subida_m: subida,
    bajada_m: subida,
    min_m: null,
    max_m: null,
    distancia_km: km,
    puntos: [],
    vueltas: 1,
    calculado: null,
    contraste: null,
    procedencia: { fuente: "calculado_track", track_fuente: null, track_url: null, cifras_url: null, cita: null, dem: null, recogido_at: "2026-11-29", nota: null },
  });

  it("IRONMAN 70.3 Mallorca: la bici (+800), aunque la carrera a pie también tenga cifra (+47)", () => {
    const g = guiaDe(delFichero("triatlones-2027.json", "im703-mallorca", 2027), { altimetria: { bici: tramo(800, 90.1), carrera: tramo(47, 21.1) } });
    expect(g.portada.find((d) => d.icono === "desnivel")).toEqual({ icono: "desnivel", valor: "+800", etiqueta: "m de desnivel en bici" });
  });

  it("un triatlón sin cifra de la bici no enseña la de la carrera a pie", () => {
    expect(desnivelDePortada([{ tramo: "bici", distancia_km: 90, terreno: null, desnivel_m: null, vueltas: null, detalle: null }, { tramo: "carrera", distancia_km: 21.1, terreno: "+47 m · llano", desnivel_m: 47, vueltas: null, detalle: null }], true)).toBeNull();
  });

  it("una carrera a pie enseña la suya; Valencia (sin cifra de desnivel) no lleva tarjeta", () => {
    expect(desnivelDePortada([{ tramo: "carrera", distancia_km: 42.195, terreno: "+120 m · llano", desnivel_m: 120, vueltas: null, detalle: null }], false)).toEqual({ valor: "+120", etiqueta: "m de desnivel" });
    const v = guiaDe(delFichero("valencia-2026.json", "maraton-valencia", 2026));
    expect(v.portada.some((d) => d.icono === "desnivel")).toBe(false);
  });
});

describe("el nombre del entrenador, nunca su correo (juicio 29-nov #13: «miguelbenito2003 con Nexo» en el pie)", () => {
  it("su nombre, tal cual", () => {
    expect(nombreVisibleDelEntrenador("Borja Langarica")).toBe("Borja Langarica");
    expect(nombreVisibleDelEntrenador("  Club Tri Norte ")).toBe("Club Tri Norte");
    expect(nombreVisibleDelEntrenador("Borja")).toBe("Borja");
  });
  it("lo que viene del correo, no: la parte local (el `display_name` por defecto), un correo o un usuario", () => {
    expect(nombreVisibleDelEntrenador("miguelbenito2003", "miguelbenito2003@gmail.com")).toBeNull();
    expect(nombreVisibleDelEntrenador("miguelbenito2003")).toBeNull();
    expect(nombreVisibleDelEntrenador("borja", "borja@club.es")).toBeNull();
    expect(nombreVisibleDelEntrenador("borja.langarica")).toBeNull();
    expect(nombreVisibleDelEntrenador("x@y.es")).toBeNull();
    expect(nombreVisibleDelEntrenador(null)).toBeNull();
    expect(nombreVisibleDelEntrenador("   ")).toBeNull();
  });
  it("la marca de la guía: sin nombre de verdad, el de los argumentos o ninguno", () => {
    expect(marcaDelEntrenador({ display_name: "miguelbenito2003" }, { nombre: null, whatsapp: null, correo: null }).nombre).toBeNull();
    expect(marcaDelEntrenador({ display_name: "miguelbenito2003" }, { nombre: "Club X", whatsapp: null, correo: null }).nombre).toBe("Club X");
    expect(marcaDelEntrenador({ display_name: "Borja Langarica" }, { nombre: null, whatsapp: null, correo: null }).nombre).toBe("Borja Langarica");
    expect(marcaDelEntrenador({ display_name: "Borja Langarica" }, { nombre: "Club X", whatsapp: null, correo: null }).nombre).toBe("Club X");
  });
});

describe("la guía para repartir (Valencia, 30-nov): sin cuenta atrás, contacto, productos, horas y plan de ritmo", () => {
  const s = estructura();

  it("«faltan N días» solo si se pide (`--con-dias`): por defecto, ni en el PDF ni en la vista web (el dueño, 2-dic)", () => {
    expect(guiaDeLaCarrera(s, OPCIONES).dias_que_faltan).toBeNull();
    expect(guiaDeLaCarrera(s, { ...OPCIONES, cuentaAtras: false }).dias_que_faltan).toBeNull();
    expect(guiaDeLaCarrera(s, { ...OPCIONES, cuentaAtras: true }).dias_que_faltan).toBe(85);
    // La vista de la app (portada y columna de escritorio) tampoco la pinta.
    const html = htmlDeLaGuiaEnLaApp({ guia: guiaParaLaApp(s, { hoy: OPCIONES.hoy, perfil: { display_name: "Borja Langarica" } }), aprobada: true, atribucionDelTiempo: null, formato: "movil" }, { letra: "", estilo: "" });
    expect(html).not.toMatch(/para la salida|faltan \d+ d/i);
  });

  it("el cierre: por privado si el entrenador no da otro contacto; su contacto y su formulario (https) si los da", () => {
    const g = guiaDeLaCarrera(s, { ...OPCIONES, entrenador: { nombre: "Borja Langarica", whatsapp: null, correo: null } });
    expect(g.contacto.contacto_publico).toBe("por privado");
    expect(g.contacto.llamada.accion).toBe("Escríbeme por privado y te mando el formulario.");
    expect(g.contacto.llamada.enlace).toBeNull();
    const con = guiaDeLaCarrera(s, { ...OPCIONES, entrenador: { nombre: "Borja Langarica", whatsapp: null, correo: null, contacto_publico: "por Instagram, @club", enlace_formulario: "https://nexo.example.es/preparar/borja/maraton-sevilla" } });
    expect(con.contacto.contacto_publico).toBe("por Instagram, @club");
    expect(con.contacto.llamada.enlace).toBe("https://nexo.example.es/preparar/borja/maraton-sevilla");
    expect(marcaDelEntrenador(null, { nombre: "X", whatsapp: null, correo: null, contacto_publico: "  por privado ", enlace_formulario: " " })).toEqual({ nombre: "X", whatsapp: null, correo: null, contacto_publico: "por privado" });
  });

  it("lo que da la organización, con su texto y los km de su punto; sin marca", () => {
    const foto = {
      avituallamientos: {
        nota: null,
        puntos: [
          { da: ["agua", "isotónica"], km: "5,5; 10", tramo: "carrera" as const },
          { da: ["geles", "geles con cafeína"], km: "16,2; 25,8; 34 (puntos de geles)", tramo: "carrera" as const },
        ],
        productos: null,
        productos_ref: [
          { da: "geles", texto_oficial: "gel de naranja sin cafeína", producto_id: "b241", certeza: "probable" as const, cafeina: false, fuente_url: "https://x.es/guia", verificado_at: "2026-11-29" },
          { da: "geles con cafeína", texto_oficial: "gel cítrico con cafeína", producto_id: "2447", certeza: "probable" as const, cafeina: true, fuente_url: "https://x.es/guia", verificado_at: "2026-11-29" },
        ],
        textos_oficiales: [],
      },
    };
    const p = productosDeLaOrganizacion(foto as never, 42.195);
    expect(p).toEqual([
      { texto: "gel de naranja sin cafeína", cafeina: false, km: [16.2, 25.8, 34], fuente_url: "https://x.es/guia" },
      { texto: "gel cítrico con cafeína", cafeina: true, km: [16.2, 25.8, 34], fuente_url: "https://x.es/guia" },
    ]);
    expect(JSON.stringify(p)).not.toMatch(/b241|2447/);
    expect(productosDeLaOrganizacion({ avituallamientos: null } as never, 42.195)).toEqual([]);
  });

  it("la previsión hora a hora y el plan de ritmo del corredor de referencia con su viento a la hora de paso; lo típico, sin horas ni viento", () => {
    const horas = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"].map((hora) => ({ hora, temp_c: 12, sensacion_c: 11, humedad_pct: 70, viento_kmh: 20, racha_kmh: 30, viento_dir: 0, lluvia_mm: 0, lluvia_prob: 5 }));
    const clima: ClimaDelInforme = { origen: "prevision", aire_max_c: 14, aire_min_c: 10, agua_c: null, humedad_pct: 70, viento_kmh: 20, wbgt_c: 12, consultado_at: "2027-02-16T07:00:00Z", fuente: null, horas };
    // Un ida y vuelta norte-sur de 42,195 km (la mitad al norte): con viento del norte, la ida de cara.
    const IDA: Array<[number, number]> = Array.from({ length: 101 }, (_, i) => [37 + i * 0.0019, -6]);
    const linea = [...IDA, ...IDA.map(([la]) => [la, -5.999] as [number, number]).reverse()];
    const alt: AltimetriaDelTramo = { subida_m: 10, bajada_m: 10, min_m: 0, max_m: 10, distancia_km: 42.195, puntos: [], vueltas: 1, calculado: null, contraste: null, procedencia: { fuente: "calculado_track", track_fuente: "osm_reconstruido", track_url: null, cifras_url: null, cita: null, dem: null, recogido_at: "2026-11-29", nota: null }, trazado: codificarTrazado(linea) };
    const g = guiaDeLaCarrera(estructura({ hoy: "2027-02-16", prevision: clima }), { ...OPCIONES, hoy: "2027-02-18", altimetria: { carrera: alt } });
    expect(g.tiempo.horas).toHaveLength(6);
    const plan = g.recorrido.ritmo!;
    expect(plan.viento).toBe("prevision");
    expect(plan.tramos[0]).toMatchObject({ desde_km: 0, viento: "cara" });
    expect(plan.tramos.at(-1)).toMatchObject({ viento: "favor" });
    // La ida de cara va más lenta que la vuelta a favor; la suma es la duración típica (la forma, no un tiempo de nadie).
    expect(plan.tramos[0]!.s_km).toBeGreaterThan(plan.tramos.at(-1)!.s_km);
    expect(plan.tramos.reduce((t, x) => t + x.tiempo_s, 0)).toBe(plan.objetivo_s);
    expect(g.recorrido.referencia).toMatchObject({ salida: expect.stringMatching(/^\d{2}:\d{2}$/), duracion_min: expect.any(Number) });
    // Lo típico del mes, llano y sin viento: un tramo a ritmo parejo (la hoja lo dice en una línea).
    const tipico = guiaDeLaCarrera(s, { ...OPCIONES, altimetria: { carrera: alt } });
    expect(tipico.tiempo.horas).toEqual([]);
    expect(tipico.recorrido.ritmo).toMatchObject({ llano: true, viento: "sin_prevision" });
    expect(tipico.recorrido.ritmo!.tramos).toHaveLength(1);
  });

});
