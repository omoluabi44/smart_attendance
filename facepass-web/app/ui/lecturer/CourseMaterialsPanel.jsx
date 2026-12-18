"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import {
  BookOpen,
  ExternalLink,
  FileText,
  Link as LinkIcon,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const TYPE_META = {
  PDF: { label: "PDF", icon: FileText, tone: "bg-blue-50 text-black border-blue-200" },
  DOCX: { label: "DOCX", icon: FileText, tone: "bg-blue-50 text-black border-blue-200" },
  LINK: { label: "LINK", icon: LinkIcon, tone: "bg-blue-50 text-black border-blue-200" },
  TEXT: { label: "TEXT", icon: BookOpen, tone: "bg-blue-50 text-black border-blue-200" },
};

function typeMeta(type) {
  return TYPE_META[String(type || "TEXT").toUpperCase()] || TYPE_META.TEXT;
}

function materialTypeFromName(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".pdf")) return "PDF";
  if (lower.endsWith(".docx")) return "DOCX";
  return null;
}

function validateMaterialFile(file) {
  if (!file) return "Choose a PDF or Word (.docx) file.";
  const name = String(file.name || "").toLowerCase();
  if (!name.endsWith(".pdf") && !name.endsWith(".docx")) {
    return "Upload a PDF or Word (.docx) file.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File is too large. Maximum size is 25 MB.";
  }
  return "";
}

export function CourseMaterialsPanel({ sessionId, accessToken }) {
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [formError, setFormError] = useState("");
  const fileInputRef = useRef(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [materialType, setMaterialType] = useState("PDF");
  const [file, setFile] = useState(null);
  const [externalLink, setExternalLink] = useState("");

  const isLegacyNonFile =
    Boolean(editing) && (materialType === "LINK" || materialType === "TEXT");
  const isFileType = !isLegacyNonFile;

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setMaterialType("PDF");
    setFile(null);
    setExternalLink("");
    setFormError("");
    setUploadProgress(0);
    setEditing(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const fetchMaterials = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(
        `${API_URL}lecturer/sessions/${sessionId}/materials`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      setMaterials(Array.isArray(res.data) ? res.data : []);
    } catch {
      setMaterials([]);
    } finally {
      setLoading(false);
    }
  }, [sessionId, accessToken]);

  useEffect(() => {
    if (sessionId && accessToken) {
      fetchMaterials();
    }
  }, [sessionId, accessToken, fetchMaterials]);

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (material) => {
    resetForm();
    setEditing(material);
    setTitle(material.title || "");
    setDescription(material.description || material.text_content || "");
    setMaterialType(String(material.material_type || "TEXT").toUpperCase());
    setExternalLink(material.external_link || (material.material_type === "LINK" ? material.file_url : "") || "");
    setShowModal(true);
  };

  const closeModal = () => {
    if (submitting || uploading) return;
    setShowModal(false);
    resetForm();
  };

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    setFormError("");
    if (!selected) {
      setFile(null);
      return;
    }
    const detectedType = materialTypeFromName(selected.name);
    const error = validateMaterialFile(selected);
    if (error || !detectedType) {
      setFormError(error || "Upload a PDF or Word (.docx) file.");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setMaterialType(detectedType);
    setFile(selected);
  };

  const uploadFileToStorage = async (selectedFile, type) => {
    const presignRes = await axios.get(
      `${API_URL}lecturer/sessions/${sessionId}/materials/presigned-url`,
      {
        params: { file_name: selectedFile.name, material_type: type },
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const { presigned_url: uploadUrl, s3_key: s3Key, content_type: contentType } = presignRes.data || {};
    if (!uploadUrl || !s3Key) {
      throw new Error("The storage service did not return an upload URL.");
    }
    setUploading(true);
    setUploadProgress(0);
    try {
      await axios.put(uploadUrl, selectedFile, {
        headers: { "Content-Type": contentType || selectedFile.type || "application/octet-stream" },
        timeout: 120000,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
          }
        },
      });
    } finally {
      setUploading(false);
    }
    return s3Key;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError("Enter a material title.");
      return;
    }
    if (materialType === "LINK") {
      if (!externalLink.trim()) {
        setFormError("Enter the external link URL.");
        return;
      }
    }
    if (materialType === "TEXT" && !description.trim()) {
      setFormError("Enter the note or announcement text.");
      return;
    }
    if (isFileType && !editing && !file) {
      setFormError("Choose a PDF or Word (.docx) file.");
      return;
    }
    if (isFileType && file) {
      const error = validateMaterialFile(file);
      if (error) {
        setFormError(error);
        return;
      }
    }
    const effectiveType = file
      ? materialTypeFromName(file.name) || materialType
      : materialType;

    try {
      setSubmitting(true);
      let s3Key = null;
      if (isFileType && file) {
        s3Key = await uploadFileToStorage(file, effectiveType);
      }

      const payload = {
        title: cleanTitle,
        material_type: effectiveType,
        description: description.trim(),
      };
      if (isFileType) {
        if (s3Key) payload.s3_key = s3Key;
      } else if (materialType === "LINK") {
        payload.external_link = externalLink.trim();
      } else {
        payload.text_content = description.trim();
      }

      if (editing) {
        await axios.patch(
          `${API_URL}lecturer/sessions/${sessionId}/materials/${editing.id}`,
          payload,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        toast.success("Material updated.");
      } else {
        await axios.post(
          `${API_URL}lecturer/sessions/${sessionId}/materials`,
          payload,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        toast.success("Course material published to CoursePass.");
      }
      setShowModal(false);
      resetForm();
      fetchMaterials();
    } catch (err) {
      const message =
        err?.response?.data?.error ||
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to publish material";
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
      setUploading(false);
    }
  };

  const handleDelete = async (material) => {
    if (!window.confirm(`Remove "${material.title}" from CoursePass?`)) return;
    try {
      await axios.delete(
        `${API_URL}lecturer/sessions/${sessionId}/materials/${material.id}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      toast.success("Material removed");
      setMaterials((prev) => prev.filter((m) => m.id !== material.id));
    } catch {
      toast.error("Failed to delete material");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-blue-100">
        <div>
          <h3 className="text-base font-bold text-black">
            Course Materials ({materials.length})
          </h3>
          <p className="text-xs text-black mt-1">PDF or Word files</p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] w-full sm:w-auto rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-xs font-semibold transition shrink-0 shadow-md shadow-blue-500/20"
        >
          <Plus className="w-3.5 h-3.5 text-white" />
          Publish
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-blue-100 p-12 text-center text-xs font-sans text-black animate-pulse">
          LOADING COURSE MATERIALS...
        </div>
      ) : materials.length === 0 ? (
        <div className="bg-white rounded-2xl border border-blue-100 p-8 text-center">
          <BookOpen className="w-10 h-10 text-blue-200 mx-auto mb-3" />
          <h4 className="text-sm font-bold text-black mb-1">
            No materials yet
          </h4>
          <p className="text-xs text-black mb-4 max-w-md mx-auto">
            Upload a PDF or Word file.
          </p>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 transition shadow-md shadow-blue-500/20"
          >
            + Publish
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {materials.map((mat) => {
            const meta = typeMeta(mat.material_type);
            const Icon = meta.icon;
            const href = mat.file_url || mat.external_link || "";
            const linkLabel =
              mat.material_type === "LINK" ? "Open Link" : mat.material_type === "TEXT" ? "" : "Open / Download";
            return (
              <div
                key={mat.id}
                className="bg-white rounded-2xl border border-blue-100 p-5 flex flex-col justify-between hover:border-blue-400 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-sans text-[10px] uppercase font-bold ${meta.tone}`}>
                      <Icon className="w-3 h-3 text-[#007BFF]" />
                      {meta.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(mat)}
                        title="Edit Material"
                        className="p-1.5 text-blue-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(mat)}
                        title="Delete Material"
                        className="p-1.5 text-blue-400 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <h4 className="text-sm font-bold text-black mb-1">
                    {mat.title}
                  </h4>
                  {mat.description && (
                    <p className="text-xs text-black mb-2 whitespace-pre-line line-clamp-3">
                      {mat.description}
                    </p>
                  )}
                  {mat.file_name && (
                    <p className="text-[11px] font-mono text-black truncate mb-2">
                      {mat.file_name}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-blue-50 flex items-center justify-between text-xs gap-3">
                  <span className="font-sans text-[11px] text-black">
                    {mat.created_at
                      ? new Date(mat.created_at).toLocaleDateString()
                      : "Synced"}
                  </span>
                  {href && linkLabel ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-black hover:text-black"
                    >
                      {linkLabel}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-black text-[11px] font-sans">
                      {mat.material_type === "TEXT" ? "ANNOUNCEMENT" : "CATALOG ITEM"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-blue-950/70 backdrop-blur-xs p-0 sm:p-4"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-t-2xl sm:rounded-2xl border border-blue-100 w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-7 pb-safe shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeModal}
              disabled={submitting || uploading}
              className="absolute top-4 sm:top-5 right-4 sm:right-5 p-1.5 rounded-xl text-blue-400 hover:text-blue-700 hover:bg-blue-50 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="text-[11px] font-sans text-black font-semibold uppercase mb-1 pr-8">
              COURSE MATERIALS // {editing ? "EDIT" : "UPLOAD"}
            </div>
            <h3 className="text-lg font-bold text-black mb-6 pr-8">
              {editing ? "Edit Material" : "New Material"}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">
                  Material Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Week 4 Lecture Slides"
                  className="w-full rounded-xl border border-blue-200 bg-blue-50/30 focus:bg-white px-4 py-3 text-base sm:text-sm text-black outline-none focus:border-blue-500"
                />
              </div>

              {isFileType && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">
                    File
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx"
                    onChange={handleFileChange}
                    className="sr-only"
                    id="course-material-file"
                  />
                  <label
                    htmlFor="course-material-file"
                    className="flex items-center gap-3 w-full cursor-pointer rounded-xl border border-dashed border-blue-300 bg-blue-50/40 hover:bg-blue-50 px-4 py-4 transition"
                  >
                    <span className="w-10 h-10 rounded-xl bg-blue-500 text-white flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-black truncate">
                        {file
                          ? file.name
                          : editing?.file_name
                          ? "Keep current file"
                          : "Choose PDF or Word file"}
                      </span>
                      <span className="block text-[11px] text-black mt-0.5">
                        {file
                          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB — click to change`
                          : editing?.file_name
                          ? "Click to replace current file"
                          : "PDF or DOCX · max 25 MB"}
                      </span>
                    </span>
                  </label>
                  {uploading && (
                    <div className="mt-3">
                      <div className="h-1.5 w-full rounded-full bg-blue-100 overflow-hidden">
                        <div
                          className="h-full bg-blue-500 transition-all"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-black mt-1.5">
                        Uploading {uploadProgress}%...
                      </p>
                    </div>
                  )}
                </div>
              )}

              {materialType === "LINK" && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1">
                    External Link URL
                  </label>
                  <input
                    type="url"
                    required
                    value={externalLink}
                    onChange={(e) => setExternalLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-blue-200 bg-blue-50/30 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-sans text-black outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-black mb-1.5">
                  {materialType === "TEXT" ? "Note text" : "Description"}
                </label>
                <textarea
                  rows={3}
                  required={materialType === "TEXT"}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    materialType === "TEXT"
                      ? "Class moved to Room 204 this week..."
                      : "Required reading before next week's assessment..."
                  }
                  className="w-full rounded-xl border border-blue-200 bg-blue-50/30 focus:bg-white px-4 py-3 text-base sm:text-sm text-black outline-none focus:border-blue-500 resize-none"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-black">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting || uploading}
                  className="px-4 py-3 min-h-[42px] rounded-xl border border-blue-200 text-xs font-semibold text-black disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploading}
                  className="px-5 py-3 min-h-[42px] rounded-xl bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600 disabled:bg-blue-300 shadow-md shadow-blue-500/20"
                >
                  {submitting || uploading
                    ? uploading
                      ? `Uploading ${uploadProgress}%...`
                      : "Saving..."
                    : editing
                      ? "Save Changes"
                      : "Publish Material"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
