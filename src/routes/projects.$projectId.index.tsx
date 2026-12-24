import { createFileRoute, redirect } from "@tanstack/react-router";

// A project address without a step opens the first step.
export const Route = createFileRoute("/projects/$projectId/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/projects/$projectId/guests",
      params,
      replace: true,
    });
  },
});
