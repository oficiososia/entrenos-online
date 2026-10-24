"use client";

/**
 * «Acceso a su app» en la ficha del atleta: mientras no haya entrado nunca en
 * su app, «Copiar enlace de acceso» y «Compartir» (Web Share, el iPad). El
 * enlace, de un solo uso, lo pide `enlaceDeAccesoAction` (Edge Function
 * `acceso-atleta`, que crea la cuenta si falta) al primer toque y se guarda
 * en el estado: copiar y compartir dan EL MISMO enlace (pedir otro anula el
 * anterior). Se pinta solo si `accesoDeLaFicha` (`lib/altas/acceso-del-atleta.ts`)
 * dice `sin_cuenta` o `sin_entrar`; lo monta `app/(app)/athletes/[id]/page.tsx`.
 *
 * Safari (iPad) solo deja copiar o compartir DENTRO del toque: al copiar, el
 * enlace aún por llegar va como promesa en un `ClipboardItem`; al compartir,
 * si el toque ya caducó cuando llega, se pide un segundo toque.
 */

import * as React from "react";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";

import { enlaceDeAccesoAction } from "@/app/(app)/athletes/altas-actions";
import { Button } from "@/components/ui/button";
import { textoDelAcceso } from "@/lib/altas/acceso-del-atleta";

const sinSuscripcion = () => () => undefined;

export function AccesoASuApp({ athleteId, estado }: { athleteId: string; estado: "sin_cuenta" | "sin_entrar" }) {
  const [enlace, setEnlace] = React.useState<string | null>(null);
  const [pendiente, setPendiente] = React.useState(false);
  const pedido = React.useRef<Promise<string | null> | null>(null);
  const puedeCompartir = React.useSyncExternalStore(sinSuscripcion, () => "share" in navigator, () => false);

  const obtener = (): Promise<string | null> => {
    if (enlace) return Promise.resolve(enlace);
    pedido.current ??= (async () => {
      setPendiente(true);
      try {
        const r = await enlaceDeAccesoAction(athleteId);
        if (r.estado === "enlace") {
          setEnlace(r.enlace);
          return r.enlace;
        }
        toast.error(textoDelAcceso(r));
        return null;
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
    const hecho = () => toast.success("Enlace copiado. Vale una vez.");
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
      await navigator.share({ title: "Acceso", url: l });
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") toast.message("Enlace listo: pulsa «Compartir» otra vez.");
    }
  };

  return (
    <section
      aria-label="Acceso a su app"
      className="flex flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-foreground">
        {estado === "sin_cuenta" ? "Aún no tiene acceso a su app." : "Aún no ha entrado en su app."}
        {enlace ? <span className="text-muted-foreground"> Enlace listo: vale una vez.</span> : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={copiar}>
          <Copy aria-hidden="true" />
          Copiar enlace de acceso
        </Button>
        {puedeCompartir ? (
          <Button variant="outline" className="min-h-11" disabled={pendiente} onClick={compartir}>
            <Share2 aria-hidden="true" />
            Compartir
          </Button>
        ) : null}
      </div>
    </section>
  );
}
