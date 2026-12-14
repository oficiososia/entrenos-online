/**
 * EL 404 DE UNA URL QUE NO EXISTE — responde HTTP 404 (auditoría 13-dic, #21).
 *
 * Antes había un catch-all `app/(app)/[...notFound]` que llamaba a
 * `notFound()` para heredar el lateral; pero ese `notFound()` llegaba con la
 * respuesta ya empezada (el layout de `(app)` espera a la sesión bajo el
 * `<Suspense>` del layout raíz) y Next la mandaba con 200. Una ruta que no
 * casa con nada la sirve Next como `/_not-found`, con su 404 fijado antes de
 * pintar; aquí, si quien la pide es entrenador, se pinta dentro del mismo
 * cascarón de la app (`CascaronDelEntrenador`) para que no pierda el lateral.
 */
import { getCurrentCoach } from "@/lib/auth";
import { CascaronDelEntrenador } from "@/components/layout/cascaron-del-entrenador";
import { PaginaNoEncontrada } from "@/components/layout/pagina-no-encontrada";

export default async function NotFound() {
  const coach = await getCurrentCoach().catch(() => null);
  if (!coach) return <PaginaNoEncontrada />;
  return (
    <CascaronDelEntrenador user={coach}>
      <PaginaNoEncontrada />
    </CascaronDelEntrenador>
  );
}
