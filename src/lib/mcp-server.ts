import type { Db } from "@/lib/db";

/*
 * The MCP protocol over streamable HTTP, stateless: every POST is one JSON-RPC message and gets
 * one JSON answer (no sessions, no streams), which fits Cloud Run scaling to zero.
 */

export const PROTOCOL_VERSIONS: readonly string[] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER_INFO = { name: "home-app", title: "בית", version: "1" };
export const INSTRUCTIONS =
  "The home app of Edo and Dafna (Hebrew, Israel). Item and meal names are Hebrew; keep them in Hebrew. " +
  "Read before you write, and never add things the person did not ask for.";

export type ToolContext = { db: Db; email: string; now: Date };
export type JsonSchema = { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  readOnly: boolean;
  run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;
};

/** Thrown by a tool for a problem the caller can fix (bad input, unknown id). */
export class ToolError extends Error {}

/** `wrote` is true after a tool that changes data, so the route can refresh the pages. */
export type RpcReply = { status: number; body?: unknown; wrote?: boolean };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
type Id = string | number | null;
const ok = (id: Id, result: unknown): RpcReply => ({ status: 200, body: { jsonrpc: "2.0", id, result } });
const err = (id: Id, code: number, message: string, status = 200): RpcReply => ({ status, body: { jsonrpc: "2.0", id, error: { code, message } } });

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;

/** How a tool looks in tools/list. */
export function describeTool(tool: Tool) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: { title: tool.title, readOnlyHint: tool.readOnly, destructiveHint: false, openWorldHint: false },
  };
}

/** Parse the raw body. Undefined when it is not JSON. */
export function parseBody(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** Handle one JSON-RPC message. */
export async function handleMcp(message: unknown, tools: readonly Tool[], ctx: ToolContext): Promise<RpcReply> {
  if (message === undefined) return err(null, PARSE_ERROR, "Parse error", 400);
  if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return err(null, INVALID_REQUEST, "Invalid request: one JSON-RPC 2.0 message per POST", 400);
  }
  // A notification (no id) or a response to us: nothing to answer.
  if (!("id" in message)) return { status: 202 };
  const id = message.id as Id;
  const params = isObject(message.params) ? message.params : {};

  switch (message.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: tools.map(describeTool) });
    case "tools/call": {
      const tool = tools.find((t) => t.name === params.name);
      if (!tool) return err(id, INVALID_PARAMS, `Unknown tool: ${String(params.name)}`);
      const args = isObject(params.arguments) ? params.arguments : {};
      try {
        const out = await tool.run(args, ctx);
        const reply = ok(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: isObject(out) ? out : { result: out } });
        return tool.readOnly ? reply : { ...reply, wrote: true };
      } catch (e) {
        if (e instanceof ToolError) return ok(id, { content: [{ type: "text", text: e.message }], isError: true });
        throw e;
      }
    }
    default:
      return err(id, METHOD_NOT_FOUND, `Method not found: ${message.method}`);
  }
}
