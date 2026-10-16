/**
 * La lectura de las MEZCLAS DE ZONAS del mapa (`leerMezclasDeZonas`): un
 * fallo de lectura es `ok: false`, nunca «sin mezclas». Antes, cualquier fallo
 * devolvía las mezclas vacías sin decir nada: el motor estimaba entonces todo
 * como rodaje aeróbico, el TSS (y con él el TSB de la Foto, el roster y el
 * mapa) cambiaba, y su único aviso (`carga_estimada_sin_metodologia`) no se
 * lista en pantalla.
 */
import { describe, expect, it } from "vitest";

import { makeFakeSupabase } from "../test-helpers/fake-supabase";
import { leerMezclasDeZonas, mezclasParaElMapa } from "./mezclas-queries";
import { SIN_MEZCLAS } from "./fuente";

const CEJUELA = { id: "m-cej", name: "Cejuela", code: "cejuela" };
const OTRA = { id: "m-otra", name: "Otra", code: "otra" };
const plantillas = [
  { methodology_id: "m-cej", phase_code: "base", zone_code: "Z2", target_pct: 80, distance_band: null },
  { methodology_id: "m-cej", phase_code: "base", zone_code: "Z4", target_pct: 20, distance_band: null },
  { methodology_id: "m-otra", phase_code: "build", zone_code: "Z3", target_pct: 100, distance_band: "long" },
];

describe("leerMezclasDeZonas", () => {
  it("la metodología del plan: sus mezclas por banda y su nombre", async () => {
    const { client } = makeFakeSupabase({ training_methodologies: [CEJUELA, OTRA], methodology_zone_templates: plantillas });
    const r = await leerMezclasDeZonas(client, "m-otra");
    expect(r).toEqual({
      ok: true,
      metodologia: "Otra",
      mezclasPorBanda: { short: {}, long: { build: [{ zone_code: "Z3", target_pct: 100 }] }, all: {} },
    });
  });

  it("sin metodología en el plan: la de andamiaje", async () => {
    const { client } = makeFakeSupabase({ training_methodologies: [CEJUELA, OTRA], methodology_zone_templates: plantillas });
    const r = await leerMezclasDeZonas(client, null);
    if (!r.ok) throw new Error(r.error);
    expect(r.metodologia).toBe("Cejuela");
    expect(r.mezclasPorBanda.all.base).toHaveLength(2);
  });

  it("sin metodología de andamiaje en la BD: sin mezclas, CONFIRMADO (no un fallo)", async () => {
    const { client } = makeFakeSupabase({ training_methodologies: [OTRA], methodology_zone_templates: plantillas });
    expect(await leerMezclasDeZonas(client, null)).toEqual({ ok: true, mezclasPorBanda: SIN_MEZCLAS, metodologia: null });
  });

  it("las plantillas no se pudieron leer → `ok: false` con su porqué (antes: mezclas vacías en silencio)", async () => {
    const { client } = makeFakeSupabase(
      { training_methodologies: [CEJUELA], methodology_zone_templates: plantillas },
      { tableErrors: { methodology_zone_templates: { code: "57014", message: "canceling statement due to statement timeout" } } },
    );
    expect(await leerMezclasDeZonas(client, "m-cej")).toEqual({ ok: false, error: "canceling statement due to statement timeout" });
  });

  it("la metodología no se pudo leer → `ok: false` (antes: sin andamiaje, mezclas vacías)", async () => {
    const { client } = makeFakeSupabase(
      { training_methodologies: [CEJUELA], methodology_zone_templates: plantillas },
      { tableErrors: { training_methodologies: { message: "57014" } } },
    );
    expect((await leerMezclasDeZonas(client, null)).ok).toBe(false);
  });
});

describe("mezclasParaElMapa", () => {
  it("un fallo: el mapa sigue sin mezclas, pero con su aviso", () => {
    const m = mezclasParaElMapa({ ok: false, error: "57014" });
    expect(m.mezclasPorBanda).toBe(SIN_MEZCLAS);
    expect(m.metodologia).toBeNull();
    expect(m.aviso).toContain("No se pudo leer el reparto de zonas");
    expect(m.aviso).toContain("57014");
  });

  it("leídas: las suyas y sin aviso", () => {
    const mezclasPorBanda = { short: {}, long: {}, all: { base: [{ zone_code: "Z2", target_pct: 100 }] } };
    expect(mezclasParaElMapa({ ok: true, mezclasPorBanda, metodologia: "Cejuela" })).toEqual({
      mezclasPorBanda,
      metodologia: "Cejuela",
      aviso: null,
    });
  });
});
