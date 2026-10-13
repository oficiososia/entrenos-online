import { describe, expect, it } from "vitest";

import { envolverTablas } from "./envolver-tablas";

describe("envolverTablas", () => {
  it("envuelve cada tabla en su contenedor con scroll", () => {
    const html = "<p>a</p><table><tr><td>1</td></tr></table><table class=\"x\"><tr><td>2</td></tr></table>";
    expect(envolverTablas(html)).toBe(
      '<p>a</p><div class="md-tabla"><table><tr><td>1</td></tr></table></div>' +
        '<div class="md-tabla"><table class="x"><tr><td>2</td></tr></table></div>',
    );
  });

  it("deja igual un HTML sin tablas y no confunde <thead> ni <tbody> con <table>", () => {
    expect(envolverTablas("<p>hola</p>")).toBe("<p>hola</p>");
    expect(envolverTablas("<thead></thead><tbody></tbody>")).toBe("<thead></thead><tbody></tbody>");
  });
});
