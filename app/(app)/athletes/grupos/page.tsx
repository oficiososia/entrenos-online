import { redirect } from "next/navigation";

/**
 * `/athletes/grupos` no es una pantalla propia: los grupos se crean y se
 * gestionan en la vista de atletas (decisión del dueño, 12-oct-2026). Esta
 * ruta existe para que el tramo de la migaja lleve a algún sitio.
 */
export default function GruposPage(): never {
  redirect("/athletes");
}
