import { describe, it, expect } from "vitest";
import { eventTypeToDistance } from "./event-type-mapping";

describe("eventTypeToDistance", () => {
  it("maps iron → ironman", () => {
    expect(eventTypeToDistance("iron")).toBe("ironman");
  });

  it("maps olimpico → olympic", () => {
    expect(eventTypeToDistance("olimpico")).toBe("olympic");
  });

  it("maps medio → 70.3", () => {
    expect(eventTypeToDistance("medio")).toBe("70.3");
  });

  it("maps sprint → sprint", () => {
    expect(eventTypeToDistance("sprint")).toBe("sprint");
  });

  it("maps otro → custom", () => {
    expect(eventTypeToDistance("otro")).toBe("custom");
  });

  it("maps null → custom", () => {
    expect(eventTypeToDistance(null)).toBe("custom");
  });

  it("maps undefined → custom", () => {
    expect(eventTypeToDistance(undefined)).toBe("custom");
  });

  it("maps unknown string → custom", () => {
    expect(eventTypeToDistance("unknown")).toBe("custom");
  });
});
