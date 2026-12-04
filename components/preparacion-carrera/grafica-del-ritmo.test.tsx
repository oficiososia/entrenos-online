// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { logisticaDesdeJson } from "@/lib/preparacion-carrera/logistica";
import type { HoraDelClima } from "@/lib/preparacion-carrera/modelo";
import { planDeRitmo } from "@/lib/preparacion-carrera/plan-de-ritmo";
import { PARAMETROS_POR_DEFECTO } from "@/lib/preparacion-carrera/reglas";

import { fmtRitmo, fmtTiempo, GraficaDelRitmo } from "./grafica-del-ritmo";
import { LogisticaDelInforme } from "./logistica-del-informe";

const perfil = (km: number, f: (k: number) => number): Array<[number, number]> => Array.from({ length: km * 4 + 1 }, (_, i) => [i / 4, f(i / 4)] as [number, number]);
const hora = (h: string, kmh: number, dir: number): HoraDelClima => ({ hora: h, temp_c: 12, sensacion_c: null, humedad_pct: 70, viento_kmh: kmh, racha_kmh: null, viento_dir: dir, lluvia_mm: null, lluvia_prob: null });
const NORTE = 5 / 111.2;
const conViento = () =>
  planDeRitmo(
    {
      perfil: perfil(10, (k) => (k <= 5 ? k * 12 : 60 - (k - 5) * 12)),
      distancia_km: 10,
      objetivo_s: 3000,
      banda_s: 60,
      trazado: [
        [40, -3],
        [40 + NORTE, -3],
        [40, -3],
      ],
      salida: "09:00",
      horas: [hora("09:00", 25, 0)],
    },
    PARAMETROS_POR_DEFECTO,
  );

describe("la gráfica del plan de ritmo", () => {
  it("personal: el ritmo de cada tramo, el viento, la meta con su banda y los dos modelos", () => {
    const plan = conViento();
    const html = renderToStaticMarkup(
      <GraficaDelRitmo plan={plan} pasos={[{ km: 5, tipo: "km", hora: { desde: "09:25", hasta: "09:26" } }, { km: 10, tipo: "meta", hora: { desde: "09:49", hasta: "09:51" } }]} puestos={[{ km: 5, clases: ["agua"] }]} tomas={[{ km: 4 }]} />,
    );
    for (const t of plan.tramos) expect(html).toContain(fmtRitmo(t.s_km));
    expect(html).toContain("viento de cara");
    expect(html).toContain("de cara");
    expect(html).toContain("a favor");
    expect(html).toContain(`Meta: ${fmtTiempo(3000)}, entre ${fmtTiempo(2940)} y ${fmtTiempo(3060)}`);
    expect(html).toContain("09:25");
    expect(html).toContain("10.2165/00007256-198401040-00003");
    expect(html).toContain("◆ toma");
  });

  it("la guía: sin ritmos ni horas, la forma del esfuerzo en %", () => {
    const html = renderToStaticMarkup(<GraficaDelRitmo plan={conViento()} generica pasos={[{ km: 5, tipo: "km", hora: { desde: "09:25", hasta: "09:26" } }]} />);
    expect(html).toContain("esfuerzo parejo");
    expect(html).not.toContain("Meta:");
    expect(html).not.toContain("09:25");
    expect(html).toMatch(/[+−]\d+ %/);
  });

  it("la guía en un recorrido llano: «±0 %», nunca «−0 %», y la palabra «medio» cabe en su margen", () => {
    const llano = planDeRitmo({ perfil: perfil(21, (k) => 10 + Math.sin(k) * 0.4), distancia_km: 21.0975, objetivo_s: 7200, banda_s: 0 }, PARAMETROS_POR_DEFECTO);
    expect(llano.llano).toBe(true);
    const html = renderToStaticMarkup(<GraficaDelRitmo plan={llano} generica />);
    expect(html).not.toContain("−0 %");
    expect(html).toContain("±0 %");
    // El texto «medio» acaba en x = izq − 4 con ancla final: el margen izquierdo de los dos dibujos deja sitio a sus 5 letras.
    const medios = [...html.matchAll(/<text([^>]*)>medio</g)].map((m) => m[1]).filter((a) => /text-anchor="end"/.test(a));
    expect(medios).toHaveLength(2);
    for (const a of medios) expect(Number(/\sx="([\d.]+)"/.exec(a)![1])).toBeGreaterThanOrEqual(5 * 0.6 * Number(/font-size="(\d+)"/.exec(a)![1]));
  });

  it("cada tramo lleva su etiqueta, también los cortos, y ninguna pisa a otra (QA 4-dic)", () => {
    // Cuestas de 1 km entre llanos largos: antes, en los tramos de menos de 46 (o 40) unidades de ancho, no salía nada.
    const plan = planDeRitmo(
      { perfil: perfil(42, (k) => (k > 11 && k <= 12 ? (k - 11) * 30 : k > 12 && k <= 13 ? 30 - (k - 12) * 30 : k > 28 && k <= 29 ? (k - 28) * 30 : k > 29 && k <= 30 ? 30 - (k - 29) * 30 : 0)), distancia_km: 42, objetivo_s: 13500, banda_s: 300 },
      PARAMETROS_POR_DEFECTO,
    );
    expect(plan.tramos.some((t) => t.hasta_km - t.desde_km <= 1.5)).toBe(true);
    const html = renderToStaticMarkup(<GraficaDelRitmo plan={plan} />);
    // Dos dibujos (el ancho y el estrecho): cada uno, una etiqueta por tramo.
    const etiquetas = [...html.matchAll(/<text[^>]*data-pieza="ritmo-etiqueta"[^>]*>([^<]*)</g)];
    expect(etiquetas).toHaveLength(2 * plan.tramos.length);
    for (const t of plan.tramos) expect(etiquetas.filter((m) => m[1] === fmtRitmo(t.s_km)).length).toBeGreaterThanOrEqual(2);
    // Sin pisarse: dos etiquetas del mismo dibujo no comparten caja.
    for (const dibujo of html.split('data-parte="dibujo"').slice(1)) {
      const cajas = [...dibujo.matchAll(/<text[^>]*data-pieza="ritmo-etiqueta"[^>]*x="([\d.]+)" y="([\d.]+)"[^>]*font-size="(\d+)"[^>]*>([^<]*)</g)].map((m) => {
        const [x, y, f] = [Number(m[1]), Number(m[2]), Number(m[3])];
        const w = m[4]!.length * f * 0.6;
        return { x0: x - w / 2, x1: x + w / 2, y0: y - f * 0.78, y1: y };
      });
      expect(cajas).toHaveLength(plan.tramos.length);
      for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
        const [a, b] = [cajas[i]!, cajas[j]!];
        expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, `${i} y ${j}`).toBe(false);
      }
    }
  });

  it("en un recorrido llano, sin hueco: la banda del perfil y la del ritmo, del alto de lo que llevan (QA 4-dic)", () => {
    const alto = (html: string) => Number(/viewBox="0 0 640 ([\d.]+)"/.exec(html)![1]);
    const sinPerfil = planDeRitmo({ perfil: [], distancia_km: 42.195, objetivo_s: 14400, banda_s: 0 }, PARAMETROS_POR_DEFECTO);
    const llano = planDeRitmo({ perfil: perfil(42, (k) => 8 + Math.sin(k) * 3), distancia_km: 42, objetivo_s: 14400, banda_s: 0 }, PARAMETROS_POR_DEFECTO);
    const conCuestas = planDeRitmo({ perfil: perfil(42, (k) => (k % 10 < 5 ? (k % 10) * 30 : (10 - (k % 10)) * 30)), distancia_km: 42, objetivo_s: 14400, banda_s: 0 }, PARAMETROS_POR_DEFECTO);
    const [a, b, c] = [sinPerfil, llano, conCuestas].map((p) => alto(renderToStaticMarkup(<GraficaDelRitmo plan={p} generica />)));
    expect(sinPerfil.aplica && llano.aplica && conCuestas.aplica).toBe(true);
    expect(a!).toBeLessThan(b!);
    expect(b!).toBeLessThan(c!);
    // El llano sin perfil: la raya del esfuerzo parejo y la base con los puestos, nada más (antes, 176 de alto).
    expect(a!).toBeLessThanOrEqual(110);
    // Y sin ejes en metros donde no hay perfil.
    expect(renderToStaticMarkup(<GraficaDelRitmo plan={sinPerfil} generica />)).not.toMatch(/>\d+ m</);
  });

  it("sin previsión, lo dice; sin plan, nada", () => {
    const sin = planDeRitmo({ perfil: perfil(10, () => 5), distancia_km: 10, objetivo_s: 3000, banda_s: 60 }, PARAMETROS_POR_DEFECTO);
    expect(renderToStaticMarkup(<GraficaDelRitmo plan={sin} />)).toContain("lo añade la previsión de dos días antes");
    const nada = planDeRitmo({ perfil: [], distancia_km: 10, objetivo_s: null, banda_s: 60 }, PARAMETROS_POR_DEFECTO);
    expect(renderToStaticMarkup(<GraficaDelRitmo plan={nada} />)).toBe("");
  });
});

