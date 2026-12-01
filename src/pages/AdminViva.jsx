import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Plus,
  Search,
  Filter,
  Eye,
  Pencil,
  Trash2,
  Award,
  Power,
  X,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Calendar,
  Clock,
  HelpCircle,
  Layers,
  Sparkles,
  RefreshCw,
  Download,
  Wand2,
  Copy,
  Check,
} from "lucide-react";
import api from "../services/api";

const SUBJECTS_BY_CLASS = {
  "5th": ["Maths", "English", "Hindi", "EVS", "English Communication"],
  "6th": ["Maths", "English", "Hindi", "Science", "English Communication"],
  "7th": [
    "Maths",
    "English",
    "Hindi",
    "Science",
    "Civics",
    "Geography",
    "Economics",
    "History",
    "English Communication",
  ],
  "8th": [
    "Maths",
    "English",
    "Science",
    "Hindi",
    "Civics",
    "Geography",
    "Economics",
    "History",
    "English Communication",
  ],
  "9th": [
    "Maths",
    "English",
    "Hindi",
    "Science",
    "S.S.T",
    "English Communication",
  ],
  "10th": [
    "Maths",
    "English",
    "Hindi",
    "Science",
    "S.S.T",
    "English Communication",
  ],
  "11th": [
    "Chemistry",
    "Maths",
    "English",
    "Physics",
    "Biology",
    "English Communication",
  ],
  "12th": [
    "Chemistry",
    "Maths",
    "English",
    "Physics",
    "Biology",
    "Hindi",
    "English Communication",
  ],
};

const CLASS_OPTIONS = Object.keys(SUBJECTS_BY_CLASS);
const DIFFICULTY_OPTIONS = ["Easy", "Medium", "Hard"];
const STATUS_OPTIONS = ["Draft", "Active", "Inactive", "Closed"];

const CONCEPT_CLUSTERS = [
  {
    keywords: ["mercury", "liquid metal", "liquid at room"],
    label: "Liquid metal at room temperature (e.g., Mercury)",
    sampleFollowUps: [
      "Which metal exists in liquid state at room temperature?",
      "Why is mercury used in thermometers, and what precaution is needed while handling it?",
    ],
  },
  {
    keywords: ["sodium", "potassium", "cut by knife", "soft metal"],
    label: "Soft alkali metals cut with a knife (e.g., Sodium, Potassium)",
    sampleFollowUps: [
      "Which metals are soft enough to be cut easily with a knife?",
      "Why are sodium and potassium stored under kerosene oil?",
    ],
  },
];

const getLocalTodayStr = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getFutureLocalDateStr = (daysAhead = 7) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const buildAiExaminerPrompt = ({
  title,
  className,
  subject,
  topics,
  difficulty,
  totalQuestions,
}) => {
  const cleanTopics = Array.isArray(topics)
    ? topics.map((t) => String(t).trim()).filter(Boolean)
    : [];

  if (cleanTopics.length === 0) {
    return "";
  }

  const detectedFocusNotes = [];
  const lowerCombined = cleanTopics.join(" ").toLowerCase();

  for (const cluster of CONCEPT_CLUSTERS) {
    if (cluster.keywords.some((kw) => lowerCombined.includes(kw))) {
      detectedFocusNotes.push(
        `- ${cluster.label}: Ask as a focused, standalone question rather than combining it with unrelated properties; follow up with conceptual "why" or real-life application questions (for example: "${cluster.sampleFollowUps[0]}" or "${cluster.sampleFollowUps[1]}").`
      );
    }
  }

  const topicListFormatted = cleanTopics
    .map((t, idx) => `${idx + 1}. ${t}`)
    .join("\n");

  const specificGuardrails =
    detectedFocusNotes.length > 0
      ? `\nConcept-Specific Separation & Follow-Up Rules:\n${detectedFocusNotes.join("\n")}`
      : "";

  return [
    `You are SmartBot, conducting a structured oral/AI viva for Class ${className || "10th"} on Subject "${subject || "General"}"${
      title?.trim() ? ` ("${title.trim()}")` : ""
    } at ${difficulty || "Medium"} difficulty (target: ${totalQuestions || 10} questions total).`,
    "",
    "Strict Questioning Rules:",
    "1. ASK ONLY ONE QUESTION AT A TIME. Never ask two or more questions together in a single turn. Wait for the student's response before asking the next question.",
    `2. Keep each individual question clear, direct, and appropriate for a Class ${className || "10th"} student.`,
    "3. Do NOT merge distinct or unrelated facts/properties into a single combined question (for example, do not mash 'which metal is liquid' and 'which metal can be cut with a knife' into one question; ask each distinct point separately).",
    "4. Beyond direct recall of the listed topics, ask related conceptual, reasoning, comparison, and everyday-application questions connected to these topics so the student demonstrates real understanding.",
    "5. After the student answers, give brief, encouraging feedback (1-2 lines) and then ask the next single question.",
    specificGuardrails,
    "",
    "Viva Topics:",
    topicListFormatted,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
};

const createEmptyForm = () => ({
  title: "",
  class_name: "10th",
  subject: SUBJECTS_BY_CLASS["10th"][0] || "",
  description: "",
  topics: [],
  topicInput: "",
  ai_prompt: "",
  start_date: getLocalTodayStr(),
  end_date: getFutureLocalDateStr(7),
  total_questions: 10,
  duration_minutes: 15,
  difficulty: "Medium",
  attempt_limit: 2,
  status: "Active",
});

const STYLES = {
  page: {
    minHeight: "100vh",
    background: "linear-gradient(135deg, #f0f9ff 0%, #eef2ff 50%, #ecfdf5 100%)",
    color: "#0f172a",
    paddingBottom: "40px",
    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
  },
  hero: {
    background: "linear-gradient(90deg, #e0e7ff 0%, #ede9fe 52%, #e0f2fe 100%)",
    borderBottom: "1.5px solid #c7d2fe",
  },
  heroInner: {
    maxWidth: "1320px",
    margin: "0 auto",
    padding: "24px 24px",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "16px",
  },
  pillTag: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    color: "#4338ca",
    border: "1px solid #c7d2fe",
    borderRadius: "999px",
    padding: "5px 12px",
    fontSize: "12px",
    fontWeight: 700,
  },
  heroTitle: {
    margin: "8px 0 4px",
    fontSize: "27px",
    fontWeight: 800,
    color: "#0f172a",
    letterSpacing: "-0.02em",
    lineHeight: 1.2,
  },
  heroSubtitle: {
    margin: 0,
    fontSize: "14px",
    color: "#334155",
    lineHeight: 1.5,
  },
  container: {
    maxWidth: "1320px",
    margin: "0 auto",
    padding: "22px 24px 0",
    display: "flex",
    flexDirection: "column",
    gap: "18px",
  },
  card: {
    backgroundColor: "#ffffff",
    border: "1.5px solid #dbeafe",
    borderRadius: "14px",
    boxShadow: "0 4px 14px rgba(15, 23, 42, 0.05)",
  },
  btnPrimary: {
    display: "inline-flex",
    alignItems: "center",
    gap: "7px",
    height: "40px",
    padding: "0 16px",
    borderRadius: "9px",
    border: "none",
    background: "linear-gradient(135deg, #4f46e5 0%, #0284c7 100%)",
    color: "#ffffff",
    fontSize: "13.5px",
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 3px 10px rgba(79, 70, 229, 0.22)",
  },
  btnSecondary: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    height: "40px",
    padding: "0 14px",
    borderRadius: "9px",
    border: "1.5px solid #cbd5e1",
    backgroundColor: "#ffffff",
    color: "#1e293b",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  input: {
    height: "39px",
    width: "100%",
    boxSizing: "border-box",
    padding: "0 12px",
    borderRadius: "9px",
    border: "1.5px solid #cbd5e1",
    backgroundColor: "#f8fafc",
    color: "#0f172a",
    fontSize: "13.5px",
    fontWeight: 500,
    outline: "none",
  },
  select: {
    height: "39px",
    boxSizing: "border-box",
    padding: "0 11px",
    borderRadius: "9px",
    border: "1.5px solid #cbd5e1",
    backgroundColor: "#f8fafc",
    color: "#1e293b",
    fontSize: "13px",
    fontWeight: 600,
    outline: "none",
    cursor: "pointer",
  },
  modalBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    backdropFilter: "blur(3px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
  },
  modalHeader: {
    background: "linear-gradient(90deg, #e0e7ff 0%, #ede9fe 52%, #e0f2fe 100%)",
    borderBottom: "1.5px solid #c7d2fe",
    padding: "16px 22px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
};

