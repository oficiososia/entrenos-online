"use client";

/**
 * LA GUÍA TAL COMO SALDRÁ, dentro de la app. Pide a `/competiciones/[id]/guia`
 * la guía ya armada de la versión y la pinta AQUÍ, en el navegador, con el
 * pintor de verdad (`lib/preparacion-carrera/guia-html.ts` → `GuiaCarrera`, el
 * mismo HTML que el PDF del script; en el servidor de Next no hay
 * `react-dom/server`). Se enseña en un `<iframe srcDoc>` sin scripts (la app no
 * se deja enmarcar, X-Frame-Options DENY, y `srcDoc` no es una carga),
 * escalado al ancho que haya y sin barra propia: se desplaza la página.
 * «Abrir» y «Guardar en PDF» abren ese mismo documento solo, en otra pestaña
 * (el segundo, con el diálogo de imprimir y su tamaño de página).
 *
 * La montan la revisión de una guía (`revision.tsx`) y su hoja para imprimir
 * (`imprimir-la-guia.tsx`). El marco (`VistaDeDocumento`) es el mismo para el
 * informe personal en papel (`informe-a4.tsx`). `sello` cambia cuando cambia lo que se ve (una
 * enmienda, una sección oculta): entonces se vuelve a pedir.
 */
import * as React from "react";

import { OptionButton } from "@/components/athletes/athlete-fields";
import type { GuiaDeCarrera } from "@/lib/preparacion-carrera/guia-carrera";
import type { RecursosDeLaGuia } from "@/lib/preparacion-carrera/guia-html";
import { cn } from "@/lib/utils";

export type FormatoDeLaVista = "movil" | "a4";

export interface GuiaParaPintar {
  guia: GuiaDeCarrera;
  n: number;
  aprobada: boolean;
  atribucionDelTiempo: string | null;
  recursos: RecursosDeLaGuia;
}

/** El ancho de una hoja en px CSS (`PAGINA_DE_LA_GUIA`) más el margen del gris. */
const ANCHO_DEL_DOCUMENTO: Record<FormatoDeLaVista, number> = { movil: 454 + 32, a4: 794 + 32 };

/** El documento entero de la guía (el pintor va en su propio trozo: solo se baja donde se ve una guía). */
async function htmlDe(d: GuiaParaPintar, formato: FormatoDeLaVista, imprimirAlAbrir = false): Promise<string> {
  const { htmlDeLaGuiaEnLaApp } = await import("@/lib/preparacion-carrera/guia-html");
  return htmlDeLaGuiaEnLaApp({ guia: d.guia, aprobada: d.aprobada, atribucionDelTiempo: d.atribucionDelTiempo, formato, imprimirAlAbrir }, d.recursos);
}

/** La guía de una versión, pedida a la ruta; se vuelve a pedir si cambia el `sello`. Con `n = 0`, nada. */
export function useGuiaDeLaVersion(informeId: string, n: number, sello: string): { datos: GuiaParaPintar | null; error: string | null } {
  const clave = `${informeId}/${n}#${sello}`;
  const [estado, setEstado] = React.useState<{ clave: string; datos: GuiaParaPintar | null; error: string | null } | null>(null);
  React.useEffect(() => {
    if (n <= 0) return; // n = 0: no es una guía (la revisión de un personal no la pide).
    const corte = new AbortController();
    fetch(`/competiciones/${informeId}/guia?v=${n}`, { cache: "no-store", signal: corte.signal })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (GuiaParaPintar & { error?: string }) | null;
        setEstado(r.ok && j ? { clave, datos: j, error: null } : { clave, datos: null, error: j?.error ?? `Error ${r.status}` });
      })
      .catch((e: unknown) => {
        if (!corte.signal.aborted) setEstado({ clave, datos: null, error: e instanceof Error ? e.message : "No se pudo cargar." });
      });
    return () => corte.abort();
  }, [informeId, n, clave]);
  return estado && estado.clave === clave ? { datos: estado.datos, error: estado.error } : { datos: null, error: null };
}

/** Abre la guía sola en otra pestaña (la ventana se abre en el mismo toque: si no, Safari la bloquea). */
export function abrirLaGuia(d: GuiaParaPintar, formato: FormatoDeLaVista, imprimir: boolean, w: Window | null = window.open("", "_blank")): void {
  if (w) escribirEnLaVentana(w, htmlDe(d, formato, imprimir));
}

/**
 * Una pestaña en blanco abierta YA, en el toque (Safari y Chrome bloquean la
 * que se abre después de esperar a la base), con «Preparando…»; luego se
 * llena con `escribirEnLaVentana`. La usa «Aprobar y entregar» con PDF.
 */
export function abrirVentanaEnBlanco(): Window | null {
  const w = window.open("", "_blank");
  if (w) w.document.write('<!doctype html><meta charset="utf-8"><title>PDF</title><p style="font:16px system-ui;padding:24px">Preparando el PDF…</p>');
  return w;
}

