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

function resolveState(profile: LocalServerProfileState): ResolvedProfile {
  if (profile.profile === "unavailable") {
    return { status: "unavailable", code: profile.code };
  }

  return profile.profile === "local"
    ? { status: "ready", profile: "local", storage: "sqlite" }
    : { status: "ready", profile: "web" };
}

export function LocalServerProfileProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [state, setState] = useState<ResolvedProfile>({
    status: "checking",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: "checking" });

    void detectLocalServerProfile().then((profile) => {
      if (active) setState(resolveState(profile));
    });

    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  const value = useMemo(() => ({ state, retry }), [state, retry]);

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
