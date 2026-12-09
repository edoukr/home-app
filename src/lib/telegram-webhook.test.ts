import { describe, expect, it, vi } from "vitest";
import { handleTelegramWebhook, slimUpdate, webhookSecret } from "@/lib/telegram-webhook";

const env = { TELEGRAM_BOT_TOKEN: "123:abc", GITHUB_DISPATCH_TOKEN: "ghp_x" };
const tap = (data = "ok:42") => ({
  update_id: 7,
  callback_query: { id: "cb1", data, from: { id: 5 }, message: { message_id: 9, chat: { id: 555 }, text: "long" } },
});
const reply = {
  update_id: 8,
  message: { message_id: 10, text: "רק בלי צבע", chat: { id: 555 }, reply_to_message: { text: "שאלה\nhttps://github.com/edoukr/home-app/issues/42" } },
};

function fakeFetch(status = 204) {
  return vi.fn(async (url: string) => new Response(null, { status: url.includes("api.github.com") ? status : 200 }));
}

describe("webhookSecret", () => {
  it("is a stable hex digest of the bot token", async () => {
    const s = await webhookSecret("123:abc");
    expect(s).toMatch(/^[0-9a-f]{64}$/);
    expect(await webhookSecret("123:abc")).toBe(s);
    expect(await webhookSecret("123:abd")).not.toBe(s);
  });
});

describe("slimUpdate", () => {
  it("keeps a button tap and drops the rest of the message", () => {
    expect(slimUpdate(tap())).toEqual({
      update_id: 7,
      callback_query: { id: "cb1", data: "ok:42", message: { message_id: 9, chat: { id: 555 } } },
    });
  });

  it("keeps a reply to one of our questions", () => {
    expect(slimUpdate(reply)?.message).toEqual({
      message_id: 10,
      text: "רק בלי צבע",
      chat: { id: 555 },
      reply_to_message: { text: "שאלה\nhttps://github.com/edoukr/home-app/issues/42" },
    });
  });

  it.each([
    ["no body", null],
    ["other button", tap("hello")],
    ["tap without id", { callback_query: { data: "ok:1" } }],
    ["tap without data", { callback_query: { id: "c" } }],
    ["plain message", { message: { text: "hi", chat: { id: 1 } } }],
    ["reply to something else", { message: { text: "hi", reply_to_message: { text: "no link" } } }],
    ["sticker reply", { message: { reply_to_message: { text: "/issues/4" } } }],
  ])("ignores %s", (_, raw) => expect(slimUpdate(raw)).toBeNull());

  it("keeps a reply even with missing fields, and caps long text", () => {
    const out = slimUpdate({ message: { text: "x".repeat(5000), reply_to_message: { text: "/issues/4" } } });
    expect(out?.message?.text).toHaveLength(4000);
    expect(slimUpdate({ callback_query: { id: "c", data: "no:3" } })?.callback_query?.message).toEqual({ message_id: undefined, chat: { id: undefined } });
  });
});

describe("handleTelegramWebhook", () => {
  it("answers the tap at once and starts the queue with the update", async () => {
    const f = fakeFetch();
    const status = await handleTelegramWebhook(tap(), await webhookSecret("123:abc"), env, f);
    expect(status).toBe(200);
    const [answerUrl, answerInit] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(answerUrl).toBe("https://api.telegram.org/bot123:abc/answerCallbackQuery");
    expect(JSON.parse(answerInit.body as string)).toEqual({ callback_query_id: "cb1", text: "✅ התקבל, נכנס לתור" });
    const [url, init] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/edoukr/home-app/actions/workflows/build-queue.yml/dispatches");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer ghp_x");
    const body = JSON.parse(init.body as string);
    expect(body.ref).toBe("main");
    expect(JSON.parse(body.inputs.update).callback_query.data).toBe("ok:42");
  });

  it("says closed for ❌", async () => {
    const f = fakeFetch();
    await handleTelegramWebhook(tap("no:42"), await webhookSecret("123:abc"), env, f);
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).text).toBe("❌ התקבל, נסגר");
  });

  it("passes a reply on without a tap answer, using test bases", async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const e = { ...env, GITHUB_API_BASE: "http://gh", TELEGRAM_API_BASE: "http://tg" };
    expect(await handleTelegramWebhook(reply, await webhookSecret("123:abc"), e, f)).toBe(200);
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe("http://gh/repos/edoukr/home-app/actions/workflows/build-queue.yml/dispatches");
  });

  it("rejects a wrong or missing secret", async () => {
    const f = fakeFetch();
    expect(await handleTelegramWebhook(tap(), "nope", env, f)).toBe(401);
    expect(await handleTelegramWebhook(tap(), null, env, f)).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });

  it("is off until the tokens are set", async () => {
    const f = fakeFetch();
    expect(await handleTelegramWebhook(tap(), "x", {}, f)).toBe(503);
    const s = await webhookSecret("123:abc");
    expect(await handleTelegramWebhook(tap(), s, { ...env, GITHUB_DISPATCH_TOKEN: "unset" }, f)).toBe(503);
  });

  it("ignores updates it doesn't need", async () => {
    const f = fakeFetch();
    expect(await handleTelegramWebhook({ message: { text: "hi" } }, await webhookSecret("123:abc"), env, f)).toBe(200);
    expect(f).not.toHaveBeenCalled();
  });

  it("asks Telegram to retry when GitHub fails, and survives a failed tap answer", async () => {
    const s = await webhookSecret("123:abc");
    expect(await handleTelegramWebhook(tap(), s, env, fakeFetch(500))).toBe(502);
    const throws = vi.fn(async () => {
      throw new Error("down");
    });
    expect(await handleTelegramWebhook(tap(), s, env, throws)).toBe(502);
  });
});
