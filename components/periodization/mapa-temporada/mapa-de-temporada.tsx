"use client";

/**
 * mapa-de-temporada.tsx — EL MAPA DE TEMPORADA de un plan, del grupo (su
 * ficha, pestaña Temporada: `/athletes/grupos/[id]?tab=temporada`) o de un
 * atleta (`/athletes/[id]/temporada`): una TABLA como la Foto del plan
 * (`tabla-del-mapa.tsx`), la temporada entera por meses — carreras en su
 * semana, el bloque de cada deporte, el bloque, tipo de semana, horas, CTL,
 * TSB y la gráfica de forma «de» un atleta (el grupo no tiene CTL propio; en
 * el plan de un atleta, él solo) —, debajo un MES si el dueño sabe pintar sus
 * semanas (`filasDelMes`: en el grupo, sus huecos; en el atleta, sus entrenos)
 * y los avisos por reglas. Sin IA. Cambios del entrenador del 14-oct-2026 (menos texto, una
 * tabla densa, un pop-up pequeño por celda) y del 15-oct (columnas anchas con
 * scroll propio, límites de bloque que se arrastran, la gráfica de vuelta).
 *
 * Dos modos y una regla: los BLOQUES no se escriben hasta que él lo pide, y
 * siempre con vista previa y deshacer.
 *   · BORRADOR (el dueño no tiene plan, o pide uno nuevo): elige desde y hasta
 *     (fechas: la carrera ya no es el fin de nada), divide/une/mueve bloques y
 *     rellena lo que quiera; «Crear el plan» enseña lo que se va a escribir y
 *     solo entonces escribe. Después, «Deshacer» borra el plan recién creado.
 *   · PLAN (el que ya existe): los mismos gestos sobre sus bloques;
 *     «Guardar cambios» con vista previa; «Deshacer» vuelve a como estaba. Ni
 *     los planes de los atletas (desde el grupo) ni sus entrenos se tocan.
 *
 * LA TEMPORADA CONTINUA (23-oct-2026, docs/specs/temporada-continua/): con el
 * plan guardado no hay tarjeta del plan ni «Empieza / Termina»; el plan es un
 * contenedor invisible. Pasar de mes más allá del fin CREA las semanas que
 * faltan, vacías y sin bloque (`acciones.asegurarSemanas`, la única excepción a
 * la regla: no cambia ningún bloque suyo), y si el mes es de otro contenedor
 * del dueño (la temporada siguiente) el mapa se pasa a él (`irAlMes`).
 *
 * El cálculo (`mapaDelBorrador`, puro, el mismo de la tabla del equipo) corre AQUÍ, en el navegador, a
 * cada gesto. AGNÓSTICO DEL DUEÑO del plan (grupo o atleta): la página le da
 * los datos ya resueltos (`DatosDelMapa`) y las escrituras ya atadas a su
 * dueño (`AccionesDelMapa`), ambos de `lib/periodization/mapa-temporada/fuente.ts`.
 * La propuesta de ENTRENOS por bloque va DESPUÉS: su sitio está al final.
 *
 * EL MES DEBAJO (16-oct, «no solo una semana sino en formato mes, como la
 * interfaz de TP»): las semanas de un mes del calendario apiladas, de lunes a
 * domingo (`lunesDelMes`), con «Octubre 2026 · Hoy · ‹ ›» (`CabeceraDelMes`).
 * Tocar una semana en la tabla la RESALTA y salta a su mes (si no se ve ya:
 * `mesParaLaSemana`). El mapa guarda el mes y la semana resaltada; cada fila
 * la pinta el dueño.
 *
 * LA MINI SEMANA DEL BLOQUE (19-oct-2026): con un plan guardado y si el dueño
 * la da (`datos.miniSemanas` + `acciones.miniSemana`), tocar un bloque abre su
 * mini semana entre la tabla y el mes (`mini-semana-del-bloque.tsx`). Se
 * guarda a cada toque, aparte de «Guardar cambios…» (no cambia bloques ni
 * fechas). El mapa guarda el estado de todas para que «‹anterior› ▸» y el
 * punto de partida vean lo último.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, CloudDownload, Loader2, RotateCcw, Save, Undo2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAvisoSinGuardar } from "@/lib/use-aviso-sin-guardar";
import { formatShortDate, shiftIso } from "@/lib/periodization/utils";
import {
  borradorEnBlanco,
  cambiarFin,
  cambiarInicio,
  erroresDelBorrador,
  finDelBorrador,
  finDeBloque,
  inicioDeBloque,
  nombreDeBloque,
  ponerSubidaPorSemana,
  semanasTotales,
  textoDeTramo,
  type BorradorDelMapa,
  type Resultado,
} from "@/lib/periodization/mapa-temporada/borrador";
import { SubidaPorSemana } from "./subida-por-semana";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { formaDeLasVecinas } from "@/lib/periodization/mapa-temporada/forma-de-las-vecinas";
import { borradorDesdeTrainingPeaks } from "@/lib/periodization/mapa-temporada/desde-trainingpeaks";
import { conSemanasEnBlanco } from "@/lib/periodization/semanas-del-dueno";
import { mapaDelBorrador, type AccionesDelMapa, type DatosDelMapa } from "@/lib/periodization/mapa-temporada/fuente";
import {
  aperturaDelMes,
  finParaVerElMes,
  lunesDe,
  lunesDelMes,
  mesDe,
  mesParaLaSemana,
  sumarMeses,
} from "@/lib/periodization/mapa-temporada/temporada";
import { AvisosDelMapa } from "./avisos-del-mapa";
import { CabeceraDelMes } from "./cabecera-del-mes";
import { GuardarDialogo } from "./guardar-dialogo";
import { TablaDelMapa, type SeleccionDelMapa } from "./tabla-del-mapa";
import { useBorradorSobreGuardado } from "./use-borrador-sobre-guardado";
import { opcionDelGrupo, VerComo } from "./ver-como";
import { PanelDeLaMiniSemana } from "./mini-semana-del-bloque";
import { bloqueAnterior, type MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import type { MiniSemanasDelPlanLeidas } from "@/lib/periodization/mini-semana-queries";
import { formaDeLaSemana, type FormaDeLaSemana } from "@/lib/periodization/resumen-de-la-semana";

export type { DatosDelMapa };

/** Lo que el mapa le da al dueño para pintar las filas del mes abierto. */
export interface MesAbierto {
  /** `YYYY-MM`: sus días van normales; los de los meses de al lado, apagados. */
  mes: string;
  /** Los lunes de sus semanas, en orden (también las partidas con el mes de al lado). */
  lunes: string[];
  /** La semana tocada en la tabla (o «Hoy»), resaltada; `null` = ninguna. */
  resaltada: string | null;
  /**
   * Cuenta los toques que piden ver la resaltada (tabla, «Hoy»): la fila
   * resaltada se trae a la vista cuando cambia. 0 = ninguno (al entrar no se
   * desplaza la página).
   */
  salto: number;
  /** Las horas que el mapa prevé para la semana de ese lunes (con el borrador aplicado), o `null`. */
  horasDe: (lunes: string) => number | null;
  /** El CTL · ATL · TSB del mapa en el domingo de esa semana (real o previsto), o `null`. */
  formaDe?: (lunes: string) => FormaDeLaSemana | null;
}

