import { createFileRoute } from "@tanstack/react-router";

import { StepScreen } from "@/features/project/StepScreen.tsx";

export const Route = createFileRoute("/projects/$projectId/seating")({
  component: SeatingStep,
});

function SeatingStep() {
  const { projectId } = Route.useParams();
  return <StepScreen step="seating" projectId={projectId} />;
}
