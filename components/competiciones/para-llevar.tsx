"use client";

/**
 * «PARA LLEVAR» de la versión ENTREGADA, en el expediente del entrenador
 * (PROPUESTA-MEJORAS-2026-11-30 A1, A2 y A5): la pulsera en su talla (hoja A4 para
 * imprimir o guardar en PDF), la ficha del día y el fondo de pantalla (PNG de móvil, 4-dic) y el entreno para el
 * reloj (.FIT), lo MISMO que el atleta descarga en Nexo, para pasárselo él (en mano, por
 * el chat o con el PDF). Todo en el navegador: no sube nada ni llama a ninguna API.
 *
 * Recibe el `PlanParaLlevar` hecho en el servidor desde la fila entregada
 * (`exportar-lo-entregado.tsx`). Lo dibuja `lib/preparacion-carrera/exportar/`.
 * Una fila de botones; no se imprime (`no-imprimir`).
 */
import * as React from "react";

import { Button } from "@/components/ui/button";
import { abrirParaImprimir, descargar, svgAPng } from "@/lib/preparacion-carrera/exportar/en-el-navegador";
import { fondoDePantalla, nombreDelFondo, PANTALLAS, type ModoDelFondo } from "@/lib/preparacion-carrera/exportar/fondo";
import { vaAlReloj, type PlanParaLlevar } from "@/lib/preparacion-carrera/exportar/plan-para-llevar";
import { hojaDeLaPulsera, TALLAS, type Talla } from "@/lib/preparacion-carrera/exportar/pulsera";
import { ficheroDelReloj } from "@/lib/preparacion-carrera/exportar/reloj";

export function ParaLlevar({ plan, version }: { plan: PlanParaLlevar; version: number }) {
  const [talla, setTalla] = React.useState<Talla>("M");
  const [pantalla, setPantalla] = React.useState<(typeof PANTALLAS)[number]["clave"]>(PANTALLAS[0].clave);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [haciendo, setHaciendo] = React.useState(false);
  const alReloj = vaAlReloj(plan);

  const pulsera = () => setAviso(abrirParaImprimir(hojaDeLaPulsera(plan, talla, { imprimir: true })) ? null : "El navegador no dejó abrir la hoja (ventanas emergentes).");
  /** La ficha del día o el fondo de pantalla (`fondo.ts`: el mismo contenido que ve el atleta en Nexo). */
  const fondo = async (modo: ModoDelFondo) => {
    setHaciendo(true);
    setAviso(null);
    try {
      const t = PANTALLAS.find((p) => p.clave === pantalla) ?? PANTALLAS[0];
      descargar(await svgAPng(fondoDePantalla(plan, t, modo), t.ancho, t.alto), nombreDelFondo(plan, t, modo));
    } catch {
      setAviso("No se pudo crear la imagen en este navegador.");
    } finally {
      setHaciendo(false);
    }
  };
  const reloj = () => {
    const f = ficheroDelReloj(plan, new Date());
    if (f) descargar(new Blob([f.bytes.slice().buffer], { type: "application/vnd.ant.fit" }), f.nombre);
  };

  const campo = "foco min-h-11 rounded-lg border border-border bg-background px-2 text-sm";
  return (
    <section aria-label={`Para llevar, versión ${version} entregada`} className="no-imprimir mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
      <span className="text-sm font-medium">Para llevar · v{version} entregada</span>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Talla de la pulsera" className={campo} value={talla} onChange={(e) => setTalla(e.target.value as Talla)}>
          {(Object.keys(TALLAS) as Talla[]).map((t) => (
            <option key={t} value={t}>
              {t} · {TALLAS[t].muneca}
            </option>
          ))}
        </select>
        <Button variant="outline" size="lg" className="min-h-11" onClick={pulsera}>
          Pulsera
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Pantalla del móvil" className={campo} value={pantalla} onChange={(e) => setPantalla(e.target.value as typeof pantalla)}>
          {PANTALLAS.map((p) => (
            <option key={p.clave} value={p.clave}>
              {p.nombre}
            </option>
          ))}
        </select>
        <Button variant="outline" size="lg" className="min-h-11" disabled={haciendo} onClick={() => void fondo("ficha")}>
          Ficha del día
        </Button>
        <Button variant="outline" size="lg" className="min-h-11" disabled={haciendo} onClick={() => void fondo("bloqueo")}>
          Fondo de pantalla
        </Button>
      </div>
      <Button variant="outline" size="lg" className="min-h-11" disabled={!alReloj} title={alReloj ? undefined : "Sin ritmo por tramos (triatlón o sin ritmo)"} onClick={reloj}>
        Reloj .FIT
      </Button>
      {aviso ? (
        <p role="alert" className="w-full text-sm text-muted-foreground">
          {aviso}
        </p>
      ) : null}
    </section>
  );
}
