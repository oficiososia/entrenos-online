import * as React from "react";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cargarReparto } from "@/lib/library/reparto-queries";
import { resumenDelReparto } from "@/lib/library/reparto-calentamientos";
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
  await requireUser();
  const { tipo } = await searchParams;
  const kind = tipo === "vuelta" ? ("cooldown" as const) : ("warmup" as const);

  const supabase = await createClient();
  const { filas, fallosDeLectura } = await cargarReparto(supabase, { kind });
  const resumen = resumenDelReparto(filas);

  /* EL HUECO Y LA DECISIÓN NO SE SUMAN.
     Las dos se ven igual en la base (`default_warmup_session_id IS NULL`) y son
     cosas opuestas: una es trabajo pendiente y la otra es doctrina suya ya
     tomada. Este titular las sumaba —contaba `piezaActual == null` a secas— y en
     cuanto se marcaron los 50 bloques de Z1 del barrido pasó a decir «100
     bloques están sin nada» cuando los pendientes de verdad son 50. Es la misma
     confusión que vino a cerrar `is_whole_workout`, colándose por el único sitio
     de esta pantalla que no había pasado por ella: el cuerpo (`RepartoPanel`) ya
     los separaba y el titular de encima no. Ver `lib/library/entreno-completo.ts`. */
  const sinPieza = filas.filter(
    (f) => f.piezaActual == null && f.sinPropuesta !== "entreno_completo",
  ).length;
  const entrenoCompleto = filas.filter(
    (f) => f.sinPropuesta === "entreno_completo",
  ).length;
  const enUso = new Set(
    filas.map((f) => f.piezaActual?.id).filter(Boolean) as string[],
  ).size;

  return (
    <main className="mx-auto flex h-full w-full max-w-screen-2xl flex-col gap-4 px-6 py-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Repartir {kind === "warmup" ? "calentamientos" : "vueltas a la calma"}
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {/* El diagnóstico en una frase, con SUS números, no con los de un
              informe: cuántas piezas escritas y a cuántas llega el catálogo.
              Es lo que justifica que esta pantalla exista. */}
          Tienes{" "}
          <span className="tabular-nums text-foreground">{resumen.piezasDistintas}</span>{" "}
          {resumen.piezasDistintas === 1 ? "pieza" : "piezas"} que le pegan a algún
          bloque, y ahora mismo solo{" "}
          <span className="tabular-nums text-foreground">{enUso}</span>{" "}
          {enUso === 1 ? "llega" : "llegan"} a uno.{" "}
          {sinPieza > 0 ? (
            <>
              <span className="tabular-nums text-foreground">{sinPieza}</span>{" "}
              {sinPieza === 1 ? "bloque está" : "bloques están"} sin nada. Marca los
              que quieras y guarda de una vez.
            </>
          ) : (
            <>Marca los que quieras cambiar y guarda de una vez.</>
          )}
          {/* Aparte, y en su propia frase: no es trabajo pendiente. */}
          {entrenoCompleto > 0 ? (
            <>
              {" "}
              Otros{" "}
              <span className="tabular-nums text-foreground">{entrenoCompleto}</span>{" "}
              {entrenoCompleto === 1 ? "es" : "son"} el entreno completo y no
              {entrenoCompleto === 1 ? " lleva" : " llevan"} ninguno.
            </>
          ) : null}
        </p>
      </header>

      <div className="min-h-0 flex-1">
        <RepartoPanel kind={kind} filas={filas} fallosDeLectura={fallosDeLectura} />
      </div>
    </main>
  );
}
