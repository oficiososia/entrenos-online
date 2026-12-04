// Llamar a server actions de Nexo a mano (sin navegador), con la forma que usa el cliente de Next/React:
// POST a la pagina, cabecera Next-Action: <id>, cuerpo multipart con "0" = JSON de los argumentos y "$K1" = FormData.
import { pedir, get } from "./comun.mjs";

/** ids de las acciones, leidos de la propia pagina (payload RSC: {"id":"..","bound":"$@N"} + chunk N = argumentos atados). */
export async function accionesDeLaPagina(ruta) {
  const r = await get(ruta);
  const trozos = [...r.cuerpo.matchAll(/self\.__next_f\.push\(\[1,"(.*?)"\]\)<\/script>/gs)].map((m) => { try { return JSON.parse(`"${m[1]}"`); } catch { return ""; } });
  const flight = trozos.join("");
  const chunks = Object.fromEntries([...flight.matchAll(/^([0-9a-f]+):(.*)$/gm)].map((m) => [m[1], m[2]]));
  const out = [];
  for (const m of flight.matchAll(/^[0-9a-f]+:\{"id":"([0-9a-f]+)","bound":"\$@([0-9a-f]+)"\}$/gm)) {
    let bound = null; try { bound = JSON.parse(chunks[m[2]]); } catch {}
    out.push({ id: m[1], bound });
  }
  return { html: r.cuerpo, acciones: out };
}

/** Serializa [bound..., prev, FormData] como lo hace encodeReply. `campos`: objeto o array de [k,v]. */
export async function cuerpoDeAccion(atados, campos, { prev = null } = {}) {
  const fd = new FormData();
  const pares = Array.isArray(campos) ? campos : Object.entries(campos);
  for (const [k, v] of pares) fd.append(`_1_${k}`, v);
  fd.append("0", JSON.stringify([...atados, prev, "$K1"])); // la raiz va la ULTIMA (como el cliente de React): si no, el FormData sale vacio
  const rq = new Request("http://x/", { method: "POST", body: fd });
  return { ctype: rq.headers.get("content-type"), cuerpo: Buffer.from(await rq.arrayBuffer()) };
}

/** Cuerpo sin FormData (acciones que solo reciben argumentos simples: la ficha atada). */
export async function cuerpoSimple(args) {
  const fd = new FormData();
  fd.append("0", JSON.stringify(args));
  const rq = new Request("http://x/", { method: "POST", body: fd });
  return { ctype: rq.headers.get("content-type"), cuerpo: Buffer.from(await rq.arrayBuffer()) };
}

export async function llamar(ruta, id, { ctype, cuerpo }, cabeceras = {}) {
  const r = await pedir("POST", ruta, { cabeceras: { "next-action": id, "content-type": ctype, "content-length": String(cuerpo.length), accept: "text/x-component", origin: `http://127.0.0.1:3401`, host: "127.0.0.1:3401", ...cabeceras }, cuerpo });
  return { ...r, redirect: r.cabeceras["x-action-redirect"] ?? null, location: r.cabeceras["location"] ?? null };
}

/** La hora firmada de una carrera: pide la pagina y lee el campo oculto. */
export async function horaFirmadaDe(ruta, extra = {}) {
  const r = await get(ruta, extra);
  const m = /name="abierto_en" value="([^"]*)"/.exec(r.cuerpo);
  return m ? m[1] : null;
}
