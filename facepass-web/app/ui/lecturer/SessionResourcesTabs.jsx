"use client";

import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import {
  FileText,
  Plus,
  Trash2,
  ExternalLink,
  BookOpen,
  Award,
  BarChart3,
  Clock,
  CheckCircle2,
  Link as LinkIcon,
  Video,
  FileCode,
  X,
  Calendar,
  Bell,
  Send,
  MapPin,
  Download,
  UploadCloud,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL;


export function QuizzesAndGradesPanel({ sessionId, accessToken }) {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [title, setTitle] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [scheduledAt, setScheduledAt] = useState("");
  const [isGraded, setIsGraded] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Lecturer-only CSV upload of quiz questions (saved to Past Questions too).
  const [csvFile, setCsvFile] = useState(null);
  const [csvText, setCsvText] = useState("");
  const [csvPreview, setCsvPreview] = useState(null);
  const [parsingCsv, setParsingCsv] = useState(false);

  const [selectedQuizAnalytics, setSelectedQuizAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [practice, setPractice] = useState(null);
  const [loadingPractice, setLoadingPractice] = useState(false);

  // Quiz management: edit the quiz, its questions, or delete things.
  const [manageQuiz, setManageQuiz] = useState(null);
  const [loadingManage, setLoadingManage] = useState(false);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDuration, setEditDuration] = useState(30);
  const [editGraded, setEditGraded] = useState(true);
  const [editScheduledAt, setEditScheduledAt] = useState("");
  const [editQuestion, setEditQuestion] = useState(null);
  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [newQuestion, setNewQuestion] = useState(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  const fetchQuizzes = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      setQuizzes(Array.isArray(res.data) ? res.data : []);
    } catch {
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }, [sessionId, accessToken]);

  useEffect(() => {
    if (sessionId && accessToken) {
      fetchQuizzes();
    }
  }, [sessionId, accessToken, fetchQuizzes]);

  const fetchPractice = useCallback(async () => {
    try {
      setLoadingPractice(true);
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/practice-attempts`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      setPractice(res.data);
    } catch {
      setPractice(null);
    } finally {
      setLoadingPractice(false);
    }
  }, [sessionId, accessToken]);

  useEffect(() => {
    if (sessionId && accessToken) {
      fetchPractice();
    }
  }, [sessionId, accessToken, fetchPractice]);

  const resetQuizForm = () => {
    setTitle("");
    setDurationMinutes(30);
    setScheduledAt("");
    setCsvFile(null);
    setCsvText("");
    setCsvPreview(null);
  };

  const handleCsvSelected = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please upload a .csv file");
      return;
    }
    try {
      setParsingCsv(true);
      const text = await file.text();
      if (!text.trim()) {
        toast.error("That CSV file is empty");
        return;
      }
      const form = new FormData();
      form.append("file", file);
      if (title.trim()) form.append("topic", title.trim());
      const res = await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/parse-csv`,
        form,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      setCsvFile(file);
      setCsvText(text);
      setCsvPreview(res.data);
      toast.success(
        `${res.data.count} question${res.data.count === 1 ? "" : "s"} ready from CSV`
      );
    } catch (err) {
      setCsvFile(null);
      setCsvText("");
      setCsvPreview(null);
      toast.error(err?.response?.data?.error || "Could not read that CSV file");
    } finally {
      setParsingCsv(false);
    }
  };

  const handleCreateQuiz = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes`,
        {
          title: title.trim(),
          duration_minutes: Number(durationMinutes) || 30,
          is_graded: isGraded,
          scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
          csv_text: csvText || undefined,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const practiceCount = res?.data?.practice_question_count || 0;
      toast.success(
        practiceCount > 0
          ? `Quiz created with ${res.data.question_count} questions - now practiceable in Past Questions.`
          : "Quiz scheduled and synced with CoursePass."
      );
      setShowCreateModal(false);
      resetQuizForm();
      fetchQuizzes();
      fetchPractice();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Failed to schedule quiz");
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectAnalytics = async (quizId) => {
    try {
      setLoadingAnalytics(true);
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${quizId}/analytics`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      setSelectedQuizAnalytics(res.data);
    } catch {
      toast.error("Unable to load quiz analytics");
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const saveBlob = (data, filename) => {
    const url = window.URL.createObjectURL(new Blob([data]));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleDownloadQuizScores = async (quiz) => {
    try {
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${quiz.id}/export-csv`,
        { responseType: "blob", headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const safeTitle = String(quiz.title || "quiz")
        .replace(/[^A-Za-z0-9_-]+/g, "_")
        .slice(0, 40);
      saveBlob(res.data, `Scores_${safeTitle}.csv`);
      toast.success("Student scores downloaded.");
    } catch {
      toast.error("Could not download the score sheet.");
    }
  };

  const handleDownloadPractice = async () => {
    try {
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/practice-attempts/export-csv`,
        { responseType: "blob", headers: { Authorization: `Bearer ${accessToken}` } }
      );
      saveBlob(res.data, "Past_Question_Practice_Scores.csv");
      toast.success("Practice scores downloaded.");
    } catch {
      toast.error("Could not download the practice sheet.");
    }
  };

  const isoToLocalInput = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
      date.getDate()
    )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const applyQuizDetail = (quiz) => {
    setManageQuiz(quiz);
    setEditTitle(quiz.title || "");
    setEditDescription(quiz.description || "");
    setEditDuration(quiz.duration_minutes || 30);
    setEditGraded(Boolean(quiz.is_graded));
    setEditScheduledAt(isoToLocalInput(quiz.scheduled_at));
    setEditQuestion(null);
    setShowAddQuestion(false);
    setNewQuestion(null);
  };

  const fetchQuizDetail = useCallback(
    async (quizId) => {
      try {
        setLoadingManage(true);
        const res = await axios.get(
          `${API_URL}lecturer/sessions/${sessionId}/quizzes/${quizId}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        applyQuizDetail(res.data);
      } catch {
        toast.error("Could not load that quiz.");
        setManageQuiz(null);
      } finally {
        setLoadingManage(false);
      }
    },
    [sessionId, accessToken]
  );

  const openManageQuiz = (quiz) => {
    applyQuizDetail({ ...quiz, questions: quiz.questions || [], description: quiz.description || "" });
    setEditScheduledAt(isoToLocalInput(quiz.scheduled_at));
    fetchQuizDetail(quiz.id);
  };

  const handleSaveQuizSettings = async (e) => {
    e.preventDefault();
    if (!manageQuiz) return;
    try {
      setSavingQuiz(true);
      const payload = {
        title: editTitle.trim(),
        description: editDescription,
        duration_minutes: Number(editDuration) || 30,
        is_graded: editGraded,
      };
      if (editScheduledAt) {
        payload.scheduled_at = new Date(editScheduledAt).toISOString();
      }
      const res = await axios.patch(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${manageQuiz.id}`,
        payload,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      applyQuizDetail(res.data.quiz);
      fetchQuizzes();
      toast.success("Quiz updated.");
    } catch (err) {
      toast.error(err?.response?.data?.error || "Could not update the quiz.");
    } finally {
      setSavingQuiz(false);
    }
  };

  const handleDeleteQuiz = async () => {
    if (!manageQuiz) return;
    if (!window.confirm(`Delete "${manageQuiz.title}" and all its questions?`)) {
      return;
    }
    try {
      await axios.delete(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${manageQuiz.id}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Quiz deleted.");
      setManageQuiz(null);
      fetchQuizzes();
      fetchPractice();
    } catch {
      toast.error("Could not delete the quiz.");
    }
  };

  const beginEditQuestion = (question) => {
    const options =
      Array.isArray(question.options) && question.options.length
        ? [...question.options]
        : [question.correct_option || "", "", ""];
    setEditQuestion({
      id: question.id,
      questionText: question.questionText || question.question_text || "",
      options,
      correct: question.correct_option || question.correct_answer || "",
      explanation: question.explanation || "",
      points: question.points || 1,
    });
  };

  const updateEditQuestionOption = (index, value) => {
    setEditQuestion((prev) => {
      if (!prev) return prev;
      const options = [...prev.options];
      const wasCorrect = options[index] === prev.correct;
      options[index] = value;
      return {
        ...prev,
        options,
        correct: wasCorrect ? value : prev.correct,
      };
    });
  };

  const updateNewQuestionOption = (index, value) => {
    setNewQuestion((prev) => {
      if (!prev) return prev;
      const options = [...prev.options];
      const wasCorrect = options[index] === prev.correct;
      options[index] = value;
      return {
        ...prev,
        options,
        correct: wasCorrect ? value : prev.correct,
      };
    });
  };

  const handleSaveQuestion = async () => {
    if (!manageQuiz || !editQuestion) return;
    const options = editQuestion.options.map((o) => o.trim()).filter(Boolean);
    if (!editQuestion.questionText.trim() || options.length < 2) {
      toast.error("A question needs text and at least two options.");
      return;
    }
    if (!options.includes(editQuestion.correct)) {
      toast.error("Pick the correct option.");
      return;
    }
    try {
      setSavingQuestion(true);
      await axios.patch(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${manageQuiz.id}/questions/${editQuestion.id}`,
        {
          questionText: editQuestion.questionText.trim(),
          options,
          correct_option: editQuestion.correct,
          explanation: editQuestion.explanation,
          points: Number(editQuestion.points) || 1,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Question updated.");
      setEditQuestion(null);
      fetchQuizDetail(manageQuiz.id);
      fetchQuizzes();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Could not update the question.");
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async (questionId) => {
    if (!manageQuiz) return;
    if (!window.confirm("Delete this question?")) return;
    try {
      await axios.delete(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${manageQuiz.id}/questions/${questionId}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Question deleted.");
      fetchQuizDetail(manageQuiz.id);
      fetchQuizzes();
    } catch {
      toast.error("Could not delete the question.");
    }
  };

  const handleAddQuestion = async () => {
    if (!manageQuiz || !newQuestion) return;
    const options = newQuestion.options.map((o) => o.trim()).filter(Boolean);
    if (!newQuestion.questionText.trim() || options.length < 2) {
      toast.error("A question needs text and at least two options.");
      return;
    }
    if (!options.includes(newQuestion.correct)) {
      toast.error("Pick the correct option.");
      return;
    }
    try {
      setSavingQuestion(true);
      await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/quizzes/${manageQuiz.id}/questions`,
        {
          questionText: newQuestion.questionText.trim(),
          options,
          correct_option: newQuestion.correct,
          explanation: newQuestion.explanation,
          points: Number(newQuestion.points) || 1,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Question added.");
      setShowAddQuestion(false);
      setNewQuestion(null);
      fetchQuizDetail(manageQuiz.id);
      fetchQuizzes();
      fetchPractice();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Could not add the question.");
    } finally {
      setSavingQuestion(false);
    }
  };

  const fmtNum = (value) =>
    value === null || value === undefined
      ? "—"
      : Number.isInteger(Number(value))
      ? String(value)
      : Number(value).toFixed(1);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90">
        <div>
          <span className="text-[11px] font-sans text-emerald-600 font-semibold uppercase tracking-wider">
            ASSESSMENTS & GRADEBOOK
          </span>
          <h3 className="text-base font-bold text-slate-900">
            Scheduled Quizzes & CoursePass Grades ({quizzes.length})
          </h3>
          <p className="text-xs text-slate-500">
            Schedule timed assessments and view student performance synced directly with CoursePass.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] w-full sm:w-auto rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold transition shrink-0 shadow-md shadow-blue-500/20"
        >
          <Plus className="w-3.5 h-3.5 text-white" />
          Schedule Quiz
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center text-xs font-sans text-slate-400 animate-pulse">
          LOADING ASSESSMENT SCHEDULE...
        </div>
      ) : quizzes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center">
          <Award className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h4 className="text-sm font-bold text-slate-800 mb-1">
            No Quizzes Scheduled for This Session
          </h4>
          <p className="text-xs text-slate-500 mb-4 max-w-md mx-auto">
            Create a timed quiz to track student comprehension alongside their biometric attendance records.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 transition shadow-md shadow-blue-500/20"
          >
            + Schedule First Quiz
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {quizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between hover:border-blue-500/40 transition"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-sans text-[10px] uppercase font-bold">
                    {quiz.status || "SCHEDULED"}
                  </span>
                  <span className="text-xs font-sans text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {quiz.duration_minutes || 30} mins
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 mb-1">
                  {quiz.title}
                </h4>
                <p className="text-xs font-sans text-slate-400 mb-4">
                  {quiz.scheduled_at
                    ? `Scheduled: ${new Date(quiz.scheduled_at).toLocaleString()}`
                    : "Flexible window - Graded via CoursePass"}
                  {typeof quiz.submissions_count === "number"
                    ? ` - ${quiz.submissions_count} student${
                        quiz.submissions_count === 1 ? "" : "s"
                      } practised`
                    : ""}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-sans text-slate-500">
                  {quiz.is_graded ? "GRADED ASSESSMENT" : "PRACTICE QUIZ"}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => openManageQuiz(quiz)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Manage
                  </button>
                  <button
                    onClick={() => handleInspectAnalytics(quiz.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-500 text-slate-700 hover:text-white text-xs font-semibold transition"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    Analytics
                  </button>
                  <button
                    onClick={() => handleDownloadQuizScores(quiz)}
                    title="Download student scores (CSV)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Past-question practice — recorded per course (scores table) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-sans text-blue-600 font-semibold uppercase tracking-wider">
              PAST QUESTION PRACTICE
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              Students Who Practised ({practice?.practised_count ?? 0}
              {practice?.enrolled_count ? ` of ${practice.enrolled_count}` : ""})
            </h3>
            <p className="text-xs text-slate-500">
              {practice
                ? `${practice.total_attempts} attempt${
                    practice.total_attempts === 1 ? "" : "s"
                  } - class average ${Number(practice.average_score || 0).toFixed(
                    1
                  )}% - best ${Number(practice.highest_score || 0).toFixed(1)}%`
                : loadingPractice
                ? "Loading practice scores..."
                : "Practice attempts are tracked per course in CoursePass."}
            </p>
          </div>
          <button
            onClick={handleDownloadPractice}
            disabled={!practice}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] w-full sm:w-auto rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold transition shrink-0 shadow-md shadow-blue-500/20"
          >
            <Download className="w-3.5 h-3.5" />
            Download Student Scores CSV
          </button>
        </div>

        {practice?.students?.some((s) => s.practised) ? (
          <div className="mt-4 max-h-64 overflow-y-auto rounded-xl border border-slate-100 divide-y divide-slate-100">
            <div className="hidden sm:grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-sans uppercase tracking-wider text-slate-400 bg-slate-50">
              <span className="col-span-5">Student</span>
              <span className="col-span-3">Matric</span>
              <span className="col-span-2 text-right">Attempts</span>
              <span className="col-span-2 text-right">Best / Avg</span>
            </div>
            {practice.students
              .filter((s) => s.practised)
              .map((s) => (
                <div
                  key={s.student_id}
                  className="grid grid-cols-12 gap-2 px-3 py-2 text-xs items-center"
                >
                  <span className="col-span-6 sm:col-span-5 font-semibold text-slate-800 truncate">
                    {s.name}
                  </span>
                  <span className="col-span-3 font-sans text-slate-500 truncate">
                    {s.matric || "N/A"}
                  </span>
                  <span className="col-span-2 text-right font-sans text-slate-700">
                    {s.attempts}
                  </span>
                  <span className="col-span-1 sm:col-span-2 text-right font-sans text-slate-700">
                    {fmtNum(s.best_score)}% / {fmtNum(s.average_score)}%
                  </span>
                </div>
              ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">
            No student has practised past questions for this course yet.
          </p>
        )}
      </div>

      {/* Analytics Drawer/Card if selected */}
      {(loadingAnalytics || selectedQuizAnalytics) && (
        <div className="bg-blue-500 text-white rounded-2xl border border-blue-600 p-4 sm:p-6 relative">
          <button
            onClick={() => setSelectedQuizAnalytics(null)}
            className="absolute top-4 right-4 p-1.5 rounded-lg bg-white/15 text-blue-50 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
          {loadingAnalytics ? (
            <div className="py-6 text-center text-xs font-sans text-blue-50 animate-pulse">
              LOADING GRADEBOOK...
            </div>
          ) : (
            <div>
              <span className="text-[10px] font-sans text-blue-50 uppercase tracking-wider">
                QUIZ ANALYTICS // STUDENT SCORES
              </span>
              <h4 className="text-base sm:text-lg font-bold text-white mt-0.5 mb-4 pr-8">
                {selectedQuizAnalytics.quiz_title}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
                <div className="p-3.5 rounded-xl bg-white/15 border border-white/25">
                  <span className="block text-[10px] font-sans text-blue-100">
                    STUDENTS WHO PRACTISED
                  </span>
                  <span className="text-xl font-sans font-bold text-white">
                    {selectedQuizAnalytics.attempted_count ??
                      selectedQuizAnalytics.total_submissions ??
                      0}
                    {selectedQuizAnalytics.enrolled_count
                      ? ` / ${selectedQuizAnalytics.enrolled_count}`
                      : ""}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-white/15 border border-white/25">
                  <span className="block text-[10px] font-sans text-blue-100">
                    AVERAGE SCORE
                  </span>
                  <span className="text-xl font-sans font-bold text-emerald-400">
                    {Number(selectedQuizAnalytics.average_score || 0).toFixed(1)}%
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-white/15 border border-white/25">
                  <span className="block text-[10px] font-sans text-blue-100">
                    NOT PRACTISED
                  </span>
                  <span className="text-xl font-sans font-bold text-blue-50">
                    {selectedQuizAnalytics.not_attempted_count ?? 0}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-[11px] font-sans text-blue-50 uppercase tracking-wider">
                  Student Scores
                </span>
                <button
                  onClick={() =>
                    handleDownloadQuizScores({
                      id: selectedQuizAnalytics.quiz_id,
                      title: selectedQuizAnalytics.quiz_title,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-blue-600 hover:bg-blue-50 text-xs font-semibold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV
                </button>
              </div>

              {!selectedQuizAnalytics.students?.length ? (
                <p className="text-xs font-sans text-blue-50/90 py-3">
                  No students on this course roster yet.
                </p>
              ) : (
                <div className="rounded-xl bg-white/10 border border-white/20 overflow-hidden">
                  <div className="hidden sm:grid grid-cols-12 gap-2 px-3 py-2 text-[10px] font-sans uppercase tracking-wider text-blue-100 border-b border-white/15">
                    <span className="col-span-5">Student</span>
                    <span className="col-span-3">Matric</span>
                    <span className="col-span-2 text-right">Score</span>
                    <span className="col-span-2 text-right">Percentage</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
                    {selectedQuizAnalytics.students.map((student) => (
                      <div
                        key={student.student_id}
                        className="grid grid-cols-12 gap-2 px-3 py-2 text-xs items-center"
                      >
                        <span className="col-span-6 sm:col-span-5 text-white truncate">
                          {student.name}
                          {!student.attempted && (
                            <span className="ml-1.5 text-[10px] font-sans text-blue-100">
                              (not practised)
                            </span>
                          )}
                        </span>
                        <span className="col-span-3 font-sans text-blue-50 truncate">
                          {student.matric || "N/A"}
                        </span>
                        <span className="col-span-2 text-right font-sans text-white">
                          {student.attempted
                            ? `${fmtNum(student.score)}/${fmtNum(
                                student.max_score
                              )}`
                            : "—"}
                        </span>
                        <span className="col-span-1 sm:col-span-2 text-right font-sans font-semibold text-emerald-300">
                          {student.attempted
                            ? `${Number(student.percentage || 0).toFixed(1)}%`
                            : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Manage Quiz Modal */}
      {manageQuiz && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setManageQuiz(null)}
        >
          <div
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[92dvh] overflow-y-auto p-5 sm:p-7 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setManageQuiz(null)}
              className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="text-[11px] font-sans text-blue-600 font-semibold uppercase mb-1 pr-8">
              ASSESSMENT // MANAGE QUIZ
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-4 pr-8">
              {manageQuiz.title}
            </h3>

            {loadingManage && !manageQuiz.questions?.length ? (
              <div className="py-8 text-center text-xs font-sans text-slate-400 animate-pulse">
                LOADING QUIZ...
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleSaveQuizSettings}
                  className="rounded-2xl border border-slate-200 p-4 space-y-3 mb-5"
                >
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                      Quiz Title
                    </label>
                    <input
                      type="text"
                      required
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Duration (Min)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={600}
                        value={editDuration}
                        onChange={(e) => setEditDuration(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Grading
                      </label>
                      <select
                        value={editGraded ? "graded" : "practice"}
                        onChange={(e) => setEditGraded(e.target.value === "graded")}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                      >
                        <option value="graded">Graded</option>
                        <option value="practice">Practice</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Starts At
                      </label>
                      <input
                        type="datetime-local"
                        value={editScheduledAt}
                        onChange={(e) => setEditScheduledAt(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleDeleteQuiz}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 text-xs font-semibold transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Quiz
                    </button>
                    <button
                      type="submit"
                      disabled={savingQuiz}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold transition shadow-md shadow-blue-500/20"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {savingQuiz ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </form>

                <div className="flex items-center justify-between gap-2 mb-3">
                  <h4 className="text-sm font-bold text-slate-900">
                    Questions ({manageQuiz.question_count ?? (manageQuiz.questions || []).length})
                  </h4>
                  <button
                    onClick={() => {
                      setEditQuestion(null);
                      setShowAddQuestion(true);
                      setNewQuestion({
                        questionText: "",
                        options: ["", "", "", ""],
                        correct: "",
                        explanation: "",
                        points: 1,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Question
                  </button>
                </div>

                {showAddQuestion && newQuestion && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 mb-3">
                    <textarea
                      rows={2}
                      placeholder="Question text"
                      value={newQuestion.questionText}
                      onChange={(e) =>
                        setNewQuestion((prev) => ({ ...prev, questionText: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-blue-500"
                    />
                    <div className="space-y-1.5">
                      {newQuestion.options.map((opt, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="new-correct"
                            checked={Boolean(opt.trim()) && newQuestion.correct === opt}
                            disabled={!opt.trim()}
                            onChange={() =>
                              setNewQuestion((prev) => ({ ...prev, correct: opt }))
                            }
                          />
                          <input
                            type="text"
                            placeholder={`Option ${index + 1}`}
                            value={opt}
                            onChange={(e) => updateNewQuestionOption(index, e.target.value)}
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-base sm:text-sm outline-none focus:border-blue-500"
                          />
                        </div>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="Explanation (optional)"
                      value={newQuestion.explanation}
                      onChange={(e) =>
                        setNewQuestion((prev) => ({ ...prev, explanation: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-blue-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => {
                          setShowAddQuestion(false);
                          setNewQuestion(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleAddQuestion}
                        disabled={savingQuestion}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold"
                      >
                        {savingQuestion ? "Adding..." : "Add Question"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {(manageQuiz.questions || []).map((question, index) => {
                    const options = Array.isArray(question.options) ? question.options : [];
                    const correct = question.correct_option || question.correct_answer;
                    const isEditing = editQuestion && editQuestion.id === question.id;
                    if (isEditing) {
                      return (
                        <div
                          key={question.id}
                          className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2"
                        >
                          <textarea
                            rows={2}
                            value={editQuestion.questionText}
                            onChange={(e) =>
                              setEditQuestion((prev) => ({
                                ...prev,
                                questionText: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-blue-500"
                          />
                          <div className="space-y-1.5">
                            {editQuestion.options.map((opt, optIndex) => (
                              <div key={optIndex} className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`edit-correct-${question.id}`}
                                  checked={Boolean(opt.trim()) && editQuestion.correct === opt}
                                  disabled={!opt.trim()}
                                  onChange={() =>
                                    setEditQuestion((prev) => ({
                                      ...prev,
                                      correct: opt,
                                    }))
                                  }
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) =>
                                    updateEditQuestionOption(optIndex, e.target.value)
                                  }
                                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-base sm:text-sm outline-none focus:border-blue-500"
                                />
                              </div>
                            ))}
                          </div>
                          <input
                            type="text"
                            placeholder="Explanation (optional)"
                            value={editQuestion.explanation}
                            onChange={(e) =>
                              setEditQuestion((prev) => ({
                                ...prev,
                                explanation: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm outline-none focus:border-blue-500"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setEditQuestion(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={handleSaveQuestion}
                              disabled={savingQuestion}
                              className="px-4 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold"
                            >
                              {savingQuestion ? "Saving..." : "Save Question"}
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={question.id}
                        className="rounded-xl border border-slate-200 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-800 leading-relaxed">
                            {index + 1}. {question.questionText || question.question_text}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => beginEditQuestion(question)}
                              title="Edit question"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteQuestion(question.id)}
                              title="Delete question"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <ul className="mt-2 space-y-1">
                          {options.map((opt) => (
                            <li
                              key={opt}
                              className={`text-[11px] px-2 py-1 rounded-md ${
                                opt === correct
                                  ? "bg-emerald-50 text-emerald-700 font-semibold"
                                  : "text-slate-600"
                              }`}
                            >
                              {opt === correct ? "✓ " : "• "}
                              {opt}
                            </li>
                          ))}
                        </ul>
                        {question.explanation ? (
                          <p className="mt-2 text-[11px] text-slate-400">
                            Explanation: {question.explanation}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                  {!(manageQuiz.questions || []).length && (
                    <p className="text-xs text-slate-400 py-3">
                      This quiz has no questions yet.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Schedule Quiz Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-7 pb-safe shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowCreateModal(false)}
              className="absolute top-4 sm:top-5 right-4 sm:right-5 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="text-[11px] font-sans text-blue-600 font-semibold uppercase mb-1 pr-8">
              ASSESSMENT // SCHEDULE QUIZ
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-5 pr-8">
              Schedule Session Quiz
            </h3>

            <form onSubmit={handleCreateQuiz} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Assessment Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Mid-Semester Biometrics & Vision Quiz"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Question CSV (Lecturers Only)
                </label>
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!parsingCsv && !submitting) {
                      handleCsvSelected(e.dataTransfer.files?.[0]);
                    }
                  }}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40 px-4 py-5 text-center cursor-pointer transition"
                >
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    disabled={parsingCsv || submitting}
                    onChange={(e) => {
                      handleCsvSelected(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <UploadCloud className="w-5 h-5 text-blue-500" />
                  {parsingCsv ? (
                    <span className="text-xs font-sans text-slate-500">
                      Reading CSV...
                    </span>
                  ) : csvFile ? (
                    <>
                      <span className="text-xs font-semibold text-slate-800">
                        {csvFile.name}
                      </span>
                      <span className="text-[11px] font-sans text-emerald-600">
                        {csvPreview?.count || 0} question
                        {(csvPreview?.count || 0) === 1 ? "" : "s"} ready
                        {csvPreview?.skipped
                          ? ` · ${csvPreview.skipped} row(s) skipped`
                          : ""}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-semibold text-slate-700">
                        Drop CSV here or click to browse
                      </span>
                      <span className="text-[11px] font-sans text-slate-400">
                        questionText, correct_answer, incorrect_answer_1..3,
                        explanation, topic, year
                      </span>
                    </>
                  )}
                </label>
                <p className="mt-1.5 text-[11px] font-sans text-slate-400">
                  Stored in the quiz&apos;s own table and served in Past Questions
                  as &ldquo;Class Quiz - {title.trim() || "your quiz title"}&rdquo;.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                    Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-sans outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                    Grading Mode
                  </label>
                  <select
                    value={isGraded ? "graded" : "practice"}
                    onChange={(e) => setIsGraded(e.target.value === "graded")}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-blue-500"
                  >
                    <option value="graded">Graded Assessment</option>
                    <option value="practice">Unscored Practice</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Scheduled Date & Time (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-sans outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 min-h-[42px] rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 disabled:bg-slate-300 shadow-md shadow-blue-500/20"
                >
                  {submitting ? "Scheduling..." : "Schedule Quiz"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export function TimetableAndNotificationsPanel({
  sessionId,
  accessToken,
  courseID,
  courseName,
  initialTimetable = [],
  onTimetableSaved,
}) {
  const [slots, setSlots] = useState(() =>
    Array.isArray(initialTimetable) && initialTimetable.length > 0
      ? initialTimetable
      : [{ id: "slot-1", day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" }]
  );
  const [notifyOnSave, setNotifyOnSave] = useState(true);
  const [savingTimetable, setSavingTimetable] = useState(false);

  // Push Notification Broadcast state
  const [updateType, setUpdateType] = useState("lecture_update");
  const [pushTitle, setPushTitle] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [pushVenue, setPushVenue] = useState("");
  const [pushTime, setPushTime] = useState("");
  const [sendingPush, setSendingPush] = useState(false);

  const fetchTimetable = useCallback(async () => {
    try {
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/timetable`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (Array.isArray(res.data?.timetable) && res.data.timetable.length > 0) {
        setSlots(res.data.timetable);
      }
    } catch {
      // fallback to initialTimetable
    }
  }, [sessionId, accessToken]);

  useEffect(() => {
    if (sessionId && accessToken) {
      fetchTimetable();
    }
  }, [sessionId, accessToken, fetchTimetable]);

  const handleSetFrequencyPreset = (count) => {
    if (count === 1) {
      setSlots((prev) => [
        prev[0] || { id: "slot-1", day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
      ]);
    } else if (count === 2) {
      setSlots((prev) => [
        prev[0] || { id: "slot-1", day: "Monday", start_time: "09:00", end_time: "11:00", venue: "" },
        prev[1] || { id: "slot-2", day: "Thursday", start_time: "14:00", end_time: "16:00", venue: "" },
      ]);
    }
  };

  const handleAddSlot = () => {
    setSlots((prev) => [
      ...prev,
      {
        id: `slot-${Date.now()}`,
        day: prev.length === 1 ? "Thursday" : "Wednesday",
        start_time: "10:00",
        end_time: "12:00",
        venue: "",
      },
    ]);
  };

  const handleRemoveSlot = (index) => {
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSlotChange = (index, field, value) => {
    setSlots((prev) =>
      prev.map((slot, idx) => (idx === index ? { ...slot, [field]: value } : slot))
    );
  };

  const handleSaveTimetable = async (e) => {
    e.preventDefault();
    try {
      setSavingTimetable(true);
      const res = await axios.put(
        `${API_URL}lecturer/sessions/${sessionId}/timetable`,
        {
          timetable: slots,
          notify_students: notifyOnSave,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (Array.isArray(res.data?.timetable)) {
        setSlots(res.data.timetable);
      }
      toast.success(
        notifyOnSave
          ? "Timetable saved & pushed to CoursePass mobile users!"
          : "Course timetable saved!"
      );
      if (onTimetableSaved) onTimetableSaved();
    } catch (err) {
      toast.error(err?.response?.data?.error || "Failed to save course timetable");
    } finally {
      setSavingTimetable(false);
    }
  };

  const handleSendPushUpdate = async (e) => {
    e.preventDefault();
    if (!pushMessage.trim()) {
      toast.error("Please enter a notification message for mobile users.");
      return;
    }
    try {
      setSendingPush(true);
      await axios.post(
        `${API_URL}lecturer/sessions/${sessionId}/notify`,
        {
          title:
            pushTitle.trim() ||
            `ðŸ“¢ ${courseID || "Course"} Lecture Update`,
          message: pushMessage.trim(),
          update_type: updateType,
          slot: {
            venue: pushVenue.trim() || undefined,
            start_time: pushTime.trim() || undefined,
          },
        },
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Push notification sent to enrolled mobile users!");
      setPushTitle("");
      setPushMessage("");
      setPushVenue("");
      setPushTime("");
    } catch (err) {
      toast.error(
        err?.response?.data?.error || "Failed to push lecture notification"
      );
    } finally {
      setSendingPush(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Left Column: Course Weekly Timetable Builder (7 cols) */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="text-[11px] font-sans text-blue-600 font-semibold uppercase tracking-wider">
              WEEKLY LECTURE TIMETABLE // AUTO-REMINDERS
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              {courseID} Weekly Schedule Setup
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure the day(s) of the week and time for this course. If the lecture holds twice a week, select <strong>Twice a Week</strong> or add multiple slots.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSetFrequencyPreset(1)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                slots.length === 1
                  ? "bg-blue-500 text-white border-blue-500 shadow-xs"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              Once / Week
            </button>
            <button
              type="button"
              onClick={() => handleSetFrequencyPreset(2)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                slots.length === 2
                  ? "bg-blue-500 text-white border-blue-500 shadow-xs"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              Twice / Week
            </button>
          </div>
        </div>

        {/* Automatic Reminder Banner */}
        <div className="rounded-xl bg-blue-500 text-white p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2 rounded-lg bg-white/20 border border-white/30 text-white shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] font-sans uppercase tracking-wider text-blue-50 font-bold">
                AUTOMATIC LECTURE REMINDERS ACTIVE
              </div>
              <p className="text-xs text-blue-50 mt-0.5">
                Push notifications are automatically sent to you and enrolled mobile users before each scheduled class:
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 rounded-md bg-white/20 border border-white/30 text-[11px] font-sans font-bold text-blue-50">
              2 HRS
            </span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-sans font-bold text-emerald-300">
              1 HR
            </span>
            <span className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/30 text-[11px] font-sans font-bold text-amber-300">
              30 MINS
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveTimetable} className="space-y-4">
          <div className="space-y-3">
            {slots.map((slot, index) => (
              <div
                key={slot.id || index}
                className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/90 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-sans font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Lecture Slot #{index + 1}
                  </span>
                  {slots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(index)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                      Day of Week
                    </label>
                    <select
                      value={slot.day || "Monday"}
                      onChange={(e) =>
                        handleSlotChange(index, "day", e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                    >
                      {DAYS_OF_WEEK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      required
                      value={slot.start_time || "09:00"}
                      onChange={(e) =>
                        handleSlotChange(index, "start_time", e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={slot.end_time || ""}
                      onChange={(e) =>
                        handleSlotChange(index, "end_time", e.target.value)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                      Venue / Hall
                    </label>
                    <input
                      type="text"
                      value={slot.venue || ""}
                      onChange={(e) =>
                        handleSlotChange(index, "venue", e.target.value)
                      }
                      placeholder="e.g. LT 1 / ETF Hall"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddSlot}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-dashed border-blue-400 bg-blue-50/50 hover:bg-blue-50 text-blue-700 text-xs font-semibold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Weekly Lecture Slot
            </button>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnSave}
                onChange={(e) => setNotifyOnSave(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Push timetable update to mobile users on save</span>
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={savingTimetable}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold shadow-md shadow-blue-500/20 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingTimetable ? "Saving Schedule..." : "Save Course Timetable"}
            </button>
          </div>
        </form>
      </div>

      {/* Right Column: Instant Lecture Update Push Notification to Mobile Users (5 cols) */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 space-y-4 shadow-2xs flex flex-col justify-between">
        <div className="space-y-4">
          <div className="border-b border-slate-100 pb-4">
            <span className="text-[11px] font-sans text-emerald-600 font-semibold uppercase tracking-wider">
              MOBILE PUSH BROADCAST // COURSEPASS
            </span>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              Push Lecture Update to Mobile Users
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Send an immediate push notification to all enrolled students on the CoursePass mobile app about venue changes, time reschedules, or class starting now.
            </p>
          </div>

          <form onSubmit={handleSendPushUpdate} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                Update Category
              </label>
              <select
                value={updateType}
                onChange={(e) => {
                  const val = e.target.value;
                  setUpdateType(val);
                  if (val === "venue_change" && !pushTitle) {
                    setPushTitle(`ðŸ“ ${courseID} Venue Change`);
                  } else if (val === "rescheduled" && !pushTitle) {
                    setPushTitle(`â° ${courseID} Lecture Rescheduled`);
                  } else if (val === "starting_soon" && !pushTitle) {
                    setPushTitle(`ðŸ”” ${courseID} Lecture Starting Now`);
                  } else if (val === "cancelled" && !pushTitle) {
                    setPushTitle(`âš ï¸ ${courseID} Lecture Cancelled`);
                  }
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
              >
                <option value="lecture_update">General Lecture Update</option>
                <option value="venue_change">Venue / Lecture Hall Change</option>
                <option value="rescheduled">Time Rescheduled</option>
                <option value="starting_soon">Lecture Starting Soon / Live</option>
                <option value="cancelled">Lecture Cancelled / Postponed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                Notification Headline
              </label>
              <input
                type="text"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                placeholder={`ðŸ“¢ ${courseID || "Course"} Lecture Update`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                  Updated Time (Optional)
                </label>
                <input
                  type="time"
                  value={pushTime}
                  onChange={(e) => setPushTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                  Venue (Optional)
                </label>
                <input
                  type="text"
                  value={pushVenue}
                  onChange={(e) => setPushVenue(e.target.value)}
                  placeholder="e.g. ETF Hall"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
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
                value={pushMessage}
                onChange={(e) => setPushMessage(e.target.value)}
                placeholder={`e.g. Today's ${courseID || ""} lecture will hold at ETF Hall by 10:00 AM. Please be seated 10 minutes early for biometric attendance.`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-xs outline-none focus:border-blue-500 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={sendingPush}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white text-xs font-semibold transition shadow-md"
            >
              <Send className="w-3.5 h-3.5 text-white" />
              {sendingPush
                ? "Pushing to Mobile Users..."
                : "Push Notification to Mobile Users"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
