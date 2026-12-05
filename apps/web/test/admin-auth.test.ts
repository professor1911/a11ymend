import { describe, expect, it } from "vitest";
import { checkAdminAuth } from "../lib/admin-auth";

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
const base = { forwardedProto: "https", password: "s3cret:with:colons", production: true, allowHttp: false };

describe("checkAdminAuth", () => {
  it("accepts the right password with any user name", () => {
    expect(checkAdminAuth({ ...base, authorization: basic("admin", "s3cret:with:colons") })).toEqual({ ok: true });
    expect(checkAdminAuth({ ...base, authorization: basic("", "s3cret:with:colons") })).toEqual({ ok: true });
  });

  it.each([null, "", "Bearer x", basic("admin", "wrong"), basic("admin", "s3cret"), "Basic !!!"])(
    "challenges %s with 401",
    (authorization) => {
      const r = checkAdminAuth({ ...base, authorization });
      expect(r).toMatchObject({ ok: false, status: 401 });
      expect(r.ok ? "" : r.headers?.["WWW-Authenticate"]).toContain("Basic");
    },
  );

  it("is disabled (404) without ADMIN_PASSWORD", () => {
    expect(checkAdminAuth({ ...base, password: "", authorization: basic("a", "") })).toMatchObject({ status: 404 });
  });

  it("requires https in production unless allowed", () => {
    const r = { ...base, forwardedProto: "http", authorization: basic("a", base.password) };
    expect(checkAdminAuth(r)).toMatchObject({ status: 403 });
    expect(checkAdminAuth({ ...r, forwardedProto: null })).toMatchObject({ status: 403 });
    expect(checkAdminAuth({ ...r, allowHttp: true })).toEqual({ ok: true });
    expect(checkAdminAuth({ ...r, production: false })).toEqual({ ok: true });
  });
});
