import { describe, expect, it } from "vitest";

import type { ClimaDelInforme } from "../modelo";
import type { CambiosEntreVersiones } from "../motor/ciclo";

import type { UltimaPrevision } from "./modelo";
import { consejosQueCambian, debeGuardarse, resumenDeLaPrevision, ritmoMenor, tipoDeLaPrevision, tocaMirar } from "./resumen";

const SIN: CambiosEntreVersiones = { clima: "prevision", carrera_cambio: false };

describe("consejosQueCambian", () => {
  it("las cifras que cambian y los avisos materiales que entran o salen (no los que no lo son)", () => {
    const c: CambiosEntreVersiones = { ...SIN, hidratacion: { antes: "moderada", ahora: "alta" }, ritmo_s: { antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12300, lento: 12900 } } };
    expect(consejosQueCambian(c, ["calor_tipico", "carrera_en_menos_de_28_dias"], ["calor_previsto", "fecha_pasada"])).toEqual([
      { clave: "hidratacion", antes: "moderada", ahora: "alta" },
      { clave: "ritmo_s", antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12300, lento: 12900 } },
      { clave: "aviso_nuevo", aviso: "calor_previsto" },
      { clave: "aviso_fuera", aviso: "calor_tipico" },
    ]);
    expect(consejosQueCambian(SIN, ["sin_clima"], [])).toEqual([]);
  });
});

describe("tipoDeLaPrevision", () => {
  it("revisar si hay algo que no es del tiempo; si no, consejo o solo tiempo", () => {
    expect(tipoDeLaPrevision(["prosa_nueva"], [])).toBe("revisar");
    expect(tipoDeLaPrevision(["hidratacion", "conflictos"], [{ clave: "hidratacion" }])).toBe("revisar");
    expect(tipoDeLaPrevision(["carrera_cambio"], [])).toBe("revisar");
    expect(tipoDeLaPrevision(["hidratacion"], [{ clave: "hidratacion" }])).toBe("cambia_consejo");
    // Que se vaya el calor también cambia lo que hace (aunque `cambioMaterial` solo mira los nuevos).
    expect(tipoDeLaPrevision([], [{ clave: "aviso_fuera", aviso: "calor_previsto" }])).toBe("cambia_consejo");
    expect(tipoDeLaPrevision([], [])).toBe("solo_tiempo");
    // Lo menor (el tiempo previsto, < 2 min) no cuenta.
    expect(tipoDeLaPrevision([], [{ clave: "ritmo_s", menor: true }])).toBe("solo_tiempo");
  });
});

describe("el tiempo previsto en la D-2: menos de `R10.d2_ritmo_minimo_s` (2 min) en los DOS extremos no cambia el consejo", () => {
  const r = (a: [number, number], b: [number, number]) => ({ antes: { rapido: a[0], lento: a[1] }, ahora: { rapido: b[0], lento: b[1] } });
  it("ritmoMenor", () => {
    expect(ritmoMenor(r([12000, 12600], [12048, 12663]), 120)).toBe(true);
    expect(ritmoMenor(r([12000, 12600], [12119, 12719]), 120)).toBe(true);
    expect(ritmoMenor(r([12000, 12600], [12120, 12650]), 120)).toBe(false);
    expect(ritmoMenor(r([12000, 12600], [11950, 12480]), 120)).toBe(false);
    expect(ritmoMenor({ antes: null, ahora: { rapido: 1, lento: 2 } }, 120)).toBe(false);
    expect(ritmoMenor(r([12000, 12600], [12048, 12663]), 30)).toBe(false);
  });
  const base = {
    dias: 2,
    ventana: null,
    antes: { clima: null, cifras: { avisos: [] } },
    ahora: { clima: null, cifras: { avisos: [] } },
  };
  it("Valencia (3:20–3:30 → 3:21–3:31): un toque; se enseña, menor, y deja de ser material", () => {
    const x = resumenDeLaPrevision({ ...base, cambios: { ...SIN, ritmo_s: { antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12048, lento: 12663 } } }, motivos: ["ritmo_s"], ritmoMinimoS: 120 });
    expect(x.tipo).toBe("solo_tiempo");
    expect(x.consejos).toEqual([{ clave: "ritmo_s", antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12048, lento: 12663 }, menor: true }]);
    expect(x.motivos).toEqual([]);
  });
  it("2 min o más en un extremo: «Aprobar y enviar»; con otro consejo, también", () => {
    const grande = resumenDeLaPrevision({ ...base, cambios: { ...SIN, ritmo_s: { antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12060, lento: 12720 } } }, motivos: ["ritmo_s"], ritmoMinimoS: 120 });
    expect(grande.tipo).toBe("cambia_consejo");
    expect(grande.motivos).toEqual(["ritmo_s"]);
    const conBebida = resumenDeLaPrevision({
      ...base,
      cambios: { ...SIN, hidratacion: { antes: "moderada", ahora: "alta" }, ritmo_s: { antes: { rapido: 12000, lento: 12600 }, ahora: { rapido: 12048, lento: 12663 } } },
      motivos: ["hidratacion", "ritmo_s"],
      ritmoMinimoS: 120,
    });
    expect(conBebida.tipo).toBe("cambia_consejo");
    expect(conBebida.motivos).toEqual(["hidratacion"]);
  });
});

