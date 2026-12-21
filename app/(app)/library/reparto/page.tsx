import * as React from "react";

import { CabeceraDeMarca } from "@/components/layout/cabecera-de-marca";
import { requireCoachPage } from "@/lib/auth";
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
  await requireCoachPage();
  const { tipo } = await searchParams;
  const kind = tipo === "vuelta" ? ("cooldown" as const) : ("warmup" as const);

  const supabase = await createClient();
  const { filas, fallosDeLectura } = await cargarReparto(supabase, { kind });
  const resumen = resumenDelReparto(filas);

  /* EL HUECO, LA DECISIÓN Y EL DATO QUE FALTA: TRES CUENTAS, NO UNA.
     Las tres se ven igual en la base (`default_warmup_session_id IS NULL`) y son
     cosas distintas: una es trabajo pendiente, otra es doctrina suya ya tomada
     («es el entreno completo») y la tercera es un bloque cuya banda no se puede
     medir, donde el reparto se calla a propósito. Este titular sumaba las dos
     primeras —contaba `piezaActual == null` a secas— y en cuanto se marcaron los
     50 bloques de Z1 del barrido pasó a decir «100 bloques están sin nada»
     cuando los pendientes de verdad son 50. La tercera entra el 2026-08-30 por
     la misma puerta y con la misma regla: cuenta aparte y se dice aparte.
     Ver `lib/library/entreno-completo.ts` y `SinPropuesta`. */
  const sinPieza = filas.filter(
    (f) =>
      f.piezaActual == null &&
      f.sinPropuesta !== "entreno_completo" &&
      f.sinPropuesta !== "sin_banda_medible",
  ).length;
  const entrenoCompleto = resumen.entrenoCompleto;
  const sinBanda = resumen.sinBandaMedible;
  const enUso = new Set(
    filas.map((f) => f.piezaActual?.id).filter(Boolean) as string[],
  ).size;

  return (
    <main className="mx-auto flex h-full w-full max-w-screen-2xl flex-col gap-4 px-6 py-6">
      <header className="space-y-2">
        <CabeceraDeMarca comoH1 compacta titulo={<>Repartir {kind === "warmup" ? "calentamientos" : "vueltas a la calma"}</>} />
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
          {/* Y la tercera, en la suya: tampoco es trabajo pendiente mientras el
              bloque siga vacío. Se dice POR QUÉ, no solo que no hay propuesta. */}
          {sinBanda > 0 ? (
            <>
              {" "}
              Y en{" "}
              <span className="tabular-nums text-foreground">{sinBanda}</span> no
              puedo medir la banda:{" "}
              {sinBanda === 1 ? "no tiene" : "no tienen"} peldaños de los que sacar
              el tamaño, así que no te propongo nada.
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
