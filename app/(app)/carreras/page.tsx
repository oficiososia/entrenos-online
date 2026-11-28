import { permanentRedirect } from "next/navigation";

/**
 * `/carreras` — ya no es una pantalla (28-nov-2026): el calendario de carreras
 * vive en «Competiciones» (`/competiciones/carreras`, MOTOR-UNICO.md §10).
 * Redirección permanente para los enlaces viejos.
 */
export default function CarrerasPage() {
  permanentRedirect("/competiciones/carreras");
}
