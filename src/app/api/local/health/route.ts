import { getLocalServerRuntime } from "@/server/runtime/localServerRuntime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStoreHeaders = {
  "Cache-Control": "no-store",
};

export async function GET(): Promise<Response> {
  try {
    const localRuntime = getLocalServerRuntime();

    if (!localRuntime) {
      return new Response(null, {
        status: 404,
        headers: noStoreHeaders,
      });
    }

    return Response.json(
      {
        status: "ok",
        profile: "local",
        storage: "sqlite",
      },
      { headers: noStoreHeaders },
    );
  } catch {
    return Response.json(
      {
        status: "unavailable",
        code: "LOCAL_STORAGE_UNAVAILABLE",
      },
      {
        status: 503,
        headers: noStoreHeaders,
      },
    );
  }
}
