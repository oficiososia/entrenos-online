// @vitest-environment jsdom

/**
 * La pestaña «Comunidad» pinta cada sección con su propio estado (una
 * pendiente no tumba a las demás), la tabla entera de rankings, la meta sin
 * cifras en un grupo pequeño, quién comparte con los menores marcados, y el
 * feed abre los comentarios de un ítem con su moderación. Las actions y el
 * cliente de Storage se simulan.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { ComunidadLeida } from "@/lib/grupo-social/comunidad-queries";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/messages/attachment-client", () => ({
  signedAttachmentUrl: vi.fn(async () => "https://firmada/foto.jpg"),
  prepareImage: vi.fn(),
  uploadAttachment: vi.fn(),
  discardUploadedAttachment: vi.fn(),
}));
const cargarComentariosAction = vi.fn(async () => ({
  estado: "ok",
  datos: [
    {
      id: "c1",
      autor_nombre: "Bea R.",
      autor_es_entrenador: false,
      es_mio: false,
      cuerpo: "¡Vaya serie!",
      creado_en: "2026-11-03T18:00:00Z",
      puedo_borrar: true,
    },
  ],
}));
vi.mock("@/app/(app)/athletes/grupos/comunidad-actions", () => ({
  publicarEnTablonAction: vi.fn(),
  fijarEnTablonAction: vi.fn(),
  borrarDelTablonAction: vi.fn(),
  cargarFeedAction: vi.fn(),
  cargarComentariosAction: () => cargarComentariosAction(),
  comentarAction: vi.fn(),
  borrarComentarioAction: vi.fn(),
  guardarMetaAction: vi.fn(),
}));

const { Comunidad } = await import("@/components/grupos/comunidad/comunidad");

const GRUPO = "11111111-1111-4111-8111-111111111111";

const DATOS: ComunidadLeida = {
  tablon: {
    estado: "ok",
    datos: [
      {
        id: "t1",
        group_id: GRUPO,
        cuerpo: "Quedada el sábado",
        adjunto_path: null,
        adjunto_mime: null,
        fijado: true,
        creado_en: "2026-11-01T09:00:00Z",
        coach_nombre: "Borja",
      },
    ],
  },
  meta: {
    estado: "ok",
    datos: { semana: "2026-10-26", planificadas: null, hechas: null, pct: null, meta_pct: 85, alcanzada: false, participantes: null },
  },
  metaFijada: { estado: "ok", datos: null },
  rankings: {
    estado: "ok",
    datos: [
      { ranking: "constancia", puesto: 1, athlete_id: "a", nombre: "Ana G.", valor: 100, es_mio: false },
      { ranking: "constancia", puesto: 5, athlete_id: "b", nombre: "Bea R.", valor: "60", es_mio: false },
      { ranking: "horas", puesto: 1, athlete_id: "b", nombre: "Bea R.", valor: "7.5", es_mio: false },
    ],
  },
  consentimientos: {
    estado: "ok",
    datos: [
      {
        athlete_id: "a",
        nombre: "Ana G.",
        comparte_entrenos: true,
        comparte_insignias: false,
        en_rankings: true,
        consentido_en: "2026-11-01T10:00:00Z",
        consentimiento_version: "2026-11-01",
        es_menor: false,
      },
      {
        athlete_id: "m",
        nombre: "Mario L.",
        comparte_entrenos: false,
        comparte_insignias: false,
        en_rankings: false,
        consentido_en: null,
        consentimiento_version: null,
        es_menor: true,
      },
    ],
  },
  feed: {
    estado: "ok",
    datos: {
      siguiente: null,
      filas: [
        {
          item_tipo: "sesion",
          item_id: "s1",
          athlete_id: "a",
          nombre: "Ana G.",
          es_mio: false,
          deporte: "carrera",
          titulo: "Series 6x400",
          duracion_s: 3900,
          distancia_m: 10500,
          dia: "2026-11-02",
          franja: "mañana",
          insignia_clave: null,
          insignia_periodo: null,
          n_aplausos: 3,
          yo_aplaudi: false,
          n_comentarios: 1,
          cursor_feed: "k1",
        },
      ],
    },
  },
};

afterEach(cleanup);

describe("Comunidad", () => {
  it("pinta las cinco secciones con sus datos", () => {
    render(<Comunidad groupId={GRUPO} datos={DATOS} />);
    expect(screen.getByText("Quedada el sábado")).toBeTruthy();
    // Meta de un grupo pequeño: sin cifras, con la meta.
    expect(screen.getByText("meta 85 %")).toBeTruthy();
    // Rankings: la tabla entera (Bea, 5ª, también sale).
    expect(screen.getByText("5º")).toBeTruthy();
    expect(screen.getByText("7,5 h")).toBeTruthy();
    // Quién comparte: el menor marcado.
    expect(screen.getByText("−16")).toBeTruthy();
    // Feed.
    expect(screen.getByText("Series 6x400")).toBeTruthy();
    expect(screen.getByText("1 h 05")).toBeTruthy();
    expect(screen.getByText("10,5 km")).toBeTruthy();
  });

  it("una sección pendiente no tumba a las demás", () => {
    render(<Comunidad groupId={GRUPO} datos={{ ...DATOS, rankings: { estado: "pendiente" }, feed: { estado: "error", mensaje: "No se pudo leer." } }} />);
    expect(screen.getByText(/Pendiente de activar/)).toBeTruthy();
    expect(screen.getByText("No se pudo leer.")).toBeTruthy();
    expect(screen.getByText("Quedada el sábado")).toBeTruthy();
  });

  it("tocar los comentarios de un ítem los abre con «Borrar» (moderación) y la caja para comentar", async () => {
    render(<Comunidad groupId={GRUPO} datos={DATOS} />);
    fireEvent.click(screen.getByRole("button", { name: /Comentarios de Ana G./ }));
    await waitFor(() => expect(screen.getByText("¡Vaya serie!")).toBeTruthy());
    const fila = screen.getByText("¡Vaya serie!").closest("li")!;
    expect(within(fila).getByRole("button", { name: "Borrar" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Tu comentario" })).toBeTruthy();
  });
});
