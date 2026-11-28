/**
 * EL HISTORIAL de un expediente (MOTOR-UNICO.md §5.5), como filas: quién,
 * cuándo, qué, sobre qué versión y el detalle. Sale de las tres tablas del
 * motor (versiones, enmiendas, entregas) y de la petición o el rechazo del
 * expediente; nada se guarda aparte. Puro. Lo usa `app/(app)/competiciones/[id]`.
 */
import type { Enmienda, Entrega, Expediente, VersionLigera } from "@/lib/preparacion-carrera/motor/queries";

import { CANAL, MOTIVO, RESULTADO } from "./etiquetas";

export interface FilaDelHistorial {
  clave: string;
  at: string;
  quien: string;
  que: string;
  version: number | null;
  detalle: string;
}

const corto = (v: unknown, max = 40): string => {
  const t = typeof v === "string" ? v : v === null || v === undefined ? "—" : typeof v === "boolean" ? (v ? "sí" : "no") : JSON.stringify(v);
  return t.length > max ? `…${t.slice(-max)}` : t;
};

function queEnmienda(e: Enmienda, titulos: Readonly<Record<string, string>>): string {
  const [tipo, ...resto] = e.ruta.split(".");
  const clave = resto.join(".");
  if (tipo === "texto") return `Texto · ${titulos[clave] ?? clave}`;
  if (tipo === "nota") return "Nota";
  if (tipo === "ocultar") return `${e.despues === true ? "Oculta" : "Visible"} · ${titulos[clave] ?? clave}`;
  if (tipo === "respuesta") return `Respuesta · ${clave.replace(/_/g, " ")}`;
  if (tipo === "parametro") return `Parámetro · ${clave.replace(".", " ").toUpperCase()}`;
  return e.ruta;
}

export function filasDelHistorial(
  p: {
    expediente: Pick<Expediente, "solicitado_at" | "solicitado_por" | "origen" | "rechazado_at" | "rechazo_motivo">;
    versiones: readonly VersionLigera[];
    enmiendas: readonly Enmienda[];
    entregas: readonly Entrega[];
    nombres: Readonly<Record<string, string>>;
    titulos: Readonly<Record<string, string>>;
  },
  yo: string,
): FilaDelHistorial[] {
  const quien = (id: string | null) => (id === null ? "cron" : id === yo ? "tú" : (p.nombres[id] ?? "—"));
  const filas: FilaDelHistorial[] = [];
  const e = p.expediente;
  if (e.solicitado_at) filas.push({ clave: "sol", at: e.solicitado_at, quien: quien(e.solicitado_por), que: "Solicitada", version: null, detalle: e.origen === "nexo" ? "Nexo" : e.origen === "publica" ? "Pública" : "—" });
  if (e.rechazado_at) filas.push({ clave: "rech", at: e.rechazado_at, quien: "—", que: "Rechazada", version: null, detalle: e.rechazo_motivo ?? "" });
  for (const v of p.versiones) {
    const coste = v.coste_usd !== null ? `${v.coste_usd.toLocaleString("es-ES", { maximumFractionDigits: 3 })} USD` : "sin IA";
    filas.push({
      clave: `v${v.n}`,
      at: v.creada_at,
      quien: quien(v.creada_por),
      que: v.estado === "error" ? `${MOTIVO[v.motivo]} · error` : MOTIVO[v.motivo],
      version: v.n,
      detalle: [v.clima_origen === "prevision" ? "previsión" : v.clima_origen === "tipico" ? "típico" : null, v.modelo ?? null, coste].filter(Boolean).join(" · "),
    });
    if (v.aprobada_at) filas.push({ clave: `a${v.n}`, at: v.aprobada_at, quien: quien(v.aprobada_por), que: v.aprobacion === "previa" ? "Aprobada (previa)" : "Aprobada", version: v.n, detalle: "" });
    if (v.descartada_at) filas.push({ clave: `d${v.n}`, at: v.descartada_at, quien: quien(v.descartada_por), que: "Descartada", version: v.n, detalle: "" });
  }
  for (const en of p.enmiendas) {
    filas.push({ clave: `e${en.id}`, at: en.creada_at, quien: quien(en.autor), que: queEnmienda(en, p.titulos), version: en.version_n, detalle: `«${corto(en.antes)}» → «${corto(en.despues)}»` });
    // Una enmienda nueva de la misma ruta retira la anterior en la base: eso no es «retirar», es «cambiar».
    const sustituida = !!en.retirada_at && p.enmiendas.some((o) => o.id !== en.id && o.ruta === en.ruta && Math.abs(Date.parse(o.creada_at) - Date.parse(en.retirada_at!)) < 5000);
    if (en.retirada_at && !sustituida) filas.push({ clave: `r${en.id}`, at: en.retirada_at, quien: quien(en.retirada_por), que: `Retirada · ${queEnmienda(en, p.titulos)}`, version: en.version_n, detalle: "" });
  }
  for (const en of p.entregas) filas.push({ clave: `x${en.id}`, at: en.at, quien: quien(en.por), que: `Entregada · ${CANAL[en.canal]}`, version: en.version_n, detalle: RESULTADO[en.resultado] });
  return filas.sort((a, b) => b.at.localeCompare(a.at));
}
