/**
 * EL HISTORIAL de un expediente (MOTOR-UNICO.md §5.5), como filas: quién,
 * cuándo, qué, sobre qué versión y el detalle. Sale de las tres tablas del
 * motor (versiones, enmiendas, entregas) y de la petición o el rechazo del
 * expediente; nada se guarda aparte. Puro. Lo usa `app/(app)/competiciones/[id]`.
 */
import { viaDeLaEntrega } from "@/lib/preparacion-carrera/motor/bandeja";
import { entregadaSinRevisar, generadaAlRecibir } from "@/lib/preparacion-carrera/motor/ciclo";
import type { Enmienda, Entrega, Expediente, VersionLigera } from "@/lib/preparacion-carrera/motor/queries";

import { MOTIVO, PREGUNTA, RESULTADO, ROTULOS_DE_RESPUESTA, VIA } from "./etiquetas";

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
  if (tipo === "texto") return `Texto · ${titulos[clave] ?? "sección"}`;
  if (tipo === "nota") return "Nota";
  // QA 29-nov: «no → sí» no decía nada; ahora, lo que hizo.
  if (tipo === "ocultar") return `${e.despues === true ? "Ocultó" : "Mostró"} «${titulos[clave] ?? "sección"}»`;
  if (tipo === "respuesta") return `Respuesta · ${PREGUNTA[clave as keyof typeof PREGUNTA] ?? "otra"}`;
  if (tipo === "parametro") {
    const [regla = "", ...p] = clave.split(".");
    return `Parámetro · ${regla.toUpperCase()} · ${p.join(" ").replace(/_/g, " ")}`;
  }
  return "Cambio";
}

/** «antes» → «después» de una enmienda; ocultar o mostrar ya lo dice `queEnmienda`. */
function detalleDeEnmienda(e: Enmienda): string {
  const [tipo, clave = ""] = e.ruta.split(".");
  if (tipo === "ocultar") return "";
  const valor = (v: unknown) => (tipo === "respuesta" && typeof v === "string" ? (ROTULOS_DE_RESPUESTA[clave]?.[v] ?? v) : v);
  return `«${corto(valor(e.antes))}» → «${corto(valor(e.despues))}»`;
}

export function filasDelHistorial(
  p: {
    expediente: Pick<Expediente, "solicitado_at" | "solicitado_por" | "origen" | "rechazado_at" | "rechazo_motivo" | "athlete_id" | "peticion_id">;
    versiones: readonly VersionLigera[];
    enmiendas: readonly Enmienda[];
    entregas: readonly Entrega[];
    nombres: Readonly<Record<string, string>>;
    titulos: Readonly<Record<string, string>>;
  },
  yo: string,
): FilaDelHistorial[] {
  const quien = (id: string | null) => (id === null ? "cron" : id === yo ? "tú" : (p.nombres[id] ?? "—"));
  // (52) Lo que hizo el sistema al recibir la petición pública («Generar y entregar al recibir»): «sistema», no «cron».
  const automatica = new Set(p.versiones.filter((v) => entregadaSinRevisar(v)).map((v) => v.n));
  const filas: FilaDelHistorial[] = [];
  const e = p.expediente;
  if (e.solicitado_at) filas.push({ clave: "sol", at: e.solicitado_at, quien: quien(e.solicitado_por), que: "Solicitada", version: null, detalle: e.origen === "nexo" ? "Nexo" : e.origen === "publica" ? "Pública" : "—" });
  if (e.rechazado_at) filas.push({ clave: "rech", at: e.rechazado_at, quien: "—", que: "Rechazada", version: null, detalle: e.rechazo_motivo ?? "" });
  for (const v of p.versiones) {
    const coste = v.coste_usd !== null ? `${v.coste_usd.toLocaleString("es-ES", { maximumFractionDigits: 3 })} USD` : "sin IA";
    filas.push({
      clave: `v${v.n}`,
      at: v.creada_at,
      quien: generadaAlRecibir(v) ? "sistema" : quien(v.creada_por),
      que: `${MOTIVO[v.motivo]}${generadaAlRecibir(v) ? " · al recibir" : ""}${v.estado === "error" ? " · error" : ""}`,
      version: v.n,
      detalle: [v.clima_origen === "prevision" ? "previsión" : v.clima_origen === "tipico" ? "típico" : null, v.modelo ?? null, coste].filter(Boolean).join(" · "),
    });
    if (v.aprobada_at)
      filas.push(
        automatica.has(v.n)
          ? { clave: `a${v.n}`, at: v.aprobada_at, quien: "sistema", que: "Aprobada sin revisar", version: v.n, detalle: "entrega automática" }
          : { clave: `a${v.n}`, at: v.aprobada_at, quien: quien(v.aprobada_por), que: v.aprobacion === "previa" ? "Aprobada (previa)" : "Aprobada", version: v.n, detalle: "" },
      );
    if (v.descartada_at) filas.push({ clave: `d${v.n}`, at: v.descartada_at, quien: quien(v.descartada_por), que: "Descartada", version: v.n, detalle: "" });
  }
  for (const en of p.enmiendas) {
    filas.push({ clave: `e${en.id}`, at: en.creada_at, quien: quien(en.autor), que: queEnmienda(en, p.titulos), version: en.version_n, detalle: detalleDeEnmienda(en) });
    // Una enmienda nueva de la misma ruta retira la anterior en la base: eso no es «retirar», es «cambiar».
    const sustituida = !!en.retirada_at && p.enmiendas.some((o) => o.id !== en.id && o.ruta === en.ruta && Math.abs(Date.parse(o.creada_at) - Date.parse(en.retirada_at!)) < 5000);
    if (en.retirada_at && !sustituida) filas.push({ clave: `r${en.id}`, at: en.retirada_at, quien: quien(en.retirada_por), que: `Retirada · ${queEnmienda(en, p.titulos)}`, version: en.version_n, detalle: "" });
  }
  // Una petición pública (sin atleta) por `nexo`: «En su enlace», sin aviso que mandar (migración 41).
  const enSuEnlace = (canal: string) => canal === "nexo" && !e.athlete_id && !!e.peticion_id;
  for (const en of p.entregas)
    filas.push({
      clave: `x${en.id}`,
      at: en.at,
      quien: en.por === null && automatica.has(en.version_n) ? "sistema" : quien(en.por),
      que: `Entregada · ${enSuEnlace(en.canal) ? "En su enlace" : VIA[viaDeLaEntrega(en.canal, en.resultado)]}`,
      version: en.version_n,
      // El correo que mandó el entrenador ya lo dice el canal; el detalle, lo que falta: no hay prueba (migración 44).
      detalle:
        en.por === null && automatica.has(en.version_n)
          ? "entrega automática · sin revisar"
          : enSuEnlace(en.canal) && en.resultado === "sin_proveedor"
            ? ""
            : en.resultado === "enviado_por_entrenador"
              ? "sin prueba de envío"
              : RESULTADO[en.resultado],
    });
  return filas.sort((a, b) => b.at.localeCompare(a.at));
}
