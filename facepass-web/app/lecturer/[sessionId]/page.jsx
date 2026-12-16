"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "react-toastify";
import {
  useGetSessionDashboardQuery,
  useGetSessionHistoryQuery,
  useManualOverrideMutation,
  useAddCoLecturerMutation,
  useUpdateSessionMutation,
} from "@/app/lib/api/facepassApi";
import {
  Users,
  BarChart3,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Settings,
  Download,
  UserPlus,
  X,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Search,
  BookOpen,
  Award,
  LogOut,
  FileSpreadsheet,
  Sparkles,
  CloudUpload,
  Cpu,
  XCircle,
  Eye,
  Link2,
  Check,
  Calendar,
  Bell,
  RotateCcw,
  ClipboardList,
} from "lucide-react";
import Link from "next/link";
import axios from "axios";
import { useDispatch, useSelector } from "react-redux";
import { logout } from "@/app/lib/features/user/userStore";
import CPLogo from "@/app/ui/CPLogo";
import VisionScannerModal from "@/app/ui/lecturer/VisionScannerModal";
import AttendanceReviewModal from "@/app/ui/lecturer/AttendanceReviewModal";
import StudentAuditDrawer from "@/app/ui/lecturer/StudentAuditDrawer";
import {
  CourseMaterialsPanel,
  QuizzesAndGradesPanel,
  TimetableAndNotificationsPanel,
} from "@/app/ui/lecturer/SessionResourcesTabs";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

// Rekognition similarity threshold. Sent explicitly on every scan because the
// merged backend's legacy image route does
//   threshold = float(request.data.get('threshold') or 0) or None
// (facepass_integration/legacy_views.py) and then passes that None into
// scan_attendance_image(), whose `FaceMatchThreshold=float(threshold)` raises
// "float() argument must be a string or a real number, not 'NoneType'" -> 502.
// 85 is the backend's own DEFAULT_MATCH_THRESHOLD.
const MATCH_THRESHOLD = 85;

