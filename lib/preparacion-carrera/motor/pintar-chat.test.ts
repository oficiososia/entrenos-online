import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { entradaDelCatalogoDeFila, type InformeDeCarrera } from "../modelo";
import { aplicarEnmiendas } from "./enmiendas";
import { consultaOculta, datosDelChat, seccionDeLaConsulta } from "./pintar-chat";
import { prepararPorReglas } from "./preparar";

/** El chat sabe lo mismo que el informe APROBADO (MOTOR-UNICO §2.5), ni la ficha viva ni lo oculto. */

const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
const CARRERA = entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
const LUGARES = (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);

const E = prepararPorReglas({ carrera: CARRERA, alcance: "personal", respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300 }, adulto: true, prevision: null, entorno: LUGARES, hoy: "2027-01-10" });

const aprobado = (secciones = E.secciones, estado: InformeDeCarrera["estado"] = "listo") => ({ estado, entradas: E.entradas, cifras: E.cifras, secciones, catalogo_id: "cat-sevilla" });

describe("datosDelChat", () => {
  it("de la foto aprobada: la carrera, su logística, el entorno guardado y las cifras", () => {
    const d = datosDelChat(aprobado())!;
    expect(d.carrera).toMatchObject({ id: "cat-sevilla", nombre: CARRERA.nombre, hora_salida: CARRERA.hora_salida, lat: m.sede.lat, provincia: CARRERA.provincia });
    expect(d.carrera.logistica?.salida?.lugar).toMatch(/María Luisa/);
    expect(d.entorno.length).toBe(E.entradas.entorno!.lugares.length);
    expect(d.cifras?.plan).toBeTruthy();
    expect(d.ocultas).toBeUndefined();
  });

  it("sin nada aprobado, nada", () => {
    expect(datosDelChat(aprobado(E.secciones, "pendiente"))).toBeNull();
  });

  it("lo oculto no llega: ni el entorno, ni la logística, ni el día D, ni el material", () => {
    const { estructura } = aplicarEnmiendas(E, ["entorno", "logistica", "dia_d", "material", "dias_previos"].map((k, i) => ({ id: `o${i}`, ruta: `ocultar.${k}`, despues: true, version_n: 1, creada_at: `2027-01-10T10:00:0${i}Z` })));
    const d = datosDelChat(aprobado(estructura.secciones))!;
    expect(d.entorno).toEqual([]);
    expect(d.carrera.logistica).toBeNull();
    expect(d.cifras?.dia_d).toBeNull();
    expect(d.cifras?.material).toBeNull();
    expect(d.ocultas).toEqual(["logistica", "dia_d", "dias_previos", "material", "entorno"]);
    // Su consulta contesta «eso no lo tengo»; lo demás, sí.
    expect(consultaOculta(d, "cifra_del_informe", { clave: "afinamiento" })).toBe(true);
    expect(consultaOculta(d, "cerca_de", { tipo: "hotel" })).toBe(true);
    expect(consultaOculta(d, "cifra_del_informe", { clave: "hidratos" })).toBe(false);
    expect(consultaOculta(d, "dato_de_la_prueba", { campo: "normativa" })).toBe(false);
  });

  it("cada consulta, a su sección", () => {
    expect(seccionDeLaConsulta("dato_de_la_prueba", { campo: "recorrido_bici" })).toBe("recorrido");
    expect(seccionDeLaConsulta("dato_de_la_prueba", { campo: "fecha" })).toBe("prueba");
    expect(seccionDeLaConsulta("cifra_del_informe", { clave: "ritmo" })).toBe("gestion");
    // Las tomas son de «Hidratos, bebida y sodio», no de los días previos (arreglo 29-nov).
    expect(seccionDeLaConsulta("cifra_del_informe", { clave: "tomas" })).toBe("nutricion");
    expect(seccionDeLaConsulta("cifra_del_informe", { clave: "afinamiento" })).toBe("dias_previos");
    expect(seccionDeLaConsulta("otra", {})).toBeNull();
  });
});
