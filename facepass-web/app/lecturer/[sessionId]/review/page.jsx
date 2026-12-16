"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSelector } from "react-redux";
import axios from "axios";
import { toast } from "react-toastify";
import {
  ArrowLeft,
  Search,
  Loader2,
  Plus,
  Check,
  Trash2,
  FileSpreadsheet,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const REVIEW_KEY = "fpAttendanceReview";

/**
 * Full-page attendance review (scan -> review -> take).
 *
 * The scan only recognises faces; the lecturer confirms the list here — adding
 * anyone the camera missed by name or matric — and only "Take attendance"
 * writes the records. Brand blue + white only.
 */
export default function AttendanceReviewPage() {
  const { sessionId } = useParams();
  const router = useRouter();
  const user = useSelector((s) => s.user);

  const [payload, setPayload] = useState(null);
  const [rows, setRows] = useState([]); // {student_id, name, matric, department, confidence, manual}
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [taking, setTaking] = useState(false);
  const [taken, setTaken] = useState(null); // take response after success
  const searchAbortRef = useRef(null);
  const searchTimerRef = useRef(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(REVIEW_KEY);
      if (!raw) {
        router.replace(`/lecturer/${sessionId}`);
        return;
      }
      const parsed = JSON.parse(raw);
      setPayload(parsed);
      setRows(
        (parsed.matchedFaces || []).map((f) => ({
          student_id: f.student_id,
          name: f.name,
          matric: f.matric_number,
          department: f.department,
          confidence: f.confidence,
          manual: false,
        }))
      );
    } catch {
      router.replace(`/lecturer/${sessionId}`);
    }
  }, [sessionId, router]);

  // Debounced search by name or matric.
  useEffect(() => {
    if (!payload) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    searchTimerRef.current = setTimeout(async () => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      try {
        const res = await axios.get(
          `${API_URL}lecturer/sessions/${sessionId}/students/search`,
          {
            params: { q: query.trim() },
            headers: { Authorization: `Bearer ${user.access_token}` },
            signal: controller.signal,
          }
        );
        const chosen = new Set(rows.map((r) => r.student_id));
        setResults(
          (res.data?.students || []).filter((s) => !chosen.has(s.student_id))
        );
      } catch (err) {
        if (!axios.isCancel(err) && err?.name !== "CanceledError") setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, payload, sessionId, user.access_token]);

  const addStudent = useCallback((student) => {
    setRows((prev) => {
      if (prev.some((r) => r.student_id === student.student_id)) return prev;
      return [
        ...prev,
        {
          student_id: student.student_id,
          name: student.name,
          matric: student.matric_number,
          department: student.department,
          confidence: null,
          manual: true,
        },
      ];
    });
    setQuery("");
    setResults([]);
  }, []);

  const removeStudent = (id) =>
    setRows((prev) => prev.filter((r) => r.student_id !== id));

  const takeAttendance = async () => {
    if (rows.length === 0 || taking) return;
    setTaking(true);
    try {
      const res = await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/attendance/take`,
        {
          students: rows.map((r) => ({
            student_id: r.student_id,
            confidence: r.confidence ?? null,
          })),
          s3_key: payload?.s3Key || "",
        },
        { headers: { Authorization: `Bearer ${user.access_token}` } }
      );
      sessionStorage.removeItem(REVIEW_KEY);
      setTaken(res.data || {});
      toast.success(
        res.data?.message ||
          `Attendance marked for ${res.data?.marked_present_count ?? rows.length} students.`
      );
    } catch (err) {
      toast.error(
        err?.response?.data?.error || "Could not take attendance. Try again."
      );
    } finally {
      setTaking(false);
    }
  };

  const downloadCSV = async () => {
    if (!taken?.session_id) return;
    try {
      const response = await axios.get(
        `${API_URL}facepass/lecturer/courses/${sessionId}/attendance/export/`,
        {
          params: { session_id: taken.session_id },
          responseType: "blob",
          headers: { Authorization: `Bearer ${user.access_token}` },
        }
      );
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Attendance_${taken.session_id.slice(0, 8)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("CSV downloaded.");
    } catch {
      toast.error("CSV download failed.");
    }
  };

  const back = () => router.push(`/lecturer/${sessionId}`);

  if (!payload) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <Loader2 className="h-6 w-6 text-blue-500 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  // ── Success ───────────────────────────────────────────────────────────────
  if (taken) {
    return (
      <div className="min-h-screen bg-white">
        <header className="bg-blue-500 text-white px-4 py-4 flex items-center gap-3">
          <button
            type="button"
            onClick={back}
            aria-label="Back to session"
            className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 inline-flex items-center justify-center transition"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h1 className="font-sans font-bold text-base">Attendance taken</h1>
        </header>

        <main className="max-w-2xl mx-auto px-4 py-10 text-center space-y-6">
          <div className="mx-auto h-16 w-16 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center">
            <Check className="h-8 w-8 text-blue-600" aria-hidden="true" />
          </div>
          <p className="font-sans text-2xl font-extrabold text-blue-900">
            {taken.marked_present_count ?? rows.length} marked present
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={downloadCSV}
              className="inline-flex items-center justify-center gap-2 h-12 px-5 rounded-xl bg-blue-500 hover:bg-blue-600 text-white font-bold text-sm transition"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={back}
              className="inline-flex items-center justify-center h-12 px-5 rounded-xl bg-white border border-blue-500 text-blue-600 font-bold text-sm transition"
            >
              Back to session
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ── Review ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="bg-blue-500 text-white px-4 py-4 flex items-center gap-3 sticky top-0 z-20">
        <button
          type="button"
          onClick={back}
          aria-label="Back to session"
          className="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 inline-flex items-center justify-center transition shrink-0"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="font-sans font-bold text-base truncate">Take attendance</h1>
        <span className="ml-auto font-sans text-sm font-bold shrink-0">
          {rows.length}
        </span>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-4 space-y-4">
        {/* Search */}
        <div className="relative">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-400 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or matric"
            aria-label="Search students by name or matric"
            className="w-full rounded-xl border border-blue-300 bg-white pl-10 pr-10 py-3 text-sm font-sans text-blue-950 placeholder:text-blue-400 focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-blue-500"
          />
          {searching && (
            <Loader2
              className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-400 animate-spin"
              aria-hidden="true"
            />
          )}
        </div>

        {query.trim() && results.length > 0 && (
          <ul className="rounded-xl border border-blue-200 divide-y divide-blue-100 overflow-hidden">
            {results.map((s) => (
              <li
                key={s.student_id}
                className="flex items-center gap-3 px-3 py-2.5 bg-white"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-sans text-sm font-bold text-blue-950 truncate">
                    {s.name || "Student"}
                  </p>
                  <p className="font-sans text-xs text-blue-600 truncate">
                    {s.matric_number || "—"} · {s.department || "—"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addStudent(s)}
                  aria-label={`Add ${s.name || "student"}`}
                  className="shrink-0 inline-flex items-center gap-1 h-10 px-3 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-xs font-bold transition"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Attendance table */}
        <div className="rounded-2xl border border-blue-200 overflow-hidden">
          <div className="max-h-[55vh] overflow-y-auto">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-blue-500 text-white">
                <tr className="font-sans text-xs">
                  <th className="px-3 py-3 font-bold">Name</th>
                  <th className="px-3 py-3 font-bold">Matric</th>
                  <th className="px-3 py-3 font-bold">Department</th>
                  <th className="px-3 py-3 font-bold">Confidence</th>
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-8 text-center font-sans text-sm text-blue-500"
                    >
                      No students yet — search above.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.student_id} className="bg-white">
                      <td className="px-3 py-2.5 font-sans text-sm font-semibold text-blue-950">
                        {r.name || "Student"}
                      </td>
                      <td className="px-3 py-2.5 font-sans text-sm text-blue-700">
                        {r.matric || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-sans text-sm text-blue-700">
                        {r.department || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-sans text-sm font-bold text-blue-800">
                        {r.confidence != null
                          ? `${r.confidence.toFixed(1)}%`
                          : "Manual"}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeStudent(r.student_id)}
                          aria-label={`Remove ${r.name || "student"}`}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Sticky action bar */}
      <div className="sticky bottom-0 bg-white border-t border-blue-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={back}
            className="h-12 px-4 rounded-xl bg-white border border-blue-500 text-blue-600 text-sm font-bold transition"
          >
            Re-scan
          </button>
          <button
            type="button"
            disabled={rows.length === 0 || taking}
            onClick={takeAttendance}
            className="flex-1 h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-blue-200 text-white text-sm font-bold transition"
          >
            {taking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : (
              `Take attendance (${rows.length})`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