export default function SessionControlRoom() {
  const { sessionId } = useParams();
  const dispatch = useDispatch();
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
    refetch: refetchDashboard,
  } = useGetSessionDashboardQuery(sessionId, {
    pollingInterval: 10000,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const { data: historyData, refetch: refetchHistory } =
    useGetSessionHistoryQuery(sessionId);
  const [manualOverride] = useManualOverrideMutation();
  const [addCoLecturer] = useAddCoLecturerMutation();
  const [updateSession] = useUpdateSessionMutation();

  // Roster Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDept, setFilterDept] = useState("All");

  // Student Audit Drawer state
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [auditData, setAuditData] = useState(null);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Navigation & Modals
  const [activeTab, setActiveTab] = useState("roster");
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showCoLecturerModal, setShowCoLecturerModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [coLecturerEmail, setCoLecturerEmail] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [copiedCoursePassLink, setCopiedCoursePassLink] = useState(false);

  // Attendance Scan Jobs & Intruder Alert State
  const [attendanceJobs, setAttendanceJobs] = useState([]);
  const [intruderAlert, setIntruderAlert] = useState(null);
  const jobControllersRef = useRef({});
  // Keeps the captured frame/video in memory so a failed job can be retried
  // without making the lecturer walk back into the classroom and re-record.
  const jobFilesRef = useRef({});
  const lastSubmitRef = useRef({ name: null, at: 0 });

  // Scan -> review -> take: a scan only recognises faces; the review panel
  // holds the confirmed list until the lecturer presses Take Attendance.
  const [reviewJobId, setReviewJobId] = useState(null);
  const [takingReview, setTakingReview] = useState(false);
  const reviewJob = attendanceJobs.find((j) => j.id === reviewJobId) || null;

  const startAttendanceJob = (file, mode) => {
    // Backstop against a double submit reaching the network twice (the scanner
    // modal also locks its button): the same capture can never start two jobs.
    const now = Date.now();
    if (
      lastSubmitRef.current.name === file.name &&
      now - lastSubmitRef.current.at < 4000
    ) {
      return;
    }
    lastSubmitRef.current = { name: file.name, at: now };

    const jobId = now.toString();
    const newJob = {
      id: jobId,
      fileName: file.name,
      mode,
      stage: "uploading", // uploading | processing | done | error
      uploadProgress: 0,
      results: null,
      error: null,
      failedStep: null, // presign | upload | recognize
    };
    jobFilesRef.current[jobId] = { file, mode };
    setAttendanceJobs((prev) => [...prev, newJob]);
    runAttendancePipeline(jobId, file, mode);
  };

  // Re-runs the exact same capture after a failure (network drop, timeout, 5xx).
  const retryAttendanceJob = (jobId) => {
    const entry = jobFilesRef.current[jobId];
    if (!entry) {
      toast.error("That capture is no longer in memory — please record again.");
      return;
    }
    const stale = jobControllersRef.current[jobId];
    if (stale?.pollInterval) clearInterval(stale.pollInterval);
    if (stale?.controller) stale.controller.abort();
    delete jobControllersRef.current[jobId];

    updateJob(jobId, {
      stage: "uploading",
      uploadProgress: 0,
      results: null,
      error: null,
      failedStep: null,
    });
    toast.info("Retrying attendance scan…");
    runAttendancePipeline(jobId, entry.file, entry.mode);
  };

  const updateJob = (jobId, updates) => {
    setAttendanceJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, ...updates } : j))
    );
  };

  const removeJob = (jobId) => {
    const entry = jobControllersRef.current[jobId];
    if (entry) {
      if (entry.controller) {
        entry.controller.abort();
      }
      if (entry.pollInterval) {
        clearInterval(entry.pollInterval);
      }
      delete jobControllersRef.current[jobId];
    }
    delete jobFilesRef.current[jobId];
    setReviewJobId((prev) => (prev === jobId ? null : prev));
    setAttendanceJobs((prev) => {
      const target = prev.find((j) => j.id === jobId);
      if (
        target &&
        (target.stage === "uploading" || target.stage === "processing")
      ) {
        toast.info("Attendance scan cancelled.");
      }
      return prev.filter((j) => j.id !== jobId);
    });
  };

  const onAttendanceComplete = () => {
    refetchDashboard();
    refetchHistory();
  };

  // Persists the lecturer-confirmed list (face-matched + manually added) as a
  // new AttendanceSession with one present-record per student. Nothing is
  // written by the scan itself — only this action marks attendance.
  const takeAttendance = async (jobId, students, onError) => {
    if (!students || students.length === 0) return;
    const job = attendanceJobs.find((j) => j.id === jobId);
    setTakingReview(true);
    try {
      const res = await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/attendance/take`,
        {
          students: students.map((s) => ({
            student_id: s.student_id,
            confidence: s.confidence ?? null,
          })),
          s3_key: job?.s3Key || "",
          session_title: null,
        },
        { headers: { Authorization: `Bearer ${user.access_token}` } }
      );
      const data = res.data || {};
      updateJob(jobId, {
        stage: "done",
        results: data,
        matchedFaces: null,
        s3Key: null,
      });
      delete jobFilesRef.current[jobId];
      setReviewJobId(null);
      toast.success(
        data.message ||
          `Attendance marked for ${data.marked_present_count} student(s).`
      );
      onAttendanceComplete();
    } catch (err) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.detail ||
        "Take attendance failed. Please try again.";
      if (onError) onError(msg);
      toast.error(msg);
    } finally {
      setTakingReview(false);
    }
  };

  // Chrome/Safari report a dead socket (or a reused keep-alive connection that
  // the phone killed while the camera was open) as a *CORS* failure: "Response
  // to preflight request doesn't pass access control check". The server's CORS
  // is fine, and browsers never retry a preflight themselves, so a single
  // automatic resend on a fresh connection clears it. Safe here because both
  // wrapped calls are side-effect free: presign only mints a URL, and the S3
  // PUT merely re-uploads the same bytes.
  const withNetworkRetry = async (request, label) => {
    try {
      return await request();
    } catch (err) {
      const isAbort =
        axios.isCancel(err) || err?.name === "CanceledError";
      if (isAbort || err?.response) throw err; // real HTTP error: don't retry
      toast.info(`${label}: connection dropped, retrying…`);
      await new Promise((resolve) => setTimeout(resolve, 800));
      return await request();
    }
  };

  const runAttendancePipeline = async (jobId, file, mode) => {
    const controller = new AbortController();
    jobControllersRef.current[jobId] = { controller, pollInterval: null };
    let failedStep = "presign";
    let uploadOrigin = "the storage service";
    try {
      const fileType =
        file.type || (mode === "video" ? "video/mp4" : "image/jpeg");
      const presignedRes = await withNetworkRetry(
        () =>
          axios.get(
            `${API_URL}lecturer/sessions/${sessionId}/attendance/presigned-url`,
            {
              params: { file_name: file.name, file_type: fileType },
              headers: { Authorization: `Bearer ${user.access_token}` },
              signal: controller.signal,
            }
          ),
        "Upload setup"
      );
      const { presigned_url, s3_key } = presignedRes.data;

      // A browser only says "Network Error" when the upload target never
      // answered: wrong host, plain HTTP on an HTTPS page (mixed content), or
      // a bucket whose CORS does not list this origin. Name the target so the
      // failure is diagnosable instead of a mystery.
      try {
        const target = new URL(presigned_url);
        uploadOrigin = `${target.protocol}//${target.host}`;
        if (target.protocol !== "https:") {
          throw new Error(
            `Storage URL from the API is ${uploadOrigin} — an HTTPS page cannot upload to plain HTTP (mixed content), so the browser blocks it.`
          );
        }
      } catch (err) {
        if (err instanceof TypeError) {
          throw new Error(
            `Storage URL from the API is not a valid URL: ${String(
              presigned_url
            ).slice(0, 60)}… (response fields: ${Object.keys(
              presignedRes.data || {}
            ).join(", ")})`
          );
        }
        throw err;
      }

      failedStep = "upload";
      await withNetworkRetry(
        () =>
          axios.put(presigned_url, file, {
            headers: { "Content-Type": fileType },
            signal: controller.signal,
            onUploadProgress: (progressEvent) => {
              const pct = progressEvent.total
                ? Math.round((progressEvent.loaded * 100) / progressEvent.total)
                : 50;
              updateJob(jobId, { uploadProgress: pct });
            },
          }),
        "Photo upload"
      );

      failedStep = "recognize";
      updateJob(jobId, { stage: "processing", uploadProgress: 100 });

      if (mode === "image") {
        // Scan -> review: recognise faces only. Nothing is recorded until the
        // lecturer confirms the list (face-matched + manually added) in the
        // review panel and presses Take Attendance.
        const res = await axios.post(
          `${API_URL}lecturer/sessions/${sessionId}/attendance/image`,
          { s3_key, threshold: MATCH_THRESHOLD, review: true },
          {
            headers: { Authorization: `Bearer ${user.access_token}` },
            signal: controller.signal,
          }
        );
        const data = res.data || {};
        const matchedFaces = Array.isArray(data.matched_faces)
          ? data.matched_faces
          : [];
        const detected = data.detected_faces ?? data.total_faces_detected ?? 0;

        updateJob(jobId, {
          stage: "review",
          matchedFaces,
          s3Key: s3_key,
          results: null,
          error: null,
        });
        setReviewJobId(jobId);

        if (matchedFaces.length > 0) {
          toast.success(
            `${matchedFaces.length} face(s) matched — review the list, then take attendance.`
          );
        } else if (detected > 0) {
          toast.info(
            `${detected} face(s) detected but none matched — review the list or add students manually.`
          );
        } else {
          toast.info(
            "No faces were detected in that capture — you can still add students manually."
          );
        }
      } else {
        const res = await axios.post(
          `${API_URL}lecturer/sessions/${sessionId}/attendance/video`,
          { s3_key },
          {
            headers: { Authorization: `Bearer ${user.access_token}` },
            signal: controller.signal,
          }
        );
        const rekogJobId = res.data.job_id;

        const pollInterval = setInterval(async () => {
          try {
            const poll = await axios.get(
              `${API_URL}lecturer/sessions/${sessionId}/attendance/video-status/${rekogJobId}`,
              {
                headers: { Authorization: `Bearer ${user.access_token}` },
                signal: controller.signal,
              }
            );
            if (poll.data.status === "complete") {
              clearInterval(pollInterval);
              updateJob(jobId, { stage: "done", results: poll.data });
              delete jobFilesRef.current[jobId];
              toast.success(
                `Recognized ${poll.data.unique_faces_recognized} students from video`
              );
              if (poll.data.unknown_faces && poll.data.unknown_faces > 0) {
                setIntruderAlert(
                  `Notice: ${poll.data.unknown_faces} unverified face(s) detected in classroom video.`
                );
              }
              onAttendanceComplete();
            } else if (poll.data.status === "failed") {
              clearInterval(pollInterval);
              updateJob(jobId, {
                stage: "error",
                error:
                  "Face recognition failed: the server could not process that video. Try a shorter clip or retry.",
                failedStep: "recognize",
              });
              toast.error("Video processing failed — tap Retry.");
            }
          } catch (pollErr) {
            if (axios.isCancel(pollErr) || pollErr?.name === "CanceledError") {
              clearInterval(pollInterval);
              return;
            }
            clearInterval(pollInterval);
            updateJob(jobId, {
              stage: "error",
              error:
                "Face recognition failed: the browser lost contact with the server while checking the results.",
              failedStep: "recognize",
            });
            toast.error("Face recognition polling failed — tap Retry.");
          }
        }, 5000);
        if (jobControllersRef.current[jobId]) {
          jobControllersRef.current[jobId].pollInterval = pollInterval;
        }
      }
    } catch (err) {
      if (axios.isCancel(err) || err?.name === "CanceledError") {
        return;
      }

      const status = err?.response?.status;
      const serverMessage =
        err?.response?.data?.error ||
        err?.response?.data?.detail ||
        err?.response?.data?.message;
      const stepLabel =
        failedStep === "presign"
          ? "Could not start the upload"
          : failedStep === "upload"
          ? "Capture upload failed"
          : "Face recognition failed";

      // No `response` object at all means the request never reached (or its
      // answer never came back from) the server: offline, flaky mobile data,
      // the phone dropping sockets while the camera was in use, an ad/tracking
      // blocker, or a CORS block. Retrying the same capture is the right move.
      const detail = serverMessage
        ? `${status ? `HTTP ${status}: ` : ""}${serverMessage}`
        : status
        ? `${err.message || "Request failed"} (HTTP ${status})`
        : failedStep === "upload"
        ? `Network Error — ${uploadOrigin} did not answer. Check your connection, then tap Retry. If it keeps failing, that storage host is blocking the upload (missing CORS rule or wrong bucket).`
        : "Network Error — the API did not answer. Check your connection, then tap Retry.";

      const message = `${stepLabel}. ${detail}`;
      updateJob(jobId, { stage: "error", error: message, failedStep });
      toast.error(message);
    }
  };

  const handleOpenStudentAudit = async (student) => {
    setSelectedStudent(student);
    setAuditData(null);
    setLoadingAudit(true);
    try {
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/student-audit/${student.id}`,
        { headers: { Authorization: `Bearer ${user.access_token}` } }
      );
      setAuditData(res.data);
    } catch {
      setAuditData({ student_id: student.id, history: [], quizzes: [] });
    } finally {
      setLoadingAudit(false);
    }
  };

  const studentsList = dashboard?.students || [];
  const allDepartments = useMemo(() => {
    const set = new Set(studentsList.map((s) => s.department || "N/A"));
    return Array.from(set).sort();
  }, [studentsList]);

  // Filtered students for Roster tab (Fixes previous un-wired searchQuery & filterDept bug)
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studentsList.filter((s) => {
      const dept = s.department || "N/A";
      const levelStr = s.level ? `${s.level}l` : "";
      const matchesDept = filterDept === "All" || dept === filterDept;
      const matchesQuery =
        !q ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.matric && s.matric.toLowerCase().includes(q)) ||
        dept.toLowerCase().includes(q) ||
        levelStr.includes(q);
      return matchesDept && matchesQuery;
    });
  }, [studentsList, searchQuery, filterDept]);

  const groupedByDept = useMemo(() => {
    const groups = {};
    filteredStudents.forEach((s) => {
      const dept = s.department || "N/A";
      if (!groups[dept]) groups[dept] = [];
      groups[dept].push(s);
    });
    return groups;
  }, [filteredStudents]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-500 text-white flex items-center justify-center animate-pulse">
          <ScanFace className="w-5 h-5" />
        </div>
        <div className="text-xs font-sans uppercase tracking-wider text-slate-500">
          SYNCHRONIZING SESSION CONTROL ROOM...
        </div>
      </div>
    );
  }

  if (!dashboard) {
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

  const { session, stats, at_risk_students, lecturers } = dashboard;
  const history = historyData?.data || [];

  const handleExportExcel = async () => {
    setDownloading(true);
    try {
      const response = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/export`,
        {
          responseType: "blob",
          headers: { Authorization: `Bearer ${user.access_token}` },
        }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Attendance_${session.courseID}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Excel attendance ledger downloaded!");
    } catch {
      toast.error("Excel export failed.");
    } finally {
      setDownloading(false);
    }
  };

  const handleExportCSV = async () => {
    try {
      const response = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/export-csv`,
        {
          responseType: "blob",
          headers: { Authorization: `Bearer ${user.access_token}` },
        }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `CoursePass_Roster_${session.courseID}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Course overview CSV exported!");
    } catch {
      toast.error("CSV export failed.");
    }
  };

  // Per-lecture CSV: date + total marked + only the students marked present.
  const downloadSessionCSV = async (sessionIdToDownload) => {
    try {
      const response = await axios.get(
        `${API_URL}facepass/lecturer/courses/${sessionId}/attendance/export/`,
        {
          params: { session_id: sessionIdToDownload },
          responseType: "blob",
          headers: { Authorization: `Bearer ${user.access_token}` },
        }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `Attendance_${session.courseID}_${sessionIdToDownload.slice(0, 8)}.csv`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("This lecture's attendance CSV downloaded!");
    } catch {
      toast.error("CSV download failed — try again.");
    }
  };

  const handleOverride = async (logId, newStatus) => {
    try {
      await manualOverride({ sessionId, logId, status: newStatus }).unwrap();
      toast.success(
        `Attendance status updated to ${newStatus.toUpperCase()} & synced`
      );
    } catch {
      toast.error("Manual override failed.");
    }
  };

  const handleAddCoLecturer = async (e) => {
    e.preventDefault();
    try {
      await addCoLecturer({
        sessionId,
        email: coLecturerEmail.trim(),
      }).unwrap();
      toast.success("Co-lecturer granted session access!");
      setShowCoLecturerModal(false);
      setCoLecturerEmail("");
      refetchDashboard();
    } catch (err) {
      toast.error(err?.data?.error || "Failed to add co-lecturer");
    }
  };

  const handleLogout = () => {
    dispatch(logout());
    router.push("/login");
    toast.success("Signed out.");
  };

  const handleCopyCoursePassLink = async () => {
    const baseUrl = (
      process.env.NEXT_PUBLIC_COURSEPASS_URL || "https://www.coursepass.app"
    ).replace(/\/$/, "");
    const courseCode = session?.courseID || "";
    const courseName = session?.course_name || courseCode;
    const enrollUrl = `${baseUrl}/dashboard/CourseDetail?course=${encodeURIComponent(
      courseCode
    )}&courseName=${encodeURIComponent(
      courseName
    )}&sessionId=${encodeURIComponent(session?.id || sessionId)}&autoEnroll=1`;

    try {
      await navigator.clipboard.writeText(enrollUrl);
      setCopiedCoursePassLink(true);
      toast.success(
        "CoursePass link copied! Students who click it will be auto-enrolled and taken to register their face if needed."
      );
      setTimeout(() => setCopiedCoursePassLink(false), 2500);
    } catch {
      toast.error("Failed to copy link. Please try again.");
    }
  };

  const tabs = [
    {
      key: "roster",
      label: `Class Register (${studentsList.length})`,
      icon: Users,
    },
    {
      key: "history",
      label: `Attendance History (${history.length})`,
      icon: Clock,
    },
    {
      key: "at-risk",
      label: `At-Risk Watchlist (${stats.at_risk_count})`,
      icon: AlertTriangle,
    },
    {
      key: "materials",
      label: "Course Materials",
      icon: BookOpen,
    },
    {
      key: "quizzes",
      label: "Quizzes & Grades",
      icon: Award,
    },
    {
      key: "timetable",
      label: `Timetable & Alerts (${(session.timetable || []).length})`,
      icon: Calendar,
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col">
      {/* ── Top Control Room Bar ── */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/90 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-3.5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Link
              href="/lecturer"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition shrink-0 mt-0.5 sm:mt-0"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="px-2 py-0.5 rounded bg-blue-500 text-white font-sans text-[11px] sm:text-xs font-bold">
                  {session.courseID}
                </span>
                <span className="text-[11px] sm:text-xs font-sans text-slate-500 truncate">
                  SESSION {session.session_name} •{" "}
                  {session.total_expected_classes} LECTURES
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-sans text-blue-700">
                  Course {session.courseID}
                </span>
              </div>
              <h1 className="text-sm sm:text-lg font-bold text-slate-900 mt-0.5 truncate">
                {session.course_name}
              </h1>
            </div>
          </div>

          {/* Right Action Controls (Mobile: Full-width primary scanner CTA + compact scrollable secondary row) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setShowScannerModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition w-full sm:w-auto shrink-0"
            >
              <ScanFace className="w-4 h-4 text-white shrink-0" />
              <span>Take Attendance</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
              {user?.role === "admin" && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 bg-blue-500 hover:bg-blue-600 text-white px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl font-semibold text-xs transition shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                  <span>Admin</span>
                </Link>
              )}

              <button
                onClick={handleCopyCoursePassLink}
                title="Copy CoursePass student auto-enrollment & face registration link"
                className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 rounded-xl border text-xs font-semibold transition shrink-0 ${
                  copiedCoursePassLink
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                    : "border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 text-blue-700"
                }`}
              >
                {copiedCoursePassLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>Copy CoursePass Link</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setActiveTab("timetable")}
                title="Configure weekly lecture timetable & push notifications to enrolled CoursePass students"
                className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 rounded-xl border text-xs font-semibold transition shrink-0 ${
                  activeTab === "timetable"
                    ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
                    : "border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100/80 text-indigo-700"
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Timetable &amp; Push Alerts</span>
              </button>

              <button
                onClick={() => setShowCoLecturerModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                <span>Co-Lecturer</span>
              </button>

              <button
                onClick={() => setShowSettingsModal(true)}
                title="Session Settings"
                className="inline-flex items-center gap-1.5 px-3 sm:p-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition shrink-0"
              >
                <Settings className="w-4 h-4" />
                <span className="sm:hidden">Settings</span>
              </button>

              <button
                onClick={handleExportExcel}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{downloading ? "Exporting..." : "Export Excel"}</span>
              </button>

              <button
                onClick={handleLogout}
                title="Sign Out"
                className="p-2 sm:p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition shrink-0 ml-auto sm:ml-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Co-Lecturers Bar */}
        {lecturers && lecturers.length > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 border-t border-slate-100 flex items-center gap-2 text-xs overflow-x-auto no-scrollbar">
            <span className="font-sans text-[11px] uppercase text-slate-400 shrink-0">
              ASSIGNED FACULTY:
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {lecturers.map((l) => (
                <span
                  key={l.id}
                  className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-xs shrink-0"
                >
                  {l.name}
                </span>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* ── Main Control Room Body ── */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Intruder / Unregistered Face Alert Banner */}
        {intruderAlert && (
          <div className="rounded-2xl bg-rose-950 text-white border border-rose-500/50 p-4 flex items-start justify-between gap-4 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[11px] font-sans uppercase tracking-wider text-rose-300 font-bold">
                  ATTENDANCE NOTICE // UNREGISTERED STUDENT
                </div>
                <p className="text-xs sm:text-sm text-rose-100 mt-0.5">
                  {intruderAlert}
                </p>
              </div>
            </div>
            <button
              onClick={() => setIntruderAlert(null)}
              className="p-1.5 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ── 4 Precision KPI Telemetry Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">ENROLLED ROSTER</span>
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-700 shrink-0" />
            </div>
            <div className="mt-2.5 sm:mt-3 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans text-slate-900">
                {stats.total_enrolled}
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-slate-500">
                STUDENTS
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">MEAN ATTENDANCE</span>
              <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
            </div>
            <div className="mt-2.5 sm:mt-3 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans text-slate-900">
                {stats.average_attendance}%
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-blue-600 bg-blue-50 px-1.5 sm:px-2 py-0.5 rounded">
                TARGET ≥75%
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">EXAM ELIGIBLE (≥75%)</span>
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="mt-2.5 sm:mt-3 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans text-emerald-600">
                {stats.eligible_count}
              </span>
              <span className="text-[10px] sm:text-[11px] font-sans text-emerald-700 bg-emerald-50 px-1.5 sm:px-2 py-0.5 rounded">
                CLEARED
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-sans text-slate-400 uppercase gap-1">
              <span className="truncate">AT-RISK (&lt;75%)</span>
              <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 shrink-0" />
            </div>
            <div className="mt-2.5 sm:mt-3 flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-2xl sm:text-3xl font-bold font-sans text-rose-600">
                {stats.at_risk_count}
              </span>
              <button
                onClick={() => setActiveTab("at-risk")}
                className="text-[10px] sm:text-[11px] font-sans text-rose-600 hover:underline"
              >
                INSPECT →
              </button>
            </div>
          </div>
        </div>

        {/* ── 5-Tab Navigation Strip ── */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-white p-1.5 rounded-2xl border border-slate-200/90 w-full sm:w-fit">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold transition shrink-0 ${
                  active
                    ? "bg-blue-500 text-white shadow-md shadow-blue-500/20"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    active ? "text-white" : "text-slate-400"
                  }`}
                />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: CLASS REGISTER (ROSTER) ── */}
        {activeTab === "roster" && (
          <div className="space-y-5">
            {/* Search & Department Filter Bar */}
            <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90">
              <div className="flex flex-col sm:flex-row gap-3 flex-1">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search student by name, matric number, or department..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-slate-900 outline-none transition"
                  />
                </div>

                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-700 focus:bg-white focus:border-slate-900 outline-none"
                >
                  <option value="All">
                    All Departments ({allDepartments.length})
                  </option>
                  {allDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-2">
                <span className="text-[10px] sm:text-[11px] font-sans text-slate-400">
                  TAP ANY STUDENT TO VIEW DETAILED ATTENDANCE
                </span>
                <button
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {Object.keys(groupedByDept).length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center">
                <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-bold text-slate-800 mb-1">
                  {studentsList.length === 0
                    ? "No Students Enrolled in This Session Yet"
                    : "No Students Match Your Search Filter"}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {studentsList.length === 0
                    ? "Share the CoursePass enrollment link with your students so they are automatically enrolled in this course and prompted to register their face."
                    : "Try clearing your search query or switching back to All Departments."}
                </p>
                {studentsList.length === 0 && (
                  <button
                    onClick={handleCopyCoursePassLink}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold shadow-sm transition"
                  >
                    {copiedCoursePassLink ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>CoursePass Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        <span>Copy CoursePass Enrollment Link</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            ) : (
              Object.keys(groupedByDept)
                .sort()
                .map((dept) => (
                  <div
                    key={dept}
                    className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs"
                  >
                    <div className="px-4 sm:px-6 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                        <span className="font-sans text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
                          DEPARTMENT // {dept}
                        </span>
                      </div>
                      <span className="text-[11px] font-sans font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-md shrink-0">
                        {groupedByDept[dept].length} Students
                      </span>
                    </div>

                    {/* Mobile Student Roster Cards (<768px) */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {groupedByDept[dept].map((s, i) => (
                        <div
                          key={s.id}
                          onClick={() => handleOpenStudentAudit(s)}
                          className="p-4 hover:bg-slate-50 active:bg-slate-100/70 transition cursor-pointer space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-sans text-slate-400">
                                  #{String(i + 1).padStart(2, "0")}
                                </span>
                                <span className="text-sm font-bold text-slate-900 truncate">
                                  {s.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-xs font-sans text-slate-500 mt-0.5">
                                <span>{s.matric}</span>
                                {s.level && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                    {s.level}L
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase border shrink-0 ${
                                s.eligible
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : s.percentage >= 65
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                              }`}
                            >
                              {s.eligible
                                ? "ELIGIBLE"
                                : s.percentage >= 65
                                ? "WARNING"
                                : "INELIGIBLE"}
                            </span>
                          </div>

                          {/* 75% Progress Gauge */}
                          <div>
                            <div className="flex items-center justify-between text-[11px] font-sans mb-1">
                              <span className="text-slate-500">
                                75% Threshold Gauge
                              </span>
                              <span className="font-bold text-slate-900">
                                {s.percentage}%
                              </span>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  s.eligible
                                    ? "bg-emerald-500"
                                    : s.percentage >= 65
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                }`}
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(0, s.percentage || 0)
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>

                          {/* Bottom Counts & Audit CTA */}
                          <div className="flex items-center justify-between pt-1 text-xs font-sans">
                            <div className="flex items-center gap-3">
                              <span className="text-slate-600">
                                Present:{" "}
                                <strong className="text-emerald-600">
                                  {s.days_attended}
                                </strong>
                                {s.excused > 0 && (
                                  <span className="text-blue-600 ml-1">
                                    (+{s.excused} exc)
                                  </span>
                                )}
                              </span>
                              <span className="text-slate-600">
                                Missed:{" "}
                                <strong className="text-rose-600">
                                  {s.days_missed}
                                </strong>
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
                              <Eye className="w-3.5 h-3.5" />
                              View Record
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table (≥768px) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-100 text-[10px] font-sans uppercase tracking-wider text-slate-400">
                            <th className="py-3.5 px-6">#</th>
                            <th className="py-3.5 px-6">Student Name</th>
                            <th className="py-3.5 px-6">Matric No.</th>
                            <th className="py-3.5 px-6">Attended / Excused</th>
                            <th className="py-3.5 px-6">Missed</th>
                            <th className="py-3.5 px-6">75% Threshold Gauge</th>
                            <th className="py-3.5 px-6">Eligibility</th>
                            <th className="py-3.5 px-6 text-right">Record</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {groupedByDept[dept].map((s, i) => (
                            <tr
                              key={s.id}
                              onClick={() => handleOpenStudentAudit(s)}
                              className="hover:bg-slate-50/90 cursor-pointer transition group"
                            >
                              <td className="py-3.5 px-6 font-sans text-slate-400">
                                {String(i + 1).padStart(2, "0")}
                              </td>
                              <td className="py-3.5 px-6 font-semibold text-slate-900 group-hover:text-blue-600">
                                {s.name}
                              </td>
                              <td className="py-3.5 px-6 font-sans text-slate-600">
                                <div>{s.matric}</div>
                                {s.level && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                    {s.level}L
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-6 font-sans">
                                <span className="font-bold text-emerald-600">
                                  {s.days_attended}
                                </span>
                                {s.excused > 0 && (
                                  <span className="ml-1.5 text-[11px] text-blue-600">
                                    (+{s.excused} exc)
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-6 font-sans font-bold text-rose-600">
                                {s.days_missed}
                              </td>
                              <td className="py-3.5 px-6 w-48">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        s.eligible
                                          ? "bg-emerald-500"
                                          : s.percentage >= 65
                                          ? "bg-amber-500"
                                          : "bg-rose-500"
                                      }`}
                                      style={{
                                        width: `${Math.min(
                                          100,
                                          Math.max(0, s.percentage || 0)
                                        )}%`,
                                      }}
                                    />
                                  </div>
                                  <span className="font-sans font-bold text-slate-800 w-12 text-right">
                                    {s.percentage}%
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-6">
                                <span
                                  className={`inline-flex px-2.5 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase border ${
                                    s.eligible
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : s.percentage >= 65
                                      ? "bg-amber-50 text-amber-700 border-amber-200"
                                      : "bg-rose-50 text-rose-700 border-rose-200"
                                  }`}
                                >
                                  {s.eligible
                                    ? "ELIGIBLE"
                                    : s.percentage >= 65
                                    ? "WARNING"
                                    : "INELIGIBLE"}
                                </span>
                              </td>
                              <td className="py-3.5 px-6 text-right">
                                <span className="inline-flex items-center gap-1 text-[11px] font-sans text-slate-400 group-hover:text-slate-900">
                                  <Eye className="w-3.5 h-3.5" />
                                  View
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
            )}
          </div>
        )}

        {/* ── TAB 2: ATTENDANCE HISTORY & MANUAL OVERRIDE ── */}
        {activeTab === "history" && (
          <div className="space-y-4">
            {history.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center">
                <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-bold text-slate-800 mb-1">
                  No Attendance Records Saved Yet
                </p>
                <p className="text-xs text-slate-500 mb-4">
                  Take attendance to capture a classroom photo, live snapshot, or video.
                </p>
                <button
                  onClick={() => setShowScannerModal(true)}
                  className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold shadow-md shadow-blue-500/20"
                >
                  Take Attendance
                </button>
              </div>
            ) : (
              history.map((day) => (
                <div
                  key={day.date}
                  className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs"
                >
                  <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-2.5 sm:gap-3">
                      <span className="px-2.5 py-1 rounded-lg bg-blue-500 text-white font-sans text-xs font-bold">
                        {day.date}
                      </span>
                      <span className="text-xs font-sans text-slate-600">
                        {day.total_present} / {day.total_records} PRESENT
                      </span>
                    </div>

                    <button
                      onClick={async () => {
                        try {
                          const response = await axios.get(
                            `${API_URL}lecturer/sessions/${sessionId}/export-date/${day.date}`,
                            {
                              responseType: "blob",
                              headers: {
                                Authorization: `Bearer ${user.access_token}`,
                              },
                            }
                          );
                          const url = window.URL.createObjectURL(
                            new Blob([response.data])
                          );
                          const link = document.createElement("a");
                          link.href = url;
                          link.setAttribute(
                            "download",
                            `Attendance_${session.courseID}_${day.date}.xlsx`
                          );
                          document.body.appendChild(link);
                          link.click();
                          link.remove();
                          toast.success(`Exported ${day.date} sheet!`);
                        } catch {
                          toast.error("Date export failed.");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Date Excel</span>
                    </button>
                  </div>

                  {/* Mobile Attendance Log Cards (<768px) */}
                  <div className="md:hidden divide-y divide-slate-100">
                    {day.entries.map((entry) => (
                      <div
                        key={entry.log_id}
                        className="p-4 space-y-2.5 hover:bg-slate-50/60 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 truncate">
                              {entry.student_name}
                            </div>
                            <div className="text-xs font-sans text-slate-500">
                              {entry.student_matric}
                            </div>
                          </div>
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase border shrink-0 ${
                              entry.status === "present"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : entry.status === "excused"
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            {entry.status}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="text-[11px] font-sans text-slate-500 truncate">
                            {entry.time || "—"} • {entry.recorded_by}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-sans uppercase text-slate-400">
                              Override:
                            </span>
                            <select
                              value={entry.status}
                              onChange={(e) =>
                                handleOverride(entry.log_id, e.target.value)
                              }
                              className="text-xs font-sans border border-slate-200 rounded-lg px-2.5 py-1.5 min-h-[36px] text-slate-700 bg-white hover:border-slate-400 focus:border-slate-900 outline-none cursor-pointer"
                            >
                              <option value="present">PRESENT</option>
                              <option value="excused">EXCUSED</option>
                              <option value="absent">ABSENT</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Attendance History Table (≥768px) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 text-[10px] font-sans uppercase tracking-wider text-slate-400">
                          <th className="py-3 px-6">Student Name</th>
                          <th className="py-3 px-6">Matric No.</th>
                          <th className="py-3 px-6">Timestamp</th>
                          <th className="py-3 px-6">Verified By</th>
                          <th className="py-3 px-6">Status</th>
                          <th className="py-3 px-6 text-right">
                            Lecturer Override
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {day.entries.map((entry) => (
                          <tr
                            key={entry.log_id}
                            className="hover:bg-slate-50/70 transition"
                          >
                            <td className="py-3 px-6 font-semibold text-slate-900">
                              {entry.student_name}
                            </td>
                            <td className="py-3 px-6 font-sans text-slate-600">
                              {entry.student_matric}
                            </td>
                            <td className="py-3 px-6 font-sans text-slate-500">
                              {entry.time || "—"}
                            </td>
                            <td className="py-3 px-6 text-slate-500">
                              {entry.recorded_by}
                            </td>
                            <td className="py-3 px-6">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase border ${
                                  entry.status === "present"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : entry.status === "excused"
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                }`}
                              >
                                {entry.status}
                              </span>
                            </td>
                            <td className="py-3 px-6 text-right">
                              <select
                                value={entry.status}
                                onChange={(e) =>
                                  handleOverride(entry.log_id, e.target.value)
                                }
                                className="text-xs font-sans border border-slate-200 rounded-lg px-2.5 py-1 text-slate-700 bg-white hover:border-slate-400 focus:border-slate-900 outline-none cursor-pointer"
                              >
                                <option value="present">PRESENT</option>
                                <option value="excused">EXCUSED</option>
                                <option value="absent">ABSENT</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ── TAB 3: AT-RISK WATCHLIST (<75%) ── */}
        {activeTab === "at-risk" && (
          <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs">
            <div className="px-4 sm:px-6 py-4 bg-rose-50/70 border-b border-rose-200/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-sans text-rose-700 font-bold uppercase tracking-wider">
                  COMPLIANCE WATCHLIST // BELOW 75% THRESHOLD
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Students Requiring Attendance Intervention (
                  {at_risk_students?.length || 0})
                </h3>
              </div>
              <span className="text-xs font-sans text-rose-700">
                REQUIRED: ≥{" "}
                {Math.ceil((session.total_expected_classes || 13) * 0.75)}{" "}
                LECTURES
              </span>
            </div>

            {at_risk_students && at_risk_students.length > 0 ? (
              <>
                {/* Mobile At-Risk Watchlist Cards (<768px) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {at_risk_students.map((s) => {
                    const req = Math.ceil(
                      (session.total_expected_classes || 13) * 0.75
                    );
                    const eff =
                      (Number(s.days_attended) || 0) +
                      (Number(s.excused) || 0);
                    const needed = Math.max(0, req - eff);
                    return (
                      <div
                        key={s.id}
                        onClick={() => handleOpenStudentAudit(s)}
                        className="p-4 space-y-3 hover:bg-rose-50/30 active:bg-rose-50/50 transition cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 truncate">
                              {s.name}
                            </div>
                            <div className="text-xs font-sans text-slate-500 mt-0.5">
                              {s.matric} • {s.department || "N/A"}
                            </div>
                          </div>
                          <span className="font-sans text-sm font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-lg shrink-0">
                            {s.percentage}%
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2 text-xs font-sans">
                            <span className="text-slate-600">
                              Attended:{" "}
                              <strong className="text-slate-900">
                                {eff} / {session.total_expected_classes}
                              </strong>
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 font-sans text-[11px] font-semibold text-rose-700">
                              +{needed} lecture{needed === 1 ? "" : "s"} needed
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenStudentAudit(s);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-blue-500 text-white font-sans text-[11px] font-semibold hover:bg-blue-600"
                          >
                            View Record
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop At-Risk Table (≥768px) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-sans uppercase tracking-wider text-slate-400">
                        <th className="py-3.5 px-6">Student Name</th>
                        <th className="py-3.5 px-6">Matric No.</th>
                        <th className="py-3.5 px-6">Department</th>
                        <th className="py-3.5 px-6">Attended</th>
                        <th className="py-3.5 px-6">Current Rate</th>
                        <th className="py-3.5 px-6">Recovery Deficit</th>
                        <th className="py-3.5 px-6 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {at_risk_students.map((s) => {
                        const req = Math.ceil(
                          (session.total_expected_classes || 13) * 0.75
                        );
                        const eff =
                          (Number(s.days_attended) || 0) +
                          (Number(s.excused) || 0);
                        const needed = Math.max(0, req - eff);
                        return (
                          <tr
                            key={s.id}
                            onClick={() => handleOpenStudentAudit(s)}
                            className="hover:bg-rose-50/30 cursor-pointer transition"
                          >
                            <td className="py-3.5 px-6 font-semibold text-slate-900">
                              {s.name}
                            </td>
                            <td className="py-3.5 px-6 font-sans text-slate-600">
                              {s.matric}
                            </td>
                            <td className="py-3.5 px-6 text-slate-500">
                              {s.department || "N/A"}
                            </td>
                            <td className="py-3.5 px-6 font-sans font-bold text-slate-800">
                              {eff} / {session.total_expected_classes}
                            </td>
                            <td className="py-3.5 px-6 font-sans font-bold text-rose-600">
                              {s.percentage}%
                            </td>
                            <td className="py-3.5 px-6">
                              <span className="px-2.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 font-sans text-[11px] font-semibold text-rose-700">
                                +{needed} lecture{needed === 1 ? "" : "s"} needed
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenStudentAudit(s);
                                }}
                                className="px-3 py-1 rounded-lg bg-blue-500 text-white font-sans text-[11px] hover:bg-blue-600"
                              >
                                View Record
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-12 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-900">
                  100% Roster Compliance
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every enrolled student in this session currently meets or exceeds the 75% attendance threshold.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 4: COURSE MATERIALS ── */}
        {activeTab === "materials" && (
          <CourseMaterialsPanel
            sessionId={sessionId}
            accessToken={user.access_token}
          />
        )}

        {/* ── TAB 5: QUIZZES & GRADES ── */}
        {activeTab === "quizzes" && (
          <QuizzesAndGradesPanel
            sessionId={sessionId}
            accessToken={user.access_token}
          />
        )}

        {/* ── TAB 6: TIMETABLE & LECTURE PUSH NOTIFICATIONS ── */}
        {activeTab === "timetable" && (
          <TimetableAndNotificationsPanel
            sessionId={sessionId}
            accessToken={user.access_token}
            courseID={session.courseID}
            courseName={session.course_name}
            initialTimetable={session.timetable || []}
            onTimetableSaved={refetchDashboard}
          />
        )}
      </main>

      {/* ── Dedicated AI Vision Scanner Modal ── */}
      <VisionScannerModal
        isOpen={showScannerModal}
        onClose={() => setShowScannerModal(false)}
        courseID={session.courseID}
        sessionName={session.session_name}
        onStartScan={startAttendanceJob}
      />

      {/* ── Scan -> review -> take: confirm matched + manually added students ── */}
      <AttendanceReviewModal
        isOpen={!!reviewJob}
        onClose={() => setReviewJobId(null)}
        sessionId={sessionId}
        accessToken={user.access_token}
        job={reviewJob}
        taking={takingReview}
        onTakeAttendance={takeAttendance}
      />

      {/* ── Slide-Over Student Audit Drawer (Fixes previous out-of-scope bug) ── */}
      <StudentAuditDrawer
        student={selectedStudent}
        session={session}
        auditData={auditData}
        loadingAudit={loadingAudit}
        sessionHistory={history}
        onClose={() => {
          setSelectedStudent(null);
          setAuditData(null);
        }}
      />

      {/* ── Co-Lecturer Modal ── */}
      {showCoLecturerModal && (
        <Modal
          badge="CO-LECTURER ACCESS"
          title="Assign Co-Lecturer"
          onClose={() => setShowCoLecturerModal(false)}
        >
          <form onSubmit={handleAddCoLecturer} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
                Faculty Institutional Email
              </label>
              <input
                type="email"
                value={coLecturerEmail}
                onChange={(e) => setCoLecturerEmail(e.target.value)}
                placeholder="colleague@university.edu"
                required
                className="w-full border border-slate-200 bg-slate-50/50 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCoLecturerModal(false)}
                className="px-4 py-2 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 min-h-[42px] bg-blue-500 text-white rounded-xl text-xs font-semibold hover:bg-blue-600 transition shadow-md shadow-blue-500/20"
              >
                Grant Access
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Session Settings Modal ── */}
      {showSettingsModal && (
        <SettingsModal
          session={session}
          sessionId={sessionId}
          updateSession={updateSession}
          onUpdated={refetchDashboard}
          onOpenTimetable={() => {
            setShowSettingsModal(false);
            setActiveTab("timetable");
          }}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {/* ── Dark Obsidian Floating Attendance Telemetry Banner ── */}
      {attendanceJobs.length > 0 && (
        <AttendanceProgressBanner
          jobs={attendanceJobs}
          onRemove={removeJob}
          onRetry={retryAttendanceJob}
        />
      )}
    </div>
  );
}

function Modal({ badge, title, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-7 pb-safe shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 sm:top-5 right-4 sm:right-5 p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-700 transition"
        >
          <X className="h-4 w-4" />
        </button>
        {badge && (
          <div className="text-[11px] font-sans text-blue-600 font-semibold uppercase mb-1 pr-10">
            {badge}
          </div>
        )}
        <h2 className="text-lg font-bold text-slate-900 mb-5 pr-10">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function SettingsModal({
  session,
  sessionId,
  updateSession,
  onUpdated,
  onOpenTimetable,
  onClose,
}) {
  const [totalClasses, setTotalClasses] = useState(
    session.total_expected_classes
  );
  const [sessionName, setSessionName] = useState(session.session_name);
  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await updateSession({
        sessionId,
        total_expected_classes: Number(totalClasses),
        session_name: sessionName,
      }).unwrap();
      toast.success("Session configuration updated!");
      if (onUpdated) onUpdated();
      onClose();
    } catch {
      toast.error("Update failed.");
    }
  };
  return (
    <Modal
      badge="SESSION SETTINGS"
      title="Session Settings"
      onClose={onClose}
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wider">
            Academic Session Label
          </label>
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            className="w-full border border-slate-200 bg-slate-50/50 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm font-sans outline-none focus:border-slate-900"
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
            className="w-full border border-slate-200 bg-slate-50/50 focus:bg-white rounded-xl px-4 py-2.5 text-base sm:text-sm font-sans outline-none focus:border-slate-900"
          />
          <p className="mt-1.5 text-[11px] font-sans text-slate-500">
            75% Eligibility = {Math.ceil((Number(totalClasses) || 0) * 0.75)}{" "}
            lectures required.
          </p>
        </div>
        {onOpenTimetable && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-indigo-950">
                Weekly Timetable &amp; Mobile Push Alerts
              </p>
              <p className="text-[11px] text-indigo-700 mt-0.5">
                Configure 1x/2x weekly lecture slots &amp; 2hr / 1hr / 30min CoursePass reminders.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenTimetable}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 transition"
            >
              Open →
            </button>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 min-h-[42px] bg-blue-500 text-white rounded-xl text-xs font-semibold hover:bg-blue-600 transition shadow-md shadow-blue-500/20"
          >
            Save Configuration
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AttendanceProgressBanner({ jobs, onRemove, onRetry }) {
  // Colours are the *light* tints of each state: these sit on the brand-blue
  // card, where the 400-weight originals were too low-contrast.
  const stageConfig = {
    uploading: {
      icon: CloudUpload,
      label: "UPLOADING TO CLOUD",
      color: "text-blue-100",
    },
    processing: {
      icon: Cpu,
      label: "MATCHING ATTENDANCE",
      color: "text-blue-100",
    },
    review: {
      icon: ClipboardList,
      label: "REVIEWING CAPTURE",
      color: "text-blue-100",
    },
    done: {
      icon: CheckCircle2,
      label: "ATTENDANCE VERIFIED",
      color: "text-emerald-100",
    },
    error: {
      icon: XCircle,
      label: "ATTENDANCE FAILED",
      color: "text-rose-100",
    },
  };

  return (
    <div className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-6 sm:right-6 z-40 sm:w-full sm:max-w-sm space-y-3">
      {jobs.map((job) => {
        const cfg = stageConfig[job.stage] || stageConfig.uploading;
        const StageIcon = cfg.icon;
        const isActive =
          job.stage === "uploading" ||
          job.stage === "processing" ||
          job.stage === "review";
        const flatStudents = job.results?.data
          ? Object.values(job.results.data).flat()
          : [];

        // "Verified" with zero matches is not a success worth a green tick —
        // name the outcome honestly instead.
        const detectedCount = job.results
          ? job.results.total_faces_detected ??
            job.results.detected_faces ??
            0
          : 0;
        const matchedCount = job.results
          ? job.results.unique_faces_recognized ??
            job.results.marked_present_count ??
            0
          : 0;
        const noMatch = job.stage === "done" && matchedCount === 0;
        const stageColor = noMatch ? "text-amber-100" : cfg.color;
        const stageLabel = noMatch ? "NO STUDENTS MATCHED" : cfg.label;

        return (
          <div
            key={job.id}
            role={job.stage === "error" ? "alert" : "status"}
            aria-live={job.stage === "error" ? "assertive" : "polite"}
            onClick={job.stage === "review" ? () => setReviewJobId(job.id) : undefined}
            className={`bg-blue-500 text-white rounded-2xl shadow-2xl border border-blue-600 overflow-hidden ${
              job.stage === "review" ? "cursor-pointer hover:bg-blue-600" : ""
            }`}
          >
            <div className="p-4 flex items-center gap-3 border-b border-blue-600">
              <div
                aria-hidden="true"
                className="p-2 rounded-xl bg-white/15 border border-white/25"
              >
                <StageIcon
                  className={`h-4 w-4 ${stageColor} ${
                    isActive ? "animate-pulse" : ""
                  }`}
                />
              </div>
              <div className="flex-1 min-w-0">
                <p
                  className="text-xs font-sans font-bold text-white truncate"
                  title={job.fileName}
                >
                  {job.fileName}
                </p>
                <p className={`text-[11px] font-sans font-semibold ${stageColor}`}>
                  {stageLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemove(job.id)}
                aria-label={
                  isActive
                    ? `Cancel attendance scan for ${job.fileName}`
                    : `Dismiss notification for ${job.fileName}`
                }
                className="inline-flex items-center justify-center gap-1 px-3 py-2 min-h-[44px] min-w-[44px] bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg text-xs font-semibold text-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>{isActive ? "Cancel" : "Close"}</span>
              </button>
            </div>

            {/* 3-Step Telemetry Bar — the segment that failed turns red */}
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-3 gap-1.5">
                <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
                  <div
                    role="progressbar"
                    aria-label="Upload progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={
                      job.stage === "uploading" ? job.uploadProgress : 100
                    }
                    className={`h-full transition-all ${
                      job.stage === "error" && job.failedStep === "upload"
                        ? "bg-rose-300"
                        : "bg-white"
                    }`}
                    style={{
                      width:
                        job.stage === "uploading"
                          ? `${job.uploadProgress}%`
                          : job.stage === "error" &&
                            job.failedStep === "presign"
                          ? "0%"
                          : "100%",
                    }}
                  />
                </div>
                <div
                  aria-hidden="true"
                  className={`h-1.5 rounded-full ${
                    job.stage === "error" && job.failedStep === "presign"
                      ? "bg-rose-500"
                      : job.stage === "processing"
                      ? "bg-white/80 animate-pulse"
                      : job.stage === "done"
                      ? "bg-white/80"
                      : "bg-white/20"
                  }`}
                />
                <div
                  aria-hidden="true"
                  className={`h-1.5 rounded-full ${
                    job.stage === "done"
                      ? noMatch
                        ? "bg-amber-300"
                        : "bg-emerald-300"
                      : job.stage === "error"
                      ? "bg-rose-300"
                      : "bg-white/20"
                  }`}
                />
              </div>

              {job.stage === "done" && job.results && (
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-2 rounded-lg bg-white/15 border border-white/25">
                    <span className="block text-[9px] font-sans text-blue-100">
                      DETECTED
                    </span>
                    <span className="font-sans text-xs font-bold text-white">
                      {job.results.total_faces_detected ??
                        job.results.unique_faces_recognized ??
                        0}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/15 border border-white/25">
                    <span className="block text-[9px] font-sans text-blue-100">
                      MATCHED
                    </span>
                    <span className="font-sans text-xs font-bold text-emerald-100">
                      {job.results.unique_faces_recognized ?? 0}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/15 border border-white/25">
                    <span className="block text-[9px] font-sans text-blue-100">
                      NEW LOGS
                    </span>
                    <span className="font-sans text-xs font-bold text-blue-100">
                      {job.results.new_records ??
                        job.results.unique_faces_recognized ??
                        0}
                    </span>
                  </div>
                </div>
              )}

              {noMatch && (
                <p className="text-[11px] font-sans text-amber-50 bg-blue-950/40 border border-amber-300/50 px-3 py-2 rounded-lg">
                  {detectedCount > 0
                    ? `${detectedCount} face(s) were detected, but none matched a known face in the FacePass directory. A student becomes recognisable once their face is registered in the app — they do not need to be enrolled on this course for attendance to be marked.`
                    : "No faces were detected in that capture — retry with the camera steadier and every face clearly in frame."}
                </p>
              )}

              {job.stage === "error" && job.error && (
                <div className="space-y-2">
                  <p className="text-xs font-sans text-rose-50 bg-rose-950 border border-rose-300/60 px-3 py-2 rounded-lg">
                    {job.error}
                  </p>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={() => onRetry(job.id)}
                      aria-describedby={`retry-help-${job.id}`}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl bg-white hover:bg-blue-50 text-blue-700 text-xs font-bold transition shadow-md shadow-blue-950/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry scan (same capture)
                    </button>
                  )}
                  <p
                    id={`retry-help-${job.id}`}
                    className="text-[11px] font-sans text-blue-50 text-center leading-snug"
                  >
                    Re-sends the photo/video you already took — no need to
                    record again.
                  </p>
                </div>
              )}

              {job.stage === "done" && flatStudents.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
                  {flatStudents.slice(0, 4).map((s, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between bg-white/15 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-medium text-white truncate">
                        {s.name}
                      </span>
                      <span className="font-sans text-[10px] text-emerald-100">
                        {s.matric} ✓
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {job.stage === "done" && job.results?.session_id && (
                <button
                  type="button"
                  onClick={() => downloadSessionCSV(job.results.session_id)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl bg-white hover:bg-blue-50 text-blue-700 text-xs font-bold transition shadow-md shadow-blue-950/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  Download this lecture's CSV
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
