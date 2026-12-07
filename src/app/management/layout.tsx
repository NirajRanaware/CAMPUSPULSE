import type { ReactNode } from "react";
import { ManagementPortalShell } from "@/features/management";

export default function ManagementPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <ManagementPortalShell>{children}</ManagementPortalShell>;
}
