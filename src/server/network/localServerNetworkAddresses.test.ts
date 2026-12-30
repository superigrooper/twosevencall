import type { NetworkInterfaceInfo } from "node:os";
import { describe, expect, it } from "vitest";
import { getLocalServerNetworkAddresses } from "@/server/network/localServerNetworkAddresses";

function ipv4(address: string, internal = false): NetworkInterfaceInfo {
  return {
    address,
    netmask: "255.255.255.0",
    family: "IPv4",
    mac: "00:00:00:00:00:00",
    internal,
    cidr: `${address}/24`,
  };
}

describe("getLocalServerNetworkAddresses", () => {
  it("returns unique private IPv4 addresses and excludes loopback, link-local and public addresses", () => {
    const addresses = getLocalServerNetworkAddresses({
      wlan0: [
        ipv4("192.168.1.24"),
        ipv4("192.168.1.24"),
        ipv4("127.0.0.1", true),
        ipv4("169.254.10.2"),
        ipv4("8.8.8.8"),
      ],
      en0: [ipv4("10.0.0.8")],
      docker0: [ipv4("172.19.0.1")],
    });

    expect(addresses).toEqual([
      { interfaceName: "docker0", address: "172.19.0.1" },
      { interfaceName: "en0", address: "10.0.0.8" },
      { interfaceName: "wlan0", address: "192.168.1.24" },
    ]);
  });

  it("returns an empty list when no private IPv4 interface is available", () => {
    expect(
      getLocalServerNetworkAddresses({
        lo0: [ipv4("127.0.0.1", true)],
        public0: [ipv4("203.0.113.8")],
      }),
    ).toEqual([]);
  });
});
