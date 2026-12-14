import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { GuiaCarrera } from "@/components/preparacion-carrera/guia-carrera";
import { InformeCarrera } from "@/components/preparacion-carrera/informe-carrera";
import { TEXTO_DEL_DIA_D } from "@/lib/preparacion-carrera/dia-d";
import { guiaDeLaCarrera, seccionesSinDatos, type EstructuraDeLaGuia } from "@/lib/preparacion-carrera/guia-carrera";
import type { CifrasDelInforme, EntradasDelInforme, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { esOcultable, tituloDe } from "@/lib/preparacion-carrera/motor/secciones";

import FILA from "./fila-con-ocultas.json";

/*
 * LA MISMA FILA EN LOS PINTORES (MOTOR-UNICO §2.5 y §3.3): el entrenador
 * ocultó «El día D» y «Ritmo y estrategia» y escribió una nota. Ninguno enseña
 * lo oculto y los dos enseñan la nota, arriba.
 *
 * La fila (`fila-con-ocultas.json`) la hizo el motor POR REGLAS con la muestra
 * de Sevilla 2027 y las tres enmiendas (`aplicarEnmiendas`). Aquí, el informe
 * personal (`InformeCarrera`: el A4 del entrenador y lo que ve el atleta en
 * Nexo, el mismo pintor desde el 6-dic) y la guía. La usan también las pruebas
 * de seguridad del enlace personal (`tests/seguridad/nexo-http/seccion-ef.mjs`).
 */

const NOTA = "Sal tranquilo y disfruta: nos vemos en meta.";
const secciones = FILA.secciones as SeccionDelInforme[];
const texto = (k: string) => secciones.find((s) => s.clave === k)!.texto;
const estructura: EstructuraDeLaGuia = {
  entradas: FILA.entradas as unknown as EntradasDelInforme,
  cifras: FILA.cifras as unknown as CifrasDelInforme,
  secciones,
};

/** Lo que no puede salir en ningún pintor: el título, el texto y las cifras propias de las dos ocultas. */
const LO_OCULTO = [
  tituloDe("dia_d", "personal"),
  texto("dia_d"),
  TEXTO_DEL_DIA_D.despertador,
  tituloDe("gestion", "personal"),
  texto("gestion"),
  "3:38:55", // el tiempo final (solo en «Ritmo y estrategia»)
];

/**
 * Lo que el A4 pinta de esas secciones cuando se ven. Desde el pintor personal
 * único (3af6f6e8) «Ritmo y estrategia» sale en el A4 como cifras grandes (el
 * tiempo redondeado, 3:39–3:49, y la cifra de ritmo), no como la frase: se busca
 * la cifra, no el texto. «No enseña lo oculto» sigue usando LO_OCULTO entero.
 */
const LO_QUE_PINTA_EL_A4 = [
  tituloDe("dia_d", "personal"),
  texto("dia_d"),
  TEXTO_DEL_DIA_D.despertador,
  tituloDe("gestion", "personal"),
  'data-cifra="ritmo"',
];

/** La misma fila sin ocultar nada: para ver que lo que se busca SÍ lo pinta cada uno cuando se ve. */
const todoVisible = secciones.map((s) => ({ ...s, visible: true }));

function a4(conLasOcultas = false): string {
  return renderToStaticMarkup(
    <InformeCarrera
      datos={{
        carrera: estructura.entradas.carrera!,
        cifras: estructura.cifras,
        secciones: conLasOcultas ? todoVisible : secciones,
        respuestas: estructura.entradas.respuestas,
        version: FILA.version,
        fecha: "2026-11-28",
        hoy: "2026-11-28",
        para: "Atleta de prueba",
        entrenador: "Club de Prueba",
      }}
      marcaDePrueba={null}
    />,
  );
}

function guia(conLasOcultas = false): string {
  const g = guiaDeLaCarrera({ ...estructura, secciones: conLasOcultas ? todoVisible : secciones }, {
    hoy: "2026-11-28",
    ruta: null,
    abiertoEn: () => ({ estado: "desconocido", franjas: [], salvoFestivo: false }),
    entrenador: { nombre: "Club de Prueba", whatsapp: null, correo: null },
  });
  return renderToStaticMarkup(<GuiaCarrera guia={g} formato="a4" mapas={{ alrededores: null }} marcaDePrueba={null} atribucionDelTiempo={null} />);
}

describe("la fila de prueba", () => {
  it("lleva dos secciones ocultas que se pueden ocultar y la nota primera", () => {
    const ocultas = secciones.filter((s) => s.visible === false).map((s) => s.clave);
    expect(ocultas).toEqual(["dia_d", "gestion"]);
    expect(ocultas.every(esOcultable)).toBe(true);
    expect(secciones[0]).toMatchObject({ clave: "nota", texto: NOTA, origen: "entrenador" });
    // Lo que se busca existe en la fila: si no, «no lo enseña» no probaría nada.
    expect(JSON.stringify(FILA)).toContain("3:38:55");
  });
});

describe.each([
  // La guía es genérica: no lleva «Ritmo y estrategia» ni aunque se vea; el día D, sí.
  ["el A4 del entrenador", a4, 'class="cifras-grandes"', LO_QUE_PINTA_EL_A4],
  ["la guía", guia, 'data-hoja="tiempo"', [texto("dia_d"), TEXTO_DEL_DIA_D.despertador]],
])("%s", (_, pintar, loQueVieneDespues, loQuePintaSiSeVe) => {
  const html = pintar();

  it("sin ocultar nada, lo pinta (la prueba no es vacía)", () => {
    const todo = pintar(true);
    for (const x of loQuePintaSiSeVe) expect(todo, x).toContain(x);
  });

  it("no enseña lo oculto", () => {
    for (const x of LO_OCULTO) expect(html, x).not.toContain(x);
    expect(html).not.toContain('data-cifra="ritmo"'); // la cifra del A4
  });

  it("enseña la nota, arriba", () => {
    expect(html).toContain(NOTA);
    expect(html.indexOf(NOTA)).toBeLessThan(html.indexOf(loQueVieneDespues));
  });
});

/*
 * LO QUE LA TABLA DA POR VISIBLE SALE EN LA GUÍA (QA 29-nov, IRONMAN 70.3
 * Mallorca: la tabla decía «visible» y la guía no traía «Alrededores»: la
 * carrera no tiene entorno de OSM). Sin datos, la hoja no sale y la tabla lo
 * dice (`seccionesSinDatos` → «sin datos»); con datos, sale.
 */
describe("«Alrededores» sin datos de entorno", () => {
  const visibles = secciones.map((s) => ({ ...s, visible: true }));
  const pintada = (e: EstructuraDeLaGuia) => {
    const g = guiaDeLaCarrera(e, { hoy: "2026-11-28", ruta: null, abiertoEn: null, entrenador: { nombre: "Club de Prueba", whatsapp: null, correo: null } });
    return { g, html: renderToStaticMarkup(<GuiaCarrera guia={g} formato="movil" mapas={{ alrededores: null }} marcaDePrueba={null} atribucionDelTiempo={null} />) };
  };
  const conEntorno: EstructuraDeLaGuia = { ...estructura, secciones: visibles };
  const sinEntorno: EstructuraDeLaGuia = { ...conEntorno, entradas: { ...estructura.entradas, entorno: null } };

  it("con lugares: la tabla no dice «sin datos» y la guía pinta sus dos hojas", () => {
    expect(seccionesSinDatos(conEntorno)).toEqual([]);
    const { html } = pintada(conEntorno);
    expect(html).toContain('data-hoja="alrededores"');
    expect(html).toContain('data-hoja="compra"');
  });

  it("sin lugares: «sin datos» en la tabla, ninguna de las dos hojas, y la numeración no deja hueco", () => {
    expect(seccionesSinDatos(sinEntorno)).toEqual(["entorno"]);
    expect(seccionesSinDatos({ ...sinEntorno, entradas: { ...sinEntorno.entradas, entorno: { ...estructura.entradas.entorno!, lugares: [] } } })).toEqual(["entorno"]);
    const { g, html } = pintada(sinEntorno);
    expect(g.sin_datos).toEqual(["entorno"]);
    expect(html).not.toContain('data-hoja="alrededores"');
    expect(html).not.toContain('data-hoja="compra"');
    expect(g.numeros.alrededores).toBe(0);
  });

  it("oculta y sin datos: dice «oculta», no «sin datos»", () => {
    const oculta = sinEntorno.secciones.map((s) => (s.clave === "entorno" ? { ...s, visible: false } : s));
    expect(seccionesSinDatos({ ...sinEntorno, secciones: oculta })).toEqual([]);
  });
});
