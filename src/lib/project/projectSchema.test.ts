import { describe, expect, it } from "vitest";
import { MAX_PROJECT_NAME_LENGTH, validateProjectName } from "./projectSchema";

describe("validateProjectName", () => {
  it("accepts normal cross-OS project names", () => {
    expect(validateProjectName("The Fog at Harbor's Edge")).toBeNull();
    expect(validateProjectName("Book 1 - Draft (2026)")).toBeNull();
    expect(validateProjectName("Café & Résumé")).toBeNull();
  });

  it("rejects empty or whitespace-only names", () => {
    expect(validateProjectName("")).toBeTruthy();
    expect(validateProjectName("   ")).toBeTruthy();
  });

  it("rejects characters illegal in folder names across OSes", () => {
    for (const ch of ["<", ">", ":", '"', "/", "\\", "|", "?", "*"]) {
      expect(validateProjectName(`My${ch}Project`)).toBeTruthy();
    }
    expect(validateProjectName("Bad\u0000Name")).toBeTruthy();
  });

  it("rejects leading or trailing periods", () => {
    expect(validateProjectName(".hidden")).toBeTruthy();
    expect(validateProjectName("trailing.")).toBeTruthy();
    expect(validateProjectName("..")).toBeTruthy();
    expect(validateProjectName("Dr. Jekyll")).toBeNull();
  });

  it("rejects Windows reserved device names", () => {
    expect(validateProjectName("CON")).toBeTruthy();
    expect(validateProjectName("nul")).toBeTruthy();
    expect(validateProjectName("COM1")).toBeTruthy();
    expect(validateProjectName("LPT9.txt")).toBeTruthy();
    expect(validateProjectName("Context")).toBeNull();
  });

  it("enforces maximum length", () => {
    expect(validateProjectName("a".repeat(MAX_PROJECT_NAME_LENGTH))).toBeNull();
    expect(validateProjectName("a".repeat(MAX_PROJECT_NAME_LENGTH + 1))).toBeTruthy();
  });
});
