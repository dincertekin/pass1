import { describe, expect, it } from "vitest";
import { parseServerAddress } from "./server-address";

describe("Checking a server address", () => {
  it("accepts an https address and keeps only its origin", () => {
    expect(parseServerAddress(" https://pass1.example.com/vault/ ")).toEqual({ url: "https://pass1.example.com" });
  });

  it("adds https:// when someone types only the host", () => {
    expect(parseServerAddress("pass1.example.com")).toEqual({ url: "https://pass1.example.com" });
  });

  it("refuses plain http, except for this computer during development", () => {
    expect(parseServerAddress("http://pass1.example.com")).toEqual({ problem: "notHttps" });
    expect(parseServerAddress("http://localhost:3000")).toEqual({ url: "http://localhost:3000" });
  });

  it("refuses what isn't a web address, and addresses carrying a username or password", () => {
    expect(parseServerAddress("not a url")).toEqual({ problem: "notUrl" });
    expect(parseServerAddress("https://ada:secret@pass1.example.com")).toEqual({ problem: "notUrl" });
    expect(parseServerAddress("ftp://pass1.example.com")).toEqual({ problem: "notHttps" });
  });
});
