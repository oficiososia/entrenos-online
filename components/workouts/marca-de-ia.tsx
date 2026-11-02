/**
 * marca-de-ia.tsx — LA marca de un peldaño que no escribió él (`maquina` en la
 * biblioteca): «IA», la misma palabra en todos los sitios (2-nov-2026: antes
 * «máquina» en unos e «IA» en otros, un concepto con dos palabras). La usan la
 * tabla de «Duplicar semana» (`tabla-de-peldanos.tsx`), el selector del hueco
 * (`selector-del-hueco.tsx`), el panel de escribir (`escribir-entreno-panel.tsx`)
 * y la rejilla derivada (`rejilla-derivada.tsx`); la tabla de los diez niveles
 * dice lo mismo con su etiqueta (`ESTADO_DE_NIVEL`, diez-niveles-del-peldano.tsx).
 */

import { cn } from "@/lib/utils";

export const PALABRA_DE_IA = "IA";

export function MarcaDeIA({ className }: { className?: string }) {
  return (
    <span
      data-marca-ia
      title="No lo escribiste tú"
      className={cn("inline-block shrink-0 rounded bg-muted px-1 text-[11px] font-medium leading-4 text-muted-foreground", className)}
    >
      {PALABRA_DE_IA}
    </span>
  );
}
