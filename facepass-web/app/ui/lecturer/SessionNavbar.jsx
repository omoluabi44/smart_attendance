"use client";

import Link from "next/link";
import {
  ArrowLeft,
  LayoutDashboard,
  Award,
  BookOpen,
  Calendar,
} from "lucide-react";

const NAV_ITEMS = [
  {
    key: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    href: (sessionId) => `/lecturer/${sessionId}`,
  },
  {
    key: "quizzes",
    label: "Quizzes",
    icon: Award,
    href: (sessionId) => `/lecturer/${sessionId}/quizzes`,
  },
  {
    key: "materials",
    label: "Materials",
    icon: BookOpen,
    href: (sessionId) => `/lecturer/${sessionId}/materials`,
  },
  {
    key: "timetable",
    label: "Timetable",
    icon: Calendar,
    href: (sessionId) => `/lecturer/${sessionId}/timetable`,
  },
];

/**
 * CoursePass-style session navbar: sticky top bar with a back link, the course
 * code/name badge, and icon tabs that navigate to each dedicated session page.
 * Brand blue + white only.
 */
export default function SessionNavbar({
  sessionId,
  active,
  courseCode,
  courseName,
}) {
  return (
    <div className="bg-white/90 backdrop-blur-md sticky top-0 z-40 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top row: back button + course identity */}
        <div className="flex items-center justify-between gap-3 pt-3 pb-2 border-b border-slate-100">
          <Link
            href="/lecturer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-blue-600 bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-200 transition-all active:scale-95"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Courses</span>
          </Link>

          <div className="flex items-center gap-2 min-w-0">
            {courseName && (
              <span className="hidden sm:block text-xs font-semibold text-slate-500 truncate max-w-[260px]">
                {courseName}
              </span>
            )}
            {courseCode && (
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-blue-500 text-white shrink-0">
                {courseCode}
              </span>
            )}
          </div>
        </div>

        {/* Bottom row: scrollable icon tabs with animated underline */}
        <nav
          aria-label="Session sections"
          className="relative flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href(sessionId)}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                  isActive
                    ? "text-blue-600"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-blue-600" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
