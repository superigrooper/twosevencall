import type { NextRequest } from "next/server";
import { getLocalServerHostAccess } from "@/server/http/localServerApiAccess";
import { localServerJson } from "@/server/http/localServerHttp";
import { getLocalServerNetworkAddresses } from "@/server/network/localServerNetworkAddresses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const access = getLocalServerHostAccess(request);
  if (!access.ok) return access.response;

  return localServerJson({
    addresses: getLocalServerNetworkAddresses(),
  });
}
