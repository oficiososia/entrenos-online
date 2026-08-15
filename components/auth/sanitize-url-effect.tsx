"use client";

import * as React from "react";

/**
 * Limpieza defensiva, NO el arreglo en si (ese es el Server Action + POST en
 * login-form.tsx / forgot-password-form.tsx: con eso, esta ruta ya no puede
 * generar una URL con `password`/`email`).
 *
 * Esto cubre lo que el fix de raiz no puede: una URL que YA quedo con
 * `?password=...` antes del fix (historial del navegador, un enlace
 * compartido, un marcador guardado) o que alguien reconstruya a mano. Si al
 * cargar cualquier pagina de `/(auth)` detectamos esos parametros, los
 * borramos de la barra de direcciones con `history.replaceState` — sin
 * leerlos, sin mandarlos a ningun sitio (ni consola, ni analitica, ni logs).
 *
 * Limite honesto: esto NO borra lo que ya haya quedado registrado en logs de
 * acceso del servidor/proxy de la petición que cargó esta página — eso es
 * responsabilidad de rotación/expurgo de logs a nivel de infraestructura, no
 * de un componente cliente. Lo que sí evita es que seguir viva en el
 * historial local y en la barra de direcciones, y que se reenvíe via
 * `Referer` en cualquier navegación o petición posterior desde esta misma
 * carga de página.
 */
const SENSITIVE_PARAMS = ["password", "email"];

export function SanitizeUrlEffect() {
  React.useEffect(() => {
    const url = new URL(window.location.href);
    let mutated = false;

    for (const param of SENSITIVE_PARAMS) {
      if (url.searchParams.has(param)) {
        url.searchParams.delete(param);
        mutated = true;
      }
    }

    if (mutated) {
      const cleaned = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, "", cleaned);
    }
  }, []);

  return null;
}