describe("la logística ampliada", () => {
  it("los hechos con su fuente, las oleadas y los puntos de encuentro; sin nada de eso, nada", () => {
    const url = "https://www.ejemplo.org/guia";
    const l = logisticaDesdeJson({
      cajones: { abre: "07:15", url, oleadas: [{ n: 1, hora: "08:15", marca_desde: null, marca_hasta: "2:49:59" }] },
      encuentro: { url, puntos: [{ nombre: "A", lugar: "Rotonda" }] },
      llegada: { hechos: [{ tema: "transporte", texto: "Metro línea 10 desde las 06:00.", url }] },
      tras_la_meta: { hechos: [{ tema: "medalla", texto: "Medalla y avituallamiento.", url }, { tema: "nada", texto: "x", url }] },
    }).logistica;
    const html = renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: l, hora_salida: "08:15" }} entorno={null} />);
    expect(html).toContain("Llegar a la salida");
    expect(html).toContain("Metro línea 10 desde las 06:00.");
    expect(html).toContain("(ejemplo.org)");
    expect(html).toContain("los cajones abren a las 07:15");
    expect(html).toContain("hasta 2:49:59");
    expect(html).toContain("Rotonda");
    expect(html).not.toContain(">x ");
    // Un solo pintor (juicio 29-nov #2): la consigna sola ya es logística útil y sale en su tabla.
    const soloConsigna = renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: logisticaDesdeJson({ consigna: { lugar: "Carpas" } }).logistica, hora_salida: null }} entorno={null} />);
    expect(soloConsigna).toContain("Consigna");
    expect(soloConsigna).toContain("Carpas");
    expect(renderToStaticMarkup(<LogisticaDelInforme carrera={{ logistica: null, hora_salida: "08:15" }} entorno={null} />)).toBe("");
  });
});
