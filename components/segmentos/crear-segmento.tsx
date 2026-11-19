"use client";

/**
 * CREAR UN SEGMENTO DEL ENTRENADOR (`/athletes/segmentos/nuevo?atleta=…&actividad=…`):
 * marcas el principio y el final sobre el PERFIL de la salida de uno de tus
 * atletas con dos tiradores y le pones nombre. El segmento es TUYO y mide a
 * todos tus atletas.
 *
 * Es el mismo concepto que la pantalla de Nexo
 * (`entrenos-atleta/components/segmentos/crear-segmento.tsx`) con las mismas
 * cuentas (`lib/segmentos/cortar.ts`, `perfil.ts`, `medidas.ts`, ESPEJO), en
 * el sistema visual de esta app y pensada para el iPad (sin hover):
 *   1. el mapa — el recorrido entero, fino y gris; el trozo elegido, grueso;
 *      tocar la línea lleva ahí el extremo más cercano;
 *   2. el perfil, a todo lo ancho, con los dos tiradores (44 px de zona de
 *      toque) y el trozo sombreado; sin altitud, una barra de distancia. Tocar
 *      el perfil lleva ahí el extremo más cercano;
 *   3. el ajuste fino: «Inicio ‹ ›» y «Fin ‹ ›», 10 m por toque (mantener:
 *      100 m), y − + para acercar el perfil. Al soltar un tirador, si el trozo
 *      se ve pequeño, el perfil se acerca solo (`ventanaTrasSoltar`);
 *   4. las SUBIDAS de esa salida (`lib/segmentos/subidas.ts`), como atajos:
 *      tocar una pone los dos tiradores en su pie y su cima;
 *   5. las cifras del trozo con el tiempo de ESE día, el nombre y «Guardar».
 *
 * LO QUE VIAJA AL GUARDAR: el atleta, la actividad y las DOS DISTANCIAS. Las
 * coordenadas no salen de aquí: la forma la corta el servidor.
 *
 * Tras guardar, la búsqueda en las salidas de tus atletas sigue aquí (por
 * tandas) y al acabar abre la ficha. Si te vas antes, la ficha deja seguirla.
 */
import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from "lucide-react";

import { trazaDeLaFila } from "@/lib/actividades/traza-resumida";
import { cajaDe, coleccionDelMapa, lineaDelMapa, puntoDelMapa, type CajaDelMapa, type PuntoDelMapa } from "@/lib/mapa/geometria";
import { cortarLinea, formaDelSegmento, lineaDeLaTraza } from "@/lib/segmentos/cortar";
import type { OrigenParaCrear } from "@/lib/segmentos/del-entrenador-queries";
import { instanteALaDistancia, medidasDelTrozo } from "@/lib/segmentos/medidas";
import { acercar, ajustar, alejar, estaAlMinimo, estaEntero, PASO_LARGO_M, PASO_M, trazoDelPerfil, ventanaTrasSoltar, type Tramo } from "@/lib/segmentos/perfil";
import { kmSolos, largoCorto, medidasDelSegmento, pendienteCorta, reloj } from "@/lib/segmentos/resumen";
import { LIMITES_DE_SEGMENTO, type DeporteDeSegmento } from "@/lib/segmentos/segmento";
import { buscarEnLasSalidas, crearSegmento } from "@/app/(app)/athletes/segmentos/actions";
import { Boton3d } from "@/components/actividades/mapa-del-recorrido";
import { MapaBase, type CapaDelMapa, type ToqueEnElMapa } from "@/components/mapa/mapa-base";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const COLOR_DEL_DEPORTE: Record<DeporteDeSegmento, string> = { bici: "var(--color-discipline-ciclismo)", carrera: "var(--color-discipline-carrera)" };

/** El aire del encuadre: más arriba, para que el principio del trozo no quede debajo del botón «3D». */
const MARGEN_DEL_MAPA = { top: 64, right: 40, bottom: 40, left: 40 };

/** En cuántos trozos tocables se parte el recorrido en el mapa (cada uno sabe a qué distancia está). */
const TROZOS_TOCABLES = 300;
const ANCHO = 1000;
const ALTO = 144;
/** Tandas seguidas de la búsqueda como mucho. */
const TANDAS_MAXIMAS = 100;

type Extremo = "inicio" | "fin";

const kmDe = (m: number) => `${kmSolos(m)} km`;
const TARJETA = "rounded-md border border-border bg-card";

