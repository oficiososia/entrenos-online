import * as React from "react";

import { requireCoachPage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cargarReparto } from "@/lib/library/reparto-queries";
import { RepartoPanel } from "@/components/library/reparto-panel";

export const metadata = {
  title: "Repartir calentamientos · Biblioteca",
};

/**
 * REPARTIR CALENTAMIENTOS Y VUELTAS A LA CALMA.
 *
 * La propuesta se calcula AQUÍ, en el servidor, y llega hecha a la pantalla. Es
 * a propósito: así el camino de «mirar» no tiene ni un solo sitio desde el que
 * se pueda escribir. La única escritura de toda la pantalla es `aplicarReparto`,
 * detrás de su botón.
 */
export default async function RepartoPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  await requireCoachPage();
  const { tipo } = await searchParams;
  const kind = tipo === "vuelta" ? ("cooldown" as const) : ("warmup" as const);

  const supabase = await createClient();
  const { filas, fallosDeLectura } = await cargarReparto(supabase, { kind });
  return (
    <main className="mx-auto flex h-full w-full max-w-screen-2xl flex-col gap-4 px-6 py-6">
      {/* Solo el título: los recuentos (sin poner · entreno completo · sin
          banda medible) van en una línea encima de la tabla, por disciplina
          (auditoría 13-dic, #3). */}
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Repartir {kind === "warmup" ? "calentamientos" : "vueltas a la calma"}
        </h1>
      </header>

      <div className="min-h-0 flex-1">
        <RepartoPanel kind={kind} filas={filas} fallosDeLectura={fallosDeLectura} />
      </div>
    </main>
  );
}
