import type { NextRequest } from "next/server";
import {
  clearLocalServerHostSessionCookie,
  localServerJson,
  requestHasLocalServerSameOrigin,
} from "@/server/http/localServerHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!requestHasLocalServerSameOrigin(request)) {
    return localServerJson(
      {
        error: "invalid_origin",
        message: "Запрос должен поступить с того же адреса локального сервера.",
      },
      403,
    );
  }

  const response = localServerJson({ authenticated: false });
  clearLocalServerHostSessionCookie(request, response);
  return response;
}
