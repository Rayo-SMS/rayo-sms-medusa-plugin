import { describe, expect, it } from "vitest";
import {
  lowCreditThresholdOf,
  sendFromAdminOf,
  signingSecretsOf,
  type RayoSmsPluginOptions,
} from "../src/modules/rayo-sms/options";

describe("signingSecretsOf", () => {
  it("takes one secret, or both while one replaces the other", () => {
    expect(signingSecretsOf({ callbackSigningSecret: "new" })).toEqual(["new"]);
    expect(signingSecretsOf({ callbackSigningSecret: ["old", "new"] })).toEqual(["old", "new"]);
  });

  it("leaves out a space or a line break that was copied with the secret", () => {
    expect(signingSecretsOf({ callbackSigningSecret: ["old\n", " new"] })).toEqual(["old", "new"]);
  });

  it("gives none when the option is not set", () => {
    expect(signingSecretsOf(undefined)).toEqual([]);
    expect(signingSecretsOf({})).toEqual([]);
  });

  it.each([[""], [" "], [[]], [["old", ""]], [null], [42]])("rejects %j", (secret) => {
    const options = { callbackSigningSecret: secret } as unknown as RayoSmsPluginOptions;
    expect(() => signingSecretsOf(options)).toThrow("'callbackSigningSecret' option must be");
  });
});

describe("lowCreditThresholdOf", () => {
  it("is 100 credits, unless the store gives its own", () => {
    expect(lowCreditThresholdOf(undefined)).toBe(100);
    expect(lowCreditThresholdOf({ lowCreditThreshold: 0 })).toBe(0);
  });

  it.each(["500", -1, NaN])("rejects %j", (lowCreditThreshold) => {
    const options = { lowCreditThreshold } as RayoSmsPluginOptions;
    expect(() => lowCreditThresholdOf(options)).toThrow("'lowCreditThreshold' option");
  });
});

describe("sendFromAdminOf", () => {
  it("is off, unless the store turns it on", () => {
    expect(sendFromAdminOf(undefined)).toBe(false);
    expect(sendFromAdminOf({ sendFromAdmin: true })).toBe(true);
  });

  it.each(["true", "false", 1])("rejects %j", (sendFromAdmin) => {
    const options = { sendFromAdmin } as unknown as RayoSmsPluginOptions;
    expect(() => sendFromAdminOf(options)).toThrow("'sendFromAdmin' option");
  });
});
