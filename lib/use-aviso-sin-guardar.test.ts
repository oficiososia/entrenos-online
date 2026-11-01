// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { esSalidaInterna } from "./use-aviso-sin-guardar";

const AQUI = { href: `${window.location.origin}/athletes/abc?tab=resumen`, origin: window.location.origin };

function clicEn(href: string, init: MouseEventInit & { target?: string } = {}): MouseEvent {
  const a = document.createElement("a");
  a.setAttribute("href", href);
  if (init.target) a.target = init.target;
  document.body.appendChild(a);
  let evento!: MouseEvent;
  a.addEventListener("click", (e) => {
    evento = e;
    e.preventDefault();
  });
  a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
  // `defaultPrevented` lo puso el propio oyente de la prueba: se limpia con un evento nuevo equivalente.
  return Object.defineProperty(evento, "defaultPrevented", { value: false });
}

describe("esSalidaInterna", () => {
  it("un enlace a otra página de la app es una salida", () => {
    expect(esSalidaInterna(clicEn("/athletes"), AQUI)).toBe(true);
    expect(esSalidaInterna(clicEn("/athletes/abc/pmc"), AQUI)).toBe(true);
  });

  it("no lo es: la misma página, otro dominio, otra pestaña o con modificador", () => {
    expect(esSalidaInterna(clicEn("/athletes/abc?tab=resumen#notas"), AQUI)).toBe(false);
    expect(esSalidaInterna(clicEn("https://otro.test/x"), AQUI)).toBe(false);
    expect(esSalidaInterna(clicEn("/athletes", { target: "_blank" }), AQUI)).toBe(false);
    expect(esSalidaInterna(clicEn("/athletes", { ctrlKey: true }), AQUI)).toBe(false);
  });
});
