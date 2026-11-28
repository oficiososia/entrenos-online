import { describe, expect, it } from "vitest";

import { esEntradaActiva, PRIMARY_NAV_ITEMS } from "@/components/layout/nav-items";

const agentesIa = PRIMARY_NAV_ITEMS.find((i) => i.href === "/agentes")!;

describe("esEntradaActiva", () => {
  it("Agentes IA queda marcada en sus tres pestañas y sus subrutas", () => {
    for (const ruta of ["/agentes", "/metodologias", "/knowledge", "/knowledge/abc", "/knowledge/abc/edit"]) {
      expect(esEntradaActiva(agentesIa, ruta)).toBe(true);
    }
  });

  it("no se marca por un prefijo que no es subruta", () => {
    expect(esEntradaActiva(agentesIa, "/knowledgebase")).toBe(false);
    expect(esEntradaActiva(agentesIa, "/library")).toBe(false);
  });

  it("las tres pestañas ya no son entradas sueltas del lateral", () => {
    const hrefs = PRIMARY_NAV_ITEMS.map((i) => i.href);
    expect(hrefs).not.toContain("/metodologias");
    expect(hrefs).not.toContain("/knowledge");
  });

  it("«Competiciones» sustituye a «Carreras» y marca sus subrutas", () => {
    const competiciones = PRIMARY_NAV_ITEMS.find((i) => i.href === "/competiciones")!;
    expect(PRIMARY_NAV_ITEMS.map((i) => i.href)).not.toContain("/carreras");
    for (const ruta of ["/competiciones", "/competiciones/carreras", "/competiciones/catalogo/x", "/competiciones/abc"]) {
      expect(esEntradaActiva(competiciones, ruta)).toBe(true);
    }
  });
});
