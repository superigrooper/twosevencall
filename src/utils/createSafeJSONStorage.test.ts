import { afterEach, describe, expect, it, vi } from "vitest";
import createSafeJSONStorage, {
  notifyExternalStorageChange,
  notifyStorageAccessFailure,
  preserveCorruptStorageValue,
  STORAGE_RECOVERY_EVENT,
  type StorageRecoveryNotice,
} from "./createSafeJSONStorage";

interface TestState {
  count: number;
  label?: string;
}

function installStorage(initialValue: string | null = null) {
  const values = new Map<string, string>();
  if (initialValue !== null) values.set("test-store", initialValue);

  const storage = {
    getItem: vi.fn((name: string) => values.get(name) ?? null),
    setItem: vi.fn((name: string, value: string) => {
      values.set(name, value);
    }),
    removeItem: vi.fn((name: string) => {
      values.delete(name);
    }),
  };

  vi.stubGlobal("localStorage", storage);
  return { storage, values };
}

function installWindow() {
  const dispatchEvent = vi.fn();
  vi.stubGlobal("window", { dispatchEvent });
  return dispatchEvent;
}

function getRecoveryNotice(dispatchEvent: ReturnType<typeof vi.fn>) {
  const event = dispatchEvent.mock.calls[0]?.[0] as
    | CustomEvent<StorageRecoveryNotice>
    | undefined;
  return event?.detail;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function createTestStorage() {
  const storage = createSafeJSONStorage<TestState>();
  if (!storage) {
    throw new Error("localStorage is unavailable in this test");
  }
  return storage;
}

describe("createSafeJSONStorage", () => {
  it("returns null when no persisted item exists", () => {
    installStorage();
    const storage = createTestStorage();

    expect(storage.getItem("test-store")).toBeNull();
  });

  it("reads a valid Zustand persistence envelope", () => {
    const envelope = { state: { count: 7, label: "saved" }, version: 3 };
    installStorage(JSON.stringify(envelope));
    const storage = createTestStorage();

    expect(storage.getItem("test-store")).toEqual(envelope);
  });

  it("accepts a legacy envelope without an explicit version", () => {
    const envelope = { state: { count: 4 } };
    installStorage(JSON.stringify(envelope));
    const storage = createTestStorage();

    expect(storage.getItem("test-store")).toEqual(envelope);
  });

  it("backs up malformed JSON before removing the active item", () => {
    const rawValue = "{broken-json";
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(safeStorage.getItem("test-store")).toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith("test-store");
    expect(values.has("test-store")).toBe(false);

    const backupEntries = [...values.entries()].filter(([key]) =>
      key.startsWith("twosevencall:recovery:test-store:"),
    );
    expect(backupEntries).toHaveLength(1);
    expect(backupEntries[0][1]).toBe(rawValue);

    const notice = getRecoveryNotice(dispatchEvent);
    expect(notice).toMatchObject({
      storeName: "test-store",
      issue: "corrupt-data",
      rawValue,
      backupKey: backupEntries[0][0],
      backupSaved: true,
    });
    expect(dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: STORAGE_RECOVERY_EVENT }),
    );
  });

  it("preserves raw JSON before a caller normalizes a non-Zustand value", () => {
    const rawValue = JSON.stringify([{ damaged: true }]);
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();

    const recovery = preserveCorruptStorageValue("test-store", rawValue);

    expect(recovery).toMatchObject({
      backupSaved: true,
      sourceRemoved: true,
    });
    expect(storage.removeItem).toHaveBeenCalledWith("test-store");
    expect(values.has("test-store")).toBe(false);
    expect(values.get(recovery.backupKey ?? "")).toBe(rawValue);
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      storeName: "test-store",
      issue: "corrupt-data",
      rawValue,
      backupKey: recovery.backupKey,
      backupSaved: true,
    });
  });

  it("keeps a raw value untouched when its recovery copy cannot be written", () => {
    const rawValue = "{damaged";
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();
    storage.setItem.mockImplementation(() => {
      throw new Error("storage quota exceeded");
    });

    const recovery = preserveCorruptStorageValue("test-store", rawValue);

    expect(recovery).toMatchObject({
      backupKey: null,
      backupSaved: false,
      sourceRemoved: false,
    });
    expect(values.get("test-store")).toBe(rawValue);
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "corrupt-data",
      rawValue,
      backupSaved: false,
    });
  });

  it("does not allow raw storage replacement when the original cannot be removed", () => {
    const rawValue = "{damaged";
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();
    storage.removeItem.mockImplementation(() => {
      throw new Error("storage is read-only");
    });

    const recovery = preserveCorruptStorageValue("test-store", rawValue);

    expect(recovery.backupSaved).toBe(true);
    expect(recovery.sourceRemoved).toBe(false);
    expect(values.get("test-store")).toBe(rawValue);
    expect(values.get(recovery.backupKey ?? "")).toBe(rawValue);
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "corrupt-data",
      backupSaved: true,
      rawValue,
    });
  });

  it("announces raw local storage read and write failures", () => {
    const dispatchEvent = installWindow();

    notifyStorageAccessFailure("test-store", "read-failed");
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      storeName: "test-store",
      issue: "read-failed",
    });

    notifyStorageAccessFailure("test-store", "write-failed", "{unwritten");
    const lastEvent = dispatchEvent.mock.calls.at(-1)?.[0] as
      | CustomEvent<StorageRecoveryNotice>
      | undefined;
    expect(lastEvent?.detail).toMatchObject({
      storeName: "test-store",
      issue: "write-failed",
      rawValue: "{unwritten",
    });
  });

  it.each([
    ["null", "null"],
    ["an array", "[]"],
    ["a missing state field", JSON.stringify({ version: 1 })],
    ["an array state", JSON.stringify({ state: [], version: 1 })],
    ["a string state", JSON.stringify({ state: "invalid", version: 1 })],
    ["a fractional version", JSON.stringify({ state: {}, version: 1.5 })],
    ["a string version", JSON.stringify({ state: {}, version: "1" })],
  ])(
    "backs up an invalid persistence envelope (%s)",
    (_description, rawValue) => {
      const { storage, values } = installStorage(rawValue);
      const safeStorage = createTestStorage();

      expect(safeStorage.getItem("test-store")).toBeNull();
      expect(storage.removeItem).toHaveBeenCalledWith("test-store");
      expect(values.has("test-store")).toBe(false);
      expect([...values.values()]).toContain(rawValue);
    },
  );

  it("does not delete corrupt data when the recovery copy cannot be saved", () => {
    const rawValue = "{broken-json";
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();
    storage.setItem.mockImplementation(() => {
      throw new Error("storage quota exceeded");
    });
    const safeStorage = createTestStorage();

    expect(safeStorage.getItem("test-store")).toBeNull();
    expect(values.get("test-store")).toBe(rawValue);
    expect(storage.removeItem).not.toHaveBeenCalled();

    safeStorage.setItem("test-store", {
      state: { count: 9 },
      version: 3,
    });
    expect(storage.setItem).toHaveBeenCalledTimes(1);

    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "corrupt-data",
      rawValue,
      backupSaved: false,
    });
  });

  it("keeps the application usable when reading storage throws", () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error("storage blocked");
      }),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("localStorage", storage);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(() => safeStorage.getItem("test-store")).not.toThrow();
    expect(safeStorage.getItem("test-store")).toBeNull();
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "read-failed",
      storeName: "test-store",
    });
  });

  it("does not overwrite a saved value after a read failure and resumes after a successful read", () => {
    const original = JSON.stringify({ state: { count: 7 }, version: 3 });
    const values = new Map([["test-store", original]]);
    let readsAllowed = false;
    const storage = {
      getItem: vi.fn((name: string) => {
        if (!readsAllowed) throw new Error("storage blocked");
        return values.get(name) ?? null;
      }),
      setItem: vi.fn((name: string, value: string) => {
        values.set(name, value);
      }),
      removeItem: vi.fn((name: string) => {
        values.delete(name);
      }),
    };
    vi.stubGlobal("localStorage", storage);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(safeStorage.getItem("test-store")).toBeNull();
    safeStorage.setItem("test-store", {
      state: { count: 8 },
      version: 3,
    });

    expect(storage.setItem).not.toHaveBeenCalled();
    expect(values.get("test-store")).toBe(original);
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "read-failed",
      storeName: "test-store",
    });

    readsAllowed = true;
    expect(safeStorage.getItem("test-store")).toEqual({
      state: { count: 7 },
      version: 3,
    });

    safeStorage.setItem("test-store", {
      state: { count: 9 },
      version: 3,
    });

    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(JSON.parse(values.get("test-store") ?? "null")).toEqual({
      state: { count: 9 },
      version: 3,
    });
  });

  it("blocks replacement when a recovery backup succeeds but source removal fails", () => {
    const rawValue = "{broken-json";
    const { storage, values } = installStorage(rawValue);
    const dispatchEvent = installWindow();
    storage.removeItem.mockImplementation(() => {
      throw new Error("storage is read-only");
    });
    const safeStorage = createTestStorage();

    expect(safeStorage.getItem("test-store")).toBeNull();
    expect(values.get("test-store")).toBe(rawValue);

    safeStorage.setItem("test-store", {
      state: { count: 9 },
      version: 3,
    });

    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.setItem.mock.calls[0]?.[0]).toMatch(
      /^twosevencall:recovery:test-store:/,
    );
    expect(values.get("test-store")).toBe(rawValue);
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "corrupt-data",
      backupSaved: true,
      rawValue,
    });
  });

  it("keeps the application usable when removing an invalid item throws", () => {
    const storage = {
      getItem: vi.fn(() => JSON.stringify({ state: [], version: 1 })),
      setItem: vi.fn(),
      removeItem: vi.fn(() => {
        throw new Error("storage is read-only");
      }),
    };
    vi.stubGlobal("localStorage", storage);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(() => safeStorage.getItem("test-store")).not.toThrow();
    expect(safeStorage.getItem("test-store")).toBeNull();
    expect(storage.removeItem).toHaveBeenCalled();
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "corrupt-data",
      backupSaved: true,
    });
  });

  it("serializes persisted state into the Zustand envelope", () => {
    const { storage, values } = installStorage();
    const safeStorage = createTestStorage();
    const envelope = { state: { count: 12 }, version: 3 };

    safeStorage.setItem("test-store", envelope);

    expect(storage.setItem).toHaveBeenCalledWith(
      "test-store",
      JSON.stringify(envelope),
    );
    expect(JSON.parse(values.get("test-store") ?? "null")).toEqual(envelope);
  });

  it("notifies when a storage write fails and leaves the value available to download", () => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(() => {
        throw new Error("storage quota exceeded");
      }),
      removeItem: vi.fn(),
    };
    vi.stubGlobal("localStorage", storage);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();
    const envelope = JSON.stringify({ state: { count: 1 }, version: 3 });

    expect(() =>
      safeStorage.setItem("test-store", {
        state: { count: 1 },
        version: 3,
      }),
    ).not.toThrow();

    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "write-failed",
      storeName: "test-store",
      rawValue: envelope,
      backupSaved: false,
    });
  });

  it("notifies without rehydrating an active store after another tab changes it", () => {
    const external = JSON.stringify({ state: { count: 2 }, version: 3 });
    const dispatchEvent = installWindow();

    notifyExternalStorageChange("test-store", external);

    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      storeName: "test-store",
      issue: "write-conflict",
      rawValue: external,
      externalValue: null,
    });
  });

  it("reports a stale write only once until the store is read again", () => {
    const original = JSON.stringify({ state: { count: 1 }, version: 3 });
    const external = JSON.stringify({ state: { count: 2 }, version: 3 });
    const { storage, values } = installStorage(original);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    safeStorage.getItem("test-store");
    values.set("test-store", external);
    safeStorage.setItem("test-store", {
      state: { count: 3 },
      version: 3,
    });
    safeStorage.setItem("test-store", {
      state: { count: 4 },
      version: 3,
    });

    expect(storage.setItem).not.toHaveBeenCalled();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);

    expect(safeStorage.getItem("test-store")).toEqual({
      state: { count: 2 },
      version: 3,
    });
    safeStorage.setItem("test-store", {
      state: { count: 5 },
      version: 3,
    });
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(JSON.parse(values.get("test-store") ?? "null")).toEqual({
      state: { count: 5 },
      version: 3,
    });
  });

  it("does not overwrite a newer value written by another tab", () => {
    const original = JSON.stringify({ state: { count: 1 }, version: 3 });
    const external = JSON.stringify({ state: { count: 2 }, version: 3 });
    const { storage, values } = installStorage(original);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(safeStorage.getItem("test-store")).toEqual({
      state: { count: 1 },
      version: 3,
    });

    values.set("test-store", external);
    safeStorage.setItem("test-store", {
      state: { count: 3 },
      version: 3,
    });

    expect(storage.setItem).not.toHaveBeenCalled();
    expect(values.get("test-store")).toBe(external);
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "write-conflict",
      externalValue: external,
      rawValue: JSON.stringify({ state: { count: 3 }, version: 3 }),
    });
  });

  it("ignores storage removal failures and reports them", () => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(() => {
        throw new Error("storage blocked");
      }),
    };
    vi.stubGlobal("localStorage", storage);
    const dispatchEvent = installWindow();
    const safeStorage = createTestStorage();

    expect(() => safeStorage.removeItem("test-store")).not.toThrow();
    expect(getRecoveryNotice(dispatchEvent)).toMatchObject({
      issue: "remove-failed",
      storeName: "test-store",
    });
  });
});
