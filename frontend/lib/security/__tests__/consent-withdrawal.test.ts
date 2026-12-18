/** @jest-environment jsdom */

import { auditLogger } from "../auditLogger";
import {
  checkPermission,
  getActiveGrants,
  grantConsent,
  revokeConsent,
} from "../permissionModel";

jest.mock("../auditLogger", () => ({
  auditLogger: { logEvent: jest.fn().mockResolvedValue(undefined) },
}));

describe("optional consent withdrawal", () => {
  const context = { actor: "consumer", role: "consumer" as const };

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    jest.mocked(auditLogger.logEvent).mockResolvedValue({
      id: "audit-test", timestamp: "2026-12-18T00:00:00Z",
      actor: "owner", category: "auth", action: "test", severity: "info",
      details: "", previousHash: "genesis", chainHash: "test-hash",
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it("removes the grant and suppresses subsequent consent-dependent access", async () => {
    await grantConsent("owner", "consumer", ["read:certificate", "read:analytics"]);
    expect(checkPermission(context, "view:certificate").allowed).toBe(true);
    expect(checkPermission(context, "view:analytics").allowed).toBe(true);

    localStorage.setItem("unrelated-draft", "keep");
    await revokeConsent("owner", "consumer");

    expect(getActiveGrants("consumer")).toEqual([]);
    expect(JSON.parse(localStorage.getItem("sv_consent_grants")!)).toEqual([]);
    expect(checkPermission(context, "view:certificate").allowed).toBe(false);
    expect(checkPermission(context, "view:analytics").allowed).toBe(false);
    expect(localStorage.getItem("unrelated-draft")).toBe("keep");
  });

  it("preserves grants for other recipients and allows repeated withdrawal", async () => {
    await grantConsent("owner", "consumer", ["read:certificate"]);
    await grantConsent("owner", "other", ["read:certificate"]);
    await revokeConsent("owner", "consumer");
    await revokeConsent("owner", "consumer");
    expect(getActiveGrants("consumer")).toEqual([]);
    expect(getActiveGrants("other")).toHaveLength(1);
  });

  it("reports a storage failure and succeeds when the caller retries", async () => {
    await grantConsent("owner", "consumer", ["read:certificate"]);
    const write = jest.spyOn(Storage.prototype, "setItem");
    write.mockImplementationOnce(() => { throw new Error("storage unavailable"); });

    await expect(revokeConsent("owner", "consumer")).rejects.toThrow("storage unavailable");
    expect(getActiveGrants("consumer")).toHaveLength(1);
    expect(auditLogger.logEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "consent_revoked" }),
    );

    await revokeConsent("owner", "consumer");
    expect(getActiveGrants("consumer")).toEqual([]);
    expect(checkPermission(context, "view:certificate").allowed).toBe(false);
  });

  it("keeps withdrawal effective after audit failure and permits an audit retry", async () => {
    await grantConsent("owner", "consumer", ["read:certificate"]);
    jest.mocked(auditLogger.logEvent).mockRejectedValueOnce(new Error("audit unavailable"));

    await expect(revokeConsent("owner", "consumer")).rejects.toThrow("audit unavailable");
    expect(getActiveGrants("consumer")).toEqual([]);
    expect(checkPermission(context, "view:certificate").allowed).toBe(false);

    await revokeConsent("owner", "consumer");
    expect(auditLogger.logEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "consent_revoked", actor: "owner" }),
    );
  });
});
