"use client";

import React from "react";
import { Download } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { usePwaInstall } from "@/components/pwa/PwaProvider";
import { cn } from "@/lib/utils";

type InstallAppButtonProps = Omit<ButtonProps, "onClick" | "children">;

export function InstallAppButton({
  className,
  variant = "outline",
  size = "sm",
  ...props
}: InstallAppButtonProps) {
  const { canInstall, isInstalling, installApp } = usePwaInstall();

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      hidden={!canInstall}
      aria-disabled={isInstalling ? "true" : undefined}
      onClick={installApp}
      className={cn(!canInstall && "hidden", className)}
      {...props}
    >
      <Download className="h-4 w-4" aria-hidden="true" />
      <span>Install app</span>
    </Button>
  );
}
