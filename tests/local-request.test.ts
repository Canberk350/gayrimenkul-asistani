import { describe, expect, it } from "vitest";
import { isLocalRequest } from "../src/lib/local-request";

const h = (entries: Record<string, string>) => new Headers(entries);

describe("isLocalRequest", () => {
  it("allows the page's own requests", () => {
    expect(isLocalRequest("GET", h({ host: "127.0.0.1:3210" }))).toBe(true);
    expect(isLocalRequest("POST", h({ host: "127.0.0.1:3210", origin: "http://127.0.0.1:3210" }))).toBe(true);
    expect(isLocalRequest("POST", h({ host: "localhost:3210", origin: "http://localhost:3210" }))).toBe(true);
  });

  it("blocks another web site calling the local API", () => {
    expect(isLocalRequest("POST", h({ host: "127.0.0.1:3210", origin: "https://evil.example" }))).toBe(false);
    expect(isLocalRequest("GET", h({ host: "127.0.0.1:3210", origin: "https://evil.example" }))).toBe(false);
  });

  it("blocks DNS rebinding (foreign Host header)", () => {
    expect(isLocalRequest("GET", h({ host: "evil.example:3210" }))).toBe(false);
    expect(isLocalRequest("POST", h({ host: "evil.example:3210", origin: "http://evil.example:3210" }))).toBe(false);
  });

  it("requires an Origin on state-changing requests", () => {
    expect(isLocalRequest("POST", h({ host: "127.0.0.1:3210" }))).toBe(false);
  });

  it("rejects a different local port and a missing Host", () => {
    expect(isLocalRequest("POST", h({ host: "127.0.0.1:3210", origin: "http://127.0.0.1:8080" }))).toBe(false);
    expect(isLocalRequest("GET", h({}))).toBe(false);
  });
});
