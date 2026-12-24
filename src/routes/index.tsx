import { createFileRoute } from "@tanstack/react-router";

import { ProjectListPage } from "@/features/projects/ProjectListPage.tsx";

export const Route = createFileRoute("/")({
  component: ProjectListPage,
});
