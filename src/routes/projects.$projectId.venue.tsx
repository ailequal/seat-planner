import { createFileRoute } from "@tanstack/react-router";

import { StepScreen } from "@/features/project/StepScreen.tsx";

export const Route = createFileRoute("/projects/$projectId/venue")({
  component: VenueStep,
});

function VenueStep() {
  const { projectId } = Route.useParams();
  return <StepScreen step="venue" projectId={projectId} />;
}
