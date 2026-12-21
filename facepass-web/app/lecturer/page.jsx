"use client";

import { useState, useMemo, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { logout } from "@/app/lib/features/user/userStore";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import CPLogo from "@/app/ui/CPLogo";
import Sidebar from "@/app/ui/navigation/Sidebar";
import TopBar from "@/app/ui/navigation/TopBar";
import {
  useGetLecturerSessionsQuery,
  useGetLecturerCoursesQuery,
  useLecturerCreateCourseMutation,
  useLecturerCreateSessionMutation,
  useLazyGetSessionMaterialUploadUrlQuery,
  useCreateSessionMaterialMutation,
} from "@/app/lib/api/facepassApi";
import {
  Plus,
  BookOpen,
  Calendar,
  Users,
  ArrowUpRight,
  X,
  ScanFace,
  ShieldCheck,
  Search,
  LogOut,
  Cpu,
  FolderPlus,
  Clock,
  BellRing,
  Trash2,
} from "lucide-react";
import Link from "next/link";

const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const MAX_NOTE_BYTES = 25 * 1024 * 1024;

function materialTypeFromName(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "PDF";
  if (lower.endsWith(".docx")) return "DOCX";
  return null;
}

function titleFromFileName(name) {
  return String(name || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

export default function LecturerDashboard() {
  const dispatch = useDispatch();
  const router = useRouter();
  const user = useSelector((state) => state.user);

  useEffect(() => {
    if (user?.must_change_password) {
      router.replace("/change-password");
    }
  }, [user?.must_change_password, router]);

  const { data: sessionsData, isLoading, refetch } = useGetLecturerSessionsQuery();
  const { data: coursesData } = useGetLecturerCoursesQuery();
  const [createCourse, { isLoading: creatingCourse }] = useLecturerCreateCourseMutation();
  const [createSession, { isLoading: creatingSession }] = useLecturerCreateSessionMutation();
  const [getSessionMaterialUploadUrl] = useLazyGetSessionMaterialUploadUrlQuery();
  const [createSessionMaterial] = useCreateSessionMaterialMutation();

  const [showCourseModal, setShowCourseModal] = useState(false);
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Filter & Search state
  const [selectedCourseFilter, setSelectedCourseFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Course form
  const [courseID, setCourseID] = useState("");
  const [courseName, setCourseName] = useState("");
  const [courseDesc, setCourseDesc] = useState("");

  // Session form
  const [sessionCourseID, setSessionCourseID] = useState("");
  const [sessionNoteFile, setSessionNoteFile] = useState(null);
  const [sessionNoteError, setSessionNoteError] = useState("");
  const [sessionNoteUploading, setSessionNoteUploading] = useState(false);
  const [courseSearch, setCourseSearch] = useState("");
  const [sessionName, setSessionName] = useState("2025/2026");
  const [totalClasses, setTotalClasses] = useState(13);
  const [timetableSlots, setTimetableSlots] = useState([
    { day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
  ]);

  const setLectureFrequency = (count) => {
    if (count === 1) {
      setTimetableSlots((prev) => [
        prev[0] || { day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
      ]);
    } else if (count === 2) {
      setTimetableSlots((prev) => [
        prev[0] || { day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
        prev[1] || { day: "Wednesday", start_time: "14:00", end_time: "16:00", venue: "" },
      ]);
    }
  };

  const updateTimetableSlot = (idx, field, value) => {
    setTimetableSlots((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s))
    );
  };

  const addTimetableSlot = () => {
    const usedDays = new Set(timetableSlots.map((s) => s.day));
    const nextDay = DAYS_OF_WEEK.find((d) => !usedDays.has(d)) || "Friday";
    setTimetableSlots((prev) => [
      ...prev,
      { day: nextDay, start_time: "10:00", end_time: "12:00", venue: "" },
    ]);
  };

  const removeTimetableSlot = (idx) => {
    setTimetableSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const sessions = sessionsData?.data || [];
  const courses = coursesData?.data || [];

  const filteredModalCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        (c.courseID && c.courseID.toLowerCase().includes(q)) ||
        (c.courseName && c.courseName.toLowerCase().includes(q))
    );
  }, [courses, courseSearch]);

  // Computed metrics
  const totalEnrolledAcrossSessions = useMemo(
    () =>
      sessions.reduce(
        (acc, s) => acc + (Number(s.enrolled_students) || 0),
        0
      ),
    [sessions]
  );

  // Filtered sessions
  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const matchesCourse =
        selectedCourseFilter === "ALL" || s.courseID === selectedCourseFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (s.courseID && s.courseID.toLowerCase().includes(q)) ||
        (s.course_name && s.course_name.toLowerCase().includes(q)) ||
        (s.session_name && s.session_name.toLowerCase().includes(q));
      return matchesCourse && matchesSearch;
    });
  }, [sessions, selectedCourseFilter, searchQuery]);

  const handleCreateCourse = async (e) => {
    e.preventDefault();
    try {
      const cleanCode = courseID.toUpperCase().trim();
      await createCourse({
        courseID: cleanCode,
        courseName: courseName.trim(),
        description: courseDesc.trim() || "No description",
      }).unwrap();
      toast.success(`Course ${cleanCode} registered in catalog.`);
      setShowCourseModal(false);
      setCourseID("");
      setCourseName("");
      setCourseDesc("");
      setSessionCourseID(cleanCode);
    } catch (err) {
      toast.error(err?.data?.error || "Failed to register course");
    }
  };

  const handleSessionNotePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const type = materialTypeFromName(file.name);
    if (!type) {
      setSessionNoteFile(null);
      setSessionNoteError("Upload a PDF or Word (.docx) lecture note.");
      return;
    }
    if (file.size > MAX_NOTE_BYTES) {
      setSessionNoteFile(null);
      setSessionNoteError("Note is too large. Maximum size is 25 MB.");
      return;
    }
    setSessionNoteFile(file);
    setSessionNoteError("");
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    if (!sessionCourseID) {
      toast.error("Select a course from the CoursePass catalog.");
      return;
    }
    const file = sessionNoteFile;
    if (!file) {
      setSessionNoteError("Lecture note is required before creating a session.");
      toast.error("Upload a PDF or Word (.docx) lecture note to create this session.");
      return;
    }
    const materialType = materialTypeFromName(file.name);
    if (!materialType) {
      setSessionNoteError("Upload a PDF or Word (.docx) lecture note.");
      return;
    }
    const cleanedTitle =
      titleFromFileName(file.name).slice(0, 255) || "Lecture Note";

    try {
      const selectedCourseObj = courses.find((c) => c.courseID === sessionCourseID);
      const sessionRes = await createSession({
        courseID: sessionCourseID,
        courseName: selectedCourseObj?.courseName || sessionCourseID,
        description: selectedCourseObj?.description || "Synced from CoursePass catalog",
        session_name: sessionName.trim(),
        total_expected_classes: Number(totalClasses),
        timetable: timetableSlots.filter((s) => s.day && s.start_time),
      }).unwrap();
      const sessionId =
        sessionRes?.session?.id || sessionRes?.session?.courseID || sessionCourseID;

      setSessionNoteUploading(true);
      setSessionNoteError("");
      const presign = await getSessionMaterialUploadUrl({
        sessionId,
        fileName: file.name,
        materialType,
      }).unwrap();
      const uploadUrl = presign?.presigned_url || presign?.upload_url;
      if (!uploadUrl || !presign?.s3_key) {
        throw new Error("The storage service did not return an upload URL.");
      }
      const uploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": presign.content_type || file.type || "application/octet-stream",
        },
      });
      if (!uploadResponse.ok) {
        throw new Error("Could not upload the lecture note to storage.");
      }
      const materialRes = await createSessionMaterial({
        sessionId,
        title: cleanedTitle,
        material_type: materialType,
        description: "Complete lecture material",
        s3_key: presign.s3_key,
        category: "NOTE",
      }).unwrap();
      const queued = materialRes?.note_processing_queued !== false;

      toast.success(
        queued
          ? "Session created. AI note extraction started for the uploaded note."
          : "Session created, but AI note extraction could not be queued."
      );
      setShowSessionModal(false);
      setSessionCourseID("");
      setSessionName("2025/2026");
      setTotalClasses(13);
      setSessionNoteFile(null);
      setSessionNoteError("");
      setTimetableSlots([
        { day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
      ]);
      refetch();
    } catch (err) {
      setSessionNoteError(
        String(err?.data?.error || err?.message || "Failed to create session")
      );
      toast.error(err?.data?.error || err?.message || "Failed to create session");
    } finally {
      setSessionNoteUploading(false);
    }
  };

  const handleLogout = () => {
    dispatch(logout());
    router.push("/login");
    toast.success("Signed out of Command Center");
  };

  const requiredLecturesPreview = Math.ceil((Number(totalClasses) || 0) * 0.75);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex">
      {/* ── Left Sidebar Navigation ── */}
      <Sidebar
        user={user}
        role="lecturer"
        onCreateSessionClick={() => setShowSessionModal(true)}
        onLogout={handleLogout}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        badges={{
          sessionsCount: sessions.length,
        }}
      />

      {/* ── Main Workspace Area (Offset by sidebar width on desktop) ── */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64 xl:pl-72">
        <TopBar
          onMenuClick={() => setSidebarOpen(true)}
          title="Lecturer Console"
          subtitle="CoursePass // Attendance & Biometrics Roster"
          actions={
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowSessionModal(true)}
                className="inline-flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 text-white px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl font-semibold text-xs transition shadow-sm shadow-blue-500/20"
              >
                <Plus className="w-3.5 h-3.5 text-white shrink-0" />
                <span>
                  <span className="hidden sm:inline">New </span>Session
                </span>
              </button>
            </div>
          }
        />

        {/* ── Main Content Workspace ── */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 sm:space-y-8">
        {/* ── Executive Summary Strip (4 Metric Cards) ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">ACTIVE SESSIONS</span>
              <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 shrink-0" />
            </div>
            <div className="mt-3 sm:mt-4 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans tracking-tight text-slate-900">
                {sessions.length}
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-emerald-600 bg-emerald-50 border border-emerald-200/60 px-1.5 sm:px-2 py-0.5 rounded">
                LIVE ROSTERS
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">COURSEPASS CATALOG</span>
              <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 shrink-0" />
            </div>
            <div className="mt-3 sm:mt-4 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans tracking-tight text-slate-900">
                {courses.length}
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-black bg-blue-50 border border-blue-200/60 px-1.5 sm:px-2 py-0.5 rounded">
                API SYNCED
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">ENROLLED STUDENTS</span>
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-3 sm:mt-4 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans tracking-tight text-slate-900">
                {totalEnrolledAcrossSessions}
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-slate-500">
                PORTAL SYNCED
              </span>
            </div>
          </div>

          <div className="bg-blue-500 text-white rounded-2xl p-3.5 sm:p-5 border border-blue-600 shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="absolute inset-0 bg-vision-grid-dark opacity-20 pointer-events-none" />
            <div className="relative z-10 flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-white/80 uppercase gap-1">
              <span className="truncate">ACTIVE COURSES</span>
              <ScanFace className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />
            </div>
            <div className="relative z-10 mt-3 sm:mt-4 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans tracking-tight text-white">
                {sessions.length}
              </span>
              <span className="text-[10px] font-sans text-white bg-white/15 border border-white/40 px-1.5 sm:px-2 py-0.5 rounded">
                ACTIVE
              </span>
            </div>
          </div>
        </div>

        {/* ── Course Registry Filter Pills & Search Bar ── */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 md:pb-0">
            <span className="text-[11px] font-sans uppercase text-slate-400 mr-1 shrink-0">
              FILTER:
            </span>
            <button
              onClick={() => setSelectedCourseFilter("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-sans font-semibold transition shrink-0 ${
                selectedCourseFilter === "ALL"
                  ? "bg-blue-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-black"
              }`}
            >
              ALL SESSIONS ({sessions.length})
            </button>
            {Array.from(new Set(sessions.map((s) => s.courseID).filter(Boolean))).map((code) => (
              <button
                key={code}
                onClick={() => setSelectedCourseFilter(code)}
                className={`px-3 py-1.5 rounded-lg text-xs font-sans font-semibold transition shrink-0 ${
                  selectedCourseFilter === code
                    ? "bg-blue-500 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-black"
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by course code or title..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition"
            />
          </div>
        </div>

        {/* ── Sessions Grid ── */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-sans uppercase tracking-wider text-slate-500 font-semibold">
              COURSE SESSIONS ({filteredSessions.length})
            </h2>
          </div>

          {isLoading ? (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl p-6 animate-pulse h-56 border border-slate-200/80"
                />
              ))}
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center max-w-xl mx-auto my-6">
              <div className="w-12 h-12 rounded-2xl bg-blue-500 text-white flex items-center justify-center mx-auto mb-4 shadow-md shadow-blue-500/20">
                <ScanFace className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">
                {sessions.length === 0
                  ? "No Course Sessions Created"
                  : "No matching sessions found"}
              </h3>
              <p className="text-sm text-slate-500 mb-6">
                {sessions.length === 0
                  ? "Select an existing course from CoursePass to start taking attendance, sharing lecture materials, and scheduling quizzes."
                  : "Try clearing your search query or switching the course filter pill above."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => setShowSessionModal(true)}
                  className="px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold transition shadow-md shadow-blue-500/20"
                >
                  Create Course Session
                </button>
              </div>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredSessions.map((session) => (
                <Link
                  key={session.id}
                  href={`/lecturer/${session.id}`}
                  className="group relative bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/90 hover:border-blue-500 hover:shadow-lg transition-all duration-200 flex flex-col justify-between overflow-hidden"
                >
                  {/* Subtle Corner Reticles on Hover */}
                  <div className="absolute top-2.5 left-2.5 w-2.5 h-2.5 border-t-2 border-l-2 border-transparent group-hover:border-blue-500 transition-colors" />
                  <div className="absolute top-2.5 right-2.5 w-2.5 h-2.5 border-t-2 border-r-2 border-transparent group-hover:border-blue-500 transition-colors" />
                  <div className="absolute bottom-2.5 left-2.5 w-2.5 h-2.5 border-b-2 border-l-2 border-transparent group-hover:border-blue-500 transition-colors" />
                  <div className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 border-b-2 border-r-2 border-transparent group-hover:border-blue-500 transition-colors" />

                  <div>
                    {/* Top Metadata Row */}
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-blue-500 text-white font-sans text-xs font-bold tracking-wider">
                          {session.courseID}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-sans text-xs font-medium">
                          {session.session_name}
                        </span>
                      </div>
                      <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-400 group-hover:bg-blue-500 group-hover:text-white group-hover:border-blue-500 transition-colors">
                        <ArrowUpRight className="w-4 h-4" />
                      </div>
                    </div>

                    {/* Course Name */}
                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-black transition-colors line-clamp-1 mb-1">
                      {session.course_name}
                    </h3>

                    {/* Course Identifier */}
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-sans text-slate-400 mb-3">
                      <ScanFace className="w-3.5 h-3.5 text-blue-500" />
                      <span>Course: {session.courseID}</span>
                    </div>

                    {/* Weekly Timetable Summary */}
                    {Array.isArray(session.timetable) && session.timetable.length > 0 && (
                      <div className="mb-4 flex flex-wrap gap-1.5">
                        {session.timetable.map((slot, sIdx) => (
                          <span
                            key={slot.id || sIdx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-black border border-blue-200/70 text-[10px] font-semibold"
                          >
                            <Clock className="w-3 h-3 text-blue-500" />
                            {slot.day} {slot.start_time}
                            {slot.end_time ? `-${slot.end_time}` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bottom Telemetry Strip */}
                  <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-slate-50/80 rounded-xl p-2.5 border border-slate-100">
                      <span className="block text-[10px] font-sans text-slate-400 uppercase">
                        ENROLLED ROSTER
                      </span>
                      <span className="font-sans font-bold text-slate-900 text-sm">
                        {session.enrolled_students ?? 0} Students
                      </span>
                    </div>
                    <div className="bg-slate-50/80 rounded-xl p-2.5 border border-slate-100">
                      <span className="block text-[10px] font-sans text-slate-400 uppercase">
                        CLASSES TAKEN
                      </span>
                      <span className="font-sans font-bold text-emerald-700 text-sm">
                        {session.classes_taken ?? 0} / {session.total_expected_classes ?? 0} Classes
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
      </div>

      {/* ── Create Course Modal ── */}
      {showCourseModal && (
        <Modal
          badge="CATALOG // NEW COURSE"
          title="Register Academic Course"
          subtitle="Add a course code to your lecturer catalog before starting an academic session."
          onClose={() => setShowCourseModal(false)}
        >
          <form onSubmit={handleCreateCourse} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                Course Code
              </label>
              <input
                type="text"
                value={courseID}
                onChange={(e) => setCourseID(e.target.value)}
                placeholder="e.g. CSC401 or PHY102"
                className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm font-sans uppercase text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none transition"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                Course Title
              </label>
              <input
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="e.g. Introduction to Computer Science"
                className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none transition"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                Syllabus / Description (Optional)
              </label>
              <textarea
                value={courseDesc}
                onChange={(e) => setCourseDesc(e.target.value)}
                placeholder="Brief course overview for synced student rosters..."
                rows={3}
                className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none resize-none transition"
              />
            </div>
            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCourseModal(false)}
                className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingCourse}
                className="px-5 py-2.5 min-h-[42px] bg-blue-500 text-white rounded-xl text-xs font-semibold hover:bg-blue-600 disabled:bg-slate-300 transition shadow-sm shadow-blue-500/20"
              >
                {creatingCourse ? "Registering..." : "Register Course"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Create Session Modal ── */}
      {showSessionModal && (
        <Modal
          badge="NEW ACADEMIC SESSION"
          title="Create Course Session"
          subtitle="Create an academic session to manage classroom attendance, materials, and quizzes."
          onClose={() => setShowSessionModal(false)}
        >
          <form onSubmit={handleCreateSession} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                Select Course (CoursePass Central Hub)
              </label>
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder="Search CoursePass courses by code or title (e.g. CSC, MTH, PHY)..."
                  className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-500 outline-none transition"
                />
              </div>
              <select
                value={sessionCourseID}
                onChange={(e) => setSessionCourseID(e.target.value)}
                className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none cursor-pointer transition"
                required
              >
                <option value="" disabled>
                  Choose a course from CoursePass Central Hub ({filteredModalCourses.length} available)...
                </option>
                {filteredModalCourses.map((course) => (
                  <option key={course.courseID} value={course.courseID}>
                    {course.courseID} — {course.courseName}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Academic Session
                </label>
                <input
                  type="text"
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  placeholder="e.g. 2025/2026"
                  className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm font-sans text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none transition"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                  Total Expected Lectures
                </label>
                <input
                  type="number"
                  value={totalClasses}
                  onChange={(e) => setTotalClasses(e.target.value)}
                  min={1}
                  max={100}
                  className="w-full border border-slate-200 bg-slate-50/60 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm font-sans text-slate-900 focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 outline-none transition"
                  required
                />
              </div>
            </div>

            {/* Weekly Lecture Timetable Setup */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">
                    Weekly Lecture Timetable
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Auto-reminders pushed at 2hrs, 1hr &amp; 30m before each lecture.
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLectureFrequency(1)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      timetableSlots.length === 1
                        ? "bg-blue-500 text-white border-blue-500"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-blue-50"
                    }`}
                  >
                    Once / Wk
                  </button>
                  <button
                    type="button"
                    onClick={() => setLectureFrequency(2)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                      timetableSlots.length === 2
                        ? "bg-blue-500 text-white border-blue-500"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-blue-50"
                    }`}
                  >
                    Twice / Wk
                  </button>
                  <button
                    type="button"
                    onClick={addTimetableSlot}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-blue-200 bg-blue-50 text-black hover:bg-blue-100 transition"
                  >
                    + Slot
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {timetableSlots.map((slot, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-xl border border-slate-200/80"
                  >
                    <div className="col-span-4">
                      <select
                        value={slot.day}
                        onChange={(e) => updateTimetableSlot(idx, "day", e.target.value)}
                        className="w-full border border-slate-200 bg-slate-50 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                      >
                        {DAYS_OF_WEEK.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-3">
                      <input
                        type="time"
                        value={slot.start_time}
                        onChange={(e) =>
                          updateTimetableSlot(idx, "start_time", e.target.value)
                        }
                        className="w-full border border-slate-200 bg-slate-50 rounded-lg px-2 py-1.5 text-xs font-sans text-slate-900 outline-none focus:border-blue-500"
                        required
                      />
                    </div>
                    <div className="col-span-4">
                      <input
                        type="text"
                        value={slot.venue || ""}
                        onChange={(e) =>
                          updateTimetableSlot(idx, "venue", e.target.value)
                        }
                        placeholder="Venue (optional)"
                        className="w-full border border-slate-200 bg-slate-50 rounded-lg px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      {timetableSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTimetableSlot(idx)}
                          className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg transition"
                          title="Remove slot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Required Lecture Note → AI extraction */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
              <div>
                <span className="text-xs font-bold text-slate-800 block">
                  Lecture Note (Required)
                </span>
                <span className="text-[11px] text-slate-500">
                  Upload a PDF or Word (.docx) note. AI will extract the course outline and concept notes from it.
                </span>
              </div>
              <input
                type="file"
                accept=".pdf,.docx"
                onChange={handleSessionNotePick}
                disabled={sessionNoteUploading}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#007BFF] hover:file:bg-blue-100"
              />
              {sessionNoteFile && (
                <p className="text-[11px] font-semibold text-emerald-700">
                  Selected: {sessionNoteFile.name}
                </p>
              )}
              {sessionNoteError && (
                <p className="text-[11px] font-semibold text-rose-600">
                  {sessionNoteError}
                </p>
              )}
            </div>

            {/* Live 75% Threshold Calculation Box */}
            <div className="p-3.5 rounded-xl bg-blue-500 text-white border border-blue-600 flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-sans text-white uppercase block">
                  75% ATTENDANCE ELIGIBILITY THRESHOLD
                </span>
                <span className="text-xs text-white">
                  Students must attend at least{" "}
                  <strong className="text-white font-sans">
                    {requiredLecturesPreview} of {totalClasses || 0}
                  </strong>{" "}
                  lectures to qualify for exams.
                </span>
              </div>
              <ScanFace className="w-5 h-5 text-white shrink-0" />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSessionModal(false)}
                className="px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingSession || sessionNoteUploading || courses.length === 0}
                className="px-5 py-2.5 min-h-[42px] bg-blue-500 text-white rounded-xl text-xs font-semibold hover:bg-blue-600 disabled:bg-slate-300 transition shadow-sm shadow-blue-500/20"
              >
                {creatingSession || sessionNoteUploading
                  ? sessionNoteUploading
                    ? "Uploading note..."
                    : "Creating..."
                  : "Create Session"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({ badge, title, subtitle, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-lg max-h-[92dvh] overflow-y-auto p-5 sm:p-8 pb-safe shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 sm:top-5 right-4 sm:right-5 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
        >
          <X className="h-3.5 w-3.5" />
          <span>Cancel</span>
        </button>
        {badge && (
          <div className="text-[11px] font-sans font-semibold text-black uppercase tracking-wider mb-1 pr-20">
            {badge}
          </div>
        )}
        <h2 className="text-lg sm:text-xl font-bold text-slate-900 pr-20">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-1 mb-5 sm:mb-6">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}
