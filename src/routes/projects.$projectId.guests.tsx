import { createFileRoute } from "@tanstack/react-router";

import { StepScreen } from "@/features/project/StepScreen.tsx";

export const Route = createFileRoute("/projects/$projectId/guests")({
  component: GuestsStep,
});

function GuestsStep() {
  const { projectId } = Route.useParams();
  return <StepScreen step="guests" projectId={projectId} />;
}
