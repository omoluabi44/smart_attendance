"use client";

import SessionSubpageShell from "@/app/ui/lecturer/SessionSubpageShell";
import { TimetableAndNotificationsPanel } from "@/app/ui/lecturer/SessionResourcesTabs";

export default function SessionTimetablePage() {
  return (
    <SessionSubpageShell active="timetable">
      {({ sessionId, session, user, refetch }) => (
        <TimetableAndNotificationsPanel
          sessionId={sessionId}
          accessToken={user.access_token}
          courseID={session.courseID}
          courseName={session.course_name}
          initialTimetable={session.timetable || []}
          onTimetableSaved={refetch}
        />
      )}
    </SessionSubpageShell>
  );
}
