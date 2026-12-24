import { createFileRoute } from "@tanstack/react-router";

import { GuestsStep } from "@/features/guests/GuestsStep.tsx";

export const Route = createFileRoute("/projects/$projectId/guests")({
  component: GuestsRoute,
});

function GuestsRoute() {
  const { projectId } = Route.useParams();
  return <GuestsStep projectId={projectId} />;
}
