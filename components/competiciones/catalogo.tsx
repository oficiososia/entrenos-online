"use client";

/**
 * EL CATÁLOGO COMÚN de carreras (`carreras_catalogo`) en una tabla densa con
 * buscador: carrera, edición, fecha, sede, deporte, distancia y cómo de segura
 * es la fecha (dos ediciones de la misma carrera se ven como dos filas con su
 * año); cada fila abre su ficha. Lo monta `app/(app)/competiciones/catalogo/page.tsx`.
 */

import Link from "next/link";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { nombreDelDeporte } from "@/lib/preparacion-carrera/ficha-del-catalogo";

import { ChipDelDeporte } from "./chip-del-deporte";
import { fmtDiaCorto } from "./etiquetas";

export interface FilaDelCatalogo {
  id: string;
  nombre: string;
  edicion: number;
  fecha: string | null;
  ciudad: string | null;
  deporte: string;
  distancia: string | null;
  confirmada: boolean;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CatalogoTabla({ filas, hoy }: { filas: FilaDelCatalogo[]; hoy: string }) {
  const [busca, setBusca] = React.useState("");
  const q = sinTildes(busca.trim());
  const vistas = q ? filas.filter((f) => sinTildes(`${f.nombre} ${f.edicion} ${f.ciudad ?? ""} ${f.distancia ?? ""} ${nombreDelDeporte(f.deporte)}`).includes(q)) : filas;
  return (
    <div className="flex flex-col gap-3">
      <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label="Buscar" className="h-11 max-w-xs" />
      <div className="overflow-x-auto rounded-xl bg-card shadow-tarjeta">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Carrera</th>
              <th scope="col" className="px-3 py-2 font-medium">Edición</th>
              <th scope="col" className="px-3 py-2 font-medium">Fecha</th>
              <th scope="col" className="px-3 py-2 font-medium">Sede</th>
              <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Deporte</th>
              <th scope="col" className="px-3 py-2 font-medium">Distancia</th>
            </tr>
          </thead>
          <tbody>
            {vistas.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                  Nada.
                </td>
              </tr>
            ) : (
              vistas.map((f) => (
                <tr key={f.id} className="border-t border-border/70">
                  <td className="px-3 py-1">
                    <Link href={`/competiciones/catalogo/${f.id}`} className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-4 hover:underline foco">
                      {f.nombre}
                    </Link>
                  </td>
                  <td className="px-3 py-1 tabular-nums">{f.edicion}</td>
                  <td className="whitespace-nowrap px-3 py-1 tabular-nums">
                    {f.fecha ? fmtDiaCorto(f.fecha, hoy) : "por anunciar"}
                    {f.fecha && !f.confirmada ? <span className="text-muted-foreground"> ?</span> : null}
                  </td>
                  <td className="px-3 py-1">{f.ciudad ?? "—"}</td>
                  <td className="hidden px-3 py-1 md:table-cell"><ChipDelDeporte deporte={f.deporte} /></td>
                  <td className="px-3 py-1 text-xs">{f.distancia ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
