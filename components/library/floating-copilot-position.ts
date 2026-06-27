/**
 * Lógica pura de posicionamiento del popup flotante del copiloto. Sin React ni
 * DOM: así se puede testear de forma aislada (clamp de coordenadas) y se evita
 * que el popup se salga de la ventana al arrastrarlo o al redimensionar.
 */

export interface PopupPosition {
  x: number;
  y: number;
}

export interface ClampInput {
  /** Posición deseada (esquina superior izquierda del popup). */
  x: number;
  y: number;
  /** Tamaño del popup. */
  width: number;
  height: number;
  /** Tamaño del viewport visible. */
  viewportWidth: number;
  viewportHeight: number;
  /** Margen mínimo respecto a los bordes de la ventana. */
  margin?: number;
}

/**
 * Restringe la posición del popup para que quede dentro del viewport con un
 * margen. Si el popup es más grande que el viewport (poco probable, pantallas
 * muy pequeñas) lo ancla al borde superior/izquierdo en lugar de empujarlo
 * fuera por arriba.
 */
export function clampPosition({
  x,
  y,
  width,
  height,
  viewportWidth,
  viewportHeight,
  margin = 8,
}: ClampInput): PopupPosition {
  const maxX = Math.max(margin, viewportWidth - width - margin);
  const maxY = Math.max(margin, viewportHeight - height - margin);
  return {
    x: Math.min(Math.max(x, margin), maxX),
    y: Math.min(Math.max(y, margin), maxY),
  };
}

/**
 * Posición por defecto: esquina inferior derecha, justo encima de donde vive el
 * FAB. Se usa en el primer render (SSR-safe: no lee localStorage) y como
 * fallback si la posición guardada es inválida.
 */
export function defaultPosition(
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 16,
): PopupPosition {
  return clampPosition({
    x: viewportWidth - width - margin,
    y: viewportHeight - height - margin,
    width,
    height,
    viewportWidth,
    viewportHeight,
    margin,
  });
}

/** Valida un valor leído de localStorage como PopupPosition. */
export function isValidPosition(value: unknown): value is PopupPosition {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.x === "number" &&
    typeof p.y === "number" &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y)
  );
}
