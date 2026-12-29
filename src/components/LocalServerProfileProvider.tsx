"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  detectLocalServerProfile,
  type LocalServerProfileState,
} from "@/lib/localServerClient";

type ResolvedProfile =
  | { status: "checking" }
  | { status: "ready"; profile: "web" }
  | { status: "ready"; profile: "local"; storage: "sqlite" }
  | { status: "unavailable"; code: string };

interface LocalServerProfileContextValue {
  state: ResolvedProfile;
  retry: () => void;
}

const LocalServerProfileContext =
  createContext<LocalServerProfileContextValue | null>(null);

function resolveState(
  profile: LocalServerProfileState,
  initialProfile: "web" | "local",
): ResolvedProfile {
  if (profile.profile === "unavailable") {
    return { status: "unavailable", code: profile.code };
  }

  if (initialProfile === "local" && profile.profile === "web") {
    return { status: "unavailable", code: "LOCAL_PROFILE_MISMATCH" };
  }

  return profile.profile === "local"
    ? { status: "ready", profile: "local", storage: "sqlite" }
    : { status: "ready", profile: "web" };
}

export function LocalServerProfileProvider({
  children,
  initialProfile,
}: {
  children: ReactNode;
  initialProfile: "web" | "local";
}) {
  const [state, setState] = useState<ResolvedProfile>(
    initialProfile === "web"
      ? { status: "ready", profile: "web" }
      : { status: "checking" },
  );

  const runProfileCheck = useCallback(() => {
    if (initialProfile === "web") {
      setState({ status: "ready", profile: "web" });
      return;
    }

    setState({ status: "checking" });
    void detectLocalServerProfile().then((profile) => {
      setState(resolveState(profile, initialProfile));
    });
  }, [initialProfile]);

  useEffect(() => {
    runProfileCheck();
  }, [runProfileCheck]);

  const value = useMemo(
    () => ({ state, retry: runProfileCheck }),
    [state, runProfileCheck],
  );

  return (
    <LocalServerProfileContext.Provider value={value}>
      {children}
    </LocalServerProfileContext.Provider>
  );
}

export function useLocalServerProfile(): LocalServerProfileContextValue {
  const context = useContext(LocalServerProfileContext);
  if (!context) {
    throw new Error(
      "useLocalServerProfile must be used within LocalServerProfileProvider",
    );
  }
  return context;
}
