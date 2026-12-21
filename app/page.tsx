import { getCurrentUser } from "@/lib/auth";
import { Portada } from "@/components/portada/portada";

/**
 * La portada (`components/portada/portada.tsx`). Si ya hay sesión, sus
 * entradas llevan al panel en vez de a «Iniciar sesión» (pulido 3,
 * 21-dic-2026). Leer la sesión no puede tirar la portada: si falla, se pinta
 * como sin sesión.
 */
export default async function Home() {
  const conSesion = await getCurrentUser().then(
    (u) => u != null,
    () => false,
  );
  return <Portada conSesion={conSesion} />;
}
