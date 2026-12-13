/**
 * 404 dentro del grupo (app): el de un `notFound()` lanzado por una pantalla
 * (un atleta, una carrera o un plan que no existen o no son suyos). Hereda el
 * layout con el lateral. Las URLs que no existen NO pasan por aquí: las
 * atiende `app/not-found.tsx`, que responde HTTP 404 (este, por llegar con la
 * respuesta ya empezada, sale con 200 y `noindex`).
 */
import { PaginaNoEncontrada } from "@/components/layout/pagina-no-encontrada";

export default function NotFoundInApp() {
  return <PaginaNoEncontrada />;
}
