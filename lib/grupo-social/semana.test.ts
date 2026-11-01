import { describe, expect, it } from "vitest";

import {
  claveMes,
  claveSemana,
  domingoDe,
  hoyEnMadrid,
  lunesDe,
  mesAnterior,
  mesCerrado,
  semanaCerrada,
  sumarDias,
  ultimoDiaDelMes,
} from "@/lib/grupo-social/semana";

describe("semana lunes-domingo", () => {
  it("el lunes y el domingo de cualquier día", () => {
    expect(lunesDe("2026-11-01")).toBe("2026-10-26"); // domingo → su lunes
    expect(lunesDe("2026-11-02")).toBe("2026-11-02"); // lunes
    expect(lunesDe("2026-11-05")).toBe("2026-11-02");
    expect(domingoDe("2026-11-02")).toBe("2026-11-08");
    expect(domingoDe("2026-11-08")).toBe("2026-11-08");
  });

  it("no se mueve con el cambio de hora (25-oct-2026)", () => {
    expect(lunesDe("2026-10-25")).toBe("2026-10-19");
    expect(sumarDias("2026-10-24", 2)).toBe("2026-10-26");
    expect(sumarDias("2026-03-28", 2)).toBe("2026-03-30");
  });

  it("una semana está cerrada cuando su domingo ya pasó", () => {
    expect(semanaCerrada("2026-10-26", "2026-11-01")).toBe(false); // hoy es su domingo
    expect(semanaCerrada("2026-10-26", "2026-11-02")).toBe(true);
  });

  it("la clave ISO usa el año ISO", () => {
    expect(claveSemana("2026-11-02")).toBe("2026-W45");
    expect(claveSemana("2026-01-01")).toBe("2026-W01"); // jueves
    expect(claveSemana("2027-01-01")).toBe("2026-W53"); // viernes: semana 53 de 2026
    expect(claveSemana("2025-12-29")).toBe("2026-W01"); // lunes de la W01 de 2026
    expect(claveSemana("2021-01-03")).toBe("2020-W53");
  });

  it("meses", () => {
    expect(claveMes("2026-11-15")).toBe("2026-11");
    expect(mesCerrado("2026-10", "2026-11-01")).toBe(true);
    expect(mesCerrado("2026-11", "2026-11-30")).toBe(false);
    expect(ultimoDiaDelMes("2028-02")).toBe("2028-02-29");
    expect(ultimoDiaDelMes("2026-12")).toBe("2026-12-31");
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesAnterior("2026-11")).toBe("2026-10");
  });

  it("hoy en Madrid, no en UTC", () => {
    // 23:30 UTC del 31-oct (invierno, UTC+1) ya es 1-nov en Madrid.
    expect(hoyEnMadrid(new Date("2026-10-31T23:30:00Z"))).toBe("2026-11-01");
    expect(hoyEnMadrid(new Date("2026-07-15T22:30:00Z"))).toBe("2026-07-16"); // verano, UTC+2
    expect(hoyEnMadrid(new Date("2026-07-15T21:30:00Z"))).toBe("2026-07-15");
  });

  it("rechaza fechas mal escritas", () => {
    expect(() => lunesDe("2026/11/01")).toThrow();
  });
});
