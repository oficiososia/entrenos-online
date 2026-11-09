import { describe, expect, it } from "vitest";

import { payloadsDeMetas } from "@/lib/push/metas-push";
import { buildMetasPushPayload } from "@/lib/push/payload";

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
