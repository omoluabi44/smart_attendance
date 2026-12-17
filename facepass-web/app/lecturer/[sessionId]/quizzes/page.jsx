"use client";

import SessionSubpageShell from "@/app/ui/lecturer/SessionSubpageShell";
import { QuizzesAndGradesPanel } from "@/app/ui/lecturer/SessionResourcesTabs";

export default function SessionQuizzesPage() {
  return (
    <SessionSubpageShell active="quizzes">
      {({ sessionId, user }) => (
        <QuizzesAndGradesPanel
          sessionId={sessionId}
          accessToken={user.access_token}
        />
      )}
    </SessionSubpageShell>
  );
}
