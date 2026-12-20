"use client";

/**
 * UltimosCambios — la lista GENÉRICA de «Últimos cambios» de un ámbito: lo de
 * la semana, lo más nuevo arriba, cada uno con su botón (Deshacer / Recuperar)
 * y, si deshacerlo arrastra otros cambios encima, un aviso antes de hacerlo.
 * No sabe de qué ámbito es: quien la monta le da cómo leer y cómo deshacer
 * (la biblioteca: `components/library/ultimos-cambios-de-la-biblioteca.tsx`;
 * la periodización montará la suya igual).
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DIAS_A_LA_VISTA, type CambioEnLaLista, type LecturaDeLaLista } from "@/lib/ultimos-cambios/cambios";


const fechaCorta = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function UltimosCambios({
  titulo,
  cargar,
  deshacer,
  onCambio,
}: {
  /** «Biblioteca», «Periodización». */
  titulo: string;
  cargar: () => Promise<LecturaDeLaLista>;
  deshacer: (id: string) => Promise<{ ok: true; aviso?: string } | { ok: false; error: string }>;
  /** Se ha deshecho algo: quien la monta relee lo suyo. */
  onCambio?: () => void;
}) {
  const [lectura, setLectura] = React.useState<LecturaDeLaLista | null>(null);
  const [vuelta, setVuelta] = React.useState(0);
  const [trabajando, setTrabajando] = React.useState<string | null>(null);
  const [preguntar, setPreguntar] = React.useState<CambioEnLaLista | null>(null);

  React.useEffect(() => {
    let vivo = true;
    cargar()
      .then((r) => vivo && setLectura(r))
      .catch(() => vivo && setLectura({ ok: false, error: "No he podido leer los últimos cambios." }));
    return () => {
      vivo = false;
    };
  }, [cargar, vuelta]);

  async function hacer(c: CambioEnLaLista) {
    setPreguntar(null);
    setTrabajando(c.id);
    const r = await deshacer(c.id).catch(() => ({ ok: false as const, error: "No he podido deshacerlo." }));
    setTrabajando(null);
    if (!r.ok) toast.error(r.error);
    else if (r.aviso) toast.warning(r.aviso, { duration: 12_000 });
    else toast.success(c.boton === "Recuperar" ? "Recuperado." : "Deshecho.");
    onCambio?.();
    setVuelta((v) => v + 1);
  }

  return (
    <section className="flex flex-col gap-3" aria-label={`Últimos cambios · ${titulo}`}>
      <h2 className="text-base font-semibold">
        Últimos cambios · {titulo} · {DIAS_A_LA_VISTA} días
      </h2>
      {!lectura ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Leyendo…
        </p>
      ) : !lectura.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {lectura.error}
        </p>
      ) : lectura.sinTabla ? (
        <p className="text-sm text-muted-foreground">El historial aún no está activado en la base.</p>
      ) : lectura.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada en estos {DIAS_A_LA_VISTA} días.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {lectura.data.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
              <span className="w-28 shrink-0 tabular-nums text-xs text-muted-foreground">{fechaCorta.format(new Date(c.fecha))}</span>
              <span className={c.deshecho ? "min-w-0 flex-1 text-muted-foreground line-through" : "min-w-0 flex-1"}>{c.que}</span>
              {c.deshecho ? (
                <span className="shrink-0 text-xs text-muted-foreground">Deshecho</span>
              ) : c.boton ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 shrink-0"
                  disabled={trabajando != null}
                  onClick={() => (c.aviso ? setPreguntar(c) : void hacer(c))}
                >
                  {trabajando === c.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  {c.boton}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={preguntar != null} onOpenChange={(v) => (v ? undefined : setPreguntar(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿{preguntar?.boton ?? "Deshacer"} «{preguntar?.que}»?</AlertDialogTitle>
            <AlertDialogDescription>{preguntar?.aviso}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Dejarlo</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => preguntar && void hacer(preguntar)}>
              {preguntar?.boton ?? "Deshacer"} igualmente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
