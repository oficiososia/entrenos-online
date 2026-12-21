import { describe, expect, it } from "vitest";

import { varianteDeFase } from "./bandeja";

describe("varianteDeFase", () => {
  it("cada estado que pide atención lleva su color: marca, aviso, éxito y meta", () => {
    expect(varianteDeFase("d7_por_revisar")).toBe("marca");
    expect(varianteDeFase("sin_revisar")).toBe("aviso");
    expect(varianteDeFase("entregado")).toBe("exito");
    expect(varianteDeFase("programada")).toBe("meta");
    expect(varianteDeFase("error")).toBe("destructive");
    expect(varianteDeFase("d7_por_revisar")).not.toBe(varianteDeFase("sin_revisar"));
  });
});
