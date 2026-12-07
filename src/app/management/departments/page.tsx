import type { Metadata } from "next";
import { APP_IDENTITY } from "@/config";
import { DepartmentsView } from "@/features/management";

export const metadata: Metadata = {
  title: `Departments — ${APP_IDENTITY.name}`,
  description: `Illustrative department workloads and resolution metrics for ${APP_IDENTITY.name}.`,
};

export default function ManagementDepartmentsPage() {
  return <DepartmentsView />;
}
