import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { Bandeja } from "@/components/competiciones/bandeja";
import { EntregaAlRecibirDelEntrenador } from "@/components/competiciones/entrega-al-recibir";
import type { FilaDeLaBandeja } from "@/lib/preparacion-carrera/motor/queries";

/**
 * `/competiciones-de-muestra` — LA CABECERA DE COMPETICIONES DE MUESTRA (migración
 * 52), para MIRARLA en local sin sesión ni base: «Tu enlace público» con su
 * interruptor «Generar y entregar al recibir» (`EntregaAlRecibirDelEntrenador`,
 * el de verdad) y la bandeja con una fila «Entregado automáticamente · sin
 * revisar» (`Bandeja`, la de verdad) y (55) otra «Se entrega a las HH:MM» (la
 * programada, dentro de 2 h), con el interruptor encendido por el GENERAL y su
 * retraso («general · +2 h»). Cambiar el interruptor aquí no guarda
 * nada (la acción pide sesión). Solo con `PREPARAR_DE_MUESTRA=1` y nunca en la
 * producción de Vercel (el criterio de las muestras de Nexo); si no, 404.
 */
/** Bloquea a propósito, como las de verdad (`connection()` fuera de un `<Suspense>`). */
export const instant = false;

export const metadata: Metadata = { title: "Competiciones (muestra)", robots: { index: false, follow: false } };

const HOY = "2026-12-02";
const fila = (o: Partial<FilaDeLaBandeja>): FilaDeLaBandeja => ({
  id: "00000000-0000-4000-8000-000000000001",
  tipo: "personal",
  destinatario: { tipo: "peticion", nombre: "Petición pública" },
  origen: "publica",
  carrera: { id: null, nombre: "Zurich Maratón de Sevilla", fecha: "2027-02-21", ciudad: "Sevilla" },
  dias: 81,
  fase: "sin_revisar",
  abierta: null,
  vigente: 1,
  enmiendas: 0,
  conflictos: 0,
  d7_modo: "revisar",
  entregado_at: "2026-12-02T10:02:00Z",
  aprobacion: "previa",
  canales: ["nexo"],
  ...o,
});

/** (55) Dentro de 2 h, en punto de 5 minutos (la petición + el retraso). */
const dentroDeDosHoras = () => new Date(Math.ceil((Date.now() + 120 * 60_000) / 300_000) * 300_000).toISOString();

const FILAS = (): FilaDeLaBandeja[] => [
  fila({ id: "00000000-0000-4000-8000-000000000003", carrera: { id: null, nombre: "Behobia-San Sebastián", fecha: "2027-11-14", ciudad: "San Sebastián" }, dias: 346, fase: "programada", abierta: 1, vigente: null, entregado_at: null, aprobacion: null, canales: [], entregar_a: dentroDeDosHoras() }),
  fila({}),
  fila({ id: "00000000-0000-4000-8000-000000000002", carrera: { id: null, nombre: "Maratón Valencia", fecha: "2026-12-06", ciudad: "Valencia" }, dias: 4, fase: "solicitado", vigente: null, entregado_at: null, aprobacion: null, canales: [] }),
];

export default async function CompeticionesDeMuestraPage() {
  await connection();
  if (process.env.PREPARAR_DE_MUESTRA !== "1" || process.env.VERCEL_ENV === "production") notFound();
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-6 sm:px-6">
      <h1 className="text-xl font-semibold">Competiciones</h1>
      <EntregaAlRecibirDelEntrenador enlace="entrenos-atleta.vercel.app/preparar/borja/…" encendido inicial={{ activo: true, hoy: 3, tope: 10, general: true, retrasoMin: 120 }} />
      <Bandeja filas={FILAS()} grupo="por_revisar" hoy={HOY} />
    </div>
  );
}