/** Escribe un documento en una pestaña ya abierta; si no se pudo armar, la cierra. */
export function escribirEnLaVentana(w: Window, html: Promise<string>): void {
  void html.then(
    (h) => {
      w.document.open();
      w.document.write(h);
      w.document.close();
    },
    () => w.close(),
  );
}

/** La guía de una versión, pedida ahora (tras aprobar, ya sin la marca de vista previa). */
export async function pedirLaGuia(informeId: string, n: number): Promise<GuiaParaPintar> {
  const r = await fetch(`/competiciones/${informeId}/guia?v=${n}`, { cache: "no-store" });
  const j = (await r.json().catch(() => null)) as (GuiaParaPintar & { error?: string }) | null;
  if (!r.ok || !j) throw new Error(j?.error ?? `Error ${r.status}`);
  return j;
}

/** La guía de una versión en una pestaña ya abierta, con el diálogo de imprimir. */
export function guardarLaGuiaEn(w: Window, informeId: string, n: number, formato: FormatoDeLaVista): void {
  escribirEnLaVentana(w, pedirLaGuia(informeId, n).then((d) => htmlDe(d, formato, true)));
}

export function SelectorDeFormato({ formato, onCambio, children }: { formato: string; onCambio: (f: FormatoDeLaVista) => void; children?: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label="Formato" className="flex flex-wrap gap-1.5">
      <OptionButton selected={formato === "movil"} onClick={() => onCambio("movil")} className="min-h-11 px-4 text-sm">
        Móvil
      </OptionButton>
      <OptionButton selected={formato === "a4"} onClick={() => onCambio("a4")} className="min-h-11 px-4 text-sm">
        A4
      </OptionButton>
      {children}
    </div>
  );
}

export function VistaDeLaGuia({ datos, error, formato, className }: { datos: GuiaParaPintar | null; error: string | null; formato: FormatoDeLaVista; className?: string }) {
  const [doc, setDoc] = React.useState<{ de: GuiaParaPintar; formato: FormatoDeLaVista; html: string } | null>(null);

  React.useEffect(() => {
    if (!datos) return;
    let vivo = true;
    void htmlDe(datos, formato).then((h) => {
      if (vivo) setDoc({ de: datos, formato, html: h });
    });
    return () => {
      vivo = false;
    };
  }, [datos, formato]);

  const actual = doc && doc.de === datos && doc.formato === formato ? doc : null;
  return <VistaDeDocumento html={actual?.html ?? null} error={error} ancho={ANCHO_DEL_DOCUMENTO[formato]} titulo="Guía de carrera" className={className} />;
}

/**
 * UN DOCUMENTO DE PAPEL (la guía, el informe personal: `informe-a4.tsx`) tal
 * como saldrá, en un `<iframe srcDoc>` sin scripts, escalado al ancho que haya
 * y sin barra propia (se desplaza la página). `ancho`: el de la hoja en px CSS
 * más el margen del gris. `estrecho`: por debajo de ese ancho de caja, el
 * documento no se escala, se recoloca a lo ancho (su CSS lo sabe hacer).
 */
export function VistaDeDocumento({ html, error, ancho: natural, titulo, estrecho = 0, className }: { html: string | null; error: string | null; ancho: number; titulo: string; estrecho?: number; className?: string }) {
  const caja = React.useRef<HTMLDivElement>(null);
  const marco = React.useRef<HTMLIFrameElement>(null);
  const [ancho, setAncho] = React.useState(0);
  const [alto, setAlto] = React.useState(0);

  React.useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const recolocar = ancho > 0 && ancho < estrecho;
  const anchoDelMarco = recolocar ? ancho : natural;
  const escala = recolocar ? 1 : ancho > 0 ? Math.min(1, ancho / natural) : 1;
  // Los enlaces del documento (web oficial, normativa, créditos) se abren fuera del marco.
  const doc = html ? html.replace("<head>", '<head><base target="_blank">') : null;
  const medir = () => {
    const d = marco.current?.contentDocument;
    if (d) setAlto(d.documentElement.scrollHeight);
  };
  // Al recolocar cambia el alto: se vuelve a medir.
  React.useEffect(() => {
    if (!doc) return;
    const t = setTimeout(medir, 120);
    return () => clearTimeout(t);
  }, [anchoDelMarco, doc]);

  return (
    <div ref={caja} className={cn("w-full overflow-hidden rounded-lg border border-border bg-[#d9d4cb]", className)} style={{ height: doc && alto ? Math.ceil(alto * escala) : undefined }}>
      {doc ? (
        <iframe
          ref={marco}
          title={titulo}
          srcDoc={doc}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          onLoad={medir}
          className="block border-0"
          style={{ width: anchoDelMarco, height: alto || 1200, transform: `scale(${escala})`, transformOrigin: "top left", marginLeft: escala === 1 && !recolocar ? Math.max(0, (ancho - natural) / 2) : 0 }}
        />
      ) : (
        <p role={error ? "alert" : "status"} className="px-3 py-6 text-center text-sm text-muted-foreground">
          {error ?? "Cargando…"}
        </p>
      )}
    </div>
  );
}
