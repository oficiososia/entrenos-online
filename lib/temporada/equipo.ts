/**
 * lib/temporada/equipo.ts — LA TEMPORADA DEL EQUIPO, la entrada a planificar
 * (`Atletas › Temporada`, decisiones 2 y 12 de
 * docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md; mockup «Temporada del
 * equipo»): el año en columnas de mes y una fila por GRUPO (con sus atletas
 * debajo) y por ATLETA INDIVIDUAL, con las barras de sus bloques y las
 * carreras A/B/C de todos. Sin BD y sin React.
 *
 * Las posiciones van en % del año visible (`VentanaDelAno`): la pantalla solo
 * las pinta. Lo llaman `components/temporada/temporada-del-equipo.tsx` y la
 * página `/athletes?vista=temporada`; lo prueba `equipo.test.ts`.
 */

import { isTrainingPhaseCode, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import type { EventPriority } from "@/lib/planning/event-windows";
import { rutaDeTemporada, type CarreraDeLaTemporada } from "./mapa";

/** ⚠️ PARÁMETRO — cuántos meses enseña la vista, desde el mes de hoy. */
export const MESES_DE_LA_VISTA = 12;

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export interface VentanaDelAno {
  /** Primer día visible (el 1 del mes de hoy). */
  inicio: string;
  /** Último día visible. */
  fin: string;
  meses: Array<{ clave: string; etiqueta: string }>;
}

function sumarMesesIso(primeroDeMes: string, n: number): string {
  const y = Number(primeroDeMes.slice(0, 4));
  const m = Number(primeroDeMes.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(y + Math.floor(m / 12), ((m % 12) + 12) % 12, 1));
  return d.toISOString().slice(0, 10);
}

function menosUnDia(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const dias = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/** Los meses visibles: del mes de `hoy` en adelante. */
export function ventanaDelAno(hoy: string, meses = MESES_DE_LA_VISTA): VentanaDelAno {
  const inicio = `${hoy.slice(0, 7)}-01`;
  const lista = Array.from({ length: meses }, (_, i) => {
    const clave = sumarMesesIso(inicio, i);
    const n = Number(clave.slice(5, 7)) - 1;
    // El año va en enero y en el primer mes, para que se lea dónde se cruza.
    const etiqueta = i === 0 || n === 0 ? `${MESES[n]} ${clave.slice(2, 4)}` : MESES[n];
    return { clave: clave.slice(0, 7), etiqueta };
  });
  return { inicio, fin: menosUnDia(sumarMesesIso(inicio, meses)), meses: lista };
}

/** La posición de un día en la ventana, en % (0 = su primer día; 100 = el día después del último). */
export function posicionEnElAno(fecha: string, v: VentanaDelAno): number {
  const total = dias(v.inicio, v.fin) + 1;
  return Math.max(0, Math.min(100, (dias(v.inicio, fecha) / total) * 100));
}

/** Un bloque tal como lo guarda el plan (`EstructuraGuardada.bloques`). */
export interface BloqueParaElAno {
  inicio: string;
  fin: string;
  phase_code: string | null;
  objetivo: string | null;
}

export interface BarraDeBloque {
  /** % desde la izquierda. */
  izquierda: number;
  /** % de ancho (mínimo visible aparte: lo pone la pantalla). */
  ancho: number;
  fase: TrainingPhaseCode | null;
  nombre: string;
}

/** Las barras de unos bloques, recortadas a la ventana (los que quedan fuera, fuera). */
export function barrasDeBloques(bloques: readonly BloqueParaElAno[], v: VentanaDelAno): BarraDeBloque[] {
  return [...bloques]
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.fin >= v.inicio && b.inicio <= v.fin)
    .map(({ b, i }) => {
      const desde = b.inicio < v.inicio ? v.inicio : b.inicio;
      const hasta = b.fin > v.fin ? v.fin : b.fin;
      const izquierda = posicionEnElAno(desde, v);
      const derecha = posicionEnElAno(sumarDiaSiguiente(hasta), v);
      return {
        izquierda,
        ancho: Math.max(0, derecha - izquierda),
        fase: isTrainingPhaseCode(b.phase_code) ? b.phase_code : null,
        nombre: b.objetivo?.trim() || `Bloque ${i + 1}`,
      };
    });
}

function sumarDiaSiguiente(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export interface MarcaDeCarrera {
  izquierda: number;
  prioridad: EventPriority;
  nombre: string;
  fecha: string;
}

/** Las carreras dentro de la ventana, por fecha, sin repetir (misma fecha y nombre). */
export function marcasDeCarreras(carreras: readonly CarreraDeLaTemporada[], v: VentanaDelAno): MarcaDeCarrera[] {
  const vistas = new Set<string>();
  return [...carreras]
    .filter((c) => c.fecha >= v.inicio && c.fecha <= v.fin)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .filter((c) => {
      const k = `${c.fecha}|${c.nombre.trim().toLowerCase()}`;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .map((c) => ({ izquierda: posicionEnElAno(c.fecha, v), prioridad: c.prioridad, nombre: c.nombre, fecha: c.fecha }));
}

const ORDEN: Record<EventPriority, number> = { A: 0, B: 1, C: 2 };

/**
 * Las carreras DEL GRUPO: las que tienen TODOS sus atletas (misma fecha y
 * nombre), con la prioridad más alta que le dé alguno. Sin atletas, ninguna.
 */
export function carrerasComunes(porAtleta: ReadonlyArray<readonly CarreraDeLaTemporada[]>): CarreraDeLaTemporada[] {
  if (porAtleta.length === 0) return [];
  const clave = (c: CarreraDeLaTemporada) => `${c.fecha}|${c.nombre.trim().toLowerCase()}`;
  const cuenta = new Map<string, { c: CarreraDeLaTemporada; n: number }>();
  for (const lista of porAtleta) {
    const suyas = new Map<string, CarreraDeLaTemporada>();
    for (const c of lista) suyas.set(clave(c), c);
    for (const [k, c] of suyas) {
      const e = cuenta.get(k);
      if (!e) cuenta.set(k, { c, n: 1 });
      else cuenta.set(k, { c: ORDEN[c.prioridad] < ORDEN[e.c.prioridad] ? c : e.c, n: e.n + 1 });
    }
  }
  return [...cuenta.values()]
    .filter((e) => e.n === porAtleta.length)
    .map((e) => e.c)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/* -------------------------------------------------------------------------- */
/* Las filas                                                                   */
/* -------------------------------------------------------------------------- */

export interface AtletaParaElEquipo {
  id: string;
  nombre: string;
  grupoId: string | null;
  /** Los bloques de SUS temporadas en marcha o por venir (las propias, no las del grupo). */
  bloques: readonly BloqueParaElAno[];
  /** ¿Tiene alguna temporada? */
  conTemporada: boolean;
  /** ¿Su temporada recibe la del grupo (`group_plan_id`)? */
  sigueAlGrupo: boolean;
  carreras: readonly CarreraDeLaTemporada[];
}

export interface GrupoParaElEquipo {
  id: string;
  nombre: string;
  /** Los bloques de la temporada del grupo (null = el grupo no tiene). */
  bloques: readonly BloqueParaElAno[] | null;
}

export interface FilaDeLaTemporadaDelEquipo {
  tipo: "grupo" | "atleta";
  id: string;
  nombre: string;
  /** «8 atletas», «Sigue al grupo», «Individual · sin temporada»… */
  detalle: string;
  /** Sangrada bajo su grupo. */
  dentroDeGrupo: boolean;
  /** Adónde lleva tocarla: su Temporada propia. */
  href: string;
  barras: BarraDeBloque[];
  carreras: MarcaDeCarrera[];
}

function atletas(n: number): string {
  return n === 1 ? "1 atleta" : `${n} atletas`;
}

/**
 * Las filas, en el orden de la pantalla: cada grupo (por nombre) con sus
 * atletas debajo (por nombre) y después los atletas sin grupo. Un atleta que
 * sigue al grupo no pinta barras propias (son las del grupo, arriba); uno de
 * un grupo con temporada propia sí. PURA.
 */
export function filasDeLaTemporadaDelEquipo(args: {
  grupos: readonly GrupoParaElEquipo[];
  atletas: readonly AtletaParaElEquipo[];
  ventana: VentanaDelAno;
}): FilaDeLaTemporadaDelEquipo[] {
  const { ventana: v } = args;
  const porNombre = <T extends { nombre: string }>(a: T, b: T) => a.nombre.localeCompare(b.nombre, "es");
  const out: FilaDeLaTemporadaDelEquipo[] = [];
  const idsDeGrupos = new Set(args.grupos.map((g) => g.id));

  const filaDeAtleta = (a: AtletaParaElEquipo, dentroDeGrupo: boolean): FilaDeLaTemporadaDelEquipo => {
    const detalle = dentroDeGrupo
      ? a.sigueAlGrupo
        ? "Sigue al grupo"
        : a.conTemporada
          ? "Temporada propia"
          : "Sin temporada"
      : a.conTemporada
        ? "Individual"
        : "Individual · sin temporada";
    return {
      tipo: "atleta",
      id: a.id,
      nombre: a.nombre,
      detalle,
      dentroDeGrupo,
      href: rutaDeTemporada({ tipo: "atleta", id: a.id }),
      barras: dentroDeGrupo && a.sigueAlGrupo ? [] : barrasDeBloques(a.bloques, v),
      carreras: marcasDeCarreras(a.carreras, v),
    };
  };

  for (const g of [...args.grupos].sort(porNombre)) {
    const suyos = args.atletas.filter((a) => a.grupoId === g.id).sort(porNombre);
    out.push({
      tipo: "grupo",
      id: g.id,
      nombre: g.nombre,
      detalle: g.bloques ? atletas(suyos.length) : `${atletas(suyos.length)} · sin temporada`,
      dentroDeGrupo: false,
      href: rutaDeTemporada({ tipo: "grupo", id: g.id }),
      barras: g.bloques ? barrasDeBloques(g.bloques, v) : [],
      carreras: marcasDeCarreras(carrerasComunes(suyos.map((a) => a.carreras)), v),
    });
    for (const a of suyos) out.push(filaDeAtleta(a, true));
  }
  for (const a of args.atletas.filter((x) => x.grupoId == null || !idsDeGrupos.has(x.grupoId)).sort(porNombre)) {
    out.push(filaDeAtleta(a, false));
  }
  return out;
}
