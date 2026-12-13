"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useAppSelector } from "@/app/lib/hooks";
import CoursePassLogo from "@/app/ui/CPLogo";
import { montserrat, inter } from "@/app/ui/fonts";
import {
  CameraIcon,
  ChartBarIcon,
  DocumentTextIcon,
  ClipboardDocumentCheckIcon,
  ArrowRightIcon,
  LockClosedIcon,
  Bars3Icon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import FaceMeshScannerHero from "@/app/ui/LandingPage/FaceMeshScannerHero";

export default function FacePassLanding() {
  const isLoggedIn = useAppSelector((state) => state?.user?.isLoggedIn);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const ctaHref = isLoggedIn ? "/lecturer" : "/login";
  const ctaLabel = isLoggedIn ? "Open dashboard" : "Lecturer sign in";

  const nav = [
    { href: "#features", label: "Features" },
    { href: "#workflow", label: "Workflow" },
    { href: "#privacy", label: "Security" },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 selection:bg-blue-500/20 selection:text-blue-900 overflow-x-hidden">
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/90 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 sm:h-20 flex items-center justify-between gap-2">
          <Link href="/" className="focus:outline-none shrink-0">
            <CoursePassLogo theme="light" size="sm" />
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            {nav.map((item) => (
              <a key={item.href} href={item.href} className="hover:text-blue-500 transition-colors">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={ctaHref}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs sm:text-sm font-semibold transition-all shadow-md shadow-blue-500/25"
            >
              {ctaLabel}
              <ArrowRightIcon className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition"
            >
              {mobileMenuOpen ? <XMarkIcon className="w-5 h-5" /> : <Bars3Icon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200/80 bg-white px-4 pt-3 pb-5 space-y-3 shadow-lg">
            <nav className="grid grid-cols-3 gap-2 text-sm font-semibold text-slate-700">
              {nav.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2.5 text-center rounded-xl bg-slate-50 hover:bg-blue-50 hover:text-blue-600 border border-slate-200/70 transition"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-vision-grid pt-8 pb-16 sm:pt-12 sm:pb-24 border-b border-slate-200/80">
        <div className="pointer-events-none absolute -top-24 left-1/4 w-[620px] h-[420px] bg-blue-400/15 rounded-full blur-[130px]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1
                className={`${montserrat.className} text-3xl sm:text-5xl font-extrabold text-slate-950 tracking-tight leading-[1.1]`}
              >
                Smart attendance for <span className="text-blue-500">lecturers.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-lg">
                Scan a class in seconds, share materials, run quizzes, and track{" "}
                <span className="font-semibold text-blue-600">75% eligibility</span>.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href={ctaHref}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-semibold text-sm transition-all shadow-lg shadow-blue-500/25"
                >
                  {ctaLabel}
                  <ArrowRightIcon className="w-4 h-4" />
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-blue-50/50 text-slate-800 border border-slate-200/90 font-semibold text-sm transition-all shadow-sm"
                >
                  See features
                </a>
              </div>

              <div className="pt-5 border-t border-slate-200/80 grid grid-cols-3 gap-4 max-w-md">
                {[
                  { value: "<1.8s", label: "Scan" },
                  { value: "Instant", label: "Sync" },
                  { value: "75%", label: "Eligibility" },
                ].map((stat) => (
                  <div key={stat.label}>
                    <p className={`${montserrat.className} text-xl font-bold text-slate-950`}>
                      {stat.value}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6">
              <FaceMeshScannerHero />
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-10 max-w-7xl mx-auto">
        <h2
          className={`${montserrat.className} text-2xl sm:text-4xl font-extrabold text-slate-950 tracking-tight mb-8`}
        >
          One workspace per course.
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {[
            {
              icon: CameraIcon,
              title: "Face attendance",
              desc: "Scan the room and mark the class automatically.",
            },
            {
              icon: DocumentTextIcon,
              title: "Materials",
              desc: "Send slides and PDFs straight to students.",
            },
            {
              icon: ClipboardDocumentCheckIcon,
              title: "Quizzes",
              desc: "Timed tests, graded instantly.",
            },
            {
              icon: ChartBarIcon,
              title: "Eligibility",
              desc: "Track the 75% threshold and export reports.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl bg-white border border-slate-200/90 p-6 shadow-sm hover:border-blue-300 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-500 text-white flex items-center justify-center shadow-sm shadow-blue-500/25 mb-4">
                <item.icon className="w-5 h-5" />
              </div>
              <h3 className={`${montserrat.className} text-lg font-bold text-slate-950 mb-1`}>
                {item.title}
              </h3>
              <p className="text-sm text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Workflow */}
      <section
        id="workflow"
        className="py-14 sm:py-20 bg-white border-y border-slate-200/80 px-4 sm:px-6 lg:px-10"
      >
        <div className="max-w-7xl mx-auto">
          <h2
            className={`${montserrat.className} text-2xl sm:text-4xl font-extrabold text-slate-950 tracking-tight mb-2`}
          >
            Four steps.
          </h2>
          <p className="text-slate-600 text-sm sm:text-base mb-8">
            Students enroll on CoursePass. You run the class here.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { step: "01", title: "Open course", desc: "Pick your course and roster." },
              { step: "02", title: "Scan class", desc: "Face scan marks attendance." },
              { step: "03", title: "Share & quiz", desc: "Post materials, schedule a quiz." },
              { step: "04", title: "Audit", desc: "Check eligibility, export CSV." },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-[#FAFAFA] border border-slate-200/90 p-5"
              >
                <span
                  className={`${inter.className} text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-500 text-white`}
                >
                  {item.step}
                </span>
                <h3 className={`${montserrat.className} text-base font-bold text-slate-950 mt-3`}>
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 mt-1">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="privacy" className="py-14 sm:py-20 px-4 sm:px-6 lg:px-10 max-w-7xl mx-auto">
        <div className="rounded-2xl sm:rounded-3xl bg-obsidian-950 text-white p-6 sm:p-10 border border-obsidian-700 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 bg-blue-500/15 rounded-full blur-3xl" />
          <div className="max-w-xl space-y-4 relative z-10">
            <div className="inline-flex items-center gap-2 text-blue-300">
              <LockClosedIcon className="w-4 h-4" />
              <span className={`${inter.className} text-xs uppercase tracking-wider font-semibold`}>
                Privacy
              </span>
            </div>
            <h2 className={`${montserrat.className} text-2xl sm:text-3xl font-extrabold tracking-tight`}>
              Faces are processed in the cloud.
            </h2>
            <p className="text-slate-300 text-sm sm:text-base">
              Nothing is stored on your device.
            </p>
            <Link
              href={ctaHref}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-semibold text-sm transition-all shadow-lg shadow-blue-500/25"
            >
              {ctaLabel}
              <ArrowRightIcon className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200/80 bg-white py-8 px-4 sm:px-6 lg:px-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <CoursePassLogo theme="light" size="sm" />
          <p className={`${inter.className} text-xs text-slate-500`}>
            FacePass is a CoursePass product.
          </p>
        </div>
      </footer>
    </div>
  );
}
