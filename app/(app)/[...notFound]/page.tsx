import { notFound } from "next/navigation";

/**
 * Catch-all dentro del grupo (app): captura cualquier URL no reconocida
 * que caiga bajo este grupo y dispara el not-found.tsx más cercano
 * — que es app/(app)/not-found.tsx — heredando el layout con sidebar + header.
 *
 * Sin este archivo, las URLs no reconocidas son resueltas por el NOT-FOUND
 * raíz (app/not-found.tsx) sin pasar por el grupo, y el shell desaparece.
 */
export default function CatchAllNotFound() {
  notFound();
}
