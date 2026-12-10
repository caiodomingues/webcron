import { describe, expect, it } from "bun:test";
import { assertPublicCallback, isPrivateAddress } from "../core/callbackGuard";

describe("callback guard", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
  ])("treats %s as private", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(["93.184.215.14", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808"])(
    "treats %s as public",
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    }
  );

  it.each([
    "http://127.0.0.1:3333/callback",
    "http://[::1]/x",
    "http://[::ffff:127.0.0.1]/x",
    "http://169.254.169.254/latest/meta-data",
    "http://localhost:3333/callback",
  ])("rejects %s", async (url) => {
    await expect(assertPublicCallback(url)).rejects.toThrow(/non-public/);
  });

  it("accepts a public IP literal without DNS", async () => {
    await expect(assertPublicCallback("https://93.184.215.14/hook")).resolves.toBeUndefined();
  });
});
