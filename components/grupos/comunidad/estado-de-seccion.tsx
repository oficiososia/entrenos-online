/**
 * estado-de-seccion.tsx — lo que pinta una sección de la pestaña «Comunidad»
 * cuando su lectura no es `ok`: pendiente de activar (la migración de la
 * sección social sin aplicar) o el error, nunca un «no hay nada».
 */

import { MIGRACION_GRUPO_SOCIAL, type Seccion } from "@/lib/grupo-social/comunidad-queries";

export function EstadoDeSeccion({ seccion }: { seccion: Exclude<Seccion<unknown>, { estado: "ok" }> }) {
  if (seccion.estado === "pendiente") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Pendiente de activar · <code className="font-mono text-xs">{MIGRACION_GRUPO_SOCIAL}</code>
      </p>
    );
  }
  return (
    <p role="alert" className="text-sm text-destructive">
      {seccion.mensaje}
    </p>
  );
}
