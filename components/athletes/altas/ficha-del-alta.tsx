"use client";

/**
 * La FICHA DE REVISIÓN de un alta pendiente: lo que mandó el atleta por
 * secciones (`seccionesDelAlta`, lo vacío no sale), el correo (editable: es único en
 * toda la base y puede chocar), el nivel por disciplina (opcional; de él
 * cuelgan los años) y «Crear atleta» / «Reabrir» / «Descartar». Un alta que no
 * se puede leer (otra versión del cuestionario, datos rotos) solo se descarta.
 * Un alta que llegó por un enlace «para completar» no crea: se vuelca en su
 * ficha (`completar-la-ficha.tsx`).
 * Va dentro de la hoja lateral de `altas-por-verificar.tsx`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  crearAtletaDesdeAlta,
  descartarAltaAction,
  reabrirAltaAction,
} from "@/app/(app)/athletes/altas-actions";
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
import { Input } from "@/components/ui/input";

import { CompletarLaFicha } from "./completar-la-ficha";
import type { AltaDeLaBandeja } from "@/lib/altas/bandeja-queries";
import { fechaCorta, seccionesDelAlta } from "@/lib/altas/campos-del-alta";
import {
  DISCIPLINAS_ALTA,
  DISCIPLINA_ETIQUETA,
  type DisciplinaAlta,
} from "@/lib/altas/cuestionario";

const NIVELES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function Descartar({
  nombre,
  disabled,
  onDescartar,
}: {
  nombre: string;
  disabled: boolean;
  onDescartar: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button variant="outline" className="min-h-11" disabled={disabled} />
        }
      >
        Descartar
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Descartar el alta de {nombre}?</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
          <AlertDialogAction className="min-h-11" onClick={onDescartar}>
            Descartar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function FichaDelAlta({
  alta,
  onCerrada,
}: {
  alta: AltaDeLaBandeja;
  onCerrada: () => void;
}) {
  const router = useRouter();
  const c = alta.cuestionario;
  const [niveles, setNiveles] = React.useState<
    Record<DisciplinaAlta, number | null>
  >({
    natacion: null,
    ciclismo: null,
    carrera: null,
  });
  const [email, setEmail] = React.useState(c?.email ?? "");
  const [errorEmail, setErrorEmail] = React.useState<string | null>(null);
  const [pendiente, startTransition] = React.useTransition();
  const [hoyIso] = React.useState(() => new Date().toISOString().slice(0, 10));

  const crear = () =>
    startTransition(async () => {
      setErrorEmail(null);
      const r = await crearAtletaDesdeAlta(alta.id, { niveles, email });
      if (!r.ok) {
        if (r.campo === "email") setErrorEmail(r.error);
        else toast.error(r.error);
        return;
      }
      if (r.noGuardado.length > 0) {
        toast.warning(
          `${r.nombre} creado. No se guardó: ${r.noGuardado.join(", ")}.`,
          { duration: 12_000 },
        );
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

  const reabrir = () =>
    startTransition(async () => {
      const r = await reabrirAltaAction(alta.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Reabierta: puede volver a enviarlo");
      router.refresh();
    });

  const consentimiento = (
    <p className="text-xs text-muted-foreground">
      {[
        `Consentimiento ${fechaCorta(alta.consentimientoEn)}`,
        alta.consentimientoVersion,
        alta.tutor ? `tutor: ${alta.tutor}` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );

  if (!c) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-destructive">
          Este cuestionario no se puede leer.
        </p>
        {consentimiento}
        <Descartar
          nombre={alta.para ?? "este atleta"}
          disabled={pendiente}
          onDescartar={descartar}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {seccionesDelAlta(c).map((s) => {
        const campos = s.campos.filter(
          (x) => x.valor !== "" && x.clave !== "email",
        );
        if (campos.length === 0) return null;
        return (
          <section key={s.titulo} className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {s.titulo}
            </h3>
            <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-1 text-sm">
              {campos.map((x) => (
                <React.Fragment key={x.clave}>
                  <dt className="text-muted-foreground">{x.etiqueta}</dt>
                  <dd className="whitespace-pre-line text-foreground">
                    {x.valor}
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          </section>
        );
      })}
      {consentimiento}

      {alta.esCompletar ? (
        alta.completa ? (
          <CompletarLaFicha
            alta={{ ...alta, completa: alta.completa }}
            cuestionario={c}
            hoyIso={hoyIso}
            onCerrada={onCerrada}
            acciones={
              <>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={pendiente || alta.reabierta}
                  onClick={reabrir}
                >
                  {alta.reabierta ? "Reabierta" : "Reabrir"}
                </Button>
                <Descartar
                  nombre={`${c.first_name} ${c.last_name}`}
                  disabled={pendiente}
                  onDescartar={descartar}
                />
              </>
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-destructive">
              La ficha que completaba ya no existe.
            </p>
            <Descartar
              nombre={`${c.first_name} ${c.last_name}`}
              disabled={pendiente}
              onDescartar={descartar}
            />
          </div>
        )
      ) : (
        <>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Correo
            <Input
              type="email"
              value={email}
              maxLength={200}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrorEmail(null);
              }}
              aria-invalid={errorEmail ? true : undefined}
              aria-describedby={errorEmail ? "alta-email-error" : undefined}
              className="h-11 text-base md:text-sm"
            />
            {errorEmail ? (
              <span
                id="alta-email-error"
                className="text-sm font-normal text-destructive"
              >
                {errorEmail}
              </span>
            ) : null}
          </label>

          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Nivel
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {DISCIPLINAS_ALTA.map((d) => (
                <label
                  key={d}
                  className="flex flex-col gap-1 text-xs font-medium text-muted-foreground"
                >
                  {DISCIPLINA_ETIQUETA[d]}
                  <select
                    value={niveles[d] ?? ""}
                    onChange={(e) =>
                      setNiveles((n) => ({
                        ...n,
                        [d]: e.target.value ? Number(e.target.value) : null,
                      }))
                    }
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
            <Button
              className="min-h-11 flex-1"
              disabled={pendiente}
              onClick={crear}
            >
              Crear atleta
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={pendiente || alta.reabierta}
              onClick={reabrir}
            >
              {alta.reabierta ? "Reabierta" : "Reabrir"}
            </Button>
            <Descartar
              nombre={`${c.first_name} ${c.last_name}`}
              disabled={pendiente}
              onDescartar={descartar}
            />
          </div>
        </>
      )}
    </div>
  );
}
