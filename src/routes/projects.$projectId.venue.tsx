import { createFileRoute } from "@tanstack/react-router";

import { VenueStep } from "@/features/venue/VenueStep.tsx";

export const Route = createFileRoute("/projects/$projectId/venue")({
  component: VenueRoute,
});

function VenueRoute() {
  const { projectId } = Route.useParams();
  return <VenueStep projectId={projectId} />;
}
