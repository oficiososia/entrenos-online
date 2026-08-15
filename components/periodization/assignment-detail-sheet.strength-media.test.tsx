/**
 * Render test aislado de StrengthMediaThumb — la pieza nueva del cableado de
 * lectura de `media_url` (ver lib/periodization/queries.ts: tipo + query +
 * este render). No monta <AssignmentDetailSheet> completo (Base UI Dialog +
 * useRouter + copiloto): solo el sub-componente exportado para esto.
 *
 * No se pudo verificar esto EN PANTALLA con datos reales: hoy no hay ninguna
 * fila en `strength_session_items` en la BD compartida (0 sesiones de fuerza
 * asignadas), y fabricar una requeriría mutar temporalmente una asignación
 * real (poner workout_id a NULL) — el clasificador de seguridad de la sesión
 * bloqueó esa escritura, correctamente: es una mutación de datos existentes,
 * no algo que deba hacerse sin más contexto. Este test cubre la MISMA lógica
 * de render con datos controlados, sin tocar la BD.
 *
 * Aserciones con `getAttribute` en vez de `toHaveAttribute` (jest-dom): el
 * resto de tests de componentes del repo no usa ese matcher (no está
 * registrado globalmente en vitest.config.ts) — mismo estilo que sus vecinos.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StrengthMediaThumb } from "./assignment-detail-sheet";

describe("StrengthMediaThumb", () => {
  it("con foto (media_url termina en .jpg), pinta un <img> dentro de un <a> que abre en pestaña nueva", () => {
    const url =
      "https://nlxoxzvtykvjuzbwkubs.supabase.co/storage/v1/object/public/strength-media/sentadilla_trasera/0.jpg";
    render(<StrengthMediaThumb url={url} name="Sentadilla trasera" />);

    const link = screen.getByTitle("Ver foto — Sentadilla trasera");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");

    const img = link.querySelector("img");
    expect(img).not.toBeNull();
    expect(img!.getAttribute("src")).toBe(url);
  });

  it("con vídeo (media_url termina en .mp4), pinta el icono de play en vez de <img>", () => {
    const url =
      "https://nlxoxzvtykvjuzbwkubs.supabase.co/storage/v1/object/public/strength-media/plancha_frontal/media.mp4";
    render(<StrengthMediaThumb url={url} name="Plancha frontal" />);

    const link = screen.getByTitle("Ver vídeo — Plancha frontal");
    expect(link.tagName).toBe("A");
    expect(link.querySelector("img")).toBeNull();
    // El icono Play de lucide-react se pinta como <svg>.
    expect(link.querySelector("svg")).not.toBeNull();
  });

  it("reconoce .webm y .mov como vídeo además de .mp4", () => {
    for (const ext of ["webm", "mov"]) {
      const url = `https://example.test/strength-media/x/media.${ext}`;
      const { unmount } = render(<StrengthMediaThumb url={url} name="X" />);
      expect(screen.getByTitle("Ver vídeo — X").querySelector("img")).toBeNull();
      unmount();
    }
  });

  it("una url de foto con querystring (?token=...) se sigue reconociendo como foto, no vídeo", () => {
    const url = "https://example.test/strength-media/x/0.jpg?t=1723400000";
    render(<StrengthMediaThumb url={url} name="X" />);
    expect(screen.getByTitle("Ver foto — X").querySelector("img")).not.toBeNull();
  });
});
