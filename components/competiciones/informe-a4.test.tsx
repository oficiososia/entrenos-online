import { render, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { datosDelInformePersonal } from "@/lib/preparacion-carrera/datos-del-informe-personal";
import type { CifrasDelInforme, EntradasDelInforme, FotoDeLaCarrera, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";

import FILA from "./fila-con-ocultas.json";
import { ANCHO_DEL_TELEFONO, InformeEnElTelefono } from "./informe-a4";

/*
 * LA PESTAÑA «NEXO» de la revisión: lo que verá el atleta en el móvil es el
 * MISMO documento que el A4 (`htmlDelInforme` → `InformeCarrera`) en un marco
 * de teléfono. Con la fila de prueba (`fila-con-ocultas.json`: «El día D» y
 * «Ritmo y estrategia» ocultas, y la nota del entrenador).
 */

const secciones = FILA.secciones as SeccionDelInforme[];
const entradas = FILA.entradas as unknown as EntradasDelInforme;
const datos = datosDelInformePersonal(
  { entradas: { ...entradas, carrera: entradas.carrera as FotoDeLaCarrera }, cifras: FILA.cifras as unknown as CifrasDelInforme, secciones, n: FILA.version },
  { fecha: "2026-11-28", hoy: "2026-11-28", sinRevisar: false, para: "Atleta de prueba", entrenador: "Club de Prueba" },
);

beforeAll(() => {
  // El papel (letra y CSS) llega por red; jsdom no mide cajas.
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ letra: "", estilo: "" }), { status: 200 })));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

describe("InformeEnElTelefono", () => {
  it("el documento del informe en un marco de 375 px: lo visible sale, lo oculto no", async () => {
    const { container } = render(<InformeEnElTelefono datos={datos} aprobada />);
    const marco = await waitFor(() => {
      const m = container.querySelector("iframe");
      expect(m).not.toBeNull();
      return m!;
    });
    expect(marco.style.width).toBe(`${ANCHO_DEL_TELEFONO}px`);
    const doc = (marco.getAttribute("srcdoc") ?? "").replace(/ /g, " ");
    expect(doc).toContain('id="informe-a4"');
    expect(doc).toContain(secciones.find((s) => s.clave === "nota")!.texto);
    for (const k of ["dia_d", "gestion"]) expect(doc).not.toContain(secciones.find((s) => s.clave === k)!.texto);
  });
});
