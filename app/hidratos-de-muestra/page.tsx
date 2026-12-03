import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { CabeceraDeCompeticiones } from "@/components/competiciones/cabecera";
import { EditorDeBiblioteca } from "@/components/competiciones/bibliotecas/editor-de-biblioteca";
import { ListaDeBibliotecas, NuevaBiblioteca } from "@/components/competiciones/bibliotecas/lista-de-bibliotecas";
import { racionSegunEtiqueta } from "@/components/competiciones/bibliotecas/modelo-del-editor";
import { BIBLIOTECA_DEL_SISTEMA, type Biblioteca } from "@/lib/preparacion-carrera/bibliotecas/biblioteca";
import type { BibliotecaGuardada } from "@/lib/preparacion-carrera/bibliotecas/queries";

/**
 * `/hidratos-de-muestra` — LAS BIBLIOTECAS DE IDEAS DE HIDRATOS DE MUESTRA (PLAN-INTEGRACION-PABLO
 * A5), para MIRARLAS en local sin sesión ni base (las migraciones 53 y 54 aún no están en
 * producción): la lista (`ListaDeBibliotecas`) y, con `?ver=editor`, el editor
 * (`EditorDeBiblioteca`), los de verdad, con la cabecera de Competiciones. Guardar o buscar aquí
 * no hace nada (las actions piden sesión). Solo con `PREPARAR_DE_MUESTRA=1` y nunca en la
 * producción de Vercel; si no, 404.
 */
export const instant = false;

export const metadata: Metadata = { title: "Hidratos (muestra)", robots: { index: false, follow: false } };

const contenido = (): Biblioteca => {
  const b = structuredClone(BIBLIOTECA_DEL_SISTEMA);
  const barrita = racionSegunEtiqueta({ nombre: "Barrita de cereales", hidratos_100: 66, unidad: "pieza", g_por_pieza: 25 }, b.alimentos.map((a) => a.clave));
  b.alimentos.push(barrita);
  b.plantillas.media_manana = [...b.plantillas.media_manana, [barrita.clave, "zumo"]];
  return b;
};

const fila = (o: Partial<BibliotecaGuardada>): BibliotecaGuardada => ({
  id: "00000000-0000-4000-8000-0000000000b1",
  coach_id: "00000000-0000-4000-8000-00000000c0ac",
  nombre: "Carga de Borja",
  version: 4,
  estado: "aprobada",
  por_defecto: true,
  firma: null,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-03T08:12:00Z",
  contenido: contenido(),
  ...o,
});

const BIBLIOTECAS: BibliotecaGuardada[] = [
  fila({}),
  fila({ id: "00000000-0000-4000-8000-0000000000b2", nombre: "Triatlón de tarde", version: 2, estado: "borrador", por_defecto: false, updated_at: "2026-12-02T19:40:00Z" }),
  fila({ id: "00000000-0000-4000-8000-0000000000b3", nombre: "Carga 2025", version: 7, estado: "retirada", por_defecto: false, updated_at: "2026-10-11T10:00:00Z" }),
];

export default async function HidratosDeMuestraPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  await connection();
  if (process.env.PREPARAR_DE_MUESTRA !== "1" || process.env.VERCEL_ENV === "production") notFound();
  const { ver } = await searchParams;
  const resumenes = BIBLIOTECAS.map((b) => ({ id: b.id, nombre: b.nombre, version: b.version, estado: b.estado, por_defecto: b.por_defecto, firma: b.firma, created_at: b.created_at, updated_at: b.updated_at }));
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6">
      <CabeceraDeCompeticiones actual="hidratos" acciones={ver === "editor" ? null : <NuevaBiblioteca bibliotecas={resumenes} />} />
      {ver === "editor" ? <EditorDeBiblioteca inicial={BIBLIOTECAS[0]!} firmaActiva={false} /> : <ListaDeBibliotecas bibliotecas={resumenes} firmaActiva={false} />}
    </div>
  );
}
