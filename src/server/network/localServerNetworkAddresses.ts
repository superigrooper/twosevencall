import { networkInterfaces } from "node:os";

export interface LocalServerNetworkAddress {
  interfaceName: string;
  address: string;
}

type NetworkInterfaceMap = ReturnType<typeof networkInterfaces>;

function isPrivateIPv4(address: string): boolean {
  const octets = address.split(".").map((part) => Number(part));
  if (
    octets.length !== 4 ||
    octets.some(
      (part) => !Number.isInteger(part) || part < 0 || part > 255,
    )
  ) {
    return false;
  }

  const [first, second] = octets;
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

export function getLocalServerNetworkAddresses(
  interfaces: NetworkInterfaceMap = networkInterfaces(),
): LocalServerNetworkAddress[] {
  const addresses = new Map<string, LocalServerNetworkAddress>();

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (
        entry.internal ||
        (entry.family !== "IPv4" && entry.family !== 4) ||
        !isPrivateIPv4(entry.address)
      ) {
        continue;
      }

      addresses.set(entry.address, { interfaceName, address: entry.address });
    }
  }

  return [...addresses.values()].sort(
    (left, right) =>
      left.interfaceName.localeCompare(right.interfaceName) ||
      left.address.localeCompare(right.address),
  );
}