/** Lo que la página del dueño le da al mapa. */
export interface PropsDelMapa {
  datos: DatosDelMapa;
  acciones: AccionesDelMapa;
  /** `true` = borrador de un plan nuevo aunque ya haya plan. */
  nuevo: boolean;
  /**
   * La ruta de esta pantalla, con los parámetros que deba conservar (p. ej.
   * `?tab=temporada`): `plan=<id>` y `nuevo=1` se añaden aquí.
   */
  ruta: string;
  /** Clave del borrador sin crear guardado en este dispositivo (una por dueño). */
  claveBorradorLocal: string;
  /** La línea de la vista previa sobre a quién llega lo guardado (o null). */
  notaDeVistaPrevia: string | null;
  /**
   * LAS FILAS DEL MES abierto debajo de la tabla (con el plan guardado): una
   * por semana, con sus 7 días y lo que tenga el dueño (en el grupo, sus
   * huecos; en el atleta, sus entrenos). Sin él, no hay mes debajo y las
   * semanas de la tabla no se tocan. La cabecera del mes la pone el mapa.
   */
  filasDelMes?: (mes: MesAbierto) => React.ReactNode;
  /**
   * Con qué semana resaltada y en qué mes se abre (la página del atleta: el
   * mes que ya leyó). Sin ella, `aperturaDelMes` con el plan y hoy.
   */
  apertura?: { semana: string | null; mes: string } | null;
}

/** `ruta` con un parámetro más (respeta los que ya lleva, como `?tab=`). */
function enlace(ruta: string, clave: string, valor: string): string {
  const [camino, query = ""] = ruta.split("?");
  const p = new URLSearchParams(query);
  p.delete("plan");
  p.delete("nuevo");
  p.set(clave, valor);
  return `${camino}?${p.toString()}`;
}

/** Las horas que el mapa prevé para la semana de ese lunes; `null` si no prevé ninguna. */
function horasPrevistasDe(semanas: ReadonlyArray<{ inicio: string; horas_total: number }>, lunes: string): number | null {
  const horas = semanas.find((s) => s.inicio === lunes)?.horas_total ?? 0;
  return horas > 0 ? horas : null;
}

