import { createFileRoute } from "@tanstack/react-router";

import { SeatingStep } from "@/features/seating/SeatingStep.tsx";

export const Route = createFileRoute("/projects/$projectId/seating")({
  component: SeatingRoute,
});

function SeatingRoute() {
  const { projectId } = Route.useParams();
  return <SeatingStep projectId={projectId} />;
}
