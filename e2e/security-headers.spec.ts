import { expect, test } from "@playwright/test";

test.describe("HTTP-заголовки безопасности", () => {
  test("HTML-страницы ограничивают встраивание, источники и раскрытие Referer", async ({
    request,
  }) => {
    const response = await request.get("/");
    expect(response.ok()).toBe(true);

    const headers = response.headers();
    const contentSecurityPolicy = headers["content-security-policy"] ?? "";

    expect(contentSecurityPolicy).toContain("frame-ancestors 'none'");
    expect(contentSecurityPolicy).toContain("base-uri 'self'");
    expect(contentSecurityPolicy).toContain("object-src 'none'");
    expect(contentSecurityPolicy).toContain("form-action 'self'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  test("API сохраняет более строгие заголовки приватных ответов", async ({
    request,
  }) => {
    const response = await request.get(
      "/api/tournament-tv/streams/not-a-valid-stream-id",
    );

    expect(response.status()).toBe(404);

    const headers = response.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cache-control"]).toContain("no-store");
  });
});
