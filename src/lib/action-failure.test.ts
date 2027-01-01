import { describe, expect, it } from "vitest";
import { actionFailure, failureText, guardAction, isActionRequest } from "./action-failure";

const h = (o: Record<string, string>) => new Headers(o);

describe("isActionRequest", () => {
  it.each([
    ["POST", { "next-action": "abc" }, true],
    ["POST", {}, false],
    ["GET", { "next-action": "abc" }, false],
  ])("%s %j", (m, headers, want) => expect(isActionRequest(m, h(headers))).toBe(want));
});

describe("actionFailure", () => {
  it.each([
    [new Error("An unexpected response was received from the server."), "signedOut"],
    [new TypeError("Failed to fetch"), "offline"],
    ["Load failed", "offline"],
    [new Error("NetworkError when attempting to fetch resource."), "offline"],
  ])("%s", (err, want) => expect(actionFailure(err)).toBe(want));
});

it("failureText", () => {
  expect(failureText("offline")).toBe("לא נשמר · אין חיבור");
  expect(failureText("signedOut")).toBe("צריך להתחבר מחדש");
});

describe("guardAction", () => {
  type S = { values?: Record<string, string>; failure?: "offline" | "signedOut" };
  const fd = new FormData();
  fd.set("a", "1");
  const onFail = (f: FormData, failure: "offline" | "signedOut"): S => ({ values: { a: String(f.get("a")) }, failure });

  it("passes the result through", async () => {
    expect(await guardAction<S>(async () => ({ values: { a: "x" } }), onFail)({}, fd)).toEqual({ values: { a: "x" } });
  });
  it("turns a failure into state with the typed values", async () => {
    const run = guardAction<S>(async () => {
      throw new TypeError("Failed to fetch");
    }, onFail);
    expect(await run({}, fd)).toEqual({ values: { a: "1" }, failure: "offline" });
  });
  it("rethrows Next control flow", async () => {
    const err = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/x" });
    await expect(
      guardAction<S>(async () => {
        throw err;
      }, onFail)({}, fd),
    ).rejects.toBe(err);
  });
  it("handles a non-Error throw and a non-Next digest", async () => {
    const a = guardAction<S>(async () => {
      throw "boom";
    }, onFail);
    expect((await a({}, fd)).failure).toBe("offline");
    const e = Object.assign(new Error("x"), { digest: "123" });
    const b = guardAction<S>(async () => {
      throw e;
    }, onFail);
    expect((await b({}, fd)).failure).toBe("offline");
  });
});
