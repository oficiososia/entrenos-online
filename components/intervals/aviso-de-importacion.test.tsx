// @vitest-environment jsdom
/** El aviso de Inicio, la lista de Ajustes y la tarjeta del alta. Nombres inventados. */
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { ocultar, error } = vi.hoisted(() => ({ ocultar: vi.fn(), error: vi.fn() }));
vi.mock("@/app/(app)/dashboard/aviso-importacion-actions", () => ({ ocultarAvisoDeImportacion: (...a: unknown[]) => ocultar(...a) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error } }));

import { avisoDeImportacion, type EstadoDelAtleta } from "@/lib/intervals/estado-de-la-traida";
import { AvisoDeImportacion } from "./aviso-de-importacion";
import { ConexionDeTusAtletas } from "./conexion-de-tus-atletas";
import { EstadoDeLaImportacion } from "./estado-de-la-importacion";
import { IntegracionesCard } from "./integraciones-card";

const e = (n: number, nombre: string, situacion: EstadoDelAtleta["situacion"], desde: string | null = null): EstadoDelAtleta => ({
  athleteId: `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`,
  nombre,
  situacion,
  desde,
  ultimaActividad: "2026-12-20",
});

beforeEach(() => {
  ocultar.mockReset();
  error.mockReset();
});

describe("AvisoDeImportacion", () => {
  const aviso = avisoDeImportacion([e(1, "Ana", "sin_permiso"), e(2, "Luis", "rechazado", "2026-12-26")], true)!;

  it("un aviso con una línea por motivo, el enlace al estado y ocultarlo con lo que se vio", async () => {
    ocultar.mockResolvedValue({ ok: true });
    render(<AvisoDeImportacion aviso={aviso} />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("No entran las actividades de 2 atletas")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Ver estado").closest("a")!.getAttribute("href")).toBe("/settings?tab=integraciones");
    fireEvent.click(screen.getByRole("button", { name: "Ocultar 7 días" }));
    await waitFor(() => expect(ocultar).toHaveBeenCalledWith(["p00000001", "r0000000220261226"]));
    expect(error).not.toHaveBeenCalled();
  });

  it("si no se puede ocultar, lo dice", async () => {
    ocultar.mockRejectedValue(new Error("sin red"));
    render(<AvisoDeImportacion aviso={aviso} />);
    fireEvent.click(screen.getByRole("button", { name: "Ocultar 7 días" }));
    await waitFor(() => expect(error).toHaveBeenCalledWith("No se ha podido ocultar el aviso. Inténtalo otra vez."));
  });
});

describe("EstadoDeLaImportacion", () => {
  it("una fila por atleta con su estado y su última actividad, y quién no tiene intervals.icu", () => {
    render(<EstadoDeLaImportacion hoy="2026-12-28" importacion={{ estados: [e(1, "Ana", "sin_permiso"), e(2, "Luis", "al_dia")], sinEnlazar: ["Marta"], registroHecho: true }} />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByText("Sin permiso")).toBeTruthy();
    expect(screen.getByText("Última actividad: 20 dic.")).toBeTruthy();
    expect(screen.getByText(/Sin intervals\.icu enlazado: Marta\./)).toBeTruthy();
  });

  it("si no se pudo leer, no parece que todo vaya bien", () => {
    render(<EstadoDeLaImportacion hoy="2026-12-28" importacion={null} />);
    expect(screen.getByText("No se pudo leer el estado de tus atletas")).toBeTruthy();
  });
});

describe("IntegracionesCard", () => {
  const props = {
    altaUrl: "https://intervals.icu/oauth/apply",
    redirectUri: "https://x/callback",
    permisos: "ACTIVITY:READ",
    websiteUrl: "https://x",
    contacto: "a@x",
    logoUrl: "https://x/l.png",
    politicaUrl: "https://x/p",
    terminosUrl: "https://x/t",
  };
  it("sin el alta: se pide en intervals.icu y vale al aprobarse; nada de correo", () => {
    const { container } = render(<IntegracionesCard altaHecha={false} {...props} />);
    expect(screen.getByText("Pedir el registro").closest("a")!.getAttribute("href")).toBe("https://intervals.icu/oauth/apply");
    expect(container.textContent).toMatch(/Hasta que lo aprueben/);
    expect(container.innerHTML).not.toMatch(/mailto:|por correo/);
  });
  it("con el alta hecha, ni botón ni datos", () => {
    render(<IntegracionesCard altaHecha {...props} />);
    expect(screen.getByText("Registrada")).toBeTruthy();
    expect(screen.queryByText("Pedir el registro")).toBeNull();
    expect(screen.queryByText("https://x/callback")).toBeNull();
  });
});

describe("ConexionDeTusAtletas", () => {
  it("al entrenador que no administra Nexo: qué hacer, sin hablar del registro", () => {
    const { container, rerender } = render(<ConexionDeTusAtletas disponible={false} />);
    expect(container.textContent).toMatch(/Aún no está disponible\. Mientras tanto, tus atletas pueden subir sus \.FIT/);
    expect(container.textContent).not.toMatch(/registr|@|vercel/i);
    rerender(<ConexionDeTusAtletas disponible />);
    expect(container.textContent).toMatch(/«Conectar intervals\.icu»/);
  });
});
