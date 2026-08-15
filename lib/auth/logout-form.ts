/**
 * Envía el formulario de logout compartido por los 4 puntos de entrada de
 * cuenta (header, sidebar, tarjeta de ajustes, paleta de comandos) — antes
 * cada uno tenía su propia copia de esta misma función (TODO(logout-dedup),
 * anotado en los 4 ficheros).
 *
 * Usa un `<form>` POST real en vez de `fetch`/`router.push`: `/logout`
 * (`app/(auth)/logout/route.ts`) cierra la sesión de Supabase (SSR, borra
 * las cookies) y responde con un redirect 303 a `/login` — necesita una
 * navegación de documento completa para que el navegador siga el redirect y
 * las cookies de la respuesta se apliquen; un `fetch` no navega ni aplica el
 * redirect por sí solo.
 */
export function submitLogoutForm(): void {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/logout";
  document.body.appendChild(form);
  form.submit();
}
