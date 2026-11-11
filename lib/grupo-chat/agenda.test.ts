import { describe, expect, it } from "vitest";

import {
  cuandoCorto,
  diaIso,
  enMadrid,
  etiquetaDias,
  fechaLarga,
  instanteDeMadrid,
  ocurrenciasDelDia,
  ocurrenciasEntre,
  proximas,
  reglaDeCita,
} from "@/lib/grupo-chat/agenda";
import { cita } from "@/lib/grupo-chat/__fixtures__/cita";

describe("días y horas de Madrid", () => {
  it("día ISO y etiqueta", () => {
    expect(diaIso("2026-11-09")).toBe(1); // lunes
    expect(diaIso("2026-11-15")).toBe(7); // domingo
    expect(etiquetaDias([5, 1, 3, 3])).toBe("L X V");
  });

  it("instante de Madrid en invierno y en verano", () => {
    expect(instanteDeMadrid("2026-11-13", "07:00").toISOString()).toBe("2026-11-13T06:00:00.000Z");
    expect(instanteDeMadrid("2026-07-13", "07:00").toISOString()).toBe("2026-07-13T05:00:00.000Z");
    expect(enMadrid(new Date("2026-11-13T23:30:00Z"))).toEqual({ fecha: "2026-11-14", hora: "00:30" });
  });

  it("textos cortos", () => {
    expect(cuandoCorto("2026-11-11", "2026-11-11")).toBe("hoy");
    expect(cuandoCorto("2026-11-12", "2026-11-11")).toBe("mañana");
    expect(cuandoCorto("2026-11-15", "2026-11-11")).toBe("dom 15");
    expect(fechaLarga("2026-11-15")).toBe("domingo 15 de noviembre");
    expect(reglaDeCita(cita(), "2026-11-11")).toBe("L X V · 7:00");
  });
});

describe("ocurrencias", () => {
  it("un horario cae en sus días y dentro de su vigencia", () => {
    const h = cita({ vigenteHasta: "2026-11-30" });
    expect(ocurrenciasDelDia([h], "2026-11-11")).toHaveLength(1); // miércoles
    expect(ocurrenciasDelDia([h], "2026-11-12")).toHaveLength(0); // jueves
    expect(ocurrenciasDelDia([h], "2026-12-02")).toHaveLength(0); // fuera de vigencia
  });

  it("una excepción cancela o mueve solo ese día", () => {
    const h = cita({
      excepciones: [
        { fecha: "2026-11-11", estado: "cancelada", nuevaHora: null, nuevoLugar: null, nota: "cierre" },
        { fecha: "2026-11-13", estado: "movida", nuevaHora: "08:00", nuevoLugar: "Piscina 2", nota: "" },
      ],
    });
    const [x, v] = ocurrenciasEntre([h], "2026-11-11", "2026-11-13");
    expect(x).toMatchObject({ fecha: "2026-11-11", estado: "cancelada", nota: "cierre" });
    expect(v).toMatchObject({ fecha: "2026-11-13", estado: "movida", hora: "08:00", lugar: "Piscina 2" });
    expect(ocurrenciasEntre([h], "2026-11-11", "2026-11-13")).toHaveLength(2);
  });

  it("una quedada solo su día, y todo por hora", () => {
    const q = cita({ id: "q", tipo: "quedada", titulo: "Tirada", diasSemana: null, fecha: "2026-11-13", hora: "06:30" });
    expect(ocurrenciasDelDia([cita(), q], "2026-11-13").map((o) => o.cita.titulo)).toEqual(["Tirada", "Piscina"]);
  });

  it("las próximas: las de hoy que no han empezado y las siguientes", () => {
    const ahora = new Date("2026-11-11T07:30:00Z"); // 8:30 en Madrid, miércoles
    const p = proximas([cita()], ahora, 2);
    expect(p.map((o) => o.fecha)).toEqual(["2026-11-13", "2026-11-16"]);
  });
});
