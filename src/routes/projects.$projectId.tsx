import { createFileRoute } from "@tanstack/react-router";

import { ProjectLayout } from "@/features/project/ProjectLayout.tsx";

export const Route = createFileRoute("/projects/$projectId")({
  component: ProjectRoute,
});

function ProjectRoute() {
  const { projectId } = Route.useParams();
  return <ProjectLayout projectId={projectId} />;
}
