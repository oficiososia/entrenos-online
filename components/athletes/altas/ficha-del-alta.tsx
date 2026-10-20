"use client";

/**
 * La FICHA DE REVISIÓN de un alta: lo que mandó el atleta por secciones
 * (`seccionesDelAlta`, lo vacío no sale), el nivel por disciplina que pone el
 * entrenador (opcional; de él cuelgan los años) y «Crear atleta» /
 * «Descartar». Va dentro de la hoja lateral de `bandeja-de-altas.tsx`.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { crearAtletaDesdeAlta, descartarAltaAction } from "@/app/(app)/athletes/altas/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { AltaDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { seccionesDelAlta } from "@/lib/altas/campos-del-alta";
import { DISCIPLINAS_ALTA, DISCIPLINA_ETIQUETA, type DisciplinaAlta } from "@/lib/altas/cuestionario";

const NIVELES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function FichaDelAlta({ alta, onCerrada }: { alta: AltaDeLaBandeja; onCerrada: () => void }) {
  const router = useRouter();
  const [niveles, setNiveles] = React.useState<Record<DisciplinaAlta, number | null>>({
    natacion: null,
    ciclismo: null,
    carrera: null,
  });
  const [pendiente, startTransition] = React.useTransition();
  const c = alta.cuestionario;

  const crear = () =>
    startTransition(async () => {
      const r = await crearAtletaDesdeAlta(alta.id, { niveles });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.noGuardado.length > 0) {
        toast.warning(`${r.nombre} creado. No se guardó: ${r.noGuardado.join(", ")}.`, { duration: 12_000 });
      } else {
        toast.success(`${r.nombre} creado`);
      }
      onCerrada();
      router.push(`/athletes/${r.athleteId}`);
    });

  const descartar = () =>
    startTransition(async () => {
      const r = await descartarAltaAction(alta.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Alta descartada");
      onCerrada();
      router.refresh();
    });

  if (!c) {
    return <p className="text-sm text-destructive">Este cuestionario no se puede leer.</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      {seccionesDelAlta(c).map((s) => {
        const campos = s.campos.filter((x) => x.valor !== "");
        if (campos.length === 0) return null;
        return (
          <section key={s.titulo} className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{s.titulo}</h3>
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-1 text-sm">
              {campos.map((x) => (
                <React.Fragment key={x.clave}>
                  <dt className="text-muted-foreground">{x.etiqueta}</dt>
                  <dd className="whitespace-pre-line text-foreground">{x.valor}</dd>
                </React.Fragment>
              ))}
            </dl>
          </section>
        );
      })}

      {alta.estado === "pendiente" ? (
        <>
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Nivel</h3>
            <div className="grid grid-cols-3 gap-2">
              {DISCIPLINAS_ALTA.map((d) => (
                <label key={d} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                  {DISCIPLINA_ETIQUETA[d]}
                  <select
                    value={niveles[d] ?? ""}
                    onChange={(e) => setNiveles((n) => ({ ...n, [d]: e.target.value ? Number(e.target.value) : null }))}
                    className="h-11 rounded-lg border border-input bg-background px-3 text-base text-foreground md:text-sm"
                  >
                    <option value="">—</option>
                    {NIVELES.map((n) => (
                      <option key={n} value={n}>
                        N{n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11 flex-1" disabled={pendiente} onClick={crear}>
              Crear atleta
            </Button>
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="outline" className="min-h-11" disabled={pendiente} />}>
                Descartar
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    ¿Descartar el alta de {c.first_name} {c.last_name}?
                  </AlertDialogTitle>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
                  <AlertDialogAction className="min-h-11" onClick={descartar}>
                    Descartar
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </>
      ) : alta.athleteId ? (
        <Button variant="outline" className="min-h-11" render={<Link href={`/athletes/${alta.athleteId}`} />}>
          Ver la ficha
        </Button>
      ) : null}
    </div>
  );
}
