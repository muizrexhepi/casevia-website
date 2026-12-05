import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendProvider } from "../lib/crm/email-provider";

afterEach(() => vi.unstubAllGlobals());
describe("Resend transport", () => {
  it("sends the approved content with Zoho reply routing and a stable idempotency key", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "controlled-message" }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const request = {
      from: "Muiz Rexhepi <mail@example.test>",
      to: "owner@example.test",
      replyTo: "inbox@example.test",
      subject: "Requested project reply",
      text: "Exact approved body",
      idempotencyKey: "crm/test/2",
    };
    await expect(new ResendProvider("test-key").send(request)).resolves.toEqual(
      { id: "controlled-message" },
    );
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const headers = new Headers(options.headers);
    expect(headers.get("idempotency-key")).toBe(request.idempotencyKey);
    expect(JSON.parse(options.body)).toEqual({
      from: request.from,
      to: request.to,
      reply_to: request.replyTo,
      subject: request.subject,
      text: request.text,
    });
  });
});
