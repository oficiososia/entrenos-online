import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { catalogoDesdeJson } from "./catalogo-desde-json";
import { lineaDelAjustePorCalor, TEXTO_DEL_FRIO } from "./estrategia-de-ritmo";
import type { ClimaDelInforme, EntradaDelCatalogo } from "./modelo";
import { prepararPorReglas } from "./motor/preparar";
import { CATALOGO_DE_MUESTRA, ID_GEL } from "./motor/tomas-de-muestra";
import { calorYFrio, prosaDelRitmoSinLoPintado, ritmoParaPintar } from "./pintar-ritmo";
import type { PlanDelInforme } from "./plan";
import { hayCalorEnCarrera, PARAMETROS_POR_DEFECTO, tiempoEnCarrera } from "./reglas";

const P = PARAMETROS_POR_DEFECTO;
const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");

/** La media de Sevilla (13-dic, 9:00), con su previsión por horas. */
function media(): EntradaDelCatalogo {
  const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, "media-sevilla-2026.json"), "utf8")), 2026, "media-sevilla-2026.json").filas[0]!;
  const { origen: _o, origen_detalle: _d, ...resto } = f;
  void [_o, _d];
  return { ...resto, id: "m", lat: 37.37, lon: -5.99, hora_salida: resto.hora_salida ?? "09:00", descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
}

function clima(t: number[], humedad: number, wbgt: number): ClimaDelInforme {
  return {
    origen: "prevision",
    aire_max_c: Math.max(...t),
    aire_min_c: Math.min(...t),
    agua_c: null,
    humedad_pct: humedad,
    viento_kmh: 8,
    wbgt_c: wbgt,
    consultado_at: "2026-12-06T08:00:00Z",
    fuente: "Open-Meteo",
    horas: t.map((temp, i) => ({ hora: `${String(9 + i).padStart(2, "0")}:00`, temp_c: temp, sensacion_c: temp - 1, humedad_pct: humedad, viento_kmh: 8, racha_kmh: 15, viento_dir: 250, lluvia_mm: 0, lluvia_prob: 0 })),
  };
}

/** 6–14 °C con el 90 % de humedad (WBGT 16,6, por encima del óptimo de R7 y por debajo de la banda moderada de H1). */
const FRIO = clima([5.7, 9.5, 12.4, 14.1], 90, 16.6);
const CALOR = clima([24, 27.5, 30, 31.5], 55, 26.4);

function preparar(prevision: ClimaDelInforme) {
  const t = prepararPorReglas({
    carrera: media(),
    alcance: "personal",
    respuestas: { objetivo: "terminar", tiempo_objetivo_min: 180, hidratos_entreno_g_h: "30_a_60", productos: [{ ref: ID_GEL }] } as never,
    adulto: true,
    prevision,
    entorno: [],
    hoy: "2026-12-06",
    productos: CATALOGO_DE_MUESTRA,
  });
  const texto = (k: string) => t.secciones.find((s) => s.clave === k)?.texto ?? "";
  return { plan: t.cifras.plan as PlanDelInforme, clima: t.cifras.clima ?? null, gestion: texto("gestion"), tiempo: texto("tiempo") };
}

describe("el tiempo en la ventana de carrera (H1 y CA, pc-reglas-1.6)", () => {
  it("el calor, desde la banda moderada de H1 (WBGT o, sin él, el aire); el frío, con el umbral de CA", () => {
    expect(tiempoEnCarrera(FRIO, P)).toMatchObject({ calor: "baja", frio: true, regla: "H1" });
    expect(tiempoEnCarrera(CALOR, P)).toMatchObject({ calor: "alta", frio: false });
    expect(tiempoEnCarrera({ ...FRIO, wbgt_c: null, aire_max_c: 21 }, P).calor).toBe("moderada");
    expect(tiempoEnCarrera(null, P)).toMatchObject({ calor: null, frio: false });
    expect(hayCalorEnCarrera({ calor: "baja" })).toBe(false);
    expect(hayCalorEnCarrera({ calor: "moderada" })).toBe(true);
    expect(hayCalorEnCarrera(undefined)).toBe(false);
  });

  it("la línea del ajuste: «Calor previsto» solo con calor", () => {
    const r = { ajuste_calor: { pct: { min: 0.5, max: 0.6 } } as never, origen: "objetivo" as const };
    expect(lineaDelAjustePorCalor(r, false)).toBeNull();
    expect(lineaDelAjustePorCalor(r, true)).toMatch(/^Calor previsto: .*0,5–0,6 %/);
    expect(lineaDelAjustePorCalor({ ...r, origen: "marca" }, false)).toBe("Tu meta ya cuenta con la previsión del tiempo: va un 0,5–0,6 % más lenta.");
    expect(lineaDelAjustePorCalor({ ajuste_calor: null, origen: "marca" } as never, true)).toBeNull();
  });
});

