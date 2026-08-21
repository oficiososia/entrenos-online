import { describe, expect, it } from "vitest";

import {
  buscarEnRosterIcu,
  mensajeDeEmparejado,
  type IcuRosterEntry,
} from "@/lib/intervals/roster-match";

/** Recorte real de `GET /api/v1/athletes` (21-ago-2026). */
const ROSTER: IcuRosterEntry[] = [
  { id: "i664334", name: "Miguel Benito Castellanos", email: "miguelbenito2003@gmail.com" },
  { id: "i900001", name: "Ana Pérez", email: "ana@example.com" },
  { id: "i900002", name: "Sin correo", email: null },
];

describe("buscarEnRosterIcu", () => {
  it("encuentra por email", () => {
    const r = buscarEnRosterIcu("ana@example.com", ROSTER);
    expect(r.estado).toBe("encontrado");
    if (r.estado !== "encontrado") return;
    expect(r.entry.id).toBe("i900001");
  });

  it("el email no distingue mayúsculas ni espacios", () => {
    const r = buscarEnRosterIcu("  ANA@Example.com ", ROSTER);
    expect(r.estado).toBe("encontrado");
  });

  it("si no está, lo dice — no devuelve el más parecido", () => {
    expect(buscarEnRosterIcu("otro@example.com", ROSTER).estado).toBe("no-encontrado");
  });

  it("sin email nuestro no se puede ni intentar", () => {
    expect(buscarEnRosterIcu(null, ROSTER).estado).toBe("sin-email");
    expect(buscarEnRosterIcu("   ", ROSTER).estado).toBe("sin-email");
  });

  it("dos cuentas con el mismo email → ambiguo, y NO elige una", () => {
    const r = buscarEnRosterIcu("dup@example.com", [
      { id: "i1", name: "Uno", email: "dup@example.com" },
      { id: "i2", name: "Dos", email: "dup@example.com" },
    ]);
    expect(r.estado).toBe("ambiguo");
    if (r.estado !== "ambiguo") return;
    expect(r.candidatos).toHaveLength(2);
  });

  it("una entrada sin email no empareja con un atleta sin email", () => {
    // Los dos "vacíos" no son iguales entre sí: sería emparejar por casualidad.
    expect(buscarEnRosterIcu(null, ROSTER).estado).toBe("sin-email");
    expect(buscarEnRosterIcu("", [{ id: "iX", name: "X", email: null }]).estado).toBe(
      "sin-email",
    );
  });
});

describe("mensajeDeEmparejado", () => {
  it("el de 'no está' explica las DOS causas posibles", () => {
    const m = mensajeDeEmparejado({ estado: "no-encontrado" }, "Ana");
    expect(m).toContain("Ana");
    expect(m).toContain("aceptado como entrenador");
    expect(m).toContain("otro email");
  });

  it("el de 'encontrado' nombra la cuenta, para poder verla mal a tiempo", () => {
    const m = mensajeDeEmparejado(
      { estado: "encontrado", entry: { id: "i1", name: "Ana Pérez", email: "a@b.c" } },
      "Ana",
    );
    expect(m).toContain("Ana Pérez");
  });
});