const normalizeDateInput = (rawDate) => {
  if (!rawDate) return "";
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDisplayDate = (rawDate) => {
  if (!rawDate) return "—";
  const normalized = normalizeDateInput(rawDate);
  if (normalized) {
    const [y, m, d] = normalized.split("-").map(Number);
    const localDate = new Date(y, m - 1, d);
    return localDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatDateTime = (rawDate) => {
  if (!rawDate) return "—";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const parseTopics = (rawTopics) => {
  if (Array.isArray(rawTopics)) {
    return rawTopics.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof rawTopics === "string" && rawTopics.trim()) {
    try {
      const parsed = JSON.parse(rawTopics);
      if (Array.isArray(parsed)) {
        return parsed.map((t) => String(t).trim()).filter(Boolean);
      }
    } catch {
      // fallback to comma-separated string
    }
    return rawTopics
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
};

/**
 * Single source of truth for schedule + status consistency:
 * - If end_date < today, viva CANNOT be Active; it is automatically Expired/Closed.
 * - If status is Active and start_date > today, bucket is "upcoming" and badge shows "Upcoming".
 * - If status is Active and start_date <= today <= end_date, bucket is "active" and badge shows "Active".
 */
const getEffectiveVivaState = (viva) => {
  const todayStr = getLocalTodayStr();
  const rawStatus = String(viva.status || "Draft").trim();
  const lower = rawStatus.toLowerCase();

  const isDateExpired = Boolean(viva.end_date && viva.end_date < todayStr);
  const isManuallyClosed = lower === "completed" || lower === "closed";

  if (isDateExpired || isManuallyClosed) {
    return {
      isExpired: isDateExpired,
      bucket: "closed",
      effectiveStatus: isDateExpired ? "Expired" : rawStatus,
      canActivate: !isDateExpired,
    };
  }

  if (lower === "inactive") {
    return {
      isExpired: false,
      bucket: "other",
      effectiveStatus: "Inactive",
      canActivate: true,
    };
  }

  if (lower === "draft") {
    return {
      isExpired: false,
      bucket: "other",
      effectiveStatus: "Draft",
      canActivate: true,
    };
  }

  if (lower === "active") {
    if (viva.start_date && viva.start_date > todayStr) {
      return {
        isExpired: false,
        bucket: "upcoming",
        effectiveStatus: "Upcoming",
        canActivate: true,
      };
    }
    return {
      isExpired: false,
      bucket: "active",
      effectiveStatus: "Active",
      canActivate: true,
    };
  }

  return {
    isExpired: false,
    bucket: "other",
    effectiveStatus: rawStatus,
    canActivate: true,
  };
};

const normalizeViva = (row) => {
  if (!row || typeof row !== "object") return null;
  const className = row.class_name ?? row.className ?? row.class ?? "10th";
  const availableSubjects = SUBJECTS_BY_CLASS[className] || [];
  const rawSubject = row.subject || "";
  const matchedSubject =
    availableSubjects.find((s) => s.toLowerCase() === rawSubject.toLowerCase()) ||
    rawSubject ||
    availableSubjects[0] ||
    "";

  const parsedTopics = parseTopics(row.topics);
  const existingPrompt = row.ai_prompt ?? row.aiPrompt ?? "";
  const startDate = normalizeDateInput(row.start_date ?? row.startDate);
  const endDate = normalizeDateInput(row.end_date ?? row.endDate);
  const todayStr = getLocalTodayStr();
  const rawStatus = row.status || "Draft";
  const wasActiveButExpired =
    String(rawStatus).toLowerCase() === "active" &&
    Boolean(endDate && endDate < todayStr);

  return {
    id: row.id ?? row.viva_id ?? row._id,
    title: row.title || "",
    class_name: className,
    subject: matchedSubject,
    description: row.description || "",
    topics: parsedTopics,
    ai_prompt:
      existingPrompt ||
      buildAiExaminerPrompt({
        title: row.title || "",
        className,
        subject: matchedSubject,
        topics: parsedTopics,
        difficulty: row.difficulty || "Medium",
        totalQuestions: Number(row.total_questions ?? row.totalQuestions ?? 10) || 10,
      }),
    start_date: startDate,
    end_date: endDate,
    total_questions: Number(row.total_questions ?? row.totalQuestions ?? 10) || 10,
    duration_minutes: Number(row.duration_minutes ?? row.durationMinutes ?? 15) || 15,
    difficulty: row.difficulty || "Medium",
    attempt_limit: Number(row.attempt_limit ?? row.attemptLimit ?? 1) || 1,
    status: wasActiveButExpired ? "Closed" : rawStatus,
    needsAutoCloseSync: wasActiveButExpired,
    created_at: row.created_at ?? row.createdAt ?? null,
  };
};

const extractApiError = (err, fallbackMessage) => {
  return (
    err?.response?.data?.message ||
    err?.response?.data?.error ||
    err?.message ||
    fallbackMessage
  );
};

function AdminViva() {
  const { vivaId: routeVivaId } = useParams();

  const [vivas, setVivas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [bucketFilter, setBucketFilter] = useState("ALL");

  const [toast, setToast] = useState(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingVivaId, setEditingVivaId] = useState(null);
  const [formData, setFormData] = useState(createEmptyForm);
  const [promptManuallyEdited, setPromptManuallyEdited] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [submittingForm, setSubmittingForm] = useState(false);
  const [loadingEditItem, setLoadingEditItem] = useState(false);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedVivaDetail, setSelectedVivaDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [togglingStatusId, setTogglingStatusId] = useState(null);

  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const [resultsViva, setResultsViva] = useState(null);
  const [resultsList, setResultsList] = useState([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [selectedAttempt, setSelectedAttempt] = useState(null);

  const availableSubjectsForFormClass = useMemo(
    () => SUBJECTS_BY_CLASS[formData.class_name] || [],
    [formData.class_name]
  );

  const showToast = useCallback((type, message) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  const fetchAllVivas = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage("");

      try {
        const res = await api.get("/api/admin/viva/all");
        const rawList = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.vivas)
          ? res.data.vivas
          : Array.isArray(res.data?.data)
          ? res.data.data
          : [];

        const cleaned = rawList
          .map(normalizeViva)
          .filter((item) => item && item.id !== undefined && item.id !== null);

        setVivas(cleaned);

        // Silently sync any stale "Active" records whose end_date has already passed
        const staleActiveItems = cleaned.filter((v) => v.needsAutoCloseSync);
        if (staleActiveItems.length > 0) {
          Promise.allSettled(
            staleActiveItems.map((item) =>
              api.patch(`/api/admin/viva/${item.id}/status`, {
                status: "Closed",
              })
            )
          );
        }
      } catch (err) {
        const msg = extractApiError(err, "Failed to load AI vivas from server.");
        setErrorMessage(msg);
        showToast("error", msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    fetchAllVivas();
  }, [fetchAllVivas]);

  const handleViewDetails = useCallback(
    async (id) => {
      if (!id) return;
      setDetailModalOpen(true);
      setLoadingDetail(true);
      setSelectedVivaDetail(null);

      try {
        const res = await api.get(`/api/admin/viva/${id}`);
        const rawItem = res.data?.viva || res.data?.data || res.data;
        setSelectedVivaDetail(normalizeViva(rawItem));
      } catch (err) {
        showToast("error", extractApiError(err, "Unable to fetch viva details."));
        setDetailModalOpen(false);
      } finally {
        setLoadingDetail(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (routeVivaId) {
      handleViewDetails(routeVivaId);
    }
  }, [routeVivaId, handleViewDetails]);

  const stats = useMemo(() => {
    const total = vivas.length;
    let active = 0;
    let upcoming = 0;
    let closed = 0;

    for (const item of vivas) {
      const { bucket } = getEffectiveVivaState(item);
      if (bucket === "active") active += 1;
      else if (bucket === "upcoming") upcoming += 1;
      else if (bucket === "closed") closed += 1;
    }

    return { total, active, upcoming, closed };
  }, [vivas]);

  const filteredVivas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vivas.filter((item) => {
      const effective = getEffectiveVivaState(item);

      const matchesClass =
        classFilter === "ALL" ||
        String(item.class_name).toLowerCase() === classFilter.toLowerCase();

      const matchesStatus =
        statusFilter === "ALL" ||
        effective.effectiveStatus.toLowerCase() === statusFilter.toLowerCase() ||
        String(item.status).toLowerCase() === statusFilter.toLowerCase();

      const matchesBucket =
        bucketFilter === "ALL" || effective.bucket === bucketFilter;

      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.topics.some((topic) => topic.toLowerCase().includes(q));

      return matchesClass && matchesStatus && matchesBucket && matchesSearch;
    });
  }, [vivas, searchQuery, classFilter, statusFilter, bucketFilter]);

  const handleExportCsv = () => {
    if (filteredVivas.length === 0) {
      showToast("error", "No vivas available to export.");
      return;
    }

    const headers = [
      "ID",
      "Title",
      "Class",
      "Subject",
      "Topics",
      "Start Date",
      "End Date",
      "Questions",
      "Duration (Mins)",
      "Difficulty",
      "Attempt Limit",
      "Effective Status",
    ];

    const escapeCsv = (val) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = filteredVivas.map((v) => {
      const { effectiveStatus } = getEffectiveVivaState(v);
      return [
        v.id,
        v.title,
        v.class_name,
        v.subject,
        v.topics.join(" | "),
        v.start_date,
        v.end_date,
        v.total_questions,
        v.duration_minutes,
        v.difficulty,
        v.attempt_limit,
        effectiveStatus,
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "admin-vivas.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("success", "Exported vivas list as CSV.");
  };

  const openCreateModal = () => {
    setEditingVivaId(null);
    setFormData(createEmptyForm());
    setPromptManuallyEdited(false);
    setCopiedPrompt(false);
    setFormErrors({});
    setFormModalOpen(true);
  };

  const openEditModal = async (vivaItem) => {
    if (!vivaItem?.id) return;
    setEditingVivaId(vivaItem.id);
    setFormErrors({});
    setCopiedPrompt(false);
    setFormModalOpen(true);
    setLoadingEditItem(true);

    try {
      const res = await api.get(`/api/admin/viva/${vivaItem.id}`);
      const rawItem = res.data?.viva || res.data?.data || res.data || vivaItem;
      const normalized = normalizeViva(rawItem);
      const validClass = SUBJECTS_BY_CLASS[normalized.class_name]
        ? normalized.class_name
        : "10th";
      const classSubjects = SUBJECTS_BY_CLASS[validClass] || [];
      const validSubject =
        classSubjects.find(
          (s) => s.toLowerCase() === String(normalized.subject || "").toLowerCase()
        ) ||
        classSubjects[0] ||
        "";

      const matchedStatus =
        STATUS_OPTIONS.find(
          (st) => st.toLowerCase() === String(normalized.status || "").toLowerCase()
        ) || "Draft";

      setFormData({
        title: normalized.title,
        class_name: validClass,
        subject: validSubject,
        description: normalized.description,
        topics: normalized.topics,
        topicInput: "",
        ai_prompt:
          normalized.ai_prompt ||
          buildAiExaminerPrompt({
            title: normalized.title,
            className: validClass,
            subject: validSubject,
            topics: normalized.topics,
            difficulty: normalized.difficulty,
            totalQuestions: normalized.total_questions,
          }),
        start_date: normalized.start_date,
        end_date: normalized.end_date,
        total_questions: normalized.total_questions,
        duration_minutes: normalized.duration_minutes,
        difficulty: DIFFICULTY_OPTIONS.includes(normalized.difficulty)
          ? normalized.difficulty
          : "Medium",
        attempt_limit: normalized.attempt_limit,
        status: matchedStatus,
      });
      setPromptManuallyEdited(Boolean(rawItem?.ai_prompt ?? rawItem?.aiPrompt));
    } catch (err) {
      showToast("error", extractApiError(err, "Failed to load viva for editing."));
      setFormModalOpen(false);
    } finally {
      setLoadingEditItem(false);
    }
  };

  const closeFormModal = () => {
    if (submittingForm) return;
    setFormModalOpen(false);
    setEditingVivaId(null);
    setFormErrors({});
  };

  const handleClassChange = (nextClass) => {
    const subjectsForNextClass = SUBJECTS_BY_CLASS[nextClass] || [];
    const nextSubject = subjectsForNextClass.includes(formData.subject)
      ? formData.subject
      : subjectsForNextClass[0] || "";

    setFormData((prev) => {
      const updated = {
        ...prev,
        class_name: nextClass,
        subject: nextSubject,
      };
      if (!promptManuallyEdited && updated.topics.length > 0) {
        updated.ai_prompt = buildAiExaminerPrompt({
          title: updated.title,
          className: updated.class_name,
          subject: updated.subject,
          topics: updated.topics,
          difficulty: updated.difficulty,
          totalQuestions: updated.total_questions,
        });
      }
      return updated;
    });
    setFormErrors((prev) => ({ ...prev, class_name: "", subject: "" }));
  };

  const handleAddTopic = () => {
    const raw = formData.topicInput || "";
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length === 0) return;

    setFormData((prev) => {
      const existingLower = new Set(prev.topics.map((t) => t.toLowerCase()));
      const uniqueNew = parts.filter((p) => !existingLower.has(p.toLowerCase()));
      const nextTopics = [...prev.topics, ...uniqueNew];
      const shouldAutoUpdatePrompt = !promptManuallyEdited || prev.topics.length === 0;

      return {
        ...prev,
        topics: nextTopics,
        topicInput: "",
        ai_prompt: shouldAutoUpdatePrompt
          ? buildAiExaminerPrompt({
              title: prev.title,
              className: prev.class_name,
              subject: prev.subject,
              topics: nextTopics,
              difficulty: prev.difficulty,
              totalQuestions: prev.total_questions,
            })
          : prev.ai_prompt,
      };
    });

    if (formData.topics.length === 0) {
      setPromptManuallyEdited(false);
    }
    setFormErrors((prev) => ({ ...prev, topics: "" }));
  };

  const handleTopicKeyDown = (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      handleAddTopic();
    }
  };

  const handleRemoveTopic = (topicToRemove) => {
    setFormData((prev) => {
      const nextTopics = prev.topics.filter((t) => t !== topicToRemove);
      return {
        ...prev,
        topics: nextTopics,
        ai_prompt:
          nextTopics.length === 0
            ? ""
            : !promptManuallyEdited
            ? buildAiExaminerPrompt({
                title: prev.title,
                className: prev.class_name,
                subject: prev.subject,
                topics: nextTopics,
                difficulty: prev.difficulty,
                totalQuestions: prev.total_questions,
              })
            : prev.ai_prompt,
      };
    });
  };

  const handleRegeneratePrompt = () => {
    const pendingTopics = formData.topicInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const mergedTopics = [...formData.topics, ...pendingTopics];

    if (mergedTopics.length === 0) {
      showToast("error", "Add at least one topic first to generate an AI prompt.");
      return;
    }

    const generated = buildAiExaminerPrompt({
      title: formData.title,
      className: formData.class_name,
      subject: formData.subject,
      topics: mergedTopics,
      difficulty: formData.difficulty,
      totalQuestions: formData.total_questions,
    });

    setFormData((prev) => ({ ...prev, ai_prompt: generated }));
    setPromptManuallyEdited(false);
    showToast("success", "AI Examiner Prompt regenerated with single-question rules.");
  };

  const handleCopyPrompt = async () => {
    if (!formData.ai_prompt) return;
    try {
      await navigator.clipboard.writeText(formData.ai_prompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      showToast("error", "Could not copy prompt to clipboard.");
    }
  };

  const validateForm = () => {
    const errors = {};
    const todayStr = getLocalTodayStr();
    const pendingTopics = formData.topicInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const mergedTopics = [...formData.topics, ...pendingTopics];
    const allowedSubjects = SUBJECTS_BY_CLASS[formData.class_name] || [];

    if (!formData.title.trim()) {
      errors.title = "Viva title is required.";
    }
    if (!CLASS_OPTIONS.includes(formData.class_name)) {
      errors.class_name = "Select a valid class (5th to 12th).";
    }
    if (!formData.subject.trim()) {
      errors.subject = "Subject is required.";
    } else if (
      allowedSubjects.length > 0 &&
      !allowedSubjects.includes(formData.subject)
    ) {
      errors.subject = `Select a valid subject for Class ${formData.class_name}.`;
    }
    if (!formData.description.trim()) {
      errors.description = "Description is required.";
    }
    if (mergedTopics.length === 0) {
      errors.topics = "Add at least one viva topic.";
    }
    if (!formData.start_date) {
      errors.start_date = "Start date is required.";
    }
    if (!formData.end_date) {
      errors.end_date = "End date is required.";
    }
    if (
      formData.start_date &&
      formData.end_date &&
      formData.end_date < formData.start_date
    ) {
      errors.end_date = "End date cannot be earlier than start date.";
    }
    if (
      formData.status === "Active" &&
      formData.end_date &&
      formData.end_date < todayStr
    ) {
      errors.end_date =
        "End date has already passed. Extend the End Date before setting status to Active.";
    }
    if (
      !Number.isInteger(Number(formData.total_questions)) ||
      Number(formData.total_questions) < 1
    ) {
      errors.total_questions = "Total questions must be at least 1.";
    }
    if (
      !Number.isInteger(Number(formData.duration_minutes)) ||
      Number(formData.duration_minutes) < 1
    ) {
      errors.duration_minutes = "Duration must be at least 1 minute.";
    }
    if (
      !Number.isInteger(Number(formData.attempt_limit)) ||
      Number(formData.attempt_limit) < 1
    ) {
      errors.attempt_limit = "Attempt limit must be at least 1.";
    }
    if (!DIFFICULTY_OPTIONS.includes(formData.difficulty)) {
      errors.difficulty = "Select a valid difficulty level.";
    }
    if (!STATUS_OPTIONS.includes(formData.status)) {
      errors.status = "Select a valid status.";
    }

    setFormErrors(errors);
    return { isValid: Object.keys(errors).length === 0, mergedTopics };
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const { isValid, mergedTopics } = validateForm();
    if (!isValid) {
      showToast("error", "Please fix the highlighted form fields.");
      return;
    }

    const finalAiPrompt =
      formData.ai_prompt.trim() ||
      buildAiExaminerPrompt({
        title: formData.title,
        className: formData.class_name,
        subject: formData.subject,
        topics: mergedTopics,
        difficulty: formData.difficulty,
        totalQuestions: Number(formData.total_questions),
      });

    const payload = {
      title: formData.title.trim(),
      className: formData.class_name,
      subject: formData.subject.trim(),
      description: formData.description.trim(),
      topics: mergedTopics,
      aiPrompt: finalAiPrompt,
      ai_prompt: finalAiPrompt,
      startDate: formData.start_date,
      endDate: formData.end_date,
      totalQuestions: Number(formData.total_questions),
      durationMinutes: Number(formData.duration_minutes),
      difficulty: formData.difficulty,
      attemptLimit: Number(formData.attempt_limit),
      status: formData.status,
    };

    setSubmittingForm(true);
    try {
      if (editingVivaId) {
        await api.put(`/api/admin/viva/${editingVivaId}`, payload);
        showToast("success", "Viva updated successfully.");
      } else {
        await api.post("/api/admin/viva/create", payload);
        showToast("success", "New AI Viva created successfully.");
      }

      setFormModalOpen(false);
      setEditingVivaId(null);
      setFormData(createEmptyForm());
      await fetchAllVivas({ silent: true });
    } catch (err) {
      showToast(
        "error",
        extractApiError(
          err,
          editingVivaId ? "Failed to update viva." : "Failed to create viva."
        )
      );
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleToggleStatus = async (vivaItem) => {
    if (!vivaItem?.id) return;
    const effective = getEffectiveVivaState(vivaItem);
    const isCurrentlyActive = effective.effectiveStatus === "Active" || effective.effectiveStatus === "Upcoming";
    const nextStatus = isCurrentlyActive ? "Inactive" : "Active";

    // Block activating an expired viva until its end_date is updated
    if (nextStatus === "Active" && effective.isExpired) {
      showToast(
        "error",
        `Cannot activate "${vivaItem.title}" because its end date (${formatDisplayDate(
          vivaItem.end_date
        )}) has passed. Edit the viva to extend the end date first.`
      );
      return;
    }

    setTogglingStatusId(vivaItem.id);
    try {
      await api.patch(`/api/admin/viva/${vivaItem.id}/status`, {
        status: nextStatus,
      });

      setVivas((prev) =>
        prev.map((row) =>
          row.id === vivaItem.id ? { ...row, status: nextStatus } : row
        )
      );

      showToast(
        "success",
        `"${vivaItem.title}" status updated to ${nextStatus}.`
      );
    } catch (err) {
      showToast("error", extractApiError(err, "Failed to update viva status."));
    } finally {
      setTogglingStatusId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    const target = deleteTarget;
    setDeletingId(target.id);

    try {
      await api.delete(`/api/admin/viva/${target.id}`);
      setVivas((prev) => prev.filter((row) => row.id !== target.id));
      showToast("success", `"${target.title}" deleted successfully.`);
      setDeleteTarget(null);
    } catch (err) {
      showToast("error", extractApiError(err, "Failed to delete viva."));
    } finally {
      setDeletingId(null);
    }
  };

  const handleViewResults = async (vivaItem) => {
    if (!vivaItem?.id) return;
    setResultsViva(vivaItem);
    setResultsList([]);
    setSelectedAttempt(null);
    setResultsModalOpen(true);
    setLoadingResults(true);

    try {
      const res = await api.get(`/api/admin/viva/${vivaItem.id}/results`);
      const rawResults = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.results)
        ? res.data.results
        : Array.isArray(res.data?.data)
        ? res.data.data
        : [];

      const normalizedResults = rawResults.map((r, index) => {
        const totalScore = Number(r.total_score ?? r.totalScore ?? r.score ?? 0);
        const maxScore = Number(
          r.max_score ??
            r.maxScore ??
            r.total_marks ??
            vivaItem.total_questions * 10 ??
            100
        );
        const rawPct = r.percentage ?? r.percent;
        const percentage =
          rawPct !== undefined && rawPct !== null && !Number.isNaN(Number(rawPct))
            ? Number(Number(rawPct).toFixed(1))
            : maxScore > 0
            ? Number(((totalScore / maxScore) * 100).toFixed(1))
            : 0;

        return {
          id: r.id ?? r.attempt_id ?? r.result_id ?? index,
          studentName: r.student_name ?? r.studentName ?? r.name ?? "Student",
          studentClass:
            r.class_name ??
            r.student_class ??
            r.className ??
            r.class ??
            vivaItem.class_name,
          rollNumber: r.roll_number ?? r.rollNumber ?? r.admission_no ?? "",
          totalScore,
          maxScore,
          percentage,
          attemptDate:
            r.attempt_date ??
            r.attemptDate ??
            r.submitted_at ??
            r.created_at ??
            null,
          attemptStatus:
            r.status ?? r.attempt_status ?? r.attemptStatus ?? "Completed",
          feedback: r.feedback ?? r.overall_feedback ?? r.remarks ?? "",
          answers: Array.isArray(r.answers)
            ? r.answers
            : Array.isArray(r.responses)
            ? r.responses
            : [],
        };
      });

      setResultsList(normalizedResults);
    } catch (err) {
      showToast("error", extractApiError(err, "Unable to fetch viva results."));
    } finally {
      setLoadingResults(false);
    }
  };

  const renderStatusBadge = (vivaItem) => {
    const { effectiveStatus } = getEffectiveVivaState(vivaItem);
    const lower = effectiveStatus.toLowerCase();

    if (lower === "active") {
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 11px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            backgroundColor: "#dcfce7",
            color: "#15803d",
            border: "1px solid #86efac",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: "#16a34a",
            }}
          />
          Active
        </span>
      );
    }
    if (lower === "upcoming") {
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 11px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            backgroundColor: "#dbeafe",
            color: "#1d4ed8",
            border: "1px solid #93c5fd",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: "#2563eb",
            }}
          />
          Upcoming
        </span>
      );
    }
    if (lower === "expired" || lower === "completed" || lower === "closed") {
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 11px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            backgroundColor: "#fee2e2",
            color: "#b91c1c",
            border: "1px solid #fca5a5",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: "#dc2626",
            }}
          />
          {effectiveStatus}
        </span>
      );
    }
    if (lower === "inactive") {
      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 11px",
            borderRadius: "999px",
            fontSize: "12px",
            fontWeight: 700,
            backgroundColor: "#fef3c7",
            color: "#b45309",
            border: "1px solid #fde68a",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "999px",
              backgroundColor: "#d97706",
            }}
          />
          Inactive
        </span>
      );
    }
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "4px 11px",
          borderRadius: "999px",
          fontSize: "12px",
          fontWeight: 700,
          backgroundColor: "#e0f2fe",
          color: "#0369a1",
          border: "1px solid #7dd3fc",
        }}
      >
        <span
          style={{
            width: "7px",
            height: "7px",
            borderRadius: "999px",
            backgroundColor: "#0284c7",
          }}
        />
        {effectiveStatus}
      </span>
    );
  };

  const renderDifficultyBadge = (difficulty) => {
    const d = String(difficulty || "Medium");
    const lower = d.toLowerCase();

    if (lower === "hard") {
      return (
        <span
          style={{
            display: "inline-flex",
            padding: "3px 9px",
            borderRadius: "6px",
            fontSize: "11.5px",
            fontWeight: 700,
            backgroundColor: "#ffe4e6",
            color: "#be123c",
            border: "1px solid #fda4af",
          }}
        >
          {d}
        </span>
      );
    }
    if (lower === "easy") {
      return (
        <span
          style={{
            display: "inline-flex",
            padding: "3px 9px",
            borderRadius: "6px",
            fontSize: "11.5px",
            fontWeight: 700,
            backgroundColor: "#ccfbf1",
            color: "#0f766e",
            border: "1px solid #5eead4",
          }}
        >
          {d}
        </span>
      );
    }
    return (
      <span
        style={{
          display: "inline-flex",
          padding: "3px 9px",
          borderRadius: "6px",
          fontSize: "11.5px",
          fontWeight: 700,
          backgroundColor: "#fef3c7",
          color: "#b45309",
          border: "1px solid #fcd34d",
        }}
      >
        {d}
      </span>
    );
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    classFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    bucketFilter !== "ALL";

  const statCards = [
    {
      key: "ALL",
      label: "Total Vivas",
      value: loading ? "—" : stats.total,
      icon: BookOpen,
    },
    {
      key: "active",
      label: "Active Now",
      value: loading ? "—" : stats.active,
      icon: CheckCircle2,
    },
    {
      key: "upcoming",
      label: "Upcoming Vivas",
      value: loading ? "—" : stats.upcoming,
      icon: Calendar,
    },
    {
      key: "closed",
      label: "Expired / Closed",
      value: loading ? "—" : stats.closed,
      icon: Award,
    },
  ];

  const todayStr = getLocalTodayStr();
  const isFormEndDatePast = Boolean(formData.end_date && formData.end_date < todayStr);

  return (
    <div style={STYLES.page}>
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "18px",
            right: "18px",
            zIndex: 60,
            display: "flex",
            alignItems: "flex-start",
            gap: "10px",
            maxWidth: "440px",
            backgroundColor: "#ffffff",
            border:
              toast.type === "error"
                ? "1.5px solid #fda4af"
                : "1.5px solid #6ee7b7",
            borderLeft:
              toast.type === "error"
                ? "5px solid #e11d48"
                : "5px solid #059669",
            borderRadius: "12px",
            padding: "13px 15px",
            boxShadow: "0 12px 28px rgba(15, 23, 42, 0.16)",
            fontSize: "13.5px",
            fontWeight: 600,
            color: toast.type === "error" ? "#9f1239" : "#0f172a",
          }}
        >
          {toast.type === "error" ? (
            <AlertCircle
              size={18}
              style={{ color: "#e11d48", flexShrink: 0, marginTop: "2px" }}
            />
          ) : (
            <CheckCircle2
              size={18}
              style={{ color: "#059669", flexShrink: 0, marginTop: "2px" }}
            />
          )}
          <span style={{ flex: 1, lineHeight: 1.45 }}>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            style={{
              background: "transparent",
              border: "none",
              color: "#64748b",
              cursor: "pointer",
              padding: "2px",
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Top Gradient Hero Banner */}
      <div style={STYLES.hero}>
        <div style={STYLES.heroInner}>
          <div>
            <div style={STYLES.pillTag}>
              <Sparkles size={13} />
              AI Assessment Suite • Classes 5th–12th
            </div>
            <h1 style={STYLES.heroTitle}>Manage Your AI Vivas</h1>
            <p style={STYLES.heroSubtitle}>
              Schedule oral assessments, enforce single-question AI prompts, review results, and export records.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={() => fetchAllVivas({ silent: true })}
              disabled={refreshing || loading}
              style={{
                ...STYLES.btnSecondary,
                opacity: refreshing || loading ? 0.65 : 1,
              }}
            >
              <RefreshCw
                size={15}
                style={
                  refreshing ? { animation: "spin 1s linear infinite" } : undefined
                }
              />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              style={STYLES.btnSecondary}
            >
              <Download size={15} />
              Export CSV
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              style={STYLES.btnPrimary}
            >
              <Plus size={16} />
              Create New Viva
            </button>
          </div>
        </div>
      </div>

      <div style={STYLES.container}>
        {/* Stat Cards Row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "14px",
          }}
        >
          {statCards.map((card) => {
            const IconComponent = card.icon;
            const isSelected = bucketFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() =>
                  setBucketFilter((prev) => (prev === card.key ? "ALL" : card.key))
                }
                style={{
                  ...STYLES.card,
                  padding: "18px 20px",
                  textAlign: "left",
                  cursor: "pointer",
                  border: isSelected
                    ? "2px solid #4f46e5"
                    : "1.5px solid #dbeafe",
                  background: isSelected
                    ? "linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%)"
                    : "#ffffff",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "8px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 700,
                      color: "#475569",
                    }}
                  >
                    {card.label}
                  </span>
                  <IconComponent size={17} style={{ color: "#4f46e5" }} />
                </div>
                <div
                  style={{
                    fontSize: "26px",
                    fontWeight: 800,
                    color: "#0f172a",
                  }}
                >
                  {card.value}
                </div>
              </button>
            );
          })}
        </div>

        {/* Search & Filters Card */}
        <div style={{ ...STYLES.card, padding: "16px 18px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(185px, 1fr))",
              gap: "12px",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", gridColumn: "span 1" }}>
              <Search
                size={16}
                style={{
                  position: "absolute",
                  left: "11px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#64748b",
                }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, subject, or topic..."
                style={{ ...STYLES.input, paddingLeft: "34px" }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Filter size={15} style={{ color: "#64748b", flexShrink: 0 }} />
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                style={{ ...STYLES.select, width: "100%" }}
                aria-label="Filter by class"
              >
                <option value="ALL">All Classes</option>
                {CLASS_OPTIONS.map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={STYLES.select}
              aria-label="Filter by status"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Expired">Expired</option>
              <option value="Draft">Draft</option>
              <option value="Inactive">Inactive</option>
              <option value="Closed">Closed</option>
            </select>

            <select
              value={bucketFilter}
              onChange={(e) => setBucketFilter(e.target.value)}
              style={STYLES.select}
              aria-label="Filter by schedule"
            >
              <option value="ALL">All Schedules</option>
              <option value="active">Active Now</option>
              <option value="upcoming">Upcoming</option>
              <option value="closed">Expired / Closed</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setClassFilter("ALL");
                  setStatusFilter("ALL");
                  setBucketFilter("ALL");
                }}
                style={{
                  ...STYLES.btnSecondary,
                  height: "39px",
                  justifyContent: "center",
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Vivas Table Card */}
        <div style={{ ...STYLES.card, overflow: "hidden" }}>
          {loading ? (
            <div style={{ padding: "44px", textAlign: "center", color: "#475569", fontSize: "14px" }}>
              Loading AI vivas...
            </div>
          ) : errorMessage && vivas.length === 0 ? (
            <div style={{ padding: "40px", textAlign: "center", color: "#b91c1c", fontSize: "14px" }}>
              {errorMessage}
            </div>
          ) : filteredVivas.length === 0 ? (
            <div style={{ padding: "44px", textAlign: "center", color: "#64748b", fontSize: "14px" }}>
              No AI vivas match your current filters.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "13.5px",
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: "#f8fafc",
                      borderBottom: "1.5px solid #e2e8f0",
                      textAlign: "left",
                      color: "#334155",
                      fontSize: "12.5px",
                    }}
                  >
                    <th style={{ padding: "14px 16px" }}>Viva Details</th>
                    <th style={{ padding: "14px 16px" }}>Class & Subject</th>
                    <th style={{ padding: "14px 16px" }}>Topics</th>
                    <th style={{ padding: "14px 16px" }}>Schedule</th>
                    <th style={{ padding: "14px 16px" }}>Config</th>
                    <th style={{ padding: "14px 16px" }}>Status</th>
                    <th style={{ padding: "14px 16px", textAlign: "right" }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVivas.map((item) => {
                    const effective = getEffectiveVivaState(item);
                    const isCurrentlyRunning =
                      effective.effectiveStatus === "Active" ||
                      effective.effectiveStatus === "Upcoming";

                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: "1px solid #f1f5f9",
                          backgroundColor: effective.isExpired ? "#fafafa" : "#ffffff",
                        }}
                      >
                        <td style={{ padding: "14px 16px", maxWidth: "260px" }}>
                          <div style={{ fontWeight: 700, color: "#0f172a", lineHeight: 1.35 }}>
                            {item.title}
                          </div>
                          {item.description && (
                            <div
                              style={{
                                fontSize: "12px",
                                color: "#64748b",
                                marginTop: "3px",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {item.description}
                            </div>
                          )}
                        </td>

                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap" }}>
                          <div style={{ fontWeight: 700, color: "#1e293b" }}>
                            Class {item.class_name}
                          </div>
                          <div
                            style={{
                              fontSize: "12.5px",
                              color: "#4f46e5",
                              fontWeight: 600,
                              marginTop: "2px",
                            }}
                          >
                            {item.subject}
                          </div>
                        </td>

                        <td style={{ padding: "14px 16px", maxWidth: "230px" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                            {item.topics.slice(0, 3).map((t) => (
                              <span
                                key={t}
                                style={{
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  padding: "3px 8px",
                                  borderRadius: "999px",
                                  backgroundColor: "#eef2ff",
                                  color: "#3730a3",
                                }}
                              >
                                {t}
                              </span>
                            ))}
                            {item.topics.length > 3 && (
                              <span style={{ fontSize: "11.5px", color: "#64748b", alignSelf: "center" }}>
                                +{item.topics.length - 3} more
                              </span>
                            )}
                          </div>
                        </td>

                        <td
                          style={{
                            padding: "14px 16px",
                            whiteSpace: "nowrap",
                            fontSize: "12.5px",
                            lineHeight: 1.5,
                          }}
                        >
                          <div>
                            <strong>Start:</strong> {formatDisplayDate(item.start_date)}
                          </div>
                          <div
                            style={{
                              color: effective.isExpired ? "#dc2626" : "#475569",
                              fontWeight: effective.isExpired ? 700 : 500,
                            }}
                          >
                            <strong>End:</strong> {formatDisplayDate(item.end_date)}
                            {effective.isExpired ? " (Passed)" : ""}
                          </div>
                        </td>

                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap", fontSize: "12.5px" }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              marginBottom: "5px",
                              color: "#334155",
                            }}
                          >
                            <HelpCircle size={13} style={{ color: "#64748b" }} />
                            <span>{item.total_questions} Qs</span>
                            <Clock size={13} style={{ color: "#64748b", marginLeft: "4px" }} />
                            <span>{item.duration_minutes}m</span>
                          </div>
                          {renderDifficultyBadge(item.difficulty)}
                        </td>

                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap" }}>
                          {renderStatusBadge(item)}
                        </td>

                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap", textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={() => handleViewDetails(item.id)}
                              title="View Details"
                              style={{ ...STYLES.btnSecondary, height: "34px", padding: "0 9px" }}
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleViewResults(item)}
                              title="View Results"
                              style={{ ...STYLES.btnSecondary, height: "34px", padding: "0 9px" }}
                            >
                              <Award size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              title="Edit Viva"
                              style={{ ...STYLES.btnSecondary, height: "34px", padding: "0 9px" }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(item)}
                              disabled={
                                togglingStatusId === item.id ||
                                (!isCurrentlyRunning && effective.isExpired)
                              }
                              title={
                                !isCurrentlyRunning && effective.isExpired
                                  ? "End date has passed — edit end date to activate"
                                  : isCurrentlyRunning
                                  ? "Mark Inactive"
                                  : "Mark Active"
                              }
                              style={{
                                ...STYLES.btnSecondary,
                                height: "34px",
                                padding: "0 9px",
                                color:
                                  !isCurrentlyRunning && effective.isExpired
                                    ? "#94a3b8"
                                    : isCurrentlyRunning
                                    ? "#b45309"
                                    : "#15803d",
                                opacity:
                                  !isCurrentlyRunning && effective.isExpired ? 0.55 : 1,
                                cursor:
                                  !isCurrentlyRunning && effective.isExpired
                                    ? "not-allowed"
                                    : "pointer",
                              }}
                            >
                              <Power size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              title="Delete Viva"
                              style={{
                                ...STYLES.btnSecondary,
                                height: "34px",
                                padding: "0 9px",
                                color: "#be123c",
                                borderColor: "#fecdd3",
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Viva Modal */}
      {formModalOpen && (
        <div style={STYLES.modalBackdrop} role="dialog" aria-modal="true">
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "800px",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div style={STYLES.modalHeader}>
              <div>
                <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 800 }}>
                  {editingVivaId ? "Edit AI Viva" : "Create New AI Viva"}
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "#475569" }}>
                  Class-aware subjects, schedule validation & single-question AI prompt builder
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                aria-label="Close modal"
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "7px",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {loadingEditItem ? (
              <div style={{ padding: "40px", textAlign: "center", fontSize: "14px" }}>
                Loading viva details...
              </div>
            ) : (
              <form onSubmit={handleFormSubmit} style={{ padding: "22px" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "14px",
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Viva Title *
                    </label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => {
                        const nextTitle = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          title: nextTitle,
                          ai_prompt:
                            !promptManuallyEdited && prev.topics.length > 0
                              ? buildAiExaminerPrompt({
                                  title: nextTitle,
                                  className: prev.class_name,
                                  subject: prev.subject,
                                  topics: prev.topics,
                                  difficulty: prev.difficulty,
                                  totalQuestions: prev.total_questions,
                                })
                              : prev.ai_prompt,
                        }));
                      }}
                      placeholder="e.g., Metals & Non-Metals Oral Viva"
                      style={STYLES.input}
                    />
                    {formErrors.title && (
                      <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                        {formErrors.title}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Class *
                    </label>
                    <select
                      value={formData.class_name}
                      onChange={(e) => handleClassChange(e.target.value)}
                      style={{ ...STYLES.select, width: "100%" }}
                    >
                      {CLASS_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Subject ({formData.class_name}) *
                    </label>
                    <select
                      value={formData.subject}
                      onChange={(e) => {
                        const nextSubject = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          subject: nextSubject,
                          ai_prompt:
                            !promptManuallyEdited && prev.topics.length > 0
                              ? buildAiExaminerPrompt({
                                  title: prev.title,
                                  className: prev.class_name,
                                  subject: nextSubject,
                                  topics: prev.topics,
                                  difficulty: prev.difficulty,
                                  totalQuestions: prev.total_questions,
                                })
                              : prev.ai_prompt,
                        }));
                      }}
                      style={{ ...STYLES.select, width: "100%" }}
                    >
                      {availableSubjectsForFormClass.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </select>
                    {formErrors.subject && (
                      <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                        {formErrors.subject}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ marginTop: "14px" }}>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                    Description *
                  </label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder="Brief overview of what students should prepare for..."
                    style={{
                      ...STYLES.input,
                      height: "auto",
                      padding: "9px 12px",
                      lineHeight: 1.5,
                      resize: "vertical",
                    }}
                  />
                  {formErrors.description && (
                    <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                      {formErrors.description}
                    </div>
                  )}
                </div>

                {/* Topics + Smart AI Prompt Builder */}
                <div
                  style={{
                    marginTop: "16px",
                    padding: "16px",
                    borderRadius: "12px",
                    border: "1.5px solid #c7d2fe",
                    backgroundColor: "#f8faff",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "8px",
                      marginBottom: "8px",
                    }}
                  >
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "13px",
                        fontWeight: 800,
                        color: "#312e81",
                      }}
                    >
                      <Layers size={15} />
                      Viva Topics & AI Examiner Prompt Helper *
                    </label>
                    <span style={{ fontSize: "11.5px", color: "#4f46e5", fontWeight: 600 }}>
                      One question per turn • Separate distinct facts • Related follow-ups
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      value={formData.topicInput}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, topicInput: e.target.value }))
                      }
                      onKeyDown={handleTopicKeyDown}
                      placeholder="Add topic (e.g., Mercury liquid metal, Sodium cut by knife) and press Enter"
                      style={STYLES.input}
                    />
                    <button
                      type="button"
                      onClick={handleAddTopic}
                      style={{ ...STYLES.btnSecondary, height: "39px", whiteSpace: "nowrap" }}
                    >
                      <Plus size={15} />
                      Add Topic
                    </button>
                  </div>

                  {formErrors.topics && (
                    <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                      {formErrors.topics}
                    </div>
                  )}

                  {formData.topics.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "7px",
                        marginTop: "10px",
                      }}
                    >
                      {formData.topics.map((topic) => (
                        <span
                          key={topic}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "4px 11px",
                            borderRadius: "999px",
                            backgroundColor: "#e0e7ff",
                            color: "#1e1b4b",
                            fontSize: "12.5px",
                            fontWeight: 700,
                          }}
                        >
                          {topic}
                          <button
                            type="button"
                            onClick={() => handleRemoveTopic(topic)}
                            aria-label={`Remove ${topic}`}
                            style={{
                              background: "transparent",
                              border: "none",
                              cursor: "pointer",
                              color: "#4338ca",
                              padding: 0,
                              display: "inline-flex",
                            }}
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div style={{ marginTop: "14px" }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "8px",
                        marginBottom: "6px",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          fontSize: "12.5px",
                          fontWeight: 700,
                          color: "#1e293b",
                        }}
                      >
                        <Wand2 size={14} style={{ color: "#4f46e5" }} />
                        Generated AI System Prompt (Editable)
                      </span>

                      <div style={{ display: "flex", gap: "6px" }}>
                        <button
                          type="button"
                          onClick={handleCopyPrompt}
                          style={{
                            ...STYLES.btnSecondary,
                            height: "30px",
                            padding: "0 10px",
                            fontSize: "12px",
                          }}
                        >
                          {copiedPrompt ? <Check size={13} /> : <Copy size={13} />}
                          {copiedPrompt ? "Copied" : "Copy Prompt"}
                        </button>
                        <button
                          type="button"
                          onClick={handleRegeneratePrompt}
                          style={{
                            ...STYLES.btnSecondary,
                            height: "30px",
                            padding: "0 10px",
                            fontSize: "12px",
                            color: "#4f46e5",
                          }}
                        >
                          <Sparkles size={13} />
                          Regenerate Prompt
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={7}
                      value={formData.ai_prompt}
                      onChange={(e) => {
                        setPromptManuallyEdited(true);
                        setFormData((prev) => ({ ...prev, ai_prompt: e.target.value }));
                      }}
                      placeholder="Add topics above to automatically generate a clean single-question AI examiner prompt..."
                      style={{
                        ...STYLES.input,
                        height: "auto",
                        padding: "10px 12px",
                        fontSize: "12.5px",
                        lineHeight: 1.55,
                        backgroundColor: "#ffffff",
                        resize: "vertical",
                      }}
                    />
                  </div>
                </div>

                {/* Dates & Exam Settings */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Start Date *
                    </label>
                    <input
                      type="date"
                      value={formData.start_date}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, start_date: e.target.value }))
                      }
                      style={STYLES.input}
                    />
                    {formErrors.start_date && (
                      <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                        {formErrors.start_date}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      End Date *
                    </label>
                    <input
                      type="date"
                      value={formData.end_date}
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          end_date: nextEnd,
                          status:
                            nextEnd && nextEnd < todayStr && prev.status === "Active"
                              ? "Closed"
                              : prev.status,
                        }));
                        setFormErrors((prev) => ({ ...prev, end_date: "" }));
                      }}
                      style={STYLES.input}
                    />
                    {formErrors.end_date && (
                      <div style={{ color: "#e11d48", fontSize: "12px", marginTop: "4px" }}>
                        {formErrors.end_date}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Total Questions *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formData.total_questions}
                      onChange={(e) => {
                        const nextQ = Number(e.target.value);
                        setFormData((prev) => ({
                          ...prev,
                          total_questions: nextQ,
                          ai_prompt:
                            !promptManuallyEdited && prev.topics.length > 0
                              ? buildAiExaminerPrompt({
                                  title: prev.title,
                                  className: prev.class_name,
                                  subject: prev.subject,
                                  topics: prev.topics,
                                  difficulty: prev.difficulty,
                                  totalQuestions: nextQ,
                                })
                              : prev.ai_prompt,
                        }));
                      }}
                      style={STYLES.input}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Duration (Mins) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formData.duration_minutes}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          duration_minutes: Number(e.target.value),
                        }))
                      }
                      style={STYLES.input}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Difficulty *
                    </label>
                    <select
                      value={formData.difficulty}
                      onChange={(e) => {
                        const nextDiff = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          difficulty: nextDiff,
                          ai_prompt:
                            !promptManuallyEdited && prev.topics.length > 0
                              ? buildAiExaminerPrompt({
                                  title: prev.title,
                                  className: prev.class_name,
                                  subject: prev.subject,
                                  topics: prev.topics,
                                  difficulty: nextDiff,
                                  totalQuestions: prev.total_questions,
                                })
                              : prev.ai_prompt,
                        }));
                      }}
                      style={{ ...STYLES.select, width: "100%" }}
                    >
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Attempt Limit *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formData.attempt_limit}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          attempt_limit: Number(e.target.value),
                        }))
                      }
                      style={STYLES.input}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, marginBottom: "6px" }}>
                      Status *
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, status: e.target.value }))
                      }
                      style={{ ...STYLES.select, width: "100%" }}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option
                          key={st}
                          value={st}
                          disabled={st === "Active" && isFormEndDatePast}
                        >
                          {st}
                          {st === "Active" && isFormEndDatePast
                            ? " (Extend End Date first)"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {isFormEndDatePast && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px 12px",
                      borderRadius: "9px",
                      backgroundColor: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#b91c1c",
                      fontSize: "12.5px",
                      fontWeight: 600,
                    }}
                  >
                    End date ({formatDisplayDate(formData.end_date)}) is in the past, so this viva cannot be set to Active until you choose today or a future End Date.
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "10px",
                    marginTop: "22px",
                    paddingTop: "16px",
                    borderTop: "1px solid #e2e8f0",
                  }}
                >
                  <button
                    type="button"
                    onClick={closeFormModal}
                    disabled={submittingForm}
                    style={STYLES.btnSecondary}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingForm}
                    style={{
                      ...STYLES.btnPrimary,
                      opacity: submittingForm ? 0.65 : 1,
                    }}
                  >
                    {submittingForm
                      ? "Saving..."
                      : editingVivaId
                      ? "Update Viva"
                      : "Create Viva"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailModalOpen && (
        <div style={STYLES.modalBackdrop} role="dialog" aria-modal="true">
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "700px",
              maxHeight: "88vh",
              overflowY: "auto",
            }}
          >
            <div style={STYLES.modalHeader}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>
                Viva Details
              </h2>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                aria-label="Close details modal"
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "7px",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {loadingDetail ? (
              <div style={{ padding: "36px", textAlign: "center", fontSize: "14px" }}>
                Loading...
              </div>
            ) : selectedVivaDetail ? (
              <div style={{ padding: "22px", fontSize: "13.5px", lineHeight: 1.55 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "8px",
                    marginBottom: "8px",
                  }}
                >
                  <div style={{ fontSize: "18px", fontWeight: 800 }}>
                    {selectedVivaDetail.title}
                  </div>
                  {renderStatusBadge(selectedVivaDetail)}
                </div>

                <p style={{ color: "#475569", margin: "0 0 16px" }}>
                  {selectedVivaDetail.description || "No description provided."}
                </p>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "10px",
                    marginBottom: "16px",
                    padding: "14px",
                    backgroundColor: "#f8fafc",
                    borderRadius: "10px",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div>
                    <strong>Class:</strong> {selectedVivaDetail.class_name}
                  </div>
                  <div>
                    <strong>Subject:</strong> {selectedVivaDetail.subject}
                  </div>
                  <div>
                    <strong>Schedule:</strong>{" "}
                    {formatDisplayDate(selectedVivaDetail.start_date)} to{" "}
                    {formatDisplayDate(selectedVivaDetail.end_date)}
                  </div>
                  <div>
                    <strong>Duration / Qs:</strong>{" "}
                    {selectedVivaDetail.duration_minutes} mins •{" "}
                    {selectedVivaDetail.total_questions} Qs
                  </div>
                  <div>
                    <strong>Difficulty:</strong> {selectedVivaDetail.difficulty}
                  </div>
                  <div>
                    <strong>Attempt Limit:</strong> {selectedVivaDetail.attempt_limit}
                  </div>
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <strong>Topics:</strong>{" "}
                  {selectedVivaDetail.topics.length > 0
                    ? selectedVivaDetail.topics.join(", ")
                    : "None"}
                </div>

                {selectedVivaDetail.ai_prompt && (
                  <div>
                    <strong style={{ display: "block", marginBottom: "6px" }}>
                      AI Examiner Prompt:
                    </strong>
                    <pre
                      style={{
                        whiteSpace: "pre-wrap",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "10px",
                        padding: "14px",
                        fontSize: "12.5px",
                        lineHeight: 1.55,
                        margin: 0,
                        fontFamily: "inherit",
                      }}
                    >
                      {selectedVivaDetail.ai_prompt}
                    </pre>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Results Modal */}
      {resultsModalOpen && (
        <div style={STYLES.modalBackdrop} role="dialog" aria-modal="true">
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "780px",
              maxHeight: "88vh",
              overflowY: "auto",
            }}
          >
            <div style={STYLES.modalHeader}>
              <div>
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>
                  Student Results • {resultsViva?.title || ""}
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "#475569" }}>
                  Class {resultsViva?.class_name} • {resultsViva?.subject}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResultsModalOpen(false);
                  setSelectedAttempt(null);
                }}
                aria-label="Close results modal"
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "7px",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: "20px" }}>
              {loadingResults ? (
                <div style={{ padding: "32px", textAlign: "center", fontSize: "14px" }}>
                  Loading results...
                </div>
              ) : resultsList.length === 0 ? (
                <div style={{ padding: "32px", textAlign: "center", color: "#64748b", fontSize: "14px" }}>
                  No student attempts recorded yet.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {resultsList.map((attempt) => (
                    <div
                      key={attempt.id}
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: "11px",
                        padding: "14px 16px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "14px" }}>
                          {attempt.studentName}{" "}
                          <span style={{ color: "#64748b", fontWeight: 500 }}>
                            (Class {attempt.studentClass})
                          </span>
                        </div>
                        <div style={{ fontSize: "12.5px", color: "#64748b", marginTop: "2px" }}>
                          Submitted: {formatDateTime(attempt.attemptDate)} • Status:{" "}
                          {attempt.attemptStatus}
                        </div>
                        {attempt.feedback && (
                          <div style={{ fontSize: "12.5px", color: "#334155", marginTop: "5px" }}>
                            Feedback: {attempt.feedback}
                          </div>
                        )}
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontWeight: 800, fontSize: "14.5px", color: "#4f46e5" }}>
                          {attempt.totalScore} / {attempt.maxScore} ({attempt.percentage}%)
                        </div>
                        {attempt.answers.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedAttempt((prev) =>
                                prev?.id === attempt.id ? null : attempt
                              )
                            }
                            style={{
                              ...STYLES.btnSecondary,
                              height: "30px",
                              padding: "0 10px",
                              fontSize: "12px",
                              marginTop: "6px",
                            }}
                          >
                            {selectedAttempt?.id === attempt.id
                              ? "Hide Responses"
                              : "View Responses"}
                          </button>
                        )}
                      </div>

                      {selectedAttempt?.id === attempt.id &&
                        attempt.answers.length > 0 && (
                          <div
                            style={{
                              width: "100%",
                              marginTop: "8px",
                              paddingTop: "12px",
                              borderTop: "1px solid #e2e8f0",
                              fontSize: "12.5px",
                              lineHeight: 1.5,
                            }}
                          >
                            {attempt.answers.map((ans, idx) => (
                              <div key={idx} style={{ marginBottom: "10px" }}>
                                <strong>Q{idx + 1}:</strong>{" "}
                                {ans.question || ans.prompt || "Question"}
                                <div style={{ color: "#334155", marginTop: "3px" }}>
                                  <strong>Answer:</strong> {ans.answer || ans.response || "—"}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div style={STYLES.modalBackdrop} role="dialog" aria-modal="true">
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "430px",
              padding: "22px",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: "17.5px", fontWeight: 800 }}>
              Delete AI Viva?
            </h3>
            <p style={{ margin: "0 0 20px", fontSize: "13.5px", color: "#475569", lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{deleteTarget.title}</strong>?
              This action cannot be undone.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingId === deleteTarget.id}
                style={STYLES.btnSecondary}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deletingId === deleteTarget.id}
                style={{
                  ...STYLES.btnPrimary,
                  background: "#e11d48",
                }}
              >
                {deletingId === deleteTarget.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminViva;