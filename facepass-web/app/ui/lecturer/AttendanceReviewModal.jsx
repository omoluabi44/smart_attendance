"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  ScanFace,
  UserPlus,
  Search,
  X,
  Loader2,
  CheckCircle2,
  Trash2,
  ShieldCheck,
  ClipboardList,
  Users,
} from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

/**
 * Post-scan review screen (scan -> review -> take).
 *
 * The scan only recognises faces; nothing is recorded yet. This page shows the
 * face-matched students (name, matric, confidence) and lets the lecturer search
 * for anyone the camera missed — not registered, out of frame, or no face on
 * file — and add them manually. Attendance is only written when the lecturer
 * presses "Take Attendance".
 */
export default function AttendanceReviewModal({
  isOpen,
  onClose,
  sessionId,
  accessToken,
  job,
  onTakeAttendance,
  taking,
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [manualIds, setManualIds] = useState([]);
  const [removedIds, setRemovedIds] = useState([]);
  const [error, setError] = useState(null);
  const searchAbortRef = useRef(null);
  const inputRef = useRef(null);

  const matchedFaces = useMemo(
    () =>
      (job?.matchedFaces || []).filter(
        (f) => !removedIds.includes(f.student_id)
      ),
    [job?.matchedFaces, removedIds]
  );
  const matchedIds = useMemo(
    () => matchedFaces.map((f) => f.student_id),
    [matchedFaces]
  );

  const allSelected = useCallback(() => {
    const matched = matchedFaces.map((f) => ({
      student_id: f.student_id,
      name: f.name,
      matric_number: f.matric_number,
      email: f.email,
      confidence: f.confidence,
      source: "face",
    }));
    const manual = manualIds.map((id) => {
      const hit =
        results.find((r) => r.student_id === id) || manualMeta.current[id];
      return {
        student_id: id,
        name: hit?.name || "Student",
        matric_number: hit?.matric_number || null,
        email: hit?.email || "",
        confidence: null,
        source: "manual",
      };
    });
    return [...matched, ...manual];
  }, [matchedFaces, manualIds, results]);

  // Cache of manually-added student details so the list survives a re-search.
  const manualMeta = useRef({});
  useEffect(() => {
    manualMeta.current = {};
    setManualIds([]);
    setRemovedIds([]);
    setQuery("");
    setResults([]);
    setError(null);
  }, [job?.id, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  const runSearch = useCallback(
    async (q) => {
      if (!q.trim()) {
        setResults([]);
        return;
      }
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      try {
        const res = await axios.get(
          `${API_URL}lecturer/sessions/${sessionId}/students/search`,
          {
            params: { q: q.trim() },
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: controller.signal,
          }
        );
        const found = (res.data?.students || []).filter(
          (s) => !matchedIds.includes(s.student_id)
        );
        setResults(found);
      } catch (err) {
        if (axios.isCancel(err) || err?.name === "CanceledError") return;
        setResults([]);
      } finally {
        setSearching(false);
      }
    },
    [sessionId, accessToken, matchedIds]
  );

  // Debounced live search as the lecturer types.
  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => runSearch(query), 350);
    return () => clearTimeout(t);
  }, [query, isOpen, runSearch]);

  const addManual = (student) => {
    manualMeta.current[student.student_id] = student;
    setManualIds((prev) =>
      prev.includes(student.student_id) ? prev : [...prev, student.student_id]
    );
    toast.info(`${student.name || "Student"} added to the attendance list.`);
  };

  const removeStudent = (id) => {
    if (manualIds.includes(id)) {
      setManualIds((prev) => prev.filter((x) => x !== id));
    } else {
      setRemovedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
  };

  const total = matchedFaces.length + manualIds.length;

  if (!isOpen || !job) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review attendance before marking"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-sm p-0 sm:p-6"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-hidden flex flex-col rounded-t-3xl sm:rounded-3xl bg-gradient-to-b from-blue-50 to-white border border-blue-200 shadow-2xl shadow-blue-950/40">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-blue-800 to-blue-950">
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-11 w-11 shrink-0 rounded-xl bg-white/15 flex items-center justify-center">
              <ClipboardList className="h-5 w-5 text-blue-100" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-sans font-bold text-white text-base leading-tight">
                Review attendance
              </h2>
              <p className="text-[11px] font-sans text-blue-100 truncate">
                {job.fileName} · nothing recorded until you take attendance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review"
            className="h-11 w-11 shrink-0 rounded-xl bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto space-y-5 px-5 py-4">
          {/* Face-matched */}
          <section aria-labelledby="matched-heading">
            <div className="flex items-center justify-between mb-2">
              <h3
                id="matched-heading"
                className="font-sans text-xs font-bold uppercase tracking-wide text-blue-800 flex items-center gap-2"
              >
                <ScanFace className="h-4 w-4" aria-hidden="true" />
                Faces matched ({matchedFaces.length})
              </h3>
              <span className="text-[11px] font-sans text-blue-600">
                threshold ≥85%
              </span>
            </div>
            {matchedFaces.length === 0 ? (
              <p className="text-sm font-sans text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
                No faces were matched from this capture. Search below to add
                students manually, or re-scan with everyone clearly in frame.
              </p>
            ) : (
              <ul className="space-y-2">
                {matchedFaces.map((f) => (
                  <li
                    key={f.student_id}
                    className="flex items-center gap-3 bg-white border border-blue-200 rounded-xl px-3 py-2.5"
                  >
                    <span className="h-9 w-9 shrink-0 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-sans text-sm font-bold text-blue-950 truncate">
                        {f.name || "Unnamed student"}
                      </p>
                      <p className="text-[11px] font-sans text-blue-600 truncate">
                        {f.matric_number || "No matric"}{" "}
                        {f.email ? `· ${f.email}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-sans font-bold text-emerald-700 bg-emerald-100 rounded-full px-2.5 py-1">
                      {f.confidence != null
                        ? `${f.confidence.toFixed(1)}%`
                        : "matched"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Manual add */}
          <section aria-labelledby="search-heading">
            <h3
              id="search-heading"
              className="font-sans text-xs font-bold uppercase tracking-wide text-blue-800 flex items-center gap-2 mb-2"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add a student the camera missed
            </h3>
            <div className="relative">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or matric number…"
                aria-label="Search students by name or matric number"
                className="w-full rounded-xl border border-blue-300 bg-white pl-10 pr-4 py-3 text-sm font-sans text-blue-950 placeholder:text-blue-400 focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-blue-600"
              />
              {searching && (
                <Loader2
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-400 animate-spin"
                  aria-hidden="true"
                />
              )}
            </div>
            {query.trim() && !searching && (
              <ul className="mt-2 space-y-2">
                {results.length === 0 ? (
                  <li className="text-xs font-sans text-blue-600 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5">
                    No student found for “{query}”. Check the spelling or matric
                    number.
                  </li>
                ) : (
                  results.map((s) => (
                    <li
                      key={s.student_id}
                      className="flex items-center gap-3 bg-white border border-blue-200 rounded-xl px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-sans text-sm font-bold text-blue-950 truncate">
                          {s.name || "Unnamed student"}
                        </p>
                        <p className="text-[11px] font-sans text-blue-600 truncate">
                          {s.matric_number || "No matric"}
                          {s.email ? ` · ${s.email}` : ""}
                          {!s.has_face ? " · no face registered" : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addManual(s)}
                        aria-label={`Add ${s.name || "student"} to attendance`}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </section>

          {/* Confirmed list */}
          <section aria-labelledby="confirmed-heading">
            <h3
              id="confirmed-heading"
              className="font-sans text-xs font-bold uppercase tracking-wide text-blue-800 flex items-center gap-2 mb-2"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              Attendance list ({total} student{total === 1 ? "" : "s"})
            </h3>
            {total === 0 ? (
              <p className="text-sm font-sans text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
                Nothing here yet — matched faces appear above, or add students
                manually.
              </p>
            ) : (
              <ul className="space-y-2">
                {allSelected().map((s) => (
                  <li
                    key={s.student_id}
                    className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-sans text-sm font-bold text-blue-950 truncate">
                        {s.name || "Unnamed student"}
                      </p>
                      <p className="text-[11px] font-sans text-blue-600 truncate">
                        {s.matric_number || "No matric"}
                        {s.source === "manual"
                          ? " · added manually"
                          : s.confidence != null
                          ? ` · face ${s.confidence.toFixed(1)}%`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStudent(s.student_id)}
                      aria-label={`Remove ${s.name || "student"} from attendance list`}
                      className="shrink-0 h-11 w-11 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {error && (
            <p
              role="alert"
              className="text-xs font-sans text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3"
            >
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-blue-200 bg-white px-5 py-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-12 px-4 rounded-xl border border-blue-300 bg-white hover:bg-blue-50 text-blue-800 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Re-scan
          </button>
          <button
            type="button"
            disabled={total === 0 || taking}
            onClick={() => {
              if (total === 0) return;
              setError(null);
              onTakeAttendance(job.id, allSelected(), (err) => setError(err));
            }}
            aria-describedby="take-help"
            className="flex-1 h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-800 hover:bg-blue-900 disabled:bg-blue-300 disabled:cursor-not-allowed text-white text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
          >
            {taking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Recording attendance…
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Take attendance ({total})
              </>
            )}
          </button>
        </div>
        <p
          id="take-help"
          className="text-center text-[11px] font-sans text-blue-500 pb-3 -mt-1"
        >
          Pressing take records these {total} student(s) as present for this
          lecture. Anyone not listed is counted as missed.
        </p>
      </div>
    </div>
  );
}