describe("tocaMirar", () => {
  const f = { tipo: "personal" as const, d7_modo: "revisar" as const, fecha_carrera: "2026-12-06", ultima: null };
  it("a 0–2 días, sí; antes o después, no", () => {
    expect(tocaMirar(f, "2026-12-04")).toEqual({ toca: true, dias: 2 });
    expect(tocaMirar(f, "2026-12-06")).toEqual({ toca: true, dias: 0 });
    expect(tocaMirar(f, "2026-12-03")).toEqual({ toca: false, motivo: "fuera_de_plazo" });
    expect(tocaMirar(f, "2026-12-07")).toEqual({ toca: false, motivo: "fuera_de_plazo" });
    expect(tocaMirar({ ...f, fecha_carrera: null }, "2026-12-04")).toEqual({ toca: false, motivo: "fuera_de_plazo" });
  });
  it("también con «Sin D-7» (decisión del dueño, 1-dic: el entrenador la aprueba igual), personal o guía", () => {
    const sinD7 = { ...f, d7_modo: "sin_d7" as const };
    const guia = { ...f, tipo: "guia" as const, d7_modo: "sin_d7" as const };
    expect(tocaMirar(sinD7, "2026-12-04")).toEqual({ toca: true, dias: 2 });
    expect(tocaMirar(guia, "2026-12-04")).toEqual({ toca: true, dias: 2 });
  });
  it("una vez al día", () => {
    const ultima: UltimaPrevision = { id: "p1", estado: "pendiente", base_version: 1, tipo: "solo_tiempo", creada_at: "2026-12-04T05:45:10Z" };
    expect(tocaMirar({ ...f, ultima }, "2026-12-04")).toEqual({ toca: false, motivo: "ya_hoy" });
    expect(tocaMirar({ ...f, ultima }, "2026-12-05")).toEqual({ toca: true, dias: 1 });
  });
});

describe("debeGuardarse", () => {
  const u = (estado: UltimaPrevision["estado"]): UltimaPrevision => ({ id: "p1", estado, base_version: 1, tipo: "solo_tiempo", creada_at: "2026-12-04T05:45:00Z" });
  it("la primera, siempre; una pendiente se sustituye por la de hoy", () => {
    expect(debeGuardarse(null, "solo_tiempo")).toBe(true);
    expect(debeGuardarse(u("pendiente"), "solo_tiempo")).toBe(true);
  });
  it("tras enviarla, revisarla o descartarla, solo si cambia algún consejo", () => {
    for (const e of ["aprobada", "en_revision", "descartada"] as const) {
      expect(debeGuardarse(u(e), "solo_tiempo")).toBe(false);
      expect(debeGuardarse(u(e), "cambia_consejo")).toBe(true);
      expect(debeGuardarse(u(e), "revisar")).toBe(true);
    }
  });
});

describe("resumenDeLaPrevision", () => {
  it("lo típico entregado frente a la previsión: su ventana, la tabla y el tipo", () => {
    const tipico: ClimaDelInforme = { origen: "tipico", aire_max_c: 17, aire_min_c: 8, agua_c: null, humedad_pct: 65, viento_kmh: 12, wbgt_c: 14, consultado_at: null, fuente: null };
    const prevision: ClimaDelInforme = { ...tipico, origen: "prevision", aire_max_c: 25, wbgt_c: 23, consultado_at: "2026-12-04T05:45:00Z" };
    const r = resumenDeLaPrevision({
      dias: 2,
      ventana: { salida: "08:35", llegada: "11:50", duracion_min: 180, oleada: 3 },
      antes: { clima: tipico, cifras: { avisos: [] } },
      ahora: { clima: prevision, cifras: { avisos: ["calor_previsto"] } },
      cambios: { ...SIN, hidratacion: { antes: "moderada", ahora: "alta" } },
      motivos: ["hidratacion", "avisos_nuevos"],
      ritmoMinimoS: 120,
    });
    expect(r).toMatchObject({ dias_antes: 2, ventana: { salida: "08:35", llegada: "11:50", oleada: 3 }, origen_antes: "tipico", tipo: "cambia_consejo" });
    expect(r.consejos.map((c) => c.aviso ?? c.clave)).toEqual(["hidratacion", "calor_previsto"]);
    expect(r.filas.find((f) => f.clave === "wbgt")).toMatchObject({ antes: 14, ahora: 23, cambia: true });
    // Sin textos de nadie: solo claves y números.
    expect(JSON.stringify(r)).not.toMatch(/[«»]/);
  });
});
