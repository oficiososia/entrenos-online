import { describe, expect, it } from "vitest";

import { firmaDePieza } from "./firma-de-pieza";

describe("la firma de una pieza", () => {
  it("dos maneras de escribir la misma pieza firman igual; otra dosis, distinto", () => {
    const a = firmaDePieza(["400 Z1", "4x50 Z2 R=15\""], "natacion");
    expect(a).toBeTruthy();
    expect(firmaDePieza(["400Z1 ", " 4x50Z2 R=15\""], "natacion")).toBe(a);
    expect(firmaDePieza(["400 Z1", "6x50 Z2 R=15\""], "natacion")).not.toBe(a);
  });
  it("sin partes, sin firma", () => {
    expect(firmaDePieza(["  "], "natacion")).toBeNull();
  });
});
