// ESPEJO de entrenos-atleta/components/preparacion-carrera/antes-de-usar.tsx — idéntico. Nace en Nexo; aquí lo pinta la pestaña «Nexo» de la revisión (`informe-impreso.tsx`). Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR).
"use client";
// ORIGINAL; entrenos-online/components/preparacion-carrera/antes-de-usar.tsx es su ESPEJO idéntico (`COPIAS_EN_EL_ENTRENADOR`, `npm run espejo:check`): lo pinta `informe-impreso.tsx`, que el entrenador también copia.

/**
 * «ANTES DE USAR ESTE INFORME», UNA TIRA COMPACTA (rediseño 2-dic, el dueño: el
 * recuadro abierto llenaba la primera pantalla). Sigue ANTES de cualquier cifra
 * (TEXTOS §4.2) y su texto entero, palabra por palabra, va dentro:
 *   · en pantalla, PLEGADO siempre; a la vista, sin abrir nada, el título y lo que
 *     no puede faltar nunca (`siempre`: «Pauta orientativa: no es consejo médico» y el
 *     aviso de la IA, AI Act art. 50); se abre con un toque o con el teclado;
 *   · al IMPRIMIR, abierto (`beforeprint`; y la hoja de estilos lo enseña aunque no
 *     haya JavaScript): el papel lo lleva entero. Al acabar, vuelve a como estaba.
 * Es un `<details>`: se abre y se cierra sin JavaScript, con el teclado, y el lector
 * de pantalla lee el resumen (las dos frases) y anuncia si está abierto.
 */
import * as React from "react";

export function AntesDeUsar({
  titulo,
  siempre,
  className,
  claseDelTitulo,
  claseDeLaAccion,
  children,
}: {
  titulo: string;
  /** Lo que se ve SIEMPRE, sin abrir: frases cortas, una por línea. */
  siempre: React.ReactNode;
  className?: string;
  claseDelTitulo?: string;
  /** La de «Leer entero» / «Ocultar» (la hoja de estilos enseña una u otra). */
  claseDeLaAccion?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDetailsElement>(null);

  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    let antes = d.open;
    const abrir = () => {
      antes = d.open;
      d.open = true;
    };
    const volver = () => {
      d.open = antes;
    };
    window.addEventListener("beforeprint", abrir);
    window.addEventListener("afterprint", volver);
    return () => {
      window.removeEventListener("beforeprint", abrir);
      window.removeEventListener("afterprint", volver);
    };
  }, []);

  return (
    <details ref={ref} className={className} data-bloque="antes-de-usar">
      <summary className={claseDelTitulo}>
        <span data-titulo>
          <strong>{titulo}</strong>
          <span className={claseDeLaAccion} aria-hidden="true">
            <span data-cerrado>Leer entero</span>
            <span data-abierto>Ocultar</span>
          </span>
        </span>
        {siempre}
      </summary>
      {children}
    </details>
  );
}
