import { describe, expect, it } from "vitest";

import { payloadsDeMetas, payloadsDelDia } from "@/lib/push/metas-push";
import { buildCierrePushPayload, buildEmpujonPushPayload, buildMetasPushPayload } from "@/lib/push/payload";

/** El aviso «Tu grupo» de las metas del mes: uno por atleta, positivo siempre. */
describe("aviso de metas del mes", () => {
  it("junta metas y récords en una frase", () => {
    const p = buildMetasPushPayload(
      [
        { tipo: "meta", nombre: "bici" },
        { tipo: "meta", nombre: "natación" },
        { tipo: "meta", nombre: "el total" },
        { tipo: "record", nombre: "bici" },
      ],
      "noviembre",
    );
    expect(p).toEqual({
      title: "Tu grupo",
      body: "Meta de noviembre conseguida: bici, natación y el total · Récord del grupo: bici",
      url: "/grupo",
      tag: "grupo-metas",
    });
  });

  it("un aviso por atleta con el nombre de la meta en la frase", () => {
    const m = payloadsDeMetas(new Map([["a", [{ tipo: "meta", meta: "total" }]], ["b", []]]), "2026-11");
    expect([...m.keys()]).toEqual(["a"]);
    expect(m.get("a")!.body).toBe("Meta de noviembre conseguida: el total");
  });
});

/** El empujón y el cierre: cortos, tuteando, sin cifras de nadie ni «te faltan». */
describe("empujón y cierre del mes", () => {
  const sinPresion = (body: string) => {
    expect(body).not.toMatch(/falta|te quedan|\d+\s*(km|h|ses)|lesi/i);
    expect(body.length).toBeLessThanOrEqual(140);
  };

  it("el empujón anima al equipo sin cifras", () => {
    const p = buildEmpujonPushPayload(["el total", "bici"], "noviembre");
    expect(p).toEqual({
      title: "Tu grupo",
      body: "Últimos días de noviembre: el grupo está cerca de su meta en el total y bici. ¡Cada sesión suma!",
      url: "/grupo",
      tag: "grupo-metas",
    });
    sinPresion(p.body);
  });

  it("el cierre cuenta metas y récords, nunca cifras de volumen", () => {
    const b = (x: Partial<Parameters<typeof buildCierrePushPayload>[0]>) =>
      buildCierrePushPayload({ nombreDelMes: "octubre", conseguidas: 0, total: 5, records: [], ...x }).body;
    expect(b({ conseguidas: 3, records: ["natación"] })).toBe("Octubre cerrado: el grupo consiguió 3 de 5 metas y batió su récord en natación. ¡Gracias por sumar!");
    expect(b({ conseguidas: 5 })).toBe("Octubre cerrado: el grupo consiguió sus 5 metas. ¡Gracias por sumar!");
    expect(b({ conseguidas: 1, total: 1 })).toBe("Octubre cerrado: el grupo consiguió su meta. ¡Gracias por sumar!");
    expect(b({ records: ["bici", "el total"] })).toBe("Octubre cerrado: el grupo batió su récord en bici y el total. ¡Gracias por sumar!");
    for (const x of [{ conseguidas: 3, records: ["natación", "bici", "carrera"] }, { conseguidas: 5 }]) {
      expect(b(x)).not.toMatch(/falta|lesi|km|\bh\b/i);
    }
  });

  it("payloadsDelDia: un aviso por atleta según su tipo", () => {
    const m = payloadsDelDia(
      new Map([
        ["a", { tipo: "empujon" as const, mes: "2026-11", metas: ["ciclismo" as const] }],
        ["b", { tipo: "cierre" as const, mes: "2026-10", conseguidas: 2, total: 4, records: ["total" as const] }],
        ["c", { tipo: "hitos" as const, mes: "2026-11", avisos: [] }],
      ]),
    );
    expect([...m.keys()]).toEqual(["a", "b"]);
    expect(m.get("a")!.body).toBe("Últimos días de noviembre: el grupo está cerca de su meta en bici. ¡Cada sesión suma!");
    expect(m.get("b")!.body).toBe("Octubre cerrado: el grupo consiguió 2 de 4 metas y batió su récord en el total. ¡Gracias por sumar!");
  });
});
