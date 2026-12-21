/**
 * cuenta-de-atletas.tsx — la línea de la cabecera de `/athletes`: «6 atletas
 * activos · 6 total», en singular cuando toca («1 atleta activo»). La pinta
 * `app/(app)/athletes/page.tsx`. Sin `"use client"`: es pintura pura.
 */

export function CuentaDeAtletas({ activos, total }: { activos: number; total: number }) {
  return (
    // Hereda el color: en la cabecera de marca va en blanco. Cifras en Barlow.
    <p className="text-sm">
      <span className="font-titulo text-[17px] font-bold tabular-nums">{activos.toLocaleString("es-ES")}</span>{" "}
      {activos === 1 ? "atleta activo" : "atletas activos"} ·{" "}
      <span className="font-titulo text-[17px] font-bold tabular-nums">{total.toLocaleString("es-ES")}</span> total
    </p>
  );
}
