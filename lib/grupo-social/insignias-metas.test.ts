/**
 * Las insignias de las METAS MENSUALES (fase 2): «Meta del mes» y «Récord del
 * grupo» (las da el grupo, al cerrar el mes, a quien aportó) y el «Mes récord»
 * personal ampliado por deporte con LA medición de las metas. Idéntico en
 * entrenos-online y en Nexo.
 */
import { describe, expect, it } from "vitest";

import {
  catalogoDeInsignias,
  CLAVES_INSIGNIA,
  claveDeMetaDelMes,
  claveDeRecordDelGrupo,
  deporteDeMesRecord,
  evaluarInsignias,
  insigniasDeMetasDelMes,
  metaDeInsignia,
  porDeporteDeMes,
  tituloDeInsignia,
  type HitoDeMetaDelMes,
  type MesDeAtleta,
} from "@/lib/grupo-social/insignias";
import { CLAVES_META } from "@/lib/grupo-social/metas-mes";

const hito = (x: Partial<HitoDeMetaDelMes>): HitoDeMetaDelMes => ({
  athleteId: "a1",
  mes: "2026-11",
  meta: "natacion",
  alcanzada: true,
  recordBatido: false,
  aporto: true,
  ...x,
});

describe("«Meta del mes» y «Récord del grupo»", () => {
  it("hay una de cada por meta (5 + 5), con su ficha", () => {
    for (const m of CLAVES_META) {
      expect(CLAVES_INSIGNIA).toContain(claveDeMetaDelMes(m));
      expect(CLAVES_INSIGNIA).toContain(claveDeRecordDelGrupo(m));
      expect(catalogoDeInsignias()[claveDeMetaDelMes(m)].nombre).toMatch(/^Meta del mes · /);
      expect(metaDeInsignia(claveDeRecordDelGrupo(m))).toEqual({ tipo: "record", meta: m });
    }
    expect(metaDeInsignia("mes_record")).toBeNull();
    expect(metaDeInsignia("meta_mes_remo")).toBeNull();
    expect(tituloDeInsignia("meta_mes_ciclismo", "2026-11")).toBe("Meta del mes · Bici");
    expect(tituloDeInsignia("record_grupo_total", "2026-11")).toBe("Récord del grupo · Total");
  });

  it("al cerrar el mes, la meta alcanzada y el récord batido se dan a quien aportó, con el mes de periodo y sin cifras", () => {
    const r = insigniasDeMetasDelMes(
      [hito({}), hito({ meta: "total", recordBatido: true }), hito({ athleteId: "a2", aporto: false })],
      { hoy: "2026-12-01", desde: null },
    );
    expect(r).toEqual([
      { athleteId: "a1", clave: "meta_mes_natacion", periodo: "2026-11", detalle: {} },
      { athleteId: "a1", clave: "meta_mes_total", periodo: "2026-11", detalle: {} },
      { athleteId: "a1", clave: "record_grupo_total", periodo: "2026-11", detalle: {} },
    ]);
  });

  it("un mes aún abierto no da nada; uno que acaba antes de inicioInsignias, tampoco", () => {
    expect(insigniasDeMetasDelMes([hito({})], { hoy: "2026-11-30", desde: null })).toEqual([]);
    expect(insigniasDeMetasDelMes([hito({ mes: "2026-10" })], { hoy: "2026-12-01", desde: "2026-11-02" })).toEqual([]);
  });

  it("sin llegar ni batir, nada; repetida en la entrada, una sola", () => {
    expect(insigniasDeMetasDelMes([hito({ alcanzada: false })], { hoy: "2026-12-01", desde: null })).toEqual([]);
    expect(insigniasDeMetasDelMes([hito({}), hito({})], { hoy: "2026-12-01", desde: null })).toHaveLength(1);
  });
});

describe("«Mes récord» por deporte", () => {
  const mes = (m: string, horas: number, porDeporte?: MesDeAtleta["porDeporte"]): MesDeAtleta => ({
    mes: m,
    segundos: horas * 3600,
    planificadas: 0,
    hechas: 0,
    porDeporte,
  });

  it("supera su mejor mes de un deporte → «Mes récord · Natación» con el deporte en el periodo", () => {
    const meses = [
      mes("2026-07", 10, { natacion: 8 }),
      mes("2026-08", 10, { natacion: 9 }),
      mes("2026-09", 10, { natacion: 7 }),
      mes("2026-10", 9, { natacion: 12, carrera: 30 }),
    ];
    const r = evaluarInsignias({ semanas: [], meses, records: [], ganadas: [] }, { hoy: "2026-11-05", desde: null });
    const recs = r.filter((x) => x.clave === "mes_record");
    expect(recs.map((x) => x.periodo)).toEqual(["natacion-2026-10"]);
    expect(recs[0]!.detalle).toEqual({ deporte: "natacion", valor: 12 });
    expect(tituloDeInsignia("mes_record", "natacion-2026-10")).toBe("Mes récord · Natación");
    // El Total sigue con su periodo de siempre y su título de siempre.
    expect(tituloDeInsignia("mes_record", "2026-10")).toBe("Mes récord");
  });

  it("hace falta histórico en ESE deporte (mesRecordMinimoMeses desde su primer mes con algo)", () => {
    const meses = [mes("2026-07", 10, {}), mes("2026-08", 10, {}), mes("2026-09", 10, { fuerza: 2 }), mes("2026-10", 10, { fuerza: 6 })];
    const r = evaluarInsignias({ semanas: [], meses, records: [], ganadas: [] }, { hoy: "2026-11-05", desde: null });
    expect(r.filter((x) => x.clave === "mes_record" && x.periodo.startsWith("fuerza"))).toEqual([]);
  });

  it("lee el por_deporte de la base y descarta lo que no es número", () => {
    expect(porDeporteDeMes({ natacion: "12.40", ciclismo: 9.5, remo: 3, carrera: "x" })).toEqual({ natacion: 12.4, ciclismo: 9.5 });
    expect(porDeporteDeMes({})).toBeUndefined();
    expect(porDeporteDeMes(null)).toBeUndefined();
    expect(deporteDeMesRecord("ciclismo-2026-10")).toBe("ciclismo");
    expect(deporteDeMesRecord("2026-10")).toBeNull();
  });
});
