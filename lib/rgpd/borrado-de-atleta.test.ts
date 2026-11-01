import { describe, expect, it, vi } from "vitest";

import {
  RUTAS_POR_LOTE,
  borrarAtletaPorCompleto,
  leerFicheros,
  leerResultadoDelBorrado,
  lotesPorBucket,
  type ClienteDelBorrado,
} from "./borrado-de-atleta";

const ATLETA = "10000000-0000-0000-0000-000000000001";

function clienteFalso(
  rpc: { data: unknown; error: { message: string; code?: string } | null },
  fallaStorage: string[] = [],
) {
  const removes: Array<{ bucket: string; paths: string[] }> = [];
  const rpcs: Array<{ fn: string; args?: Record<string, unknown> }> = [];
  const cliente: ClienteDelBorrado = {
    rpc: (fn, args) => {
      rpcs.push({ fn, args });
      return Promise.resolve(rpc);
    },
    storage: {
      from: (bucket) => ({
        remove: (paths) => {
          removes.push({ bucket, paths });
          return Promise.resolve({ data: null, error: fallaStorage.includes(bucket) ? { message: "caído" } : null });
        },
      }),
    },
  };
  return { cliente, removes, rpcs };
}

const RESPUESTA = {
  athlete_id: ATLETA,
  borrado: true,
  usuario: "borrado",
  ficheros: [
    { bucket: "chat-adjuntos", path: `${ATLETA}/a.jpg` },
    { bucket: "chat-adjuntos", path: `${ATLETA}/b.m4a` },
    { bucket: "athlete-photos", path: `coach/${ATLETA}/avatar.jpg` },
  ],
};

describe("qué se borra", () => {
  it("lee los ficheros válidos y descarta lo que no tiene forma o es de otro bucket", () => {
    expect(
      leerFicheros([
        { bucket: "chat-adjuntos", path: "x/1.jpg" },
        { bucket: "strength-media", path: "y.jpg" },
        { bucket: "athlete-photos", path: "" },
        null,
        "texto",
      ]),
    ).toEqual([{ bucket: "chat-adjuntos", path: "x/1.jpg" }]);
    expect(leerFicheros(null)).toEqual([]);
  });

  it("un resultado sin `borrado: true` no es un borrado", () => {
    expect(leerResultadoDelBorrado({ ...RESPUESTA, borrado: false })).toBeNull();
    expect(leerResultadoDelBorrado(null)).toBeNull();
    expect(leerResultadoDelBorrado({ ...RESPUESTA, usuario: "raro" })?.usuario).toBe("sin_usuario");
    expect(leerResultadoDelBorrado({ ...RESPUESTA, usuario: "conservado_entrenador" })?.usuario).toBe(
      "conservado_entrenador",
    );
  });

  it("agrupa por bucket, sin repetidos y en lotes", () => {
    const muchos = Array.from({ length: RUTAS_POR_LOTE + 5 }, (_, i) => ({
      bucket: "chat-adjuntos" as const,
      path: `${ATLETA}/${i}.jpg`,
    }));
    const lotes = lotesPorBucket([...muchos, muchos[0]!, { bucket: "athlete-photos", path: "c/a/avatar.png" }]);
    expect(lotes.map((l) => [l.bucket, l.paths.length])).toEqual([
      ["chat-adjuntos", RUTAS_POR_LOTE],
      ["chat-adjuntos", 5],
      ["athlete-photos", 1],
    ]);
  });
});

describe("borrarAtletaPorCompleto", () => {
  it("llama a la RPC y quita los ficheros de cada bucket por la API de Storage", async () => {
    const { cliente, removes, rpcs } = clienteFalso({ data: RESPUESTA, error: null });
    const r = await borrarAtletaPorCompleto(cliente, ATLETA);
    expect(rpcs).toEqual([{ fn: "rgpd_borrar_atleta", args: { p_athlete_id: ATLETA } }]);
    expect(removes).toEqual([
      { bucket: "chat-adjuntos", paths: [`${ATLETA}/a.jpg`, `${ATLETA}/b.m4a`] },
      { bucket: "athlete-photos", paths: [`coach/${ATLETA}/avatar.jpg`] },
    ]);
    expect(r).toMatchObject({ ok: true, ficherosPendientes: 0, resultado: { usuario: "borrado" } });
  });

  it("si la RPC falla no toca Storage (no se ha borrado nada)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { cliente, removes } = clienteFalso({ data: null, error: { message: "sin permiso", code: "42501" } });
    expect(await borrarAtletaPorCompleto(cliente, ATLETA)).toEqual({ ok: false, motivo: "sin_permiso" });
    expect(removes).toEqual([]);
    const otro = clienteFalso({ data: null, error: { message: "función no existe", code: "PGRST202" } });
    expect(await borrarAtletaPorCompleto(otro.cliente, ATLETA)).toEqual({ ok: false, motivo: "fallo" });
  });

  it("si Storage falla, el borrado vale y cuenta los ficheros que quedan para el cron", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { cliente } = clienteFalso({ data: RESPUESTA, error: null }, ["chat-adjuntos"]);
    expect(await borrarAtletaPorCompleto(cliente, ATLETA)).toMatchObject({ ok: true, ficherosPendientes: 2 });
  });
});
