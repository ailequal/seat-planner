import { createFileRoute } from "@tanstack/react-router";

import { StepScreen } from "@/features/project/StepScreen.tsx";

export const Route = createFileRoute("/projects/$projectId/export")({
  component: ExportStep,
});

function ExportStep() {
  const { projectId } = Route.useParams();
  return <StepScreen step="export" projectId={projectId} />;
}
