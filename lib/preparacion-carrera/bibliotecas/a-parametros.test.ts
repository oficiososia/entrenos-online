import { describe, expect, it } from "vitest";

import { aParametros } from "@/lib/preparacion-carrera/bibliotecas/a-parametros";
import { BIBLIOTECA_DEL_SISTEMA, MOMENTOS_DE_LA_CARGA, type Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import { validarBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/validar";
import { cargaDeHidratos, comidaPrevia, ejemplosDeHidratos, nivelDeCarga } from "@/lib/preparacion-carrera/carga-de-hidratos";
import RACIONES from "@/lib/preparacion-carrera/raciones-de-hidratos.json";
import { PARAMETROS_POR_DEFECTO as P, parametrosCon, type EntradaDeLasReglas } from "@/lib/preparacion-carrera/reglas";

/** La biblioteca del sistema leída del JSON y pasada por el validador, como llegaría de la base. */
function delJson(): Biblioteca {
  const r = validarBiblioteca({ alimentos: RACIONES.alimentos, plantillas: RACIONES.plantillas });
  if (!r.ok) throw new Error(JSON.stringify(r.motivos));
  return r.biblioteca;
}

function entrada(cambios: Partial<EntradaDeLasReglas>): EntradaDeLasReglas {
  return {
    distancia: "marathon",
    deporte: "run",
    fecha: "2027-03-14",
    hora_salida: "08:30",
    metros: { natacion: null, bici: null, carrera: null },
    puntos: [],
    respuestas: {},
    clima: null,
    adulto: true,
    hoy: "2027-01-10",
    ...cambios,
  };
}

function cargaCon(T: number, e: EntradaDeLasReglas, Q: typeof P) {
  const previa = comidaPrevia(T, e, Q, nivelDeCarga(e.respuestas, Q).nivel);
  return { previa, carga: cargaDeHidratos(T, e, Q, previa) };
}

describe("aParametros con la biblioteca del sistema: no cambia nada", () => {
  it("da los parámetros de R3 por defecto", () => {
    expect(aParametros(delJson())).toEqual({ R3: { raciones: P.R3.raciones.valor, plantillas: P.R3.plantillas.valor }, R13: { plantillas: P.R13.plantillas.valor } });
    expect(aParametros(BIBLIOTECA_DEL_SISTEMA)).toEqual({ R3: { raciones: P.R3.raciones.valor, plantillas: P.R3.plantillas.valor }, R13: { plantillas: P.R13.plantillas.valor } });
    expect(parametrosCon(aParametros(delJson()))).toEqual(P);
  });

  it("los mismos ejemplos en cada momento y para cualquier banda", () => {
    const Q = parametrosCon(aParametros(delJson()));
    for (const m of MOMENTOS_DE_LA_CARGA)
      for (const g of [{ min: 30, max: 60 }, { min: 60, max: 80 }, { min: 100, max: 150 }, { min: 130, max: 170 }, { min: 200, max: 250 }])
        expect(ejemplosDeHidratos(g, Q.R3.plantillas.valor[m], Q.R3.raciones.valor)).toEqual(ejemplosDeHidratos(g, P.R3.plantillas.valor[m], P.R3.raciones.valor));
  });

  it.each([
    [110, { distancia: "half_marathon", hora_salida: "09:00" }],
    [220, { hora_salida: "08:30", respuestas: { experiencia: "repite", hidratos_entreno_g_h: "30_a_60" } }],
    [200, { hora_salida: "17:00" }],
    [150, { hora_salida: "06:30", adulto: false }],
  ] as Array<[number, Partial<EntradaDeLasReglas>]>)("la carga y el desayuno del día D (%s min) salen iguales", (T, cambios) => {
    const e = entrada(cambios);
    expect(cargaCon(T, e, parametrosCon(aParametros(delJson())))).toEqual(cargaCon(T, e, P));
  });
});

describe("aParametros con una biblioteca del entrenador", () => {
  const conEtiqueta = (): Biblioteca => {
    const b = delJson();
    b.alimentos.push({ clave: "barrita_cereales", hidratos_100: 68, unidad: "pieza", g_por_pieza: 25, fija: 1, paso: 1, tope: 3, texto: "{n} barritas de cereales", texto_una: "una barrita de cereales", segun_etiqueta: true });
    b.plantillas.merienda = [["barrita_cereales", "zumo"]];
    b.plantillas.despues_de_meta = [["zumo"]];
    return b;
  };

  it("sus ideas cambian los ejemplos, no los gramos; una ración «según etiqueta» viaja con su marca", () => {
    const b = conEtiqueta();
    const { R3 } = aParametros(b);
    expect(R3.raciones.at(-1)).toMatchObject({ clave: "barrita_cereales", segun_etiqueta: true });
    expect(ejemplosDeHidratos({ min: 60, max: 80 }, R3.plantillas.merienda, R3.raciones)).toEqual(["dos barritas de cereales (50 g) y un vaso de 250 ml de zumo de naranja: ≈ 60 g de hidratos"]);

    const e = entrada({ hora_salida: "09:00" });
    const conLa = cargaCon(200, e, parametrosCon(aParametros(b))).carga;
    const sin = cargaCon(200, e, P).carga;
    expect(conLa.comidas?.map((f) => f.g)).toEqual(sin.comidas?.map((f) => f.g));
    expect(conLa.comidas?.find((f) => f.comida === "merienda")?.ejemplos[0]).toMatch(/barritas? de cereales/);
  });

  it("`despues_de_meta` no entra en R3 (es de R13)", () => {
    expect(Object.keys(aParametros(conEtiqueta()).R3.plantillas).sort()).toEqual([...MOMENTOS_DE_LA_CARGA].sort());
  });

  it("con `despues_de_meta` da R13.plantillas (copia); sin ella, no hay R13", () => {
    const b = conEtiqueta();
    const con = aParametros(b);
    expect(con.R13).toEqual({ plantillas: [["zumo"]] });
    expect(parametrosCon(con).R13.plantillas.valor).toEqual([["zumo"]]);
    b.plantillas.despues_de_meta![0]!.push("miel");
    expect(con.R13!.plantillas).toEqual([["zumo"]]);

    const sin = delJson();
    delete sin.plantillas.despues_de_meta;
    expect("R13" in aParametros(sin)).toBe(false);
    expect(parametrosCon(aParametros(sin)).R13).toEqual(P.R13);
  });

  it("la biblioteca del sistema, con su R13, sigue dando los parámetros por defecto", () => {
    expect(parametrosCon(aParametros(BIBLIOTECA_DEL_SISTEMA))).toEqual(P);
  });

  it("es una copia: editar la biblioteca después no cambia lo copiado", () => {
    const b = conEtiqueta();
    const copia = aParametros(b);
    b.alimentos[0]!.hidratos_100 = 1;
    b.plantillas.comida[0]!.push("miel");
    expect(copia.R3.raciones[0]!.hidratos_100).toBe(RACIONES.alimentos[0]!.hidratos_100);
    expect(copia.R3.plantillas.comida[0]).toEqual(RACIONES.plantillas.comida[0]);
  });
});
