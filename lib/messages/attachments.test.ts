import { describe, expect, it } from "vitest";

import {
  ATTACHMENT_MAX_BYTES,
  attachmentKindForMime,
  attachmentLabel,
  attachmentProblem,
  buildAttachmentPath,
  fitWithin,
  formatDuration,
  isPathInAthleteFolder,
  normalizeAttachmentMime,
  pickRecorderMime,
} from "@/lib/messages/attachments";
import { messageAttachmentSchema } from "@/lib/messages/schemas";
import { buildInbox, messageSummary, parseMessageRow } from "@/lib/messages/types";

const ATHLETE = "22222222-2222-4222-8222-222222222222";
const FILE = "33333333-3333-4333-8333-333333333333";

describe("normalizeAttachmentMime", () => {
  it("quita los parámetros de codec que añade MediaRecorder", () => {
    expect(normalizeAttachmentMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAttachmentMime("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(normalizeAttachmentMime("IMAGE/JPEG")).toBe("image/jpeg");
  });
  it("rechaza lo que no es de la lista", () => {
    expect(normalizeAttachmentMime("video/mp4")).toBeNull();
    expect(normalizeAttachmentMime("")).toBeNull();
  });
});

describe("rutas", () => {
  it("construye <athlete>/<uuid>.<ext> con las extensiones del contrato", () => {
    expect(buildAttachmentPath(ATHLETE, FILE, "image/jpeg")).toBe(`${ATHLETE}/${FILE}.jpg`);
    expect(buildAttachmentPath(ATHLETE, FILE, "audio/mp4")).toBe(`${ATHLETE}/${FILE}.m4a`);
    expect(buildAttachmentPath(ATHLETE, FILE, "audio/webm")).toBe(`${ATHLETE}/${FILE}.webm`);
    expect(buildAttachmentPath(ATHLETE, FILE, "video/mp4")).toBeNull();
  });

  it("solo acepta paths dentro de la carpeta de ESE atleta", () => {
    expect(isPathInAthleteFolder(`${ATHLETE}/${FILE}.jpg`, ATHLETE)).toBe(true);
    expect(isPathInAthleteFolder(`${ATHLETE}/${FILE}.m4a`, ATHLETE)).toBe(true);
    expect(isPathInAthleteFolder(`otro/${FILE}.jpg`, ATHLETE)).toBe(false);
    expect(isPathInAthleteFolder(`${ATHLETE}/../${FILE}.jpg`, ATHLETE)).toBe(false);
    expect(isPathInAthleteFolder(`${ATHLETE}/sub/${FILE}.jpg`, ATHLETE)).toBe(false);
    expect(isPathInAthleteFolder(`${ATHLETE}/x.jpg`, ATHLETE)).toBe(false);
  });
});

describe("kind, etiquetas y duración", () => {
  it("kind por mime", () => {
    expect(attachmentKindForMime("image/heic")).toBe("image");
    expect(attachmentKindForMime("audio/aac")).toBe("audio");
    expect(attachmentKindForMime("text/plain")).toBeNull();
  });
  it("etiquetas y duración", () => {
    expect(attachmentLabel("image")).toBe("📷 Foto");
    expect(attachmentLabel("audio")).toBe("🎤 Audio");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(0)).toBe("0:00");
  });
  it("attachmentProblem: tipo, vacío y 10 MB", () => {
    expect(attachmentProblem({ mime: "image/jpeg", bytes: 1000 })).toBeNull();
    expect(attachmentProblem({ mime: "video/mp4", bytes: 1000 })).not.toBeNull();
    expect(attachmentProblem({ mime: "image/jpeg", bytes: 0 })).not.toBeNull();
    expect(attachmentProblem({ mime: "image/jpeg", bytes: ATTACHMENT_MAX_BYTES + 1 })).not.toBeNull();
    expect(attachmentProblem({ mime: "image/jpeg", bytes: ATTACHMENT_MAX_BYTES })).toBeNull();
  });
});

describe("fitWithin", () => {
  it("reduce el lado largo a 1600 conservando la proporción", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });
  it("no agranda", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("pickRecorderMime", () => {
  it("Safari/iPad: mp4", () => {
    expect(pickRecorderMime((t) => t === "audio/mp4")).toEqual({
      recorderType: "audio/mp4",
      mime: "audio/mp4",
    });
  });
  it("Chrome: webm con codec, normalizado a audio/webm", () => {
    expect(pickRecorderMime((t) => t.startsWith("audio/webm"))).toEqual({
      recorderType: "audio/webm;codecs=opus",
      mime: "audio/webm",
    });
  });
  it("nada soportado → null", () => {
    expect(pickRecorderMime(() => false)).toBeNull();
  });
});

describe("messageAttachmentSchema (validación del servidor)", () => {
  const ok = { path: `${ATHLETE}/${FILE}.m4a`, kind: "audio", mime: "audio/mp4", bytes: 5000, durationS: 12 };

  it("acepta un audio válido y una foto sin duración", () => {
    expect(messageAttachmentSchema.safeParse(ok).success).toBe(true);
    expect(
      messageAttachmentSchema.safeParse({
        path: `${ATHLETE}/${FILE}.jpg`,
        kind: "image",
        mime: "image/jpeg",
        bytes: 5000,
      }).success,
    ).toBe(true);
  });

  it("rechaza mime fuera de lista, >10 MB, kind que no casa y duración en foto", () => {
    expect(messageAttachmentSchema.safeParse({ ...ok, mime: "video/mp4" }).success).toBe(false);
    expect(messageAttachmentSchema.safeParse({ ...ok, bytes: ATTACHMENT_MAX_BYTES + 1 }).success).toBe(false);
    expect(messageAttachmentSchema.safeParse({ ...ok, bytes: 0 }).success).toBe(false);
    expect(messageAttachmentSchema.safeParse({ ...ok, kind: "image" }).success).toBe(false);
    expect(
      messageAttachmentSchema.safeParse({ ...ok, kind: "image", mime: "image/png", durationS: 3 }).success,
    ).toBe(false);
  });
});

describe("filas con adjunto", () => {
  const base = {
    id: "m1",
    athlete_id: ATHLETE,
    sender_role: "coach",
    body: "",
    created_at: "2026-11-01T10:00:00Z",
  };

  it("parseMessageRow lee el adjunto; sin columnas, todo null (filas viejas)", () => {
    const withAtt = parseMessageRow({
      ...base,
      attachment_path: `${ATHLETE}/${FILE}.jpg`,
      attachment_kind: "image",
      attachment_mime: "image/jpeg",
      attachment_bytes: 1234,
      attachment_duration_s: null,
    });
    expect(withAtt?.attachment_kind).toBe("image");
    expect(withAtt?.attachment_bytes).toBe(1234);

    const old = parseMessageRow({ ...base, body: "hola" });
    expect(old?.attachment_path).toBeNull();
    expect(old?.attachment_kind).toBeNull();
  });

  it("un adjunto a medias (kind desconocido) se descarta entero", () => {
    const m = parseMessageRow({ ...base, attachment_path: "x/y.jpg", attachment_kind: "video" });
    expect(m?.attachment_path).toBeNull();
  });

  it("messageSummary: texto si hay, si no la etiqueta", () => {
    expect(messageSummary({ body: "hola", attachment_kind: "image" })).toBe("hola");
    expect(messageSummary({ body: "", attachment_kind: "audio" })).toBe("🎤 Audio");
    expect(messageSummary({ body: "", attachment_kind: null })).toBe("");
  });

  it("buildInbox: un último mensaje de solo adjunto no se lee como «sin mensajes»", () => {
    const [entry] = buildInbox(
      [
        {
          athlete_id: ATHLETE,
          last_body: "",
          last_at: "2026-11-01T10:00:00Z",
          last_sender_role: "athlete",
          last_assignment_id: null,
          last_broadcast_id: null,
          unread_count: 1,
          total_count: 3,
        },
      ],
      [{ id: ATHLETE, name: "Ana", hasAccount: true }],
    );
    expect(entry.lastBody).toBe("📎 Adjunto");
  });
});
