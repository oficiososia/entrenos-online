// ESPEJO de entrenos-atleta/components/preparacion-carrera/antes-de-usar.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión (`informe-impreso.tsx`). Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR).
"use client";
// ORIGINAL; entrenos-online/components/preparacion-carrera/antes-de-usar.tsx es su ESPEJO idéntico (`COPIAS_EN_EL_ENTRENADOR`, `npm run espejo:check`): lo pinta `informe-impreso.tsx`, que el entrenador también copia.

/**
 * «ANTES DE USAR ESTE INFORME» PLEGABLE EN NEXO (juicio de calidad 29-nov, backlog
 * #14: en el móvil, el informe abría con pantalla y media de texto legal y las cifras
 * debajo). El recuadro sigue ANTES de cualquier cifra (TEXTOS §4.2) y entero; solo se
 * pliega tras la primera lectura:
 *   · la PRIMERA vez que la persona abre ESE informe, abierto (y se apunta en este
 *     navegador, `localStorage`); las siguientes, plegado, con su título a la vista;
 *   · al IMPRIMIR, siempre abierto (`beforeprint`): el papel lo lleva entero;
 *   · sin JavaScript (o sin `localStorage`), abierto: falla hacia enseñarlo.
 * Es un `<details>`: se abre y se cierra con el teclado y lo anuncia el lector.
 */
import * as React from "react";

/** La clave del navegador donde se apunta que ya lo leyó (por informe). */
export const claveDeLeido = (informeId: string) => `nexo:antes-de-usar:${informeId}`;

export function AntesDeUsar({
  informeId,
  titulo,
  className,
  claseDelTitulo,
  children,
}: {
  informeId: string;
  titulo: string;
  className?: string;
  claseDelTitulo?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDetailsElement>(null);
  // Se decide UNA vez por montaje: en desarrollo, React monta los efectos dos veces
  // (StrictMode) y la segunda ya vería «leído» y lo plegaría la primera vez.
  const decidido = React.useRef<string | null>(null);

  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (decidido.current !== informeId) {
      decidido.current = informeId;
      try {
        const clave = claveDeLeido(informeId);
        if (window.localStorage.getItem(clave)) d.open = false;
        else window.localStorage.setItem(clave, new Date().toISOString().slice(0, 10));
      } catch {
        // Sin almacenamiento (privado, bloqueado): se queda abierto.
      }
    }
    const abrir = () => {
      d.open = true;
    };
    window.addEventListener("beforeprint", abrir);
    return () => window.removeEventListener("beforeprint", abrir);
  }, [informeId]);

  return (
    <details ref={ref} open className={className} aria-label={titulo} data-bloque="antes-de-usar">
      <summary className={claseDelTitulo}>{titulo}</summary>
      {children}
    </details>
  );
}
