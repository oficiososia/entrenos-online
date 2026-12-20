"use client";

/**
 * ultimos-cambios.tsx — «ÚLTIMOS CAMBIOS» DE UNA TEMPORADA (decisión 18,
 * fase 10): los 7 últimos días, lo más nuevo arriba, cada uno con su
 * «Deshacer». Tabla densa con la misma forma que la de la biblioteca
 * (`components/ultimos-cambios/` de su rama, fase 4): fecha · qué · dónde ·
 * botón, y si deshacer uno arrastra los de encima, lo pregunta antes.
 *
 * Lee y deshace con `app/(app)/temporada/ultimos-cambios-actions.ts`; lo puro
 * (qué se enseña y el aviso) está en `lib/temporada/ultimos-cambios.ts`. Se
 * monta en la pantalla de la Temporada de un atleta.
 *
 * `ApuntarAlPulsar` envuelve un componente que escribe (Rellenar, Duplicar…)
 * y apunta el cambio al pulsar SU botón de escribir: en captura, antes que el
 * `onClick` del botón, también desde su diálogo (los eventos de React suben
 * por el árbol de componentes, no por el DOM). Next despacha las server
 * actions de un cliente de una en una: la instantánea termina antes de que
 * empiece la escritura. Sin el historial en la base, no hace nada.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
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
import {
  DIAS_A_LA_VISTA,
  ORIGENES_QUE_ESCRIBEN,
  escribeElBoton,
  type CambioDeTemporada,
  type OrigenQueEscribe,
} from "@/lib/temporada/ultimos-cambios";
import type { LecturaDeCambios } from "@/lib/temporada/ultimos-cambios-queries";
import { apuntarCambioDeTemporada, deshacerCambioDeTemporada, listarCambiosDeTemporada } from "@/app/(app)/temporada/ultimos-cambios-actions";

/** Apunta el cambio al pulsar el botón que escribe de `origen` dentro de `children`. */
export function ApuntarAlPulsar({
  planId,
  origen,
  donde = null,
  children,
}: {
  /** null = no se apunta (p. ej. la temporada de un grupo). */
  planId: string | null;
  origen: OrigenQueEscribe;
  /** «Ana · Semana 4». */
  donde?: string | null;
  children: React.ReactNode;
}) {
  function alPulsar(e: React.MouseEvent) {
    if (!planId) return;
    const boton = (e.target as Element | null)?.closest?.("button");
    if (!boton || boton.disabled || !escribeElBoton(origen, boton.textContent)) return;
    const o = ORIGENES_QUE_ESCRIBEN[origen];
    void apuntarCambioDeTemporada({ planId, tipo: o.tipo, donde, detalle: o.detalle || null }).catch(() => undefined);
  }
  return (
    <div className="contents" onClickCapture={alPulsar}>
      {children}
    </div>
  );
}

const fechaCorta = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function UltimosCambiosDeLaTemporada({ planId }: { planId: string }) {
  const router = useRouter();
  const [lectura, setLectura] = React.useState<LecturaDeCambios | null>(null);
  const [vuelta, setVuelta] = React.useState(0);
  const [trabajando, setTrabajando] = React.useState<string | null>(null);
  const [preguntar, setPreguntar] = React.useState<CambioDeTemporada | null>(null);

  React.useEffect(() => {
    let vivo = true;
    listarCambiosDeTemporada(planId)
      .then((r) => vivo && setLectura(r))
      .catch(() => vivo && setLectura({ ok: false, error: "No he podido leer los últimos cambios." }));
    return () => {
      vivo = false;
    };
  }, [planId, vuelta]);

  async function hacer(c: CambioDeTemporada) {
    setPreguntar(null);
    setTrabajando(c.id);
    const r = await deshacerCambioDeTemporada(c.id).catch(() => ({ ok: false as const, error: "No he podido deshacerlo." }));
    setTrabajando(null);
    if (!r.ok) toast.error(r.error);
    else toast.success(r.conservadas > 0 ? `Deshecho. ${r.conservadas} ${r.conservadas === 1 ? "sesión hecha se queda" : "sesiones hechas se quedan"}.` : "Deshecho.");
    setVuelta((v) => v + 1);
    router.refresh();
  }

  if (lectura?.ok && lectura.sinTabla) return null;

  return (
    <section className="flex flex-col gap-3" aria-label="Últimos cambios · Temporada">
      <h2 className="text-base font-semibold">
        Últimos cambios · Temporada · {DIAS_A_LA_VISTA} días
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
      ) : lectura.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada en estos {DIAS_A_LA_VISTA} días.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {lectura.data.map((c) => (
                <tr key={c.id} className="h-11">
                  <td className="w-28 whitespace-nowrap px-3 py-1 text-xs tabular-nums text-muted-foreground">{fechaCorta.format(new Date(c.fecha))}</td>
                  <td className={c.deshecho ? "px-3 py-1 text-muted-foreground line-through" : "px-3 py-1"}>{c.que}</td>
                  <td className="px-3 py-1 text-xs text-muted-foreground">{c.donde ?? ""}</td>
                  <td className="w-px whitespace-nowrap px-3 py-1 text-right">
                    {c.deshecho ? (
                      <span className="text-xs text-muted-foreground">Deshecho</span>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        disabled={trabajando != null}
                        onClick={() => (c.aviso ? setPreguntar(c) : void hacer(c))}
                      >
                        {trabajando === c.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                        Deshacer
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AlertDialog open={preguntar != null} onOpenChange={(v) => (v ? undefined : setPreguntar(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Deshacer «{preguntar?.que}»?</AlertDialogTitle>
            <AlertDialogDescription>{preguntar?.aviso}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Dejarlo</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => preguntar && void hacer(preguntar)}>
              Deshacer igualmente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
