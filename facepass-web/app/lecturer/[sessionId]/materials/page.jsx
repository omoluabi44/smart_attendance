"use client";

import SessionSubpageShell from "@/app/ui/lecturer/SessionSubpageShell";
import { CourseMaterialsPanel } from "@/app/ui/lecturer/SessionResourcesTabs";

export default function SessionMaterialsPage() {
  return (
    <SessionSubpageShell active="materials">
      {({ sessionId, user }) => (
        <CourseMaterialsPanel
          sessionId={sessionId}
          accessToken={user.access_token}
        />
      )}
    </SessionSubpageShell>
  );
}
