import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import type { CifrasDelInforme, FotoDeLaCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { CLAVES_DE_RESPUESTA } from "@/lib/preparacion-carrera/modelo";
import { CLAVES_DE_AVISO, type PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import { filasDeCifras } from "@/lib/preparacion-carrera/filas-de-cifras";

import { aplicaLaD7, AVISO, PREGUNTA, RECHAZO, rotuloDeRechazo } from "./etiquetas";
import FILA from "./fila-con-ocultas.json";
import { filasDelHistorial } from "./historial";
import { InformeDenso, textoDeLosAvisos, valorDeCifra } from "./informe-denso";

describe("aplicaLaD7: «D-7» en rojo solo si se rehace a D-7", () => {
  it("una guía sin entregar: no, aunque la fila diga `revisar` (el valor por defecto de la columna)", () => {
    expect(aplicaLaD7("guia", null, false)).toBe(false);
    expect(aplicaLaD7("guia", "revisar", false)).toBe(false);
  });
  it("entregada, manda el modo elegido al aprobar", () => {
    expect(aplicaLaD7("guia", "sin_d7", true)).toBe(false);
    expect(aplicaLaD7("guia", "revisar", true)).toBe(true);
    expect(aplicaLaD7("personal", "sin_d7", true)).toBe(false);
  });
  it("un personal sin entregar: sí (su defecto se rehace)", () => {
    expect(aplicaLaD7("personal", null, false)).toBe(true);
  });
});

/* ── QA 29-nov: ninguna clave del motor llega a la pantalla sin su rótulo ── */

/** Una clave interna a la vista: `sin_marca_ni_objetivo`, `duracion_generica`… */
const CLAVE_A_LA_VISTA = /\b[a-z]+(?:_[a-z0-9]+)+\b/;
/** Lo que se lee de un HTML: sin etiquetas, atributos ni enlaces. */
const textoVisible = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/g, " ");

const raiz = join(__dirname, "..", "..");
const fuente = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");

describe("los rótulos de las claves del motor", () => {
  it("cada aviso y cada pregunta tiene el suyo", () => {
    for (const a of CLAVES_DE_AVISO) expect(AVISO[a], a).toBeTruthy();
    for (const p of CLAVES_DE_RESPUESTA) expect(PREGUNTA[p], p).toBeTruthy();
  });

  it("cada rechazo del validador tiene el suyo (si se añade una frase prohibida, hay que darle rótulo)", () => {
    const claves = new Set<string>();
    for (const f of ["lib/preparacion-carrera/frases-prohibidas.ts", "lib/preparacion-carrera/motor/enmiendas.ts", "lib/preparacion-carrera/motor/redaccion.ts"]) {
      const t = fuente(f);
      for (const m of t.matchAll(/\["([a-z0-9_]+)", \//g)) claves.add(m[1]!);
      for (const m of t.matchAll(/clave: "([a-z0-9_]+)", fragmento/g)) claves.add(m[1]!);
      for (const m of t.matchAll(/no\.push\("([a-z0-9_]+)"\)/g)) claves.add(m[1]!);
      for (const m of t.matchAll(/\? \["([a-z0-9_]+)"\] : \[\]/g)) claves.add(m[1]!);
    }
    expect(claves.size).toBeGreaterThan(30);
    const sinRotulo = [...claves].filter((c) => !RECHAZO[c]);
    expect(sinRotulo).toEqual([]);
    expect(claves.has("marcador_sin_poner")).toBe(true);
    expect(rotuloDeRechazo("una_clave_nueva")).not.toMatch(CLAVE_A_LA_VISTA);
  });

  it("el informe en denso no pinta ninguna clave: cifras sin número, avisos y neopreno", () => {
    const base = FILA.cifras as unknown as CifrasDelInforme;
    const plan = base.plan as PlanDelInforme;
    const cifras = {
      ...base,
      avisos: [...CLAVES_DE_AVISO],
      plan: {
        ...plan,
        ritmo: { ...plan.ritmo, aplica: false, motivo: "sin_marca_ni_objetivo", tramos: [], tiempo_s: null },
        hidratos: { ...plan.hidratos, tipo: "poco", g_h: null },
        bebida: { ...plan.bebida, banda: null, motivo: "menos_de_60_min" },
        sodio: { ...plan.sodio, banda: null, motivo: "sin_datos" },
      },
    } as unknown as CifrasDelInforme;
    const html = renderToStaticMarkup(
      createElement(InformeDenso, { carrera: FILA.entradas.carrera as unknown as FotoDeLaCarrera, cifras, secciones: FILA.secciones as SeccionDelInforme[] }),
    );
    expect(textoVisible(html)).not.toMatch(CLAVE_A_LA_VISTA);
    expect(html).toContain("sin marca ni objetivo");
    // La tabla de cifras de la revisión pinta `valorDeCifra` de las mismas filas.
    for (const f of filasDeCifras(cifras.plan as PlanDelInforme, cifras, {})) expect(valorDeCifra(f), f.clave).not.toMatch(CLAVE_A_LA_VISTA);
    expect(textoDeLosAvisos(["duracion_generica", "ritmo_sin_marca_ni_objetivo"])).toBe("duración típica (sin objetivo ni marca) · sin ritmo: falta marca u objetivo");
  });
});

describe("el historial (QA 29-nov)", () => {
  const enmienda = (id: string, ruta: string, antes: unknown, despues: unknown) => ({
    id,
    informe_id: "i",
    version_n: 1,
    ruta,
    antes,
    despues,
    motivo: null,
    autor: "yo",
    creada_at: `2026-11-29T12:0${id}:00Z`,
    retirada_por: null,
    retirada_at: null,
    conflicto_en: null,
  });
  const filas = filasDelHistorial(
    {
      expediente: { solicitado_at: null, solicitado_por: null, origen: "entrenador", rechazado_at: null, rechazo_motivo: null, athlete_id: null, peticion_id: null },
      versiones: [],
      enmiendas: [
        enmienda("1", "ocultar.entorno", false, true),
        enmienda("2", "ocultar.entorno", true, false),
        enmienda("3", "respuesta.hidratos_entreno_g_h", "hasta_30", "30_a_60"),
        enmienda("4", "parametro.r1.techo_absoluto_gh", 90, 80),
      ],
      entregas: [],
      nombres: {},
      titulos: { entorno: "Alrededores" },
    },
    "yo",
  );
  const de = (clave: string) => filas.find((f) => f.clave === clave)!;

  it("ocultar o mostrar una sección dice lo que hizo, sin «no → sí»", () => {
    expect(de("e1")).toMatchObject({ que: "Ocultó «Alrededores»", detalle: "" });
    expect(de("e2")).toMatchObject({ que: "Mostró «Alrededores»", detalle: "" });
  });

  it("respuestas y parámetros, con su rótulo; ninguna clave a la vista", () => {
    expect(de("e3")).toMatchObject({ que: "Respuesta · Hidratos en entreno (g/h)", detalle: "«≤30» → «30–60»" });
    expect(de("e4").que).toBe("Parámetro · R1 · techo absoluto gh");
    for (const f of filas) expect(`${f.que} ${f.detalle}`).not.toMatch(CLAVE_A_LA_VISTA);
  });

  it("una petición pública entregada por `nexo` sale «En su enlace», sin «sin proveedor»", () => {
    const entrega = (id: string, canal: "nexo" | "pdf", resultado: "ok" | "sin_proveedor") => ({ id, informe_id: "i", version_n: 1, canal, por: "yo", resultado, at: `2026-11-30T10:0${id}:00Z` });
    const publica = filasDelHistorial(
      {
        expediente: { solicitado_at: null, solicitado_por: null, origen: "publica", rechazado_at: null, rechazo_motivo: null, athlete_id: null, peticion_id: "p" },
        versiones: [],
        enmiendas: [],
        entregas: [entrega("1", "nexo", "sin_proveedor"), entrega("2", "pdf", "ok")],
        nombres: {},
        titulos: {},
      },
      "yo",
    );
    expect(publica.find((f) => f.clave === "x1")).toMatchObject({ que: "Entregada · En su enlace", detalle: "" });
    expect(publica.find((f) => f.clave === "x2")).toMatchObject({ que: "Entregada · PDF", detalle: "ok" });
  });
});
