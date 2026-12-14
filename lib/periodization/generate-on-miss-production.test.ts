/**
 * R2-M2 (auditoría ronda 2): el relleno de la foto (PATH B) mira la cuota de IA
 * ANTES DE CADA generación, solo con la bandera `AI_CUOTA_TODAS` encendida.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const cuota = vi.hoisted(() => ({ encendida: false, agotada: false, llamadas: 0 }));
vi.mock("@/lib/ai/cuota", () => ({
  cuotaEnTodasLasEntradas: () => cuota.encendida,
  errorSiCuotaAgotada: async () => {
    cuota.llamadas++;
    return cuota.agotada ? "agotada" : null;
  },
}));

import { conCuotaDeIA } from "./generate-on-miss-production";

const sesion = { structure: { steps: [] } } as never;
const pedido = {} as never;

function clienteCon(userId: string | null) {
  const getUser = vi.fn(async () => ({ data: { user: userId ? { id: userId } : null } }));
  return { sb: { auth: { getUser } } as never, getUser };
}

afterEach(() => Object.assign(cuota, { encendida: false, agotada: false, llamadas: 0 }));

describe("conCuotaDeIA", () => {
  it("bandera apagada: genera como antes, sin mirar la cuota ni el usuario", async () => {
    const { sb, getUser } = clienteCon("coach-1");
    const generar = vi.fn(async () => sesion);
    await expect(conCuotaDeIA(sb, generar)(pedido)).resolves.toBe(sesion);
    expect(getUser).not.toHaveBeenCalled();
    expect(cuota.llamadas).toBe(0);
  });

  it("bandera encendida: mira la cuota en CADA generación y lee el usuario una vez", async () => {
    cuota.encendida = true;
    const { sb, getUser } = clienteCon("coach-1");
    const generar = vi.fn(async () => sesion);
    const g = conCuotaDeIA(sb, generar);
    await g(pedido);
    await g(pedido);
    expect(cuota.llamadas).toBe(2);
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it("cuota agotada o sin usuario: declina (null) sin llamar al generador", async () => {
    cuota.encendida = true;
    cuota.agotada = true;
    const generar = vi.fn(async () => sesion);
    await expect(conCuotaDeIA(clienteCon("coach-1").sb, generar)(pedido)).resolves.toBeNull();
    cuota.agotada = false;
    await expect(conCuotaDeIA(clienteCon(null).sb, generar)(pedido)).resolves.toBeNull();
    expect(generar).not.toHaveBeenCalled();
  });
});