export function CrearSegmento({ origen, subidaInicial }: { origen: OrigenParaCrear; /** El n.º (desde 1) de la subida con la que se abre marcada. */ subidaInicial?: number }) {
  const router = useRouter();
  const traza = useMemo(() => trazaDeLaFila(origen.traza), [origen]);
  const linea = useMemo(() => (traza ? lineaDeLaTraza(traza) : null), [traza]);
  const vertices = useMemo<PuntoDelMapa[]>(() => (linea ? linea.lat.map((lat, i) => [lat, linea.lon[i]]) : []), [linea]);
  const total = linea && linea.d_m.length > 0 ? linea.d_m[linea.d_m.length - 1] : 0;
  // La altitud de cada punto, si la tiene entera.
  const alturas = useMemo(() => (linea?.ele && linea.ele.every((e) => e != null) ? (linea.ele as number[]) : null), [linea]);
  const deSubida = subidaInicial ? (origen.subidas[subidaInicial - 1] ?? null) : null;

  const [trozo, setTrozo] = useState<Tramo>(() => (deSubida ? [deSubida.desdeM, deSubida.hastaM] : [ajustar(total / 3, total), ajustar((2 * total) / 3, total)]));
  const [ventana, setVentana] = useState<Tramo>(() => (deSubida ? ventanaTrasSoltar([0, total], [deSubida.desdeM, deSubida.hastaM], total) : [0, total]));
  // El mapa encuadra el recorrido entero hasta que se mueve un extremo; luego, el trozo (al soltar).
  const [encuadreDelTrozo, setEncuadreDelTrozo] = useState<CajaDelMapa | null>(null);
  const [nombre, setNombre] = useState("");
  const [fase, setFase] = useState<"quieto" | "guardando" | "buscando">("quieto");
  const [error, setError] = useState<string | null>(null);
  const pista = useRef<HTMLDivElement>(null);
  // El trozo, también a mano para los gestos (un arrastre y un «mantener» lo leen entre dos pintados).
  const ahora = useRef<Tramo>(trozo);
  const cogido = useRef<Extremo | null>(null);
  const repeticion = useRef<{ espera?: ReturnType<typeof setTimeout>; cada?: ReturnType<typeof setInterval>; salto: boolean }>({ salto: false });

  const [desde, hasta] = trozo;
  // Lo caro (cortar, medir, repintar el mapa) va un paso por detrás del dedo.
  const lento = useDeferredValue(trozo);
  const puntosDelTrozo = useMemo(() => (linea ? cortarLinea(linea, lento[0], lento[1]) : []), [linea, lento]);
  // La subida cuyo pie y cima son EXACTAMENTE el trozo: nace como subida.
  const subidaElegida = origen.subidas.find((s) => s.desdeM === lento[0] && s.hastaM === lento[1]) ?? null;
  const forma = useMemo(() => formaDelSegmento(puntosDelTrozo, subidaElegida ? "subida" : undefined), [puntosDelTrozo, subidaElegida]);
  const tiempo = useMemo(() => {
    if (!traza) return null;
    return medidasDelTrozo(instanteALaDistancia(traza, lento[0], "sale"), instanteALaDistancia(traza, lento[1], "llega"))?.duracion_s ?? null;
  }, [traza, lento]);

  const todo = useMemo(() => cajaDe(vertices), [vertices]);
  const recorrido = useMemo(() => {
    if (!linea || vertices.length < 2) return null;
    // Trozos seguidos (comparten su vértice de unión); cada uno lleva la distancia de su mitad.
    const cada = Math.max(1, Math.ceil((vertices.length - 1) / TROZOS_TOCABLES));
    const trozos = [];
    for (let i = 0; i < vertices.length - 1; i += cada) {
      const j = Math.min(vertices.length - 1, i + cada);
      trozos.push(lineaDelMapa(vertices.slice(i, j + 1), { d: Math.round((linea.d_m[i] + linea.d_m[j]) / 2) }));
    }
    return coleccionDelMapa(trozos);
  }, [linea, vertices]);

  const capas = useMemo<CapaDelMapa[]>(() => {
    if (!recorrido) return [];
    const color = COLOR_DEL_DEPORTE[origen.deporte];
    const elegido: PuntoDelMapa[] = puntosDelTrozo.map((p) => [p.lat, p.lon]);
    const capas: CapaDelMapa[] = [{ tipo: "linea", id: "recorrido", datos: recorrido, color: "var(--color-muted-foreground)", ancho: 2.5, opacidad: 0.7, tocable: true }];
    if (elegido.length >= 2) {
      capas.push(
        { tipo: "linea", id: "elegido", datos: lineaDelMapa(elegido), color, ancho: 5, funda: "var(--color-background)" },
        { tipo: "puntos", id: "fin", datos: coleccionDelMapa([puntoDelMapa(elegido[elegido.length - 1])]), color: "var(--color-foreground)", borde: "var(--color-background)", radio: 6 },
        { tipo: "puntos", id: "inicio", datos: coleccionDelMapa([puntoDelMapa(elegido[0])]), color: "var(--color-background)", borde: color, radio: 7 },
      );
    }
    return capas;
  }, [recorrido, puntosDelTrozo, origen.deporte]);

  const perfil = useMemo(() => (linea && alturas ? trazoDelPerfil(linea.d_m, alturas, ventana, ANCHO, ALTO) : null), [linea, alturas, ventana]);

  if (!linea || !todo || total < LIMITES_DE_SEGMENTO.largoMinM) {
    return <p className={cn(TARJETA, "px-4 py-3 text-sm text-muted-foreground")}>Esta actividad no tiene un recorrido del que sacar un segmento.</p>;
  }

  /** Al soltar: el perfil se acerca si hace falta y el mapa encuadra el trozo. */
  function soltar(t: Tramo) {
    setVentana((v) => ventanaTrasSoltar(v, t, total));
    const puntos = cortarLinea(linea!, t[0], t[1]).map((p): PuntoDelMapa => [p.lat, p.lon]);
    setEncuadreDelTrozo(cajaDe(puntos));
  }

  /** Lleva un extremo a `d` (ajustado a 10 m), sin cruzarse con el otro. */
  function mover(extremo: Extremo, d: number, alSoltar: boolean) {
    const x = ajustar(d, total);
    const [a, b] = ahora.current;
    const nuevo: Tramo = extremo === "inicio" ? [Math.max(0, Math.min(x, b - PASO_M)), b] : [a, Math.min(total, Math.max(x, a + PASO_M))];
    ahora.current = nuevo;
    setTrozo(nuevo);
    setError(null);
    if (alSoltar) soltar(nuevo);
  }

  /** Un atajo: los dos tiradores, al pie y a la cima de una subida de la salida (tal cual, sin ajustar a 10 m). */
  function elegirSubida(s: { desdeM: number; hastaM: number }) {
    const t: Tramo = [s.desdeM, s.hastaM];
    ahora.current = t;
    setTrozo(t);
    setError(null);
    soltar(t);
  }

  const masCercano = (d: number): Extremo => (Math.abs(d - ahora.current[0]) <= Math.abs(d - ahora.current[1]) ? "inicio" : "fin");

  /** La distancia bajo el dedo, en la ventana del perfil. */
  function distanciaEn(clientX: number): number {
    const caja = pista.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - caja.left) / Math.max(1, caja.width)));
    return ventana[0] + f * (ventana[1] - ventana[0]);
  }

  function alCogerTirador(e: PointerEvent<HTMLButtonElement>, extremo: Extremo) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    cogido.current = extremo;
  }
  function alArrastrar(e: PointerEvent<HTMLButtonElement>) {
    if (cogido.current) mover(cogido.current, distanciaEn(e.clientX), false);
  }
  function alSoltarTirador(e: PointerEvent<HTMLButtonElement>) {
    if (!cogido.current) return;
    const extremo = cogido.current;
    cogido.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    mover(extremo, distanciaEn(e.clientX), true);
  }
  function alTeclear(e: KeyboardEvent<HTMLButtonElement>, extremo: Extremo) {
    const paso = e.shiftKey ? PASO_LARGO_M : PASO_M;
    const actual = extremo === "inicio" ? desde : hasta;
    const destino = { ArrowLeft: actual - paso, ArrowDown: actual - paso, ArrowRight: actual + paso, ArrowUp: actual + paso, Home: 0, End: total }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    mover(extremo, destino, true);
  }

  function alTocarElMapa(toque: ToqueEnElMapa | null) {
    const d = Number(toque?.propiedades.d);
    if (toque?.capa === "recorrido" && Number.isFinite(d)) mover(masCercano(d), d, true);
  }

  // ‹ ›: un toque, 10 m; mantener, 100 m cada vez.
  function paso(extremo: Extremo, sentido: 1 | -1, largo: boolean, alSoltar: boolean) {
    const actual = extremo === "inicio" ? ahora.current[0] : ahora.current[1];
    mover(extremo, actual + sentido * (largo ? PASO_LARGO_M : PASO_M), alSoltar);
    // Mientras se mantiene, el perfil sigue al trozo; el mapa espera a que se suelte.
    if (!alSoltar) setVentana((v) => ventanaTrasSoltar(v, ahora.current, total));
  }
  function alMantener(extremo: Extremo, sentido: 1 | -1) {
    const r = repeticion.current;
    r.salto = false;
    clearTimeout(r.espera);
    clearInterval(r.cada);
    r.espera = setTimeout(() => {
      r.salto = true;
      r.cada = setInterval(() => paso(extremo, sentido, true, false), 140);
    }, 450);
  }
  function alDejar() {
    const r = repeticion.current;
    clearTimeout(r.espera);
    clearInterval(r.cada);
    if (r.salto) soltar(ahora.current);
  }
  function alPulsar(extremo: Extremo, sentido: 1 | -1) {
    // Si se mantuvo, ya saltó: este toque no cuenta.
    if (repeticion.current.salto) {
      repeticion.current.salto = false;
      return;
    }
    paso(extremo, sentido, false, true);
  }

  async function guardar() {
    if (fase !== "quieto") return;
    setError(null);
    setFase("guardando");
    const esSubida = origen.subidas.some((s) => s.desdeM === desde && s.hastaM === hasta);
    const r = await crearSegmento({ athleteId: origen.athleteId, actividadId: origen.actividadId, desdeM: desde, hastaM: hasta, nombre, ...(esSubida ? { subidaDetectada: true } : {}) });
    if (!r.ok) {
      setError(r.motivo);
      setFase("quieto");
      return;
    }
    // Lo que quede por mirar de las salidas de tus atletas, aquí mismo; si algo falla, la ficha deja seguir.
    let cursor = r.datos.busqueda?.siguiente ?? null;
    if (cursor !== null) setFase("buscando");
    for (let tanda = 0; cursor !== null && tanda < TANDAS_MAXIMAS; tanda++) {
      const b = await buscarEnLasSalidas({ id: r.datos.id, cursor });
      cursor = b.ok ? b.datos.siguiente : null;
    }
    router.push(`/athletes/segmentos/${r.datos.id}`);
  }

  const ancho = ventana[1] - ventana[0];
  const pct = (d: number) => `${Math.max(0, Math.min(100, ((d - ventana[0]) / ancho) * 100))}%`;
  const corto = !forma.ok && forma.motivo === "corto";
  const largo = !forma.ok && forma.motivo === "largo";
  const aviso = error ?? (corto ? `Como poco ${LIMITES_DE_SEGMENTO.largoMinM} m.` : largo ? `Como mucho ${LIMITES_DE_SEGMENTO.largoMaxM / 1000} km.` : null);
  const puedeGuardar = forma.ok && nombre.trim().length > 0 && fase === "quieto";

  const tirador = (extremo: Extremo) => {
    const d = extremo === "inicio" ? desde : hasta;
    return (
      <button
        type="button"
        role="slider"
        // 44 px de zona de toque centrada en la línea; el dedo que lo coge no desplaza la página.
        className="group absolute inset-y-0 -ml-[22px] flex w-11 cursor-ew-resize touch-none items-end justify-center outline-none"
        style={{ left: pct(d) }}
        aria-label={extremo === "inicio" ? "Inicio del segmento" : "Fin del segmento"}
        aria-valuemin={extremo === "inicio" ? 0 : desde + PASO_M}
        aria-valuemax={extremo === "inicio" ? hasta - PASO_M : Math.round(total)}
        aria-valuenow={d}
        aria-valuetext={kmDe(d)}
        onPointerDown={(e) => alCogerTirador(e, extremo)}
        onPointerMove={alArrastrar}
        onPointerUp={alSoltarTirador}
        onPointerCancel={alSoltarTirador}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => alTeclear(e, extremo)}
      >
        <span
          aria-hidden
          className="-mb-3 flex size-7 items-center justify-center rounded-full border-2 border-background bg-foreground text-[11px] font-bold text-background shadow-sm group-focus-visible:ring-2 group-focus-visible:ring-ring"
        >
          {extremo === "inicio" ? "I" : "F"}
        </span>
      </button>
    );
  };

  const ajuste = (extremo: Extremo) => {
    const d = extremo === "inicio" ? desde : hasta;
    const rotulo = extremo === "inicio" ? "Inicio" : "Fin";
    const flecha = (sentido: 1 | -1) => (
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="size-11"
        aria-label={`${rotulo}: ${sentido < 0 ? "antes" : "después"}`}
        onClick={() => alPulsar(extremo, sentido)}
        onPointerDown={() => alMantener(extremo, sentido)}
        onPointerUp={alDejar}
        onPointerLeave={alDejar}
        onPointerCancel={alDejar}
      >
        {sentido < 0 ? <ChevronLeft className="size-5" aria-hidden /> : <ChevronRight className="size-5" aria-hidden />}
      </Button>
    );
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span className="w-10 shrink-0 text-xs font-medium text-muted-foreground">{rotulo}</span>
        {flecha(-1)}
        <span className="min-w-[5.5rem] text-center font-mono text-sm tabular-nums">{kmDe(d)}</span>
        {flecha(1)}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3" data-testid="crear-segmento">
      <section className={cn(TARJETA, "relative isolate h-72 overflow-hidden bg-muted lg:h-[24rem]")} aria-label="Mapa">
        <MapaBase
          encuadre={encuadreDelTrozo ?? todo}
          capas={capas}
          margen={MARGEN_DEL_MAPA}
          con3d
          alTocar={alTocarElMapa}
          etiqueta="Mapa de la actividad, con el trozo elegido"
          className="absolute inset-0"
          controles={Boton3d}
        />
      </section>

      <section className={cn(TARJETA, "flex flex-col gap-3 px-4 pt-4 pb-3")} aria-label="Perfil">
        <div
          ref={pista}
          className={cn("relative mx-[22px] cursor-pointer touch-pan-y select-none", perfil ? "h-36" : "h-14")}
          // Con `click` y no al posar el dedo: quien pasa por encima bajando la página no mueve nada.
          onClick={(e) => {
            const d = distanciaEn(e.clientX);
            mover(masCercano(d), d, true);
          }}
        >
          {perfil ? (
            <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full rounded-sm bg-muted">
              <path d={perfil.area} className="fill-foreground/10" />
              <path d={perfil.linea} className="fill-none stroke-foreground/70" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </svg>
          ) : (
            <div className="absolute inset-x-0 inset-y-5 rounded-full bg-muted" aria-hidden />
          )}
          <div
            className="pointer-events-none absolute inset-y-0 border-x-2 border-foreground bg-foreground/10"
            style={{ left: pct(desde), right: `calc(100% - ${pct(hasta)})` }}
            aria-hidden
          />
          {tirador("inicio")}
          {tirador("fin")}
        </div>
        <div className="flex items-center justify-between gap-2 pt-1 font-mono text-xs tabular-nums text-muted-foreground">
          <span>{kmDe(ventana[0])}</span>
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="icon-lg" className="size-11" aria-label="Alejar el perfil" disabled={estaEntero(ventana, total)} onClick={() => setVentana((v) => alejar(v, trozo, total))}>
              <ZoomOut className="size-5" aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon-lg" className="size-11" aria-label="Acercar el perfil" disabled={estaAlMinimo(ventana, total)} onClick={() => setVentana((v) => acercar(v, trozo, total))}>
              <ZoomIn className="size-5" aria-hidden />
            </Button>
          </div>
          <span>{kmDe(ventana[1])}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
          {ajuste("inicio")}
          {ajuste("fin")}
        </div>
        {origen.subidas.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Subidas de esta salida">
            <span className="mr-1 text-xs font-medium text-muted-foreground">Subidas</span>
            {origen.subidas.map((s) => {
              const elegida = s.desdeM === desde && s.hastaM === hasta;
              return (
                <button
                  key={s.desdeM}
                  type="button"
                  aria-pressed={elegida}
                  onClick={() => elegirSubida(s)}
                  className={cn(
                    "foco inline-flex min-h-11 items-center rounded-full border px-3 font-mono text-xs tabular-nums",
                    elegida ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground",
                  )}
                >
                  km {kmSolos(s.desdeM)} · {largoCorto(s.largoM)} · {pendienteCorta(s.pendientePct)}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className={cn(TARJETA, "flex flex-col gap-3 px-4 py-3")}>
        <p className="font-mono text-lg font-semibold tabular-nums text-foreground" aria-live="polite">
          {forma.ok ? medidasDelSegmento(forma.forma) : kmDe(hasta - desde)}
          {tiempo != null && ` · ${reloj(tiempo)}`}
        </p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
        >
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1.5 text-sm font-medium">
            Nombre
            <Input
              value={nombre}
              maxLength={LIMITES_DE_SEGMENTO.nombreMax}
              onChange={(e) => setNombre(e.target.value)}
              autoComplete="off"
              enterKeyHint="done"
              aria-invalid={aviso ? true : undefined}
              className="h-11"
            />
          </label>
          <Button type="submit" className="h-11 px-5" disabled={!puedeGuardar}>
            {fase !== "quieto" && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {fase === "buscando" ? "Buscando en sus salidas" : "Guardar"}
          </Button>
        </form>
        {aviso && (
          <p role="alert" className="text-sm text-destructive">
            {aviso}
          </p>
        )}
      </section>
    </div>
  );
}
