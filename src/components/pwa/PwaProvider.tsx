"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useToast } from "@/hooks/use-toast";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface NavigatorWithInstall extends Navigator {
  install?: (options?: { manifest?: string; manifestId?: string }) => Promise<void>;
  standalone?: boolean;
}

interface PwaContextValue {
  canInstall: boolean;
  isInstalling: boolean;
  isStandalone: boolean;
  installApp: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue | undefined>(undefined);

export function PwaProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [supportsWebInstall, setSupportsWebInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  // Register app-shell service worker for offline loading
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const registerSw = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
        });
        console.log("PWA: Service worker registered with scope:", registration.scope);
      } catch (error) {
        console.error("PWA: Service worker registration failed:", error);
      }
    };

    if (document.readyState === "complete") {
      void registerSw();
    } else {
      window.addEventListener("load", registerSw, { once: true });
      return () => window.removeEventListener("load", registerSw);
    }
  }, []);

  // Detect standalone mode, Web Install API support, and beforeinstallprompt events
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const nav = window.navigator as NavigatorWithInstall;
    const displayModeQuery = window.matchMedia("(display-mode: standalone)");

    const updateStandalone = () => {
      const standalone = displayModeQuery.matches || nav.standalone === true;
      setIsStandalone(standalone);
    };

    updateStandalone();
    displayModeQuery.addEventListener("change", updateStandalone);

    const hasWebInstall =
      typeof Navigator !== "undefined" &&
      typeof (Navigator.prototype as unknown as NavigatorWithInstall).install === "function";
    setSupportsWebInstall(hasWebInstall);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      toast({
        title: "RegoCraft Installed",
        description: "The application has been installed on your device.",
      });
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      displayModeQuery.removeEventListener("change", updateStandalone);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [toast]);

  const installApp = useCallback(async () => {
    if (isInstalling) {
      return;
    }

    setIsInstalling(true);
    const nav = window.navigator as NavigatorWithInstall;

    try {
      if (supportsWebInstall && typeof nav.install === "function") {
        // Call directly in the user click handler to preserve transient user activation
        await nav.install();
        setIsInstalled(true);
        toast({
          title: "App Installed",
          description: "RegoCraft was installed or opened.",
        });
      } else if (deferredPrompt) {
        // Save and clear the single-use event before awaiting user choice
        const promptEvent = deferredPrompt;
        setDeferredPrompt(null);
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;

        if (outcome === "accepted") {
          setIsInstalled(true);
          toast({
            title: "App Installed",
            description: "RegoCraft has been added to your device.",
          });
        } else {
          toast({
            title: "Installation Canceled",
            description: "You can install RegoCraft anytime from your browser menu.",
          });
        }
      }
    } catch (error: unknown) {
      const err = error as { name?: string };
      if (err?.name === "AbortError") {
        toast({
          title: "Installation Canceled",
          description: "Installation was canceled or could not complete.",
        });
      } else {
        console.error("PWA install error:", error);
        toast({
          title: "Installation Failed",
          description: "Installation could not start.",
          variant: "destructive",
        });
      }
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt, isInstalling, supportsWebInstall, toast]);

  const canInstall = !isStandalone && !isInstalled && (supportsWebInstall || deferredPrompt !== null);

  const value = useMemo(
    () => ({
      canInstall,
      isInstalling,
      isStandalone,
      installApp,
    }),
    [canInstall, isInstalling, isStandalone, installApp]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwaInstall(): PwaContextValue {
  const context = useContext(PwaContext);
  if (!context) {
    throw new Error("usePwaInstall must be used within a PwaProvider");
  }
  return context;
}
