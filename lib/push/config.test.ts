import { describe, expect, it } from "vitest";

import { readVapidConfig } from "@/lib/push/config";

const FULL = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "pub",
  VAPID_PRIVATE_KEY: "priv",
  VAPID_SUBJECT: "mailto:coach@example.com",
};

describe("readVapidConfig", () => {
  it("devuelve la configuración cuando están las tres", () => {
    expect(readVapidConfig(FULL)).toEqual({
      publicKey: "pub",
      privateKey: "priv",
      subject: "mailto:coach@example.com",
    });
  });

  it("acepta una URL https como contacto", () => {
    expect(readVapidConfig({ ...FULL, VAPID_SUBJECT: "https://entrenos.example" })).not.toBeNull();
  });

  it.each(["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"])(
    "sin %s → null (no envía, no rompe)",
    (key) => {
      expect(readVapidConfig({ ...FULL, [key]: undefined })).toBeNull();
      expect(readVapidConfig({ ...FULL, [key]: "  " })).toBeNull();
    },
  );

  it("un contacto que no es mailto: ni https: → null", () => {
    expect(readVapidConfig({ ...FULL, VAPID_SUBJECT: "coach@example.com" })).toBeNull();
  });
});
