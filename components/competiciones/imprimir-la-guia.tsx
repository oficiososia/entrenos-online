"use client";

/**
 * LA HOJA PARA IMPRIMIR DE UNA GUÍA (`/competiciones/[id]/imprimir` cuando el
 * expediente es `tipo = 'guia'`): la versión aprobada con el pintor de verdad
 * (`vista-de-la-guia.tsx`), en móvil o A4, y las acciones del PDF: «Guardar en
 * PDF» abre esa misma guía sola y lanza el diálogo de imprimir (con su tamaño
 * de página); «Entregado por PDF» apunta la entrega.
 */
import * as React from "react";

import { AccionesDelPdf } from "./acciones-del-pdf";
import { abrirLaGuia, SelectorDeFormato, useGuiaDeLaVersion, VistaDeLaGuia, type FormatoDeLaVista } from "./vista-de-la-guia";

export function ImprimirLaGuia({ informeId, n, entregado }: { informeId: string; n: number; entregado: boolean }) {
  const [formato, setFormato] = React.useState<FormatoDeLaVista>("a4");
  const { datos, error } = useGuiaDeLaVersion(informeId, n, String(n));
  return (
    <div className="flex flex-col gap-4">
      <AccionesDelPdf informeId={informeId} n={n} entregado={entregado} alGuardar={datos ? () => abrirLaGuia(datos, formato, true) : undefined}>
        <SelectorDeFormato formato={formato} onCambio={setFormato} />
      </AccionesDelPdf>
      <VistaDeLaGuia datos={datos} error={error} formato={formato} />
    </div>
  );
}