describe("la media de Sevilla con 6–14 °C: sin calor y con frío en la salida", () => {
  const { plan, clima: c, gestion, tiempo } = preparar(FRIO);

  it("la prosa de las reglas no habla de calor ni de banderas; sí del frío", () => {
    expect(plan.ritmo.ajuste_calor).not.toBeNull();
    expect(plan.plan_b?.claves).not.toContain("calor");
    expect(gestion).not.toContain("Calor previsto");
    expect(gestion).not.toContain("banderas");
    expect(tiempo).not.toContain("banderas");
    if (!plan.calentamiento?.condiciones.includes("CX3")) expect(gestion).toContain(TEXTO_DEL_FRIO);
  });

  it("lo que se pinta: la meta, el ritmo y la llegada; los pasos con el aviso del km 10; las pautas con el frío; sin plan B de calor", () => {
    const r = ritmoParaPintar(plan, c)!;
    expect(r.cifras.map((x) => [x.clave, x.valor, x.unidad])).toEqual([
      ["meta", "3:00", "h"],
      ["ritmo", "8:32", "/km"],
      ["llegada", "12:00", null],
    ]);
    expect(r.pasos.filter((p) => p.control).map((p) => p.km)).toEqual([10]);
    expect(r.pautas.map((p) => p.clave)).toContain("frio");
    expect(r.contingencias).toEqual([]);
  });

  it("la prosa que queda no repite lo pintado", () => {
    const resto = prosaDelRitmoSinLoPintado(gestion, plan, c);
    expect(resto).not.toContain(TEXTO_DEL_FRIO);
    expect(resto).not.toMatch(/Por tu objetivo: /);
    expect(resto).not.toContain("Si pasas el km 10");
  });
});

describe("la media de Sevilla con 24–31 °C: con calor", () => {
  const { plan, clima: c, gestion, tiempo } = preparar(CALOR);

  it("la prosa habla del calor y de las banderas; el plan B de calor se pinta", () => {
    expect(plan.plan_b?.claves).toContain("calor");
    expect(gestion).toContain("Calor previsto");
    expect(tiempo).toContain("banderas");
    const r = ritmoParaPintar(plan, c)!;
    expect(r.pautas.map((p) => p.clave)).not.toContain("frio");
    expect(r.contingencias.length).toBe(1);
    expect(prosaDelRitmoSinLoPintado(gestion, plan, c)).toContain("Calor previsto");
  });
});

describe("los planes guardados antes de pc-reglas-1.6 (sin `tiempo_en_carrera`)", () => {
  const { plan, clima: c } = preparar(FRIO);
  const viejo = { ...plan, tiempo_en_carrera: undefined };

  it("el calor sale de su banda de bebida y el frío del clima guardado", () => {
    expect(calorYFrio(viejo, c)).toEqual({ calor: false, frio: true });
    expect(calorYFrio({ ...viejo, bebida: { ...viejo.bebida, banda: "moderada" } }, { aire_min_c: 15 })).toEqual({ calor: true, frio: false });
  });

  it("su «Calor previsto» sin calor no se pinta; lo demás de la prosa, sí", () => {
    const prosa = "Por tu objetivo: 2:59–3:01 (8:29–8:35 /km). Calor previsto: lo esperable es ir un 0,5–0,6 % más lento que tu objetivo; en populares puede ser más. Si aprieta, el plan B.\n\nUna línea del entrenador.";
    expect(prosaDelRitmoSinLoPintado(prosa, viejo, c)).toBe("Una línea del entrenador.");
  });
});
