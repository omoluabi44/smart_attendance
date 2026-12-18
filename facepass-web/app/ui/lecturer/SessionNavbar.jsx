"use client";

import { useState } from "react";
import Link from "next/link";
import { useSelector } from "react-redux";
import {
  ArrowLeft,
  LayoutDashboard,
  Award,
  BookOpen,
  Calendar,
  Bell,
} from "lucide-react";
import InstantNotificationModal from "./InstantNotificationModal";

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

const LEFT_TABS = NAV_ITEMS.slice(0, 2);
const RIGHT_TABS = NAV_ITEMS.slice(2);

/**
 * CoursePass-style session navbar.
 *
 * Desktop (md+): sticky top bar with back link, course badge, a notification
 * bell, and the CoursePass-style icon tab row with animated underline.
 *
 * Mobile (<md): slim top bar + the CoursePass curved-notch bottom tab bar.
 * The raised glowing center button of the dock is the instant notification
 * bell; two tabs sit on each wing (Dashboard / Quizzes left, Materials /
 * Timetable right). Brand blue (#007BFF) + white only.
 */
export default function SessionNavbar({
  sessionId,
  active,
  courseCode,
  courseName,
}) {
  const accessToken = useSelector((s) => s.user?.access_token);
  const [showNotify, setShowNotify] = useState(false);

  const renderDockTab = (item) => {
    const Icon = item.icon;
    const isActive = active === item.key;
    return (
      <Link
        key={item.key}
        href={item.href(sessionId)}
        aria-current={isActive ? "page" : undefined}
        className="flex flex-col items-center justify-center py-1 px-2 group"
      >
        <Icon
          className={`w-[22px] h-[22px] mb-1 transition-colors ${
            isActive
              ? "text-[#007BFF] stroke-[2.2]"
              : "text-slate-400 group-hover:text-slate-600"
          }`}
        />
        <span
          className={`text-[11px] tracking-tight ${
            isActive
              ? "font-extrabold text-black"
              : "font-semibold text-slate-400 group-hover:text-slate-600"
          }`}
        >
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <>
      {/* ── Sticky top bar ── */}
      <div className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Top row: back link, course identity, notification bell (desktop) */}
          <div className="flex items-center justify-between gap-3 pt-3 pb-2 border-b border-slate-100">
            <Link
              href="/lecturer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-black bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-200 transition-all active:scale-95"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Back to Courses</span>
            </Link>

            <div className="flex items-center gap-2 min-w-0">
              {courseName && (
                <span className="hidden sm:block text-xs font-semibold text-slate-500 truncate max-w-[260px]">
                  {courseName}
                </span>
              )}
              {courseCode && (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-[#007BFF] text-white shrink-0">
                  {courseCode}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowNotify(true)}
                title="Send instant notification"
                aria-label="Send instant notification"
                className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#007BFF] hover:bg-blue-600 text-white border border-blue-700 shadow-md shadow-blue-500/25 transition active:scale-95 shrink-0"
              >
                <Bell className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Desktop tab row (CoursePass style, icon + label + animated underline) */}
          <nav
            aria-label="Session sections"
            className="hidden md:flex relative items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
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
                      ? "text-black"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-[#007BFF]" : ""
                    }`}
                  />
                  {item.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full bg-[#007BFF]" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* ── Mobile bottom tab bar: CoursePass curved-notch dock ── */}
      <div
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 w-full"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="relative h-[74px] w-full">
          {/* 3-part notched background layer */}
          <div className="absolute inset-0 flex flex-row pointer-events-none drop-shadow-[0_-8px_20px_rgba(0,0,0,0.12)]">
            {/* Left rounded wing */}
            <div className="flex-1 h-full bg-white rounded-tl-[24px] border-t border-l border-slate-200" />

            {/* Center concave U-notch cradle */}
            <svg
              viewBox="0 0 116 74"
              preserveAspectRatio="none"
              className="w-[116px] shrink-0 h-full -mx-[1px] overflow-visible"
            >
              <path
                d="M 0 74 L 0 0 C 20 0, 26 42, 58 42 C 90 42, 96 0, 116 0 L 116 74 Z"
                className="fill-white"
              />
              <path
                d="M 0 0.5 C 20 0.5, 26 42, 58 42 C 90 42, 96 0.5, 116 0.5"
                fill="none"
                strokeWidth="1.2"
                className="stroke-slate-200"
              />
            </svg>

            {/* Right rounded wing */}
            <div className="flex-1 h-full bg-white rounded-tr-[24px] border-t border-r border-slate-200" />
          </div>

          {/* Floating glowing center notification button inside the notch */}
          <div className="absolute left-1/2 -translate-x-1/2 -top-6 z-20 flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowNotify(true)}
              title="Send instant notification"
              aria-label="Send instant notification"
              className="group relative flex items-center justify-center w-[64px] h-[64px]"
            >
              {/* Outer pulsing brand glow halo */}
              <span className="absolute inset-0 rounded-full bg-[#007BFF]/35 blur-md animate-pulse pointer-events-none" />
              {/* Inner brand glow ring */}
              <span className="absolute inset-1 rounded-full bg-[#007BFF]/30 group-hover:scale-105 transition-transform duration-300 pointer-events-none" />
              {/* Main circular button */}
              <span className="relative flex items-center justify-center w-[54px] h-[54px] rounded-full bg-[#007BFF] text-white shadow-[0_0_22px_rgba(0,123,255,0.85),0_0_42px_rgba(0,123,255,0.45)] transition-transform active:scale-95 border-2 border-white/35 group-hover:border-white">
                <Bell className="w-6 h-6 stroke-[2.2]" />
              </span>
            </button>
            <span className="text-[10.5px] font-extrabold mt-0.5 tracking-tight text-black">
              Notify
            </span>
          </div>

          {/* Foreground tab links: 2 left + notch spacer + 2 right */}
          <div className="relative z-10 flex flex-row items-center justify-between h-full pt-2 pb-1">
            <div className="flex-1 flex flex-row items-center justify-evenly">
              {LEFT_TABS.map(renderDockTab)}
            </div>

            <div className="w-[116px] shrink-0 pointer-events-none" />

            <div className="flex-1 flex flex-row items-center justify-evenly">
              {RIGHT_TABS.map(renderDockTab)}
            </div>
          </div>
        </div>
      </div>

      <InstantNotificationModal
        open={showNotify}
        onClose={() => setShowNotify(false)}
        sessionId={sessionId}
        courseID={courseCode}
        accessToken={accessToken}
      />
    </>
  );
}
