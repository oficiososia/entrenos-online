/**
 * prevision-en-seco.ts — LA PREVISIÓN DE D-2 EN SECO contra la previsión REAL
 * de Open-Meteo (gratis, sin clave) para una carrera del catálogo: no lee la
 * base ni escribe nada (sin .env). Arma «lo entregado» con el motor (tiempo
 * típico del mes, o el que se le diga) y pasa `pasadaDeLaPrevision` en seco,
 * como el cron, con la fecha de hoy fingida a D-2 (la previsión sí es la de
 * ahora). Imprime el resumen y, con `--salida`, guarda las fotos en JSON (la
 * tarjeta del entrenador se mira con ellas).
 *
 * USO:
 *   npx tsx --tsconfig scripts/eval/tsconfig.v2.json scripts/prevision-en-seco.ts \
 *     [--datos docs/specs/preparar-carrera/datos/valencia-2026.json] [--lat 39.4697 --lon -0.3763] \
 *     [--marca 3:20:00] [--salida fotos.json]
 */
import "./eval/shims/server-only-stub.cjs";

import { readFileSync, writeFileSync } from "node:fs";

import { catalogoDesdeJson } from "@/lib/preparacion-carrera/catalogo-desde-json";
import type { ClimaTipico, EntradaDelCatalogo, RespuestasDelFormulario } from "@/lib/preparacion-carrera/modelo";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import type { ClienteDelServidor } from "@/lib/preparacion-carrera/motor/servidor";
import { previsionDeLaSede } from "@/lib/preparacion-carrera/prevision-de-la-sede";
import { pasadaDeLaPrevision } from "@/lib/preparacion-carrera/prevision/pasada";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : d;
};

const DATOS = arg("datos", "docs/specs/preparar-carrera/datos/valencia-2026.json");
const LAT = Number(arg("lat", "39.4697065"));
const LON = Number(arg("lon", "-0.3763353"));
const MARCA = arg("marca", "3:20:00");
const SALIDA = arg("salida", "");

/** Lo típico del mes que lleva «lo entregado» (aproximado: la prueba es lo que CAMBIA con la previsión real). */
const TIPICO: ClimaTipico = { mes: "diciembre", aire_max_c: 17, aire_min_c: 8, aire_medio_c: 12.5, agua_c: null, viento_kmh: 12, humedad_pct: 66, nota: "aproximado, para la prueba en seco" };

async function main() {
  const leido = catalogoDesdeJson(JSON.parse(readFileSync(DATOS, "utf8")), 2026, DATOS);
  const fila = leido.filas[0];
  if (!fila) throw new Error(`Sin carrera en ${DATOS}`);
  const carrera = { ...fila, id: "00000000-0000-0000-0000-000000000c47", lat: LAT, lon: LON, clima_tipico: TIPICO } as unknown as EntradaDelCatalogo & { fecha: string };
  const [h, m, s] = MARCA.split(":").map(Number);
  const respuestas: RespuestasDelFormulario = { marca_distancia: "maraton", marca_s: (h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0), objetivo: "mejorar" } as RespuestasDelFormulario;
  const d2 = new Date(Date.parse(`${carrera.fecha}T05:45:00Z`) - 2 * 86_400_000);
  const ahora = new Date();
  const hoyFingido = d2.toISOString().slice(0, 10);

  const entregado = prepararPorReglas({ carrera, alcance: "personal", respuestas, adulto: true, parametros: null, prevision: null, entorno: null, entornoAnterior: null, hoy: hoyFingido, productos: [] });
  const guia = prepararPorReglas({ carrera, alcance: "generico", respuestas: {}, adulto: null, parametros: null, prevision: null, entorno: null, entornoAnterior: null, hoy: hoyFingido, productos: [] });

  // Un cliente de mentira: la lista con un personal y una guía; el catálogo, esta carrera; ni entorno ni productos.
  const filas = [
    { id: "informe-personal", version: 2, tipo: "personal", athlete_id: "atleta", peticion_id: null, catalogo_id: carrera.id, fecha_carrera: carrera.fecha, d7_modo: "revisar", version_borrador: null, entradas: entregado.entradas, ultima: null },
    { id: "informe-guia", version: 1, tipo: "guia", athlete_id: null, peticion_id: null, catalogo_id: carrera.id, fecha_carrera: carrera.fecha, d7_modo: "sin_d7", version_borrador: null, entradas: guia.entradas, ultima: null },
  ];
  const cliente = {
    rpc: async (fn: string) => (fn === "informes_carrera_para_prevision" ? { data: filas, error: null } : { data: null, error: { message: `en seco: ${fn}` } }),
    from: (tabla: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: tabla === "carreras_catalogo" ? carrera : null, error: null }),
      };
      return q;
    },
  } as unknown as ClienteDelServidor;

  // La previsión de VERDAD (pedida ahora) para las horas de la carrera; el «hoy» del motor, D-2.
  const r = await pasadaDeLaPrevision({
    cliente,
    secreto: "en-seco-sin-secreto-de-verdad",
    ahora: new Date(`${hoyFingido}T05:45:00Z`),
    prevision: (q) => previsionDeLaSede(ahora)(q),
    leerLoEntregado: async (id) => ({ d7_modo: "revisar", estructura: id === "informe-guia" ? guia : entregado, enmiendas: [] }),
    seco: true,
  });
  const { seco, ...cuentas } = r;
  console.log(JSON.stringify({ carrera: carrera.nombre, fecha: carrera.fecha, hoy_fingido: hoyFingido, consultado: ahora.toISOString(), ...cuentas }, null, 2));
  for (const f of seco ?? []) {
    const x = f.contenido.resumen;
    console.log(`\n── ${f.informe} · ${x.tipo} · ventana ${x.ventana ? `${x.ventana.salida}–${x.ventana.llegada} (oleada ${x.ventana.oleada})` : "carrera"} · ${x.ahora?.horas ?? 0} h`);
    for (const t of x.filas) console.log(`   ${t.clave.padEnd(12)} ${String(t.antes ?? "—").padStart(6)} → ${String(t.ahora ?? "—").padStart(6)}${t.cambia ? "  *" : ""}`);
    console.log(`   consejos: ${x.consejos.map((c) => (c.aviso ?? c.clave) + (c.menor ? " (menor, no cuenta)" : "")).join(", ") || "ninguno"} · motivos: ${x.motivos.join(", ") || "ninguno"}`);
  }
  if (SALIDA) writeFileSync(SALIDA, JSON.stringify(seco ?? [], null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
