import { createFileRoute } from "@tanstack/react-router";

import { ExportStep } from "@/features/export/ExportStep.tsx";

export const Route = createFileRoute("/projects/$projectId/export")({
  component: ExportRoute,
});

function ExportRoute() {
  const { projectId } = Route.useParams();
  return <ExportStep projectId={projectId} />;
}
