import type { ReactNode } from "react";
import { StudentPortalShell } from "@/features/student";

export default function StudentPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <StudentPortalShell>{children}</StudentPortalShell>;
}
