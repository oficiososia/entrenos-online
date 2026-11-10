"use client";

/**
 * «Copiar» · «Copiar día» · «Copiar texto» (la semana) — el texto para pegar en
 * TrainingPeaks, en SU notación. El texto lo arma `lib/publish/sesion-para-pegar.ts`
 * con las partes del compositor (`componerSesionesParaPegar`), el mismo que
 * usa la publicación en intervals.icu. Confirmación: «Copiado». La bici de los
 * días en que una lesión la deja solo en rodillo lleva «En rodillo», como en
 * el reloj (`biciEnRodilloParaCopiar`).
 *
 * EL PORTAPAPELES EN EL IPAD. Safari solo deja escribir en el portapapeles
 * DENTRO del toque, y aquí el texto llega después de una ida al servidor. Por
 * eso se escribe con un `ClipboardItem` que recibe la PROMESA del texto en el
 * mismo toque (lo que Safari sí permite); donde no lo hay, `writeText` al
 * llegar.
 */

import * as React from "react";
import { ClipboardCheck, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { biciEnRodilloParaCopiar, componerSesionesParaPegar } from "@/app/(app)/periodization/copiar-sesion-actions";
import {
  conRodilloSiToca,
  descripcionParaPegar,
  disciplinaDeAsignacion,
  entradaDelCompositor,
  entradasDeHuecos,
  piezasDeAsignacion,
  seComponeEntera,
  sesionDeAsignacionParaPegar,
  sesionesDeHuecos,
  sesionesParaPegar,
  textoParaPegar,
  type HuecoParaPegar,
  type PartesCompuestas,
} from "@/lib/publish/sesion-para-pegar";
import type { AssignmentRow } from "@/lib/periodization/queries";

type Entrada = Parameters<typeof componerSesionesParaPegar>[0][number];

/** Las partes compuestas, por clave; un fallo de cualquiera es un error (nunca «sin calentamiento»). */
async function partesDe(entradas: Entrada[]): Promise<Map<string, PartesCompuestas | null>> {
  if (entradas.length === 0) return new Map();
  const r = await componerSesionesParaPegar(entradas);
  if (!r.ok) throw new Error(r.error);
  const out = new Map<string, PartesCompuestas | null>();
  const fallos: string[] = [];
  for (const [clave, res] of Object.entries(r.data)) {
    if (res.ok) out.set(clave, res.data);
    else fallos.push(res.error);
  }
  if (fallos.length > 0) throw new Error(fallos[0]!);
  return out;
}

/**
 * Las fechas en que su bici va solo en rodillo por lesión, de las semanas de
 * esas asignaciones. Solo se pregunta si hay bici; si sus lesiones no se pueden
 * leer, error (no se copia sin saberlo).
 */
async function biciEnRodilloDe(asignaciones: readonly AssignmentRow[]): Promise<Set<string>> {
  const porSemana = new Map<string, Set<string>>();
  for (const a of asignaciones) {
    if (disciplinaDeAsignacion(a) !== "ciclismo") continue;
    porSemana.set(a.microcycle_id, (porSemana.get(a.microcycle_id) ?? new Set()).add(a.scheduled_date));
  }
  const out = new Set<string>();
  await Promise.all(
    [...porSemana].map(async ([microcycleId, fechas]) => {
      const r = await biciEnRodilloParaCopiar(microcycleId, [...fechas]);
      if (!r.ok) throw new Error(r.error);
      for (const f of r.data) out.add(f);
    }),
  );
  return out;
}

/**
 * El texto de unas asignaciones. `modo: "sesion"` = solo la descripción (lo
 * que va en el campo de TP); `"lista"` = día(s) con una sesión por bloque.
 * `delDia` = las sesiones de su(s) día(s) ya en memoria (la línea de gomas);
 * sin él, el servidor lo lee.
 */
export async function textoDeAsignaciones(
  asignaciones: readonly AssignmentRow[],
  opciones: { modo: "sesion" | "lista"; delDia?: readonly AssignmentRow[] | null },
): Promise<string> {
  const entradas = asignaciones.filter(seComponeEntera).map((a) => entradaDelCompositor(a, opciones.delDia ?? null));
  const [partes, biciEnRodillo] = await Promise.all([partesDe(entradas), biciEnRodilloDe(asignaciones)]);
  if (opciones.modo === "sesion") {
    const a = asignaciones[0];
    if (!a) return "";
    return seComponeEntera(a)
      ? conRodilloSiToca(descripcionParaPegar(piezasDeAsignacion(a, partes.get(a.id) ?? null)), a, biciEnRodillo)
      : (sesionDeAsignacionParaPegar(a, null, biciEnRodillo)?.descripcion ?? "");
  }
  return textoParaPegar(sesionesParaPegar(asignaciones, partes, biciEnRodillo));
}

/** El texto de unos huecos del grupo (un día o una semana), una sesión por bloque. */
export async function textoDeHuecos(huecos: readonly HuecoParaPegar[]): Promise<string> {
  const partes = await partesDe(entradasDeHuecos(huecos));
  return textoParaPegar(sesionesDeHuecos(huecos, partes));
}

/** Escribe en el portapapeles un texto que todavía no ha llegado (ver la cabecera). */
async function alPortapapeles(texto: Promise<string>): Promise<void> {
  const conTexto = texto.then((t) => {
    if (!t.trim()) throw new Error("No hay nada que copiar.");
    return t;
  });
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": conTexto.then((t) => new Blob([t], { type: "text/plain" })) }),
      ]);
      return;
    } catch {
      // Sin promesas en `ClipboardItem` (o lo rechazó): se prueba con el texto ya llegado.
    }
  }
  await navigator.clipboard.writeText(await conTexto);
}

interface BotonCopiarProps {
  /** «Copiar», «Copiar día», «Copiar texto» (la semana). */
  etiqueta: string;
  /** Lo que se copia: se pide al tocar. */
  texto: () => Promise<string>;
  /** Solo el icono (el día, que no tiene sitio): la etiqueta va al lector de pantalla. */
  soloIcono?: boolean;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}

/** Un botón que copia y dice «Copiado». En iPad, 44 px de área táctil (`touch-target`). */
export function BotonCopiar({ etiqueta, texto, soloIcono = false, variant = "ghost", size = "sm", className }: BotonCopiarProps) {
  const [fase, setFase] = React.useState<"quieto" | "copiando" | "copiado">("quieto");
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (fase === "copiando") return;
    setFase("copiando");
    // La promesa sale DENTRO del toque (Safari).
    alPortapapeles(texto())
      .then(() => {
        setFase("copiado");
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setFase("quieto"), 1800);
      })
      .catch((err: unknown) => {
        setFase("quieto");
        toast.error(err instanceof Error && err.message ? err.message : "No se pudo copiar.");
      });
  }

  const copiado = fase === "copiado";
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={onClick}
      onKeyDown={(e) => e.stopPropagation()}
      disabled={fase === "copiando"}
      aria-label={soloIcono ? (copiado ? "Copiado" : etiqueta) : undefined}
      className={cn("touch-target", className)}
    >
      {copiado ? <ClipboardCheck aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copiado ? <span aria-live="polite">Copiado</span> : soloIcono ? null : etiqueta}
    </Button>
  );
}
