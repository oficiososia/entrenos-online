"use client";

/**
 * EL INFORME PERSONAL EN A4 TAL COMO SALDRÁ, dentro de la app (MOTOR-UNICO.md
 * §5.4, canal `pdf`; D4: el externo lo recibe así, por WhatsApp). Lo pinta el
 * pintor de verdad (`lib/preparacion-carrera/informe-html.ts` →
 * `components/preparacion-carrera/informe-carrera.tsx`, con el sistema visual
 * de la guía), en el NAVEGADOR (en el servidor de Next no hay
 * `react-dom/server`), con la letra y el CSS de `/competiciones/papel`. Se ve
 * en el mismo marco que la guía (`VistaDeDocumento`): escalado en una
 * columna ancha y, en el móvil, recolocado a lo ancho. «Guardar en PDF» abre
 * ese mismo documento solo, en otra pestaña, con el diálogo de imprimir (y su
 * página A4: portada a sangre, pie con el descargo y el número).
 *
 * Lo montan la revisión de un informe personal (pestaña «A4», `revision.tsx`:
 * el borrador con la marca de vista previa) y la hoja para imprimir
 * (`/competiciones/[id]/imprimir`, la versión aprobada). Lo que se pinta es lo
 * que se le da: la versión con sus enmiendas (lo aprobado = lo que se ve).
 */
import * as React from "react";

import type { DatosDelInformePersonal } from "@/components/preparacion-carrera/informe-carrera";
import type { RecursosDeLaGuia } from "@/lib/preparacion-carrera/guia-html";

import { AccionesDelPdf } from "./acciones-del-pdf";
import { VistaDeDocumento } from "./vista-de-la-guia";

export type { DatosDelInformePersonal };

/** La hoja A4 (794 px CSS) más el margen del gris; en una caja de teléfono (menos de 480 px), el documento se recoloca. */
const ANCHO_DE_LA_HOJA = 794 + 32;
const ESTRECHO = 480;

let papelPedido: Promise<RecursosDeLaGuia> | null = null;

/** La letra y el CSS del papel, una vez por carga de la app. */
function pedirElPapel(): Promise<RecursosDeLaGuia> {
  papelPedido ??= fetch("/competiciones/papel").then(async (r) => {
    if (!r.ok) {
      papelPedido = null;
      throw new Error(`No se pudo cargar el papel (error ${r.status}).`);
    }
    return (await r.json()) as RecursosDeLaGuia;
  });
  return papelPedido;
}

async function htmlDe(datos: DatosDelInformePersonal, aprobada: boolean, imprimirAlAbrir = false): Promise<string> {
  const [papel, { htmlDelInforme }] = await Promise.all([pedirElPapel(), import("@/lib/preparacion-carrera/informe-html")]);
  return htmlDelInforme({ datos, aprobada, imprimirAlAbrir }, papel);
}

/** Abre el informe solo en otra pestaña (la ventana se abre en el mismo toque: si no, Safari la bloquea). */
export function abrirElInforme(datos: DatosDelInformePersonal, aprobada: boolean, imprimir: boolean): void {
  const w = window.open("", "_blank");
  if (!w) return;
  void htmlDe(datos, aprobada, imprimir).then(
    (html) => {
      w.document.open();
      w.document.write(html);
      w.document.close();
    },
    () => w.close(),
  );
}

export function InformeA4({ datos, aprobada, className }: { datos: DatosDelInformePersonal; aprobada: boolean; className?: string }) {
  const [doc, setDoc] = React.useState<{ de: DatosDelInformePersonal; html: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let vivo = true;
    htmlDe(datos, aprobada).then(
      (html) => vivo && setDoc({ de: datos, html }),
      (e: unknown) => vivo && setError(e instanceof Error ? e.message : "No se pudo pintar el informe."),
    );
    return () => {
      vivo = false;
    };
  }, [datos, aprobada]);
  const html = doc && doc.de === datos ? doc.html : null;
  return <VistaDeDocumento html={html} error={error} ancho={ANCHO_DE_LA_HOJA} estrecho={ESTRECHO} titulo="Informe en A4" className={className} />;
}

/** La hoja para imprimir de un informe personal: las acciones del PDF y el informe aprobado. */
export function ImprimirElInforme({ informeId, n, entregado, datos }: { informeId: string; n: number; entregado: boolean; datos: DatosDelInformePersonal }) {
  return (
    <div className="flex flex-col gap-4">
      <AccionesDelPdf informeId={informeId} n={n} entregado={entregado} alGuardar={() => abrirElInforme(datos, true, true)} />
      <InformeA4 datos={datos} aprobada />
    </div>
  );
}
