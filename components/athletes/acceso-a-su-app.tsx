"use client";

/**
 * «Acceso a su app» en la ficha del atleta: UNA tarjeta que enseña el paso
 * que le falta (`PasoDeLaFicha`, lo decide `accesoDeLaFicha` en
 * `lib/altas/acceso-del-atleta.ts`; la monta `app/(app)/athletes/[id]/layout.tsx`):
 *   · sin alta verificada → «Mandar enlace de ficha»: crea la invitación
 *     «Completar ficha» de ESTA ficha (`crearInvitacionAction`) y la copia o
 *     comparte; el atleta rellena el cuestionario con su consentimiento;
 *   · ese enlace ya existe → «Esperando su ficha», con el MISMO enlace a mano;
 *   · ya lo envió → «Verificar su ficha» (abre su alta en «Por verificar»);
 *   · alta creada y sin haber entrado nunca → «Copiar enlace de acceso». Ese
 *     enlace, de un solo uso, lo pide `enlaceDeAccesoAction` (Edge Function
 *     `acceso-atleta`, que crea la cuenta si falta) al primer toque y se
 *     guarda en el estado: copiar y compartir dan EL MISMO (pedir otro anula
 *     el anterior).
 * Cuando ya ha entrado, la tarjeta no sale.
 *
 * Safari (iPad) solo deja copiar o compartir DENTRO del toque: al copiar, el
 * enlace aún por llegar va como promesa en un `ClipboardItem`; al compartir,
 * si el toque ya caducó cuando llega, se pide un segundo toque.
 */

import * as React from "react";
import Link from "next/link";
import { ClipboardCheck, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

import { crearInvitacionAction, enlaceDeAccesoAction } from "@/app/(app)/athletes/altas-actions";
import { Button } from "@/components/ui/button";
import { textoDelAcceso, type PasoDeLaFicha } from "@/lib/altas/acceso-del-atleta";

const sinSuscripcion = () => () => undefined;

export function AccesoASuApp({
  athleteId,
  paso,
  baseDelEnlace,
}: {
  athleteId: string;
  paso: PasoDeLaFicha;
  /** `<app del atleta>/alta/`: delante del código del enlace «Completar ficha». */
  baseDelEnlace: string;
}) {
  const deFicha = paso.paso === "mandar_ficha" || paso.paso === "esperando_ficha";
  const [enlace, setEnlace] = React.useState<string | null>(
    paso.paso === "esperando_ficha" ? `${baseDelEnlace}${paso.codigo}` : null,
  );
  const [pendiente, setPendiente] = React.useState(false);
  const pedido = React.useRef<Promise<string | null> | null>(null);
  const puedeCompartir = React.useSyncExternalStore(sinSuscripcion, () => "share" in navigator, () => false);

  /** Pide el enlace que toque: el de la ficha (una invitación nueva) o el de acceso. */
  const pedir = async (): Promise<string | null> => {
    if (deFicha) {
      const r = await crearInvitacionAction({ tipo: "completar", athleteId });
      if (r.ok) return r.enlace;
      toast.error(r.error);
      return null;
    }
    const r = await enlaceDeAccesoAction(athleteId);
    if (r.estado === "enlace") return r.enlace;
    toast.error(textoDelAcceso(r));
    return null;
  };

  const obtener = (): Promise<string | null> => {
    if (enlace) return Promise.resolve(enlace);
    pedido.current ??= (async () => {
      setPendiente(true);
      try {
        const l = await pedir();
        if (l) setEnlace(l);
        return l;
      } catch {
        toast.error("No se ha podido sacar el enlace. Inténtalo de nuevo.");
        return null;
      } finally {
        setPendiente(false);
        pedido.current = null;
      }
    })();
    return pedido.current;
  };

  const copiar = async () => {
    const hecho = () => toast.success(deFicha ? "Enlace de su ficha copiado." : "Enlace copiado. Vale una vez.");
    if (enlace) {
      try {
        await navigator.clipboard.writeText(enlace);
        return hecho();
      } catch {
        return toast.error("No se ha podido copiar");
      }
    }
    const promesa = obtener();
    try {
      if (typeof ClipboardItem === "undefined") throw new Error("sin ClipboardItem");
      const blob = promesa.then((l) => {
        if (!l) throw new Error("sin enlace");
        return new Blob([l], { type: "text/plain" });
      });
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return hecho();
    } catch {
      const l = await promesa;
      if (!l) return;
      try {
        await navigator.clipboard.writeText(l);
        hecho();
      } catch {
        toast.message("Enlace listo: pulsa «Copiar» otra vez.");
      }
    }
  };

  const compartir = async () => {
    const l = enlace ?? (await obtener());
    if (!l) return;
    try {
      await navigator.share({ title: deFicha ? "Tu ficha" : "Acceso", url: l });
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") toast.message("Enlace listo: pulsa «Compartir» otra vez.");
    }
  };

  const texto =
    paso.paso === "por_verificar"
      ? "Ya ha mandado su ficha. Verifícala para darle acceso a su app."
      : deFicha
        ? enlace
          ? "Esperando su ficha."
          : "Aún no tiene acceso a su app: primero, que rellene su ficha."
        : paso.estado === "sin_cuenta"
          ? "Aún no tiene acceso a su app."
          : "Aún no ha entrado en su app.";

  return (
    <section
      aria-label="Acceso a su app"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-foreground">
        {texto}
        {enlace && !deFicha ? <span className="text-muted-foreground"> Enlace listo: vale una vez.</span> : null}
      </p>
      <div className="flex flex-wrap gap-2">
        {paso.paso === "por_verificar" ? (
          <Button variant="outline" className="min-h-11" render={<Link href={`/athletes?verificar=${paso.altaId}`} />} data-ayuda="ficha-acceso-verificar">
            <ClipboardCheck aria-hidden="true" />
            Verificar su ficha
          </Button>
        ) : (
          <>
            <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={copiar} data-ayuda="ficha-acceso-copiar">
              <Copy aria-hidden="true" />
              {deFicha ? (enlace ? "Copiar enlace de ficha" : "Mandar enlace de ficha") : "Copiar enlace de acceso"}
            </Button>
            {puedeCompartir ? (
              <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={compartir}>
                <Share2 aria-hidden="true" />
                Compartir
              </Button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
