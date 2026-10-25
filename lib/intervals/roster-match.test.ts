import { describe, expect, it } from "vitest";

import {
  emparejarConRoster,
  emparejarLote,
  mensajeDeEmparejado,
  type AtletaParaEmparejar,
  type IcuRosterEntry,
} from "@/lib/intervals/roster-match";

/** Forma de `GET /api/v1/athletes`; nombres y correos INVENTADOS. */
const ROSTER: IcuRosterEntry[] = [
  { id: "i100", name: "Entrenador Uno", email: "coach@example.com" },
  { id: "i200", name: "Ana Pérez", email: "ana@example.com" },
  { id: "i300", name: "Alejandro García López", email: "alex.personal@example.com" },
  { id: "i400", name: "Sin correo", email: null },
];

const atleta = (p: Partial<AtletaParaEmparejar> & { athleteId: string }): AtletaParaEmparejar => ({
  firstName: null,
  lastName: null,
  email: null,
  icuAthleteId: null,
  ...p,
});

describe("emparejarConRoster — correo", () => {
  it("encuentra por correo, sin mayúsculas ni espacios", () => {
    const r = emparejarConRoster(atleta({ athleteId: "a", email: "  ANA@Example.com " }), ROSTER);
    expect(r).toMatchObject({ estado: "encontrado", por: "email", entry: { id: "i200" } });
  });

  it("dos cuentas con el mismo correo → ambiguo, y NO elige una", () => {
    const r = emparejarConRoster(atleta({ athleteId: "a", email: "dup@example.com" }), [
      { id: "i1", name: "Uno", email: "dup@example.com" },
      { id: "i2", name: "Dos", email: "dup@example.com" },
    ]);
    expect(r.estado).toBe("ambiguo");
  });

  it("una cuenta ya enlazada a OTRA ficha no está libre", () => {
    const yaEnlazado = atleta({ athleteId: "b", icuAthleteId: "i200" });
    const r = emparejarConRoster(atleta({ athleteId: "a", email: "ana@example.com" }), ROSTER, [yaEnlazado]);
    expect(r.estado).toBe("no-encontrado");
  });
});

describe("emparejarConRoster — nombre completo", () => {
  it("correo distinto pero nombre completo igual y único → empareja (sin tildes ni mayúsculas)", () => {
    const r = emparejarConRoster(
      atleta({ athleteId: "a", firstName: "alejandro", lastName: "Garcia LOPEZ", email: "alex@club.example" }),
      ROSTER,
    );
    expect(r).toMatchObject({ estado: "encontrado", por: "nombre", entry: { id: "i300" } });
  });

  it("un apellido de menos NO empareja: no se adivina", () => {
    const r = emparejarConRoster(atleta({ athleteId: "a", firstName: "Alejandro", lastName: "García" }), ROSTER);
    expect(r.estado).toBe("no-encontrado");
  });

  it("solo el nombre de pila no basta ni para intentarlo por nombre", () => {
    expect(emparejarConRoster(atleta({ athleteId: "a", firstName: "Ana" }), ROSTER).estado).toBe("sin-datos");
    expect(emparejarConRoster(atleta({ athleteId: "a" }), ROSTER).estado).toBe("sin-datos");
  });

  it("dos cuentas con el mismo nombre → ambiguo", () => {
    const r = emparejarConRoster(atleta({ athleteId: "a", firstName: "Ana", lastName: "Pérez" }), [
      ...ROSTER,
      { id: "i201", name: "Ana Perez", email: "otra@example.com" },
    ]);
    expect(r.estado).toBe("ambiguo");
  });

  it("dos atletas NUESTROS pendientes con el mismo nombre → ambiguo", () => {
    const a = atleta({ athleteId: "a", firstName: "Ana", lastName: "Pérez" });
    const b = atleta({ athleteId: "b", firstName: "Ana", lastName: "Perez" });
    expect(emparejarConRoster(a, ROSTER, [a, b]).estado).toBe("ambiguo");
  });

  it("una cuenta cuyo correo es de OTRO atleta nuestro es de ese otro", () => {
    const a = atleta({ athleteId: "a", firstName: "Ana", lastName: "Pérez", email: "ana.trabajo@example.com" });
    const b = atleta({ athleteId: "b", firstName: "Ana", lastName: "López", email: "ana@example.com" });
    expect(emparejarConRoster(a, ROSTER, [a, b]).estado).toBe("no-encontrado");
  });
});

describe("emparejarLote", () => {
  it("empareja a los pendientes y salta a los que ya tienen id", () => {
    const r = emparejarLote(
      [
        atleta({ athleteId: "a", email: "ana@example.com" }),
        atleta({ athleteId: "b", icuAthleteId: "i999" }),
        atleta({ athleteId: "c", firstName: "Nadie", lastName: "Conocido" }),
      ],
      ROSTER,
    );
    expect(r.map((x) => [x.athleteId, x.resultado.estado])).toEqual([
      ["a", "encontrado"],
      ["c", "no-encontrado"],
    ]);
  });

  it("si dos fichas apuntan a la misma cuenta, ninguna se la queda", () => {
    const r = emparejarLote(
      [atleta({ athleteId: "a", email: "ana@example.com" }), atleta({ athleteId: "b", email: "ANA@example.com" })],
      ROSTER,
    );
    expect(r.every((x) => x.resultado.estado === "ambiguo")).toBe(true);
  });
});

describe("mensajeDeEmparejado", () => {
  it("el de 'no está' explica las causas posibles", () => {
    const m = mensajeDeEmparejado({ estado: "no-encontrado" }, "Ana");
    expect(m).toContain("Ana");
    expect(m).toContain("entrenador");
    expect(m).toContain("otro correo");
  });

  it("el de 'encontrado' nombra la cuenta, para poder verla mal a tiempo", () => {
    const m = mensajeDeEmparejado(
      { estado: "encontrado", entry: { id: "i1", name: "Ana Pérez", email: "a@b.c" }, por: "email" },
      "Ana",
    );
    expect(m).toContain("Ana Pérez");
  });
});
