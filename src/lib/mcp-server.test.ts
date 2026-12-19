import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { INVALID_PARAMS, INVALID_REQUEST, METHOD_NOT_FOUND, PARSE_ERROR, PROTOCOL_VERSIONS, SERVER_INFO, ToolError, describeTool, handleMcp, parseBody, type Tool } from "./mcp-server";

const ctx = { db: createMemoryDb(), email: "edo@example.com", now: new Date("2026-12-17T21:00:00Z") };

const echo: Tool = {
  name: "echo",
  title: "Echo",
  description: "Returns its input",
  inputSchema: { type: "object", properties: { text: { type: "string" } } },
  readOnly: true,
  run: async (args, c) => {
    if (args.text === "bad") throw new ToolError("bad input");
    if (args.text === "boom") throw new Error("boom");
    if (args.text === "list") return [1, 2];
    return { text: args.text, email: c.email };
  },
};

const rpc = (method: string, params?: unknown, id: unknown = 1) => ({ jsonrpc: "2.0", id, method, params });

describe("parseBody", () => {
  it("parses JSON or gives undefined", () => {
    expect(parseBody('{"a":1}')).toEqual({ a: 1 });
    expect(parseBody("{nope")).toBeUndefined();
  });
});

describe("handleMcp", () => {
  it("answers initialize with the asked version when known", async () => {
    const r = await handleMcp(rpc("initialize", { protocolVersion: "2025-06-18" }), [echo], ctx);
    expect(r).toMatchObject({ status: 200, body: { jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18", serverInfo: SERVER_INFO, capabilities: { tools: { listChanged: false } } } } });
  });

  it("answers initialize with our newest version otherwise", async () => {
    for (const params of [{ protocolVersion: "1999-01-01" }, {}, undefined]) {
      const r = await handleMcp(rpc("initialize", params), [echo], ctx);
      expect(r.body).toMatchObject({ result: { protocolVersion: PROTOCOL_VERSIONS[0] } });
    }
  });

  it("answers ping", async () => {
    expect(await handleMcp(rpc("ping", undefined, "p"), [], ctx)).toEqual({ status: 200, body: { jsonrpc: "2.0", id: "p", result: {} } });
  });

  it("accepts notifications with no answer", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, [], ctx)).toEqual({ status: 202 });
  });

  it("lists tools with their hints", async () => {
    const r = await handleMcp(rpc("tools/list"), [echo], ctx);
    expect(r.body).toMatchObject({ result: { tools: [describeTool(echo)] } });
    expect(describeTool(echo).annotations).toEqual({ title: "Echo", readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  });

  it("calls a tool and returns text and structured content", async () => {
    const r = await handleMcp(rpc("tools/call", { name: "echo", arguments: { text: "שלום" } }), [echo], ctx);
    const out = { text: "שלום", email: "edo@example.com" };
    expect(r.body).toMatchObject({ result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out } });
    expect(r.wrote).toBeUndefined();
  });

  it("marks a write so the pages refresh", async () => {
    const r = await handleMcp(rpc("tools/call", { name: "echo", arguments: { text: "x" } }), [{ ...echo, readOnly: false }], ctx);
    expect(r.wrote).toBe(true);
  });

  it("wraps a non-object result and accepts missing arguments", async () => {
    const list = await handleMcp(rpc("tools/call", { name: "echo", arguments: { text: "list" } }), [echo], ctx);
    expect(list.body).toMatchObject({ result: { structuredContent: { result: [1, 2] } } });
    const none = await handleMcp(rpc("tools/call", { name: "echo" }), [echo], ctx);
    expect(none.body).toMatchObject({ result: { structuredContent: { email: "edo@example.com" } } });
  });

  it("returns a tool error as a result the model can read", async () => {
    const r = await handleMcp(rpc("tools/call", { name: "echo", arguments: { text: "bad" } }), [echo], ctx);
    expect(r.body).toMatchObject({ result: { isError: true, content: [{ type: "text", text: "bad input" }] } });
  });

  it("lets unexpected errors through", async () => {
    await expect(handleMcp(rpc("tools/call", { name: "echo", arguments: { text: "boom" } }), [echo], ctx)).rejects.toThrow("boom");
  });

  it("refuses unknown tools and methods", async () => {
    expect((await handleMcp(rpc("tools/call", { name: "nope" }), [echo], ctx)).body).toMatchObject({ error: { code: INVALID_PARAMS } });
    expect((await handleMcp(rpc("resources/list"), [echo], ctx)).body).toMatchObject({ error: { code: METHOD_NOT_FOUND } });
  });

  it("refuses bad messages", async () => {
    expect(await handleMcp(undefined, [], ctx)).toMatchObject({ status: 400, body: { error: { code: PARSE_ERROR } } });
    for (const bad of [[rpc("ping")], { id: 1, method: "ping" }, { jsonrpc: "2.0", id: 1 }, "x", null]) {
      expect(await handleMcp(bad, [], ctx)).toMatchObject({ status: 400, body: { error: { code: INVALID_REQUEST } } });
    }
  });

});