function leerCrudo(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function suscribirAlAlmacen(avisar: () => void): () => void {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

function parsearBorradorLocal(crudo: string): { borrador: BorradorDelMapa; nombre: string } | null {
  try {
    const v = JSON.parse(crudo) as { borrador?: BorradorDelMapa; nombre?: string };
    if (!v.borrador || erroresDelBorrador(v.borrador).length > 0) return null;
    return { borrador: v.borrador, nombre: v.nombre ?? "" };
  } catch {
    return null;
  }
}

function guardarBorradorLocal(clave: string, v: { borrador: BorradorDelMapa; nombre: string } | null): void {
  try {
    if (v) window.localStorage.setItem(clave, JSON.stringify(v));
    else window.localStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento: el borrador vive mientras la página esté abierta */
  }
}

/**
 * El borrador con el que se abre el primer plan: 16 semanas desde el próximo
 * lunes. La carrera ya no es el fin de nada (23-oct-2026, «no hay fin»): es un
 * evento en el calendario, y después las semanas siguen (se crean solas).
 */
function borradorInicial(d: DatosDelMapa): BorradorDelMapa {
  const lunesHoy = lunesDe(d.hoy);
  const inicio = lunesHoy === d.hoy ? d.hoy : shiftIso(lunesHoy, 7);
  return (borradorEnBlanco(inicio, shiftIso(inicio, 16 * 7 - 1)) as { ok: true; borrador: BorradorDelMapa }).borrador;
}

type UltimoGuardado = { tipo: "creado"; planId: string; nombre: string } | { tipo: "editado"; antes: BorradorDelMapa } | null;

export function MapaDeTemporada({
  datos,
  acciones,
  nuevo,
  ruta,
  claveBorradorLocal,
  notaDeVistaPrevia,
  filasDelMes,
  apertura = null,
}: PropsDelMapa) {
  const router = useRouter();
  const plan = nuevo ? null : datos.plan;
  const modo: "borrador" | "plan" = plan ? "plan" : "borrador";
  const guardado = React.useMemo(() => (plan ? borradorDesdeGuardado(plan.guardado, datos.dueno.ciclo) : null), [plan, datos.dueno.ciclo]);

  // El borrador sobre el guardado, comparado por CONTENIDO: un router.refresh()
  // (p. ej. tras poner un entreno en la semana abierta) no borra los cambios
  // de bloques sin guardar.
  const { borrador, setBorrador, historial, setHistorial, sucio } = useBorradorSobreGuardado(guardado, () =>
    borradorInicial(datos),
  );
  // Cerrar, recargar o salir con el mapa cambiado y sin guardar: se avisa.
  useAvisoSinGuardar(sucio || (modo === "borrador" && historial.length > 0));
  const [nombre, setNombre] = React.useState("");
  const [seleccion, setSeleccion] = React.useState<SeleccionDelMapa | null>(null);
  // El mes abierto debajo y su semana resaltada: los que la página ya leyó; si
  // no, el mes de la semana de hoy (si el plan la cubre) o de la primera del plan.
  const [abierto, setAbierto] = React.useState<{ semana: string | null; mes: string; salto: number }>(() => {
    const a = plan && filasDelMes ? (apertura ?? aperturaDelMes({ plan, hoy: datos.hoy })) : { semana: null, mes: mesDe(datos.hoy) };
    return { ...a, salto: 0 };
  });
  const semanaAbierta = abierto.semana;
  // Tocar una semana en la tabla: se resalta y el mes salta al suyo (si no se ve ya).
  const tocarSemana = React.useCallback(
    (lunes: string) => setAbierto((a) => ({ semana: lunes, mes: mesParaLaSemana(lunes, a.mes), salto: a.salto + 1 })),
    [],
  );
  const [dialogo, setDialogo] = React.useState<"crear" | "guardar" | null>(null);
  const [ultimo, setUltimo] = React.useState<UltimoGuardado>(null);
  const [deshaciendo, startDeshacer] = React.useTransition();
  const [leyendoTp, startLeerTp] = React.useTransition();
  const [asegurando, startAsegurar] = React.useTransition();
  const [borrarCreado, setBorrarCreado] = React.useState<{ planId: string; nombre: string; huecos: number } | null>(null);

  // Borrador de un plan nuevo guardado en ESTE dispositivo: se ofrece
  // recuperarlo mientras no se haya hecho ningún gesto; tras el primero, el
  // borrador de la pantalla es el que se guarda.
  const [tocado, setTocado] = React.useState(false);
  const crudoLocal = React.useSyncExternalStore(
    suscribirAlAlmacen,
    () => (modo === "borrador" ? leerCrudo(claveBorradorLocal) : null),
    () => null,
  );
  const local = React.useMemo(() => (crudoLocal ? parsearBorradorLocal(crudoLocal) : null), [crudoLocal]);

  // SIN NINGÚN PLAN (la temporada continua, 23-oct-2026: «podemos usarlo sin
  // crear un plan como tal»): al entrar, el calendario nace solo con las
  // semanas del mes de hoy, vacías y sin bloque, y la página se vuelve a leer.
  // Si hay un borrador sin crear en este dispositivo, se ofrece antes (no se
  // pisa). `contenedores` vacío = la página dice que no hay ninguno.
  // Si falla, se queda el borrador de siempre (y el error dicho).
  const [falloAlEntrar, setFalloAlEntrar] = React.useState(false);
  const asegurarAlEntrar =
    !falloAlEntrar && datos.plan == null && datos.contenedores?.length === 0 && acciones.asegurarSemanas != null && local == null;
  const pedidoAlEntrar = React.useRef(false);
  React.useEffect(() => {
    const asegurar = acciones.asegurarSemanas;
    if (!asegurarAlEntrar || !asegurar || pedidoAlEntrar.current) return;
    pedidoAlEntrar.current = true;
    void (async () => {
      try {
        const r = await asegurar(lunesDelMes(mesDe(datos.hoy)));
        if (r.ok) {
          router.refresh();
          return;
        }
        toast.error(r.error);
      } catch {
        toast.error("Sin conexión con el servidor.");
      }
      setFalloAlEntrar(true);
    })();
  }, [asegurarAlEntrar, acciones.asegurarSemanas, datos.hoy, router]);
  React.useEffect(() => {
    if (modo === "borrador" && tocado) guardarBorradorLocal(claveBorradorLocal, { borrador, nombre });
  }, [claveBorradorLocal, modo, tocado, borrador, nombre]);

  const porDefecto = React.useMemo(() => {
    const conCtl = datos.atletas.find((a) => a.ctl != null);
    return (conCtl ?? datos.atletas[0])?.id ?? null;
  }, [datos.atletas]);
  const [verComo, setVerComo] = React.useState<string | null>(porDefecto);
  const atleta = datos.atletas.find((a) => a.id === verComo) ?? null;

  const errores = erroresDelBorrador(borrador);

  // La mini semana: el estado de todos los bloques (lo leído, y lo que el panel va guardando).
  const leidas = modo === "plan" && acciones.miniSemana ? (datos.miniSemanas ?? null) : null;
  const [miniSemanas, setMiniSemanas] = React.useState<MiniSemanasDelPlanLeidas | null>(leidas);
  const [leidasAntes, setLeidasAntes] = React.useState(leidas);
  if (leidas !== leidasAntes) {
    // Lo leído de nuevo (un refresco de la página) manda.
    setLeidasAntes(leidas);
    setMiniSemanas(leidas);
  }
  const [miniAbierta, setMiniAbierta] = React.useState<string | null>(null);
  // El mapa deriva la zona de foco, «sin carga» y la mezcla del TSS de los bloques con mini semana propia.
  const bloquesConMiniSemana = miniSemanas?.estado === "ok" ? miniSemanas.bloques : null;
  const mapa = React.useMemo(
    () =>
      mapaDelBorrador({
        borrador,
        atleta,
        grupo: datos.dueno,
        carrerasDelGrupo: datos.carrerasParaMotor,
        mezclasPorBanda: datos.mezclasPorBanda,
        miniSemanas: bloquesConMiniSemana,
      }),
    [borrador, atleta, datos.dueno, datos.carrerasParaMotor, datos.mezclasPorBanda, bloquesConMiniSemana],
  );
  // Las horas (y el CTL real) de las semanas de las temporadas vecinas, desde SUS bloques.
  const vecinasDelPlan = modo === "plan" ? datos.temporadasVecinas : undefined;
  const formaDeVecinas = React.useMemo(
    () =>
      vecinasDelPlan && vecinasDelPlan.length > 0
        ? formaDeLasVecinas({
            vecinas: vecinasDelPlan,
            atleta,
            grupo: datos.dueno,
            carrerasDelGrupo: datos.carrerasParaMotor,
            mezclasPorBanda: datos.mezclasPorBanda,
            ciclo: datos.dueno.ciclo,
          })
        : undefined,
    [vecinasDelPlan, atleta, datos.dueno, datos.carrerasParaMotor, datos.mezclasPorBanda],
  );
  const abrirMiniSemana = (i: number) => {
    const id = borrador.bloques[i]?.id;
    if (id) setMiniAbierta(id);
  };
  const cambiarMiniSemana = React.useCallback((b: MiniSemanaDelBloque) => {
    setMiniSemanas((m) =>
      m?.estado === "ok" ? { ...m, bloques: m.bloques.map((x) => (x.mesocicloId === b.mesocicloId ? b : x)) } : m,
    );
  }, []);

  function aplicar(r: Resultado<BorradorDelMapa>) {
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    if (r.borrador === borrador) return true;
    setTocado(true);
    setHistorial((h) => [...h.slice(-49), borrador]);
    setBorrador(r.borrador);
    setSeleccion((s) => (s && s.bloque >= r.borrador.bloques.length ? null : s));
    return true;
  }

  /**
   * Precarga el borrador con lo planificado en TrainingPeaks (horas de las
   * semanas leídas, carga de esas semanas y zona de las casillas en blanco).
   * No guarda nada: es un gesto más, con «Deshacer», hasta su «Guardar».
   */
  function traerDeTrainingPeaks() {
    const leer = acciones.leerTrainingPeaks;
    if (!leer) return;
    const base = borrador;
    startLeerTp(async () => {
      let r: Awaited<ReturnType<typeof leer>>;
      try {
        r = await leer({ desde: base.inicio, hasta: finDelBorrador(base) });
      } catch {
        toast.error("Sin conexión con el servidor.");
        return;
      }
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const hecho = borradorDesdeTrainingPeaks(base, r.data, datos.dueno.ciclo);
      if (!hecho.ok) {
        toast.error(hecho.error);
        return;
      }
      if (hecho.cambios.length === 0) {
        toast.message("Nada nuevo en TrainingPeaks.");
        return;
      }
      if (aplicar({ ok: true, borrador: hecho.borrador })) {
        toast.message(`TrainingPeaks · ${hecho.cambios.length} ${hecho.cambios.length === 1 ? "cambio" : "cambios"} sin guardar`);
      }
    });
  }

  function deshacerGesto() {
    setHistorial((h) => {
      const previo = h[h.length - 1];
      if (previo) setBorrador(previo);
      return h.slice(0, -1);
    });
  }

  function descartar() {
    if (guardado) {
      setHistorial((h) => [...h, borrador]);
      setBorrador(guardado);
    } else {
      setHistorial((h) => [...h, borrador]);
      setBorrador(borradorInicial(datos));
      setNombre("");
      setTocado(true);
    }
    setSeleccion(null);
  }

  function deshacerUltimoGuardado() {
    const u = ultimo;
    if (!u) return;
    startDeshacer(async () => {
      if (u.tipo === "editado" && plan) {
        // Volver a lo de antes ya lo confirmó al guardar (si el plan venía del de su grupo).
        const r = await acciones.guardar(plan.id, u.antes, { confirmarVinculo: true });
        if (!r.ok) toast.error(r.error);
        else {
          toast.success("Deshecho: los bloques están como antes.");
          setUltimo(null);
          router.refresh();
        }
        return;
      }
      if (u.tipo === "creado") {
        const antes = await acciones.antesDeDeshacerCreacion(u.planId);
        if (!antes.ok) toast.error(antes.error);
        else setBorrarCreado({ planId: u.planId, nombre: antes.data.nombre, huecos: antes.data.huecos ?? 0 });
      }
    });
  }

  function borrarElCreado() {
    const b = borrarCreado;
    if (!b) return;
    startDeshacer(async () => {
      const r = await acciones.deshacerCreacion(b.planId);
      setBorrarCreado(null);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Deshecho: «${r.data.nombre}» ya no existe.`);
        setUltimo(null);
        router.replace(enlace(ruta, "nuevo", "1"));
        router.refresh();
      }
    });
  }

  const fin = finDelBorrador(borrador);

  /**
   * LA TEMPORADA CONTINUA (23-oct-2026): el mes que se abre no tiene bordes.
   *   · Si sus semanas son de OTRO contenedor del dueño (la temporada
   *     siguiente o la anterior), el mapa se pasa a él (`?plan=` + `?mes=`).
   *   · Si van más allá del fin, se crean solas, vacías y sin bloque
   *     (`acciones.asegurarSemanas`) y la página se vuelve a leer. Con cambios
   *     sin guardar no se escribe nada: el borrador crece igual
   *     (`conSemanasEnBlanco`) y entra con «Guardar cambios».
   *   · Antes del inicio no se crea nada: esas semanas salen con su «＋».
   */
  function irAlMes(mes: string) {
    setAbierto((a) => ({ ...a, mes }));
    if (!plan) return;
    const lunes = lunesDelMes(mes);
    const ultimo = lunes[lunes.length - 1]!;
    const otro = (datos.contenedores ?? []).find(
      (c) => c.id !== plan.id && lunes.some((l) => l >= c.inicio && l <= c.fin) && !lunes.some((l) => l >= borrador.inicio && l <= fin),
    );
    if (otro) {
      router.replace(`${enlace(ruta, "plan", otro.id)}&mes=${mes}`, { scroll: false });
      return;
    }
    if (finParaVerElMes(fin, mes) == null) return;
    const asegurar = acciones.asegurarSemanas;
    if (!asegurar || sucio) {
      aplicar({ ok: true, borrador: conSemanasEnBlanco(borrador, ultimo) });
      return;
    }
    if (asegurando) return;
    startAsegurar(async () => {
      let r: Awaited<ReturnType<typeof asegurar>>;
      try {
        r = await asegurar(lunes.filter((l) => l > fin));
      } catch {
        toast.error("Sin conexión con el servidor.");
        return;
      }
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const ultimaDe = r.data.semanas[r.data.semanas.length - 1]?.planId;
      if (ultimaDe && ultimaDe !== plan.id) router.replace(`${enlace(ruta, "plan", ultimaDe)}&mes=${mes}`, { scroll: false });
      else router.refresh();
    });
  }

  if (asegurarAlEntrar) {
    // Sin ningún plan todavía: el calendario nace solo (arriba), sin borrador.
    return <div aria-busy="true" data-temporada-naciendo className="h-40 animate-pulse rounded-lg bg-muted/40" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Estado y acciones. Con el plan ya guardado no hay tarjeta del plan
          (23-oct-2026, «se puede quitar»: la temporada es continua): la
          barra solo sale cuando hay algo que hacer con lo cambiado. */}
      {modo === "borrador" || historial.length > 0 || sucio ? (
        <section aria-label="Estado del mapa" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
          <div className="mr-auto flex min-w-0 flex-col">
            <span className="font-medium">{modo === "borrador" ? "Borrador · sin guardar" : sucio ? "Cambios sin guardar" : ""}</span>
          </div>
          {/* Solo lo que se puede hacer: sin cambios no hay botones apagados. */}
          {historial.length > 0 ? (
            <Button variant="outline" onClick={deshacerGesto}>
              <Undo2 aria-hidden="true" />
              Deshacer
            </Button>
          ) : null}
          {modo === "plan" ? (
            sucio ? (
              <Button variant="ghost" onClick={descartar}>
                <RotateCcw aria-hidden="true" />
                Descartar cambios
              </Button>
            ) : null
          ) : historial.length > 0 ? (
            <Button variant="ghost" onClick={descartar}>
              <RotateCcw aria-hidden="true" />
              Empezar de nuevo
            </Button>
          ) : null}
          {modo === "borrador" ? (
            <Button className="pointer-coarse:min-h-11" onClick={() => setDialogo("crear")} disabled={errores.length > 0} data-ayuda="mapa-crear">
              <CalendarRange aria-hidden="true" />
              Crear el plan…
            </Button>
          ) : sucio ? (
            <Button className="pointer-coarse:min-h-11" onClick={() => setDialogo("guardar")} disabled={errores.length > 0} data-ayuda="mapa-guardar">
              <Save aria-hidden="true" />
              Guardar cambios…
            </Button>
          ) : null}
        </section>
      ) : null}

      {modo === "borrador" && !tocado && local && JSON.stringify(local.borrador) !== JSON.stringify(borrador) ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
          <span className="mr-auto">
            Dejaste un borrador sin crear en este dispositivo: {local.borrador.bloques.length}{" "}
            {local.borrador.bloques.length === 1 ? "bloque" : "bloques"}, del {formatShortDate(local.borrador.inicio)} al{" "}
            {formatShortDate(finDelBorrador(local.borrador))}.
          </span>
          <Button
            variant="outline"
            onClick={() => {
              setHistorial((h) => [...h, borrador]);
              setBorrador(local.borrador);
              setNombre(local.nombre);
              setTocado(true);
            }}
          >
            Recuperarlo
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              guardarBorradorLocal(claveBorradorLocal, null);
              setTocado(true);
            }}
          >
            Descartarlo
          </Button>
        </div>
      ) : null}

      {ultimo ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-3 py-2 text-sm">
          <span className="mr-auto">
            {ultimo.tipo === "creado" ? `Plan «${ultimo.nombre}» creado.` : "Bloques guardados."}
          </span>
          <Button variant="outline" onClick={deshacerUltimoGuardado} disabled={deshaciendo}>
            {deshaciendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Undo2 aria-hidden="true" />}
            {ultimo.tipo === "creado" ? "Deshacer (borrar el plan)" : "Deshacer lo guardado"}
          </Button>
        </div>
      ) : null}

      {errores.length > 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
          {errores.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      ) : null}

      {/* Inicio, fin y nombre: solo al crear el primer plan. Con el plan
          guardado, el fin se alarga solo al pasar de mes más allá
          (`finParaVerElMes`) y los bloques se estiran en la tabla. */}
      {modo === "borrador" ? (
        <section aria-label="Inicio y fin" className="grid gap-3 rounded-lg border border-border bg-card p-3 lg:grid-cols-[1fr_1fr_auto]">
          <Limite
            titulo="Empieza"
            ayuda="mapa-desde"
            valor={borrador.inicio}
            texto={`lunes ${formatShortDate(borrador.inicio)}`}
            onFecha={(f) => aplicar(cambiarInicio(borrador, f))}
          />
          <Limite
            titulo="Hasta"
            ayuda="mapa-hasta"
            valor={fin}
            texto={`domingo ${formatShortDate(fin)} · ${semanasTotales(borrador)} semanas`}
            onFecha={(f) => aplicar(cambiarFin(borrador, f))}
          />
          <label className="flex flex-col gap-1 text-sm lg:w-72">
            <span className="font-medium">Nombre</span>
            <Input value={nombre} maxLength={120} placeholder={`${datos.dueno.nombre} · temporada`} onChange={(e) => setNombre(e.target.value)} />
          </label>
        </section>
      ) : null}

      <TablaDelMapa
        borrador={borrador}
        mapa={mapa}
        carreras={datos.carreras}
        seleccion={seleccion}
        onSeleccionar={setSeleccion}
        onCambio={aplicar}
        horasDeReferencia={atleta?.horas ?? datos.dueno.horas}
        cicloPorDefecto={datos.dueno.ciclo}
        casillasCompletas={plan ? plan.casillasCompletas : true}
        loPuesto={datos.loPuestoDelPlan?.porZona ?? null}
        verComoNombre={atleta?.nombre ?? null}
        hoy={datos.hoy}
        semanaAbierta={semanaAbierta}
        onSemana={modo === "plan" && filasDelMes ? tocarSemana : undefined}
        onBloque={leidas ? abrirMiniSemana : undefined}
        miniSemanas={bloquesConMiniSemana}
        vecinas={vecinasDelPlan}
        formaDeVecinas={formaDeVecinas}
        enlaceAVecina={(planId, lunes) => `${enlace(ruta, "plan", planId)}&mes=${lunes.slice(0, 7)}`}
        barra={
          <div className="flex flex-wrap items-center gap-2">
            <VerComo
              atletas={datos.atletas}
              verComo={verComo}
              onCambiar={setVerComo}
              // El grupo tiene su forma (la mediana de la de sus atletas): «ver como» el grupo.
              grupo={opcionDelGrupo(datos.dueno, datos.atletas)}
            />
            <SubidaPorSemana valor={borrador.subida_por_semana ?? null} onCambiar={(v) => aplicar(ponerSubidaPorSemana(borrador, v))} />
            {/* En la cabecera del mapa desde el 23-oct (antes, en la tarjeta del plan). */}
            {modo === "plan" && acciones.leerTrainingPeaks ? (
              <Button variant="outline" className="h-11" onClick={traerDeTrainingPeaks} disabled={leyendoTp}>
                {leyendoTp ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CloudDownload aria-hidden="true" />}
                TrainingPeaks
              </Button>
            ) : null}
          </div>
        }
      />

      {miniAbierta && plan && acciones.miniSemana ? (
        <MiniSemanaAbierta
          planId={plan.id}
          mesocicloId={miniAbierta}
          leidas={miniSemanas}
          borrador={borrador}
          semanasDelMapa={mapa.semanas}
          acciones={acciones.miniSemana}
          onCambio={cambiarMiniSemana}
          onCerrar={() => setMiniAbierta(null)}
        />
      ) : null}

      {modo === "plan" && filasDelMes ? (
        <section
          aria-label="Mes"
          data-mes-abierto={abierto.mes}
          className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3"
        >
          <CabeceraDelMes
            mes={abierto.mes}
            onAnterior={() => irAlMes(sumarMeses(abierto.mes, -1))}
            onSiguiente={() => irAlMes(sumarMeses(abierto.mes, 1))}
            onHoy={() => setAbierto((a) => ({ semana: lunesDe(datos.hoy), mes: mesDe(datos.hoy), salto: a.salto + 1 }))}
          />
          {filasDelMes({
            mes: abierto.mes,
            lunes: lunesDelMes(abierto.mes),
            resaltada: semanaAbierta,
            salto: abierto.salto,
            horasDe: (lunes) => horasPrevistasDe(mapa.semanas, lunes),
            formaDe: (lunes) => formaDeLaSemana(mapa.semanas, lunes, datos.hoy),
          })}
        </section>
      ) : null}

      <AvisosDelMapa avisos={mapa.avisos} onBloque={(i) => setSeleccion({ bloque: i, deporte: null })} avisosDeLectura={datos.avisosDeLectura} />

      <AlertDialog open={borrarCreado != null} onOpenChange={(o) => (!o ? setBorrarCreado(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deshacer: borrar «{borrarCreado?.nombre}»</AlertDialogTitle>
            <AlertDialogDescription>
              {borrarCreado && borrarCreado.huecos > 0
                ? `Se borra el plan con sus bloques y sus ${borrarCreado.huecos} huecos.`
                : "Se borra el plan con sus bloques."}{" "}
              Aún no ha llegado a ningún atleta, así que nadie pierde nada suyo. Esto no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deshaciendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deshaciendo}
              onClick={(e) => {
                e.preventDefault();
                borrarElCreado();
              }}
            >
              {deshaciendo ? "Borrando…" : "Sí, borrar el plan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GuardarDialogo
        abierto={dialogo != null}
        modo={dialogo ?? "crear"}
        acciones={acciones}
        planId={plan?.id ?? null}
        borrador={borrador}
        nombre={nombre.trim() || `${datos.dueno.nombre} · temporada`}
        nota={notaDeVistaPrevia}
        onCerrar={() => setDialogo(null)}
        onCreado={(planId, nombreCreado) => {
          guardarBorradorLocal(claveBorradorLocal, null);
          setUltimo({ tipo: "creado", planId, nombre: nombreCreado });
          router.replace(enlace(ruta, "plan", planId));
          router.refresh();
        }}
        onGuardado={(antes) => {
          setUltimo({ tipo: "editado", antes });
          router.refresh();
        }}
      />
    </div>
  );
}

/** El panel del bloque abierto, con su anterior, su título y sus horas (las de su semana más cargada). */
function MiniSemanaAbierta({
  planId,
  mesocicloId,
  leidas,
  borrador,
  semanasDelMapa,
  acciones,
  onCambio,
  onCerrar,
}: {
  planId: string;
  mesocicloId: string;
  leidas: MiniSemanasDelPlanLeidas | null;
  borrador: BorradorDelMapa;
  semanasDelMapa: ReadonlyArray<{ inicio: string; horas_total: number }>;
  acciones: NonNullable<AccionesDelMapa["miniSemana"]>;
  onCambio: (b: MiniSemanaDelBloque) => void;
  onCerrar: () => void;
}) {
  if (leidas?.estado !== "ok") {
    return (
      <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        No se pudo leer la mini semana. Recarga la página para reintentar.
      </p>
    );
  }
  const bloque = leidas.bloques.find((b) => b.mesocicloId === mesocicloId);
  if (!bloque) return null;
  const anterior = bloqueAnterior(leidas.bloques, mesocicloId);
  const i = borrador.bloques.findIndex((b) => b.id === mesocicloId);
  const iAnterior = anterior ? borrador.bloques.findIndex((b) => b.id === anterior.mesocicloId) : -1;
  const nombre = i >= 0 ? nombreDeBloque(borrador, i) : "Bloque";
  const titulo = i >= 0 ? `${nombre} · ${textoDeTramo(inicioDeBloque(borrador, i), finDeBloque(borrador, i), borrador.bloques[i]!.semanas)}` : nombre;
  const horas = semanasDelMapa.filter((s) => s.inicio >= bloque.inicio && s.inicio <= bloque.fin).map((s) => s.horas_total);
  return (
    <PanelDeLaMiniSemana
      key={mesocicloId}
      planId={planId}
      bloque={bloque}
      anterior={anterior}
      pinesDeLaTemporada={leidas.pinesDeLaTemporada}
      titulo={titulo}
      nombreDelAnterior={iAnterior >= 0 ? nombreDeBloque(borrador, iAnterior) : anterior ? "Anterior" : null}
      horasDelBloque={horas.length > 0 ? Math.max(...horas) : null}
      acciones={acciones}
      onCambio={onCambio}
      onCerrar={onCerrar}
    />
  );
}

function Limite({
  titulo,
  ayuda,
  valor,
  texto,
  onFecha,
}: {
  titulo: string;
  /** Su `data-ayuda` (`lib/ayuda/`). */
  ayuda?: string;
  valor: string;
  texto: string;
  onFecha: (fecha: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-sm" data-ayuda={ayuda}>
        <span className="font-medium">{titulo}</span>
        <Input
          type="date"
          value={valor}
          className="w-44 pointer-coarse:h-11"
          onChange={(e) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onFecha(e.target.value);
          }}
        />
      </label>
      <span className="pb-2 text-xs text-muted-foreground">{texto}</span>
    </div>
  );
}
