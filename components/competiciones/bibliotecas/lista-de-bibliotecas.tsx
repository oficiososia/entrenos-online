"use client";

/**
 * LA LISTA de bibliotecas de ideas de hidratos del entrenador (`/competiciones/hidratos`;
 * PLAN-INTEGRACION-PABLO §4 A5, «Qué ve y qué hace el entrenador» 1): tabla densa con nombre,
 * versión, estado, «por defecto», última edición y, solo con `nutricion_firma_dn_activa` a 1,
 * la firma. La primera fila es la del sistema (la que manda si no hay ninguna por defecto): la
 * pantalla nunca está vacía. «Nueva» copia la del sistema u otra suya y abre su editor.
 * Sin leyendas. La monta `app/(app)/competiciones/hidratos/page.tsx`.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { crearBibliotecaAction } from "@/app/(app)/competiciones/hidratos/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ResumenDeBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/queries";
import { cn } from "@/lib/utils";

import { EstadoDeLaBiblioteca } from "./editor-de-biblioteca";
import { fechaCorta, TEXTO_DEL_FALLO } from "./textos";

const th = "px-2 py-1.5 text-left font-medium whitespace-nowrap";
const td = "px-2 py-1 align-middle";

export function ListaDeBibliotecas({ bibliotecas, firmaActiva }: { bibliotecas: readonly ResumenDeBiblioteca[]; firmaActiva: boolean }) {
  const hayPorDefecto = bibliotecas.some((b) => b.por_defecto);
  return (
    <div className="relative overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[560px] text-sm" aria-label="Ideas de hidratos">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className={th}>Nombre</th>
            <th scope="col" className={cn(th, "text-right")}>Versión</th>
            <th scope="col" className={th}>Estado</th>
            <th scope="col" className={th}>Por defecto</th>
            <th scope="col" className={th}>Editada</th>
            {firmaActiva ? <th scope="col" className={th}>Firma</th> : null}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-border text-muted-foreground">
            <th scope="row" className={cn(td, "h-11 text-left font-medium")}>Del sistema</th>
            <td className={cn(td, "text-right")}>—</td>
            <td className={td}>
              <EstadoDeLaBiblioteca estado="aprobada" porDefecto={false} />
            </td>
            <td className={td}>{hayPorDefecto ? "" : "Sí"}</td>
            <td className={td}>—</td>
            {firmaActiva ? <td className={td}>—</td> : null}
          </tr>
          {bibliotecas.map((b) => (
            <tr key={b.id} className={cn("border-t border-border hover:bg-muted/40", b.estado === "retirada" && "text-muted-foreground")}>
              <th scope="row" className={cn(td, "text-left font-medium")}>
                <Link href={`/competiciones/hidratos/${b.id}`} className="foco inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                  {b.nombre}
                </Link>
              </th>
              <td className={cn(td, "text-right tabular-nums")}>{b.version}</td>
              <td className={td}>
                <EstadoDeLaBiblioteca estado={b.estado} porDefecto={false} />
              </td>
              <td className={cn(td, "font-medium text-primary")}>{b.por_defecto ? "Sí" : ""}</td>
              <td className={cn(td, "tabular-nums whitespace-nowrap")}>{fechaCorta(b.updated_at)}</td>
              {firmaActiva ? <td className={td}>{b.firma ? `${b.firma.nombre} · ${fechaCorta(b.firma.fecha)}` : "—"}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** «Nueva»: nombre y de cuál parte (la del sistema u otra suya); abre su editor. */
export function NuevaBiblioteca({ bibliotecas }: { bibliotecas: readonly Pick<ResumenDeBiblioteca, "id" | "nombre" | "estado">[] }) {
  const router = useRouter();
  const [abierta, setAbierta] = React.useState(false);
  const [nombre, setNombre] = React.useState("");
  const [desde, setDesde] = React.useState("");
  const [pendiente, empezar] = React.useTransition();
  const valido = nombre.trim().length >= 1 && nombre.trim().length <= 80;

  const crear = () =>
    empezar(async () => {
      const r = await crearBibliotecaAction(nombre.trim(), desde || null);
      if (!r.ok) return void toast.error(TEXTO_DEL_FALLO[r.motivo]);
      setAbierta(false);
      router.push(`/competiciones/hidratos/${r.datos}`);
    });

  return (
    <>
      <Button type="button" size="lg" onClick={() => setAbierta(true)}>
        <Plus /> Nueva
      </Button>
      <Dialog open={abierta} onOpenChange={setAbierta}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nueva biblioteca de ideas</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (valido) crear();
            }}
          >
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Nombre
              <Input value={nombre} maxLength={80} autoFocus onChange={(e) => setNombre(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Copia de
              <select className="foco min-h-11 rounded-lg border border-border bg-background px-2 text-sm text-foreground" value={desde} onChange={(e) => setDesde(e.target.value)}>
                <option value="">Del sistema</option>
                {bibliotecas.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
              </select>
            </label>
            <DialogFooter>
              <Button type="button" size="lg" variant="outline" onClick={() => setAbierta(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="lg" disabled={!valido || pendiente}>
                Crear
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
