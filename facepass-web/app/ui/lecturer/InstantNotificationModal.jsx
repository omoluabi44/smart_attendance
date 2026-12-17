"use client";

import { useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { Bell, Send, X } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

const UPDATE_TYPES = [
  { value: "lecture_update", label: "General Lecture Update" },
  { value: "venue_change", label: "Venue / Lecture Hall Change" },
  { value: "rescheduled", label: "Time Rescheduled" },
  { value: "starting_soon", label: "Lecture Starting Soon / Live" },
  { value: "cancelled", label: "Lecture Cancelled / Postponed" },
];

function defaultTitle(type, courseID) {
  const code = courseID || "Course";
  switch (type) {
    case "venue_change":
      return `${code} Venue Change`;
    case "rescheduled":
      return `${code} Lecture Rescheduled`;
    case "starting_soon":
      return `${code} Lecture Starting Now`;
    case "cancelled":
      return `${code} Lecture Cancelled`;
    default:
      return `${code} Lecture Update`;
  }
}

/**
 * Instant notification composer opened from the centered bell in the session
 * navbar. Sends a push broadcast to enrolled CoursePass mobile users.
 */
export default function InstantNotificationModal({
  open,
  onClose,
  sessionId,
  courseID,
  accessToken,
}) {
  const [updateType, setUpdateType] = useState("lecture_update");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [venue, setVenue] = useState("");
  const [time, setTime] = useState("");
  const [sending, setSending] = useState(false);

  if (!open) return null;

  const handleTypeChange = (value) => {
    setUpdateType(value);
    if (!title.trim()) {
      setTitle(defaultTitle(value, courseID));
    }
  };

  const resetForm = () => {
    setUpdateType("lecture_update");
    setTitle("");
    setMessage("");
    setVenue("");
    setTime("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) {
      toast.error("Please enter a notification message for students.");
      return;
    }
    try {
      setSending(true);
      await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/notify`,
        {
          title: title.trim() || defaultTitle(updateType, courseID),
          message: message.trim(),
          update_type: updateType,
          slot: {
            venue: venue.trim() || undefined,
            start_time: time.trim() || undefined,
          },
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Notification sent to enrolled CoursePass students!");
      resetForm();
      onClose();
    } catch (err) {
      toast.error(
        err?.response?.data?.error || "Failed to send notification"
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send instant notification"
        className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-7 pb-safe shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="absolute top-4 sm:top-5 right-4 sm:right-5 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-1 pr-8">
          <span className="p-1.5 rounded-lg bg-blue-500 text-white">
            <Bell className="w-4 h-4" />
          </span>
          <span className="text-[11px] font-sans text-blue-600 font-semibold uppercase tracking-wider">
            INSTANT NOTIFICATION // {courseID || "COURSE"}
          </span>
        </div>
        <h3 className="text-lg font-bold text-slate-900 mb-5 pr-8">
          Send Notification to Students
        </h3>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Update Category
            </label>
            <select
              value={updateType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-semibold text-slate-800 outline-none focus:border-blue-500"
            >
              {UPDATE_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Notification Headline
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`${courseID || "Course"} Lecture Update`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                Updated Time (Optional)
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                Venue (Optional)
              </label>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g. ETF Hall"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
              Message to Enrolled Students
            </label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={`e.g. Today's ${courseID || ""} lecture will hold at ETF Hall by 10:00 AM. Please be seated 10 minutes early for biometric attendance.`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500 resize-none"
            />
          </div>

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
              disabled={sending}
              className="inline-flex items-center gap-2 px-5 py-2 min-h-[42px] rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold transition shadow-md shadow-blue-500/20"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? "Sending..." : "Send Notification"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
