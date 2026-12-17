"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useSelector } from "react-redux";
import { ScanFace } from "lucide-react";
import { useGetSessionDashboardQuery } from "@/app/lib/api/facepassApi";
import SessionNavbar from "./SessionNavbar";

/**
 * Shared shell for the dedicated session pages (Quizzes, Materials, Timetable).
 * Loads the session dashboard once, renders the CoursePass-style navbar with the
 * active item highlighted, then hands the session + access token to children.
 */
export default function SessionSubpageShell({ active, children }) {
  const { sessionId } = useParams();
  const router = useRouter();
  const user = useSelector((s) => s.user);

  useEffect(() => {
    if (user?.must_change_password) {
      router.replace("/change-password");
    }
  }, [user?.must_change_password, router]);

  const {
    data: dashboard,
    isLoading,
    refetch,
  } = useGetSessionDashboardQuery(sessionId, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-500 text-white flex items-center justify-center animate-pulse">
          <ScanFace className="w-5 h-5" />
        </div>
        <div className="text-xs font-sans uppercase tracking-wider text-slate-500">
          LOADING SESSION...
        </div>
      </div>
    );
  }

  if (!dashboard?.session) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-base font-bold text-slate-800 mb-2">
          Session Not Found
        </p>
        <Link
          href="/lecturer"
          className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold"
        >
          Return to Command Center
        </Link>
      </div>
    );
  }

  const session = dashboard.session;

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900">
      <SessionNavbar
        sessionId={sessionId}
        active={active}
        courseCode={session.courseID}
        courseName={session.course_name}
      />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 pb-32 md:pb-8">
        {children({
          sessionId,
          session,
          dashboard,
          user,
          refetch,
        })}
      </main>
    </div>
  );
}
