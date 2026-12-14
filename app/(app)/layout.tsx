import { requireCoachPage } from "@/lib/auth";
import { CascaronDelEntrenador } from "@/components/layout/cascaron-del-entrenador";

/**
 * Con Cache Components, Next avisa (en desarrollo) de que esta ruta «bloquea»:
 * la sesión (`requireCoachPage` → `supabase.auth.getClaims()`, lib/auth.ts) se lee
 * al pedir la página, fuera de un `<Suspense>`, y la ruta no tiene cascarón
 * estático. Aquí es a propósito: TODA la app del entrenador exige sesión y rol
 * antes de pintar nada (auditoría oct-2026, A3), y el HTML con sus datos nunca
 * se sirve prerrenderizado. Es la opción [block] del propio aviso
 * (docs de Next, «Instant navigation → Opting out»): no cambia lo que se
 * renderiza, solo deja de exigir un cascarón estático que esta app no tiene
 * ni quiere. Meter la sesión tras un `<Suspense>` en cada página sería otra
 * migración (parpadeo del lateral, fallbacks por ruta) sin ganancia aquí.
 */
export const instant = false;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // La app del entrenador es SOLO del entrenador (auditoría oct-2026, A3):
  // sin sesión → /login; con sesión pero sin rol coach/admin/prueba (un
  // atleta: no tiene fila en `profiles`) → /sin-acceso, que vive fuera de
  // `(app)` y de `(auth)` y por eso no hace bucle. Antes se pintaba un aviso y
  // se dejaba pasar. No basta con el layout: cada página y cada acción hace su
  // propia comprobación (`requireCoachPage` / `requireCoach`), porque layout y
  // página se renderizan en paralelo y las acciones no pasan por aquí.
  // `getCurrentUser`/`getCurrentProfile` están memoizados por request.
  const user = await requireCoachPage();

  // El lateral, la paleta y el contador viven en el cascarón, el mismo que
  // pinta el 404 de la raíz (`app/not-found.tsx`) para un entrenador.
  return <CascaronDelEntrenador user={user}>{children}</CascaronDelEntrenador>;
}
