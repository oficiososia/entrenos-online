// @vitest-environment jsdom
/**
 * Las tarjetas de la semana de la Temporada: una sesión opcional (decisión 15)
 * va con borde discontinuo y «Opcional» en su etiqueta; las demás, no.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TarjetaDeSesion } from "@/lib/temporada/semana";
import type { TarjetaDelGrupo } from "@/lib/temporada/semana-del-grupo";
import { TarjetaDeLaSemana, TarjetaDelGrupoBoton } from "./tarjetas";

afterEach(cleanup);

const delAtleta = (p: Partial<TarjetaDeSesion> = {}): TarjetaDeSesion => ({
  id: "a1",
  disciplina: "carrera",
  titulo: "Carrera",
  detalle: "50' · Z2",
  cumplimiento: { estado: "prevista", pct: null },
  etiqueta: "",
  delGrupo: false,
  opcional: false,
  ...p,
});

const delGrupo = (p: Partial<TarjetaDelGrupo> = {}): TarjetaDelGrupo => ({
  id: "h1",
  disciplina: "natacion",
  titulo: "Natación",
  detalle: "3000 m · Z2",
  texto: "Técnica",
  etiqueta: "peldaño 2/8",
  choca: false,
  noLeLlega: false,
  opcional: false,
  ...p,
});

describe("TarjetaDeLaSemana", () => {
  it("opcional: borde discontinuo y «Opcional», con «Del grupo» detrás", () => {
    render(
      <TarjetaDeLaSemana
        sesion={delAtleta({ opcional: true, cumplimiento: { estado: "opcional", pct: null }, etiqueta: "Opcional", delGrupo: true })}
        onAbrir={() => {}}
      />,
    );
    const b = screen.getByRole("button");
    expect(b.className).toContain("border-dashed");
    expect(b.getAttribute("data-opcional")).toBe("true");
    expect(b.textContent).toContain("Opcional · Del grupo");
  });

  it("hecha y opcional: sigue discontinua, con el color de hecha", () => {
    render(
      <TarjetaDeLaSemana
        sesion={delAtleta({ opcional: true, cumplimiento: { estado: "hecha", pct: 100 }, etiqueta: "Opcional · Hecha" })}
        onAbrir={() => {}}
      />,
    );
    const b = screen.getByRole("button");
    expect(b.className).toContain("border-dashed");
    expect(b.className).toContain("border-green-500/60");
    expect(b.getAttribute("data-estado")).toBe("hecha");
  });

  it("no opcional: borde continuo y sin «Opcional»; tocarla la abre", () => {
    const abrir = vi.fn();
    render(<TarjetaDeLaSemana sesion={delAtleta({ cumplimiento: { estado: "no_hecha", pct: null }, etiqueta: "No hecha" })} onAbrir={abrir} />);
    const b = screen.getByRole("button");
    expect(b.className).not.toContain("border-dashed");
    expect(b.hasAttribute("data-opcional")).toBe(false);
    expect(b.textContent).not.toContain("Opcional");
    fireEvent.click(b);
    expect(abrir).toHaveBeenCalledOnce();
  });
});

describe("TarjetaDelGrupoBoton", () => {
  it("opcional: borde discontinuo y su etiqueta", () => {
    render(<TarjetaDelGrupoBoton sesion={delGrupo({ opcional: true, etiqueta: "Opcional · peldaño 2/8" })} onAbrir={() => {}} />);
    const b = screen.getByRole("button");
    expect(b.className).toContain("border-dashed");
    expect(b.textContent).toContain("Opcional · peldaño 2/8");
  });

  it("no opcional: borde continuo", () => {
    render(<TarjetaDelGrupoBoton sesion={delGrupo()} onAbrir={() => {}} />);
    expect(screen.getByRole("button").className).not.toContain("border-dashed");
  });
});
