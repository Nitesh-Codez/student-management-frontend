import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Award,
  Power,
  X,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  Layers,
  Sparkles,
  RefreshCw,
  Download,
  Wand2,
  Copy,
  Check,
  Camera,
  Maximize2,
  MessageSquareText,
} from "lucide-react";
import api from "../services/api";
import { jsPDF } from "jspdf";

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
  backgroundColor: "rgba(15, 23, 42, 0.35)",
  backdropFilter: "none",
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
  const extractTopicLabel = (item) => {
    if (!item) return "";
    if (typeof item === "string") return item.trim();
    if (typeof item === "object") {
      return String(
        item.topic_name ?? item.topicName ?? item.name ?? item.title ?? ""
      ).trim();
    }
    return String(item).trim();
  };

  if (Array.isArray(rawTopics)) {
    return rawTopics
      .map(extractTopicLabel)
      .filter((t) => t && t !== "[object Object]");
  }

  if (typeof rawTopics === "string" && rawTopics.trim()) {
    try {
      const parsed = JSON.parse(rawTopics);
      if (Array.isArray(parsed)) {
        return parsed
          .map(extractTopicLabel)
          .filter((t) => t && t !== "[object Object]");
      }
    } catch {
      // fallback to comma-separated string
    }
    return rawTopics
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t && t !== "[object Object]");
  }

  return [];
};

const normalizeSnapshots = (rawList) => {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((s, idx) => ({
      id: s?.id ?? idx + 1,
      question_number: s?.question_number ?? s?.questionNumber ?? 0,
      storage_path: s?.storage_path ?? s?.storagePath ?? s?.path ?? "",
      public_url: s?.public_url ?? s?.publicUrl ?? s?.url ?? "",
      created_at: s?.created_at ?? s?.createdAt ?? null,
    }))
    .filter((s) => Boolean(s.public_url || s.storage_path));
};

const normalizeAnswers = (rawList) => {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((a, idx) => ({
    id: a?.id ?? idx + 1,
    question_number: a?.question_number ?? a?.questionNumber ?? idx + 1,
    topic_name: a?.topic_name ?? a?.topicName ?? a?.topic ?? "",
    question: a?.question ?? a?.question_text ?? "",
    student_answer: a?.student_answer ?? a?.answer ?? a?.studentAnswer ?? "",
    score: Number(a?.score ?? 0),
    max_score: Number(a?.max_score ?? a?.maxScore ?? 10),
    feedback: a?.feedback ?? "",
    is_correct: Boolean(a?.is_correct ?? a?.isCorrect),
  }));
};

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

const getStatusBadgeStyle = (effectiveStatus) => {
  const s = String(effectiveStatus || "").toLowerCase();
  if (s === "active") {
    return {
      backgroundColor: "#dcfce7",
      color: "#15803d",
      border: "1px solid #86efac",
    };
  }
  if (s === "upcoming") {
    return {
      backgroundColor: "#e0f2fe",
      color: "#0369a1",
      border: "1px solid #7dd3fc",
    };
  }
  if (s === "expired" || s === "closed" || s === "completed") {
    return {
      backgroundColor: "#fee2e2",
      color: "#b91c1c",
      border: "1px solid #fca5a5",
    };
  }
  return {
    backgroundColor: "#f1f5f9",
    color: "#475569",
    border: "1px solid #cbd5e1",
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
  const [lightboxSnapshot, setLightboxSnapshot] = useState(null);
  const [deletingSnapshotsAttemptId, setDeletingSnapshotsAttemptId] = useState(null);

  // Review decisions and report-photo selections are stored per admin browser.
  // The backend does not currently expose endpoints for these review fields.
  const [reviewDecisions, setReviewDecisions] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("adminVivaReviewDecisions") || "{}");
    } catch {
      return {};
    }
  });
  const [reportPhotoSelections, setReportPhotoSelections] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("adminVivaReportPhotoSelections") || "{}");
    } catch {
      return {};
    }
  });
  const [selectedPhotoIds, setSelectedPhotoIds] = useState([]);
  const [attemptListFilter, setAttemptListFilter] = useState("ALL");
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    localStorage.setItem("adminVivaReviewDecisions", JSON.stringify(reviewDecisions));
  }, [reviewDecisions]);

  useEffect(() => {
    localStorage.setItem("adminVivaReportPhotoSelections", JSON.stringify(reportPhotoSelections));
  }, [reportPhotoSelections]);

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

  const populateFormFromViva = (sourceItem, hasCustomPrompt = false) => {
    const normalized = normalizeViva(sourceItem);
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
    setPromptManuallyEdited(hasCustomPrompt);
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
      const rawItem = res.data?.viva || res.data?.data || res.data;
      if (rawItem && typeof rawItem === "object") {
        populateFormFromViva(
          rawItem,
          Boolean(rawItem?.ai_prompt ?? rawItem?.aiPrompt)
        );
      } else {
        populateFormFromViva(vivaItem, Boolean(vivaItem?.ai_prompt));
      }
    } catch {
      populateFormFromViva(vivaItem, Boolean(vivaItem?.ai_prompt));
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
      class_name: formData.class_name,
      subject: formData.subject.trim(),
      description: formData.description.trim(),
      topics: mergedTopics,
      ai_prompt: finalAiPrompt,
      aiPrompt: finalAiPrompt,
      startDate: formData.start_date,
      endDate: formData.end_date,
      start_date: formData.start_date,
      end_date: formData.end_date,
      totalQuestions: Number(formData.total_questions),
      total_questions: Number(formData.total_questions),
      durationMinutes: Number(formData.duration_minutes),
      duration_minutes: Number(formData.duration_minutes),
      difficulty: formData.difficulty,
      attemptLimit: Number(formData.attempt_limit),
      attempt_limit: Number(formData.attempt_limit),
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
      await fetchAllVivas({ silent: true });
    } catch (err) {
      showToast("error", extractApiError(err, "Unable to save AI Viva."));
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleToggleStatus = async (viva) => {
    const effective = getEffectiveVivaState(viva);
    const isCurrentlyActive = effective.effectiveStatus === "Active";

    if (!isCurrentlyActive && effective.isExpired) {
      showToast(
        "error",
        "End date has already passed. Edit the viva and set a future End Date to activate."
      );
      return;
    }

    const nextStatus = isCurrentlyActive ? "Inactive" : "Active";
    setTogglingStatusId(viva.id);

    try {
      await api.patch(`/api/admin/viva/${viva.id}/status`, {
        status: nextStatus,
      });
      setVivas((prev) =>
        prev.map((item) =>
          item.id === viva.id ? { ...item, status: nextStatus } : item
        )
      );
      showToast("success", `Viva status updated to ${nextStatus}.`);
    } catch (err) {
      showToast("error", extractApiError(err, "Failed to update viva status."));
    } finally {
      setTogglingStatusId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeletingId(deleteTarget.id);
    try {
      await api.delete(`/api/admin/viva/${deleteTarget.id}`);
      setVivas((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      showToast("success", `"${deleteTarget.title}" deleted successfully.`);
      setDeleteTarget(null);
    } catch (err) {
      showToast("error", extractApiError(err, "Failed to delete viva."));
    } finally {
      setDeletingId(null);
    }
  };

  const hydrateAttemptDetails = async (attempt) => {
    let answers = normalizeAnswers(
      attempt?.answers ??
        attempt?.question_answers ??
        attempt?.qa_list ??
        attempt?.responses
    );
    let snapshots = normalizeSnapshots(
      attempt?.snapshots ??
        attempt?.proctor_snapshots ??
        attempt?.proctorSnapshots
    );

    if ((answers.length === 0 || snapshots.length === 0) && attempt?.id) {
      try {
        const studentParam = attempt.student_id
          ? `?studentId=${attempt.student_id}&student_id=${attempt.student_id}`
          : "";
        const repRes = await api.get(
          `/api/student/viva/report/${attempt.id}${studentParam}`
        );
        const rep = repRes.data?.report || repRes.data || {};
        if (answers.length === 0) {
          answers = normalizeAnswers(rep.answers);
        }
        if (snapshots.length === 0) {
          snapshots = normalizeSnapshots(rep.snapshots);
        }
      } catch {
        // keep whatever is available
      }
    }

    return { ...attempt, answers, snapshots };
  };

  const handleViewResults = async (viva) => {
    setResultsModalOpen(true);
    setResultsViva(viva);
    setResultsList([]);
    setSelectedAttempt(null);
    setLoadingResults(true);

    try {
      const res = await api.get(`/api/admin/viva/${viva.id}/results`);
      const rawAttempts = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.results)
        ? res.data.results
        : Array.isArray(res.data?.attempts)
        ? res.data.attempts
        : Array.isArray(res.data?.data)
        ? res.data.data
        : [];

      const enriched = await Promise.all(
        rawAttempts.map((att) => hydrateAttemptDetails(att))
      );

      setResultsList(enriched);
      if (enriched.length > 0) {
        setSelectedAttempt(enriched[0]);
      }
    } catch (err) {
      showToast(
        "error",
        extractApiError(err, "Unable to load student viva results.")
      );
    } finally {
      setLoadingResults(false);
    }
  };

  const handleDeleteAttemptSnapshots = async (attempt) => {
    if (!attempt?.id) return;
    setDeletingSnapshotsAttemptId(attempt.id);
    try {
      const paths = (attempt.snapshots || [])
        .map((s) => s.storage_path)
        .filter(Boolean);
      const studentParam = attempt.student_id
        ? `?studentId=${attempt.student_id}&student_id=${attempt.student_id}`
        : "";

      await api.delete(
        `/api/student/viva/attempt/${attempt.id}/snapshots${studentParam}`,
        { data: { paths } }
      );

      setResultsList((prev) =>
        prev.map((item) =>
          item.id === attempt.id ? { ...item, snapshots: [] } : item
        )
      );
      setSelectedAttempt((prev) =>
        prev && prev.id === attempt.id ? { ...prev, snapshots: [] } : prev
      );
      showToast("success", "Proctor screenshots deleted.");
    } catch (err) {
      showToast(
        "error",
        extractApiError(err, "Unable to delete proctor screenshots.")
      );
    } finally {
      setDeletingSnapshotsAttemptId(null);
    }
  };


  const getAttemptReviewKey = (attempt) => String(attempt?.id ?? "");

  const setAttemptReviewDecision = (attempt, decision) => {
    const key = getAttemptReviewKey(attempt);
    if (!key) return;
    setReviewDecisions((prev) => ({ ...prev, [key]: decision }));
  };

  const toggleReportPhotoSelection = (attempt, snapshot) => {
    const attemptKey = getAttemptReviewKey(attempt);
    const photoKey = String(snapshot?.id ?? snapshot?.storage_path ?? snapshot?.public_url ?? "");
    if (!attemptKey || !photoKey) return;

    setSelectedPhotoIds((prev) =>
      prev.includes(photoKey)
        ? prev.filter((id) => id !== photoKey)
        : [...prev, photoKey]
    );
  };

  const moveSelectedPhotosToReport = (attempt) => {
    const attemptKey = getAttemptReviewKey(attempt);
    if (!attemptKey || selectedPhotoIds.length === 0) {
      showToast("error", "Select at least one screenshot first.");
      return;
    }

    const selected = (attempt.snapshots || [])
      .filter((snap) =>
        selectedPhotoIds.includes(
          String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? "")
        )
      )
      .map((snap) => String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? ""));

    setReportPhotoSelections((prev) => ({
      ...prev,
      [attemptKey]: Array.from(new Set([...(prev[attemptKey] || []), ...selected])),
    }));
    setSelectedPhotoIds([]);
    showToast("success", `${selected.length} screenshot(s) added to this student's report.`);
  };

  const downloadClassWiseReport = async () => {
    if (!resultsList.length || !resultsViva) {
      showToast("error", "No student results are available to download.");
      return;
    }

    setDownloadingPdf(true);
    try {
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;
      const contentWidth = pageWidth - margin * 2;
      let y = margin;
      let hasContent = false;

      const addPageIfNeeded = (needed = 12) => {
        if (y + needed > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }
      };
      const addWrapped = (text, options = {}) => {
        const { bold = false, fontSize = 9, indent = 0, gap = 2 } = options;
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(fontSize);
        const lines = doc.splitTextToSize(String(text ?? "—"), contentWidth - indent);
        const lineHeight = fontSize * 0.42;
        addPageIfNeeded(lines.length * lineHeight + gap);
        doc.text(lines, margin + indent, y);
        y += lines.length * lineHeight + gap;
      };
      const addSectionTitle = (text) => {
        addPageIfNeeded(12);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text(text, margin, y);
        y += 7;
      };
      const toDataUrl = async (url) => {
        if (!url) return null;
        const response = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!response.ok) throw new Error(`Image request failed (${response.status})`);
        const blob = await response.blob();
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      };
      const getImageSize = (dataUrl) => new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve({ width: image.naturalWidth || 4, height: image.naturalHeight || 3 });
        image.onerror = () => resolve({ width: 4, height: 3 });
        image.src = dataUrl;
      });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(17);
      doc.text(`Student Viva Reports — Class ${resultsViva.class_name || ""}`, margin, y);
      y += 8;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text(`${resultsViva.title || "Viva"} | ${resultsViva.subject || ""} | Generated ${new Date().toLocaleString("en-IN")}`, margin, y);
      y += 6;
      doc.text(`Total attempts: ${resultsList.length}    Cheating marked: ${resultsList.filter(a => (reviewDecisions[getAttemptReviewKey(a)] || "Pending") === "Cheating").length}`, margin, y);
      y += 10;

      for (let index = 0; index < resultsList.length; index += 1) {
        const attempt = resultsList[index];
        if (index > 0) {
          doc.addPage();
          y = margin;
        }
        const attemptKey = getAttemptReviewKey(attempt);
        const decision = reviewDecisions[attemptKey] || "Pending";
        const includedIds = reportPhotoSelections[attemptKey] || [];
        const includedPhotos = (attempt.snapshots || []).filter((snap) =>
          includedIds.includes(String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? ""))
        );
        const studentName = attempt.student_name || attempt.name || `Student #${attempt.student_id || index + 1}`;

        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.text(`${index + 1}. ${studentName}`, margin, y);
        y += 8;
        addWrapped(`Class: ${attempt.class_name || resultsViva.class_name || "—"}    Subject: ${resultsViva.subject || "—"}`);
        addWrapped(`Attempt ID: ${attempt.id}    Score: ${attempt.total_score || 0}    Status: ${attempt.status || "In Progress"}`);
        addWrapped(`Admin review: ${decision}    Started: ${formatDateTime(attempt.started_at)}`);

        addSectionTitle("Questions & Student Answers");
        if (!(attempt.answers || []).length) {
          addWrapped("No answers recorded.");
        } else {
          for (let q = 0; q < attempt.answers.length; q += 1) {
            const answer = attempt.answers[q];
            addWrapped(`Q${answer.question_number || q + 1}. ${answer.question || "Question"}`, { bold: true, fontSize: 9 });
            addWrapped(`Student answer: ${answer.student_answer || "No answer provided"}`, { indent: 3 });
            addWrapped(`Score: ${answer.score ?? "—"} / ${answer.max_score ?? "—"}${answer.feedback ? ` | Feedback: ${answer.feedback}` : ""}`, { indent: 3, fontSize: 8 });
          }
        }

        addSectionTitle(`Selected Proctor Photos (${includedPhotos.length})`);
        if (!includedPhotos.length) {
          addWrapped("No photos selected for this student's report.");
        } else {
          for (let photoIndex = 0; photoIndex < includedPhotos.length; photoIndex += 1) {
            const photo = includedPhotos[photoIndex];
            try {
              const dataUrl = await toDataUrl(photo.public_url);
              if (!dataUrl) throw new Error("No photo URL");
              const size = await getImageSize(dataUrl);
              const boxWidth = 82;
              const boxHeight = 58;
              addPageIfNeeded(boxHeight + 13);
              const ratio = Math.min(boxWidth / size.width, boxHeight / size.height);
              const imageWidth = size.width * ratio;
              const imageHeight = size.height * ratio;
              const x = margin;
              const format = dataUrl.startsWith("data:image/png") ? "PNG" : "JPEG";
              doc.addImage(dataUrl, format, x, y, imageWidth, imageHeight);
              doc.setFont("helvetica", "normal");
              doc.setFontSize(7.5);
              doc.text(`${photo.question_number ? `Question ${photo.question_number}` : `Photo ${photoIndex + 1}`} | ${formatDateTime(photo.created_at)}`, x, y + imageHeight + 4);
              y += imageHeight + 12;
            } catch (photoError) {
              addWrapped(`Photo ${photoIndex + 1} could not be embedded. Check image URL/CORS access.`, { fontSize: 8 });
            }
          }
        }
        hasContent = true;
      }

      if (!hasContent) addWrapped("No report data available.");
      const filename = `class-${String(resultsViva.class_name || "results").replace(/[^a-z0-9_-]/gi, "-")}-viva-reports.pdf`;
      doc.save(filename);
      showToast("success", "Class-wise PDF downloaded with the selected photos.");
    } catch (error) {
      console.error("PDF report download failed:", error);
      showToast("error", "PDF could not be generated. Check the browser console and image URL access.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const activeSelectedAttempt = useMemo(() => {
    if (!selectedAttempt) return null;
    return (
      resultsList.find((r) => r.id === selectedAttempt.id) || selectedAttempt
    );
  }, [resultsList, selectedAttempt]);

  return (
    <div style={STYLES.page}>
      {toast && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            right: "20px",
            zIndex: 80,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "12px 16px",
            borderRadius: "10px",
            backgroundColor: toast.type === "error" ? "#fef2f2" : "#f0fdf4",
            color: toast.type === "error" ? "#991b1b" : "#166534",
            border: `1.5px solid ${
              toast.type === "error" ? "#fca5a5" : "#86efac"
            }`,
            boxShadow: "0 10px 25px rgba(15, 23, 42, 0.14)",
            fontSize: "13.5px",
            fontWeight: 700,
            maxWidth: "420px",
          }}
        >
          {toast.type === "error" ? (
            <AlertCircle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <header style={STYLES.hero}>
        <div style={STYLES.heroInner}>
          <div>
            <span style={STYLES.pillTag}>
              <Sparkles size={13} />
              Admin Portal · AI Oral Examiner & Proctor Screenshots
            </span>
            <h1 style={STYLES.heroTitle}>AI Viva Management</h1>
            <p style={STYLES.heroSubtitle}>
              Create, schedule, and monitor topic-driven AI vivas, student
              questions & answers, scores, and proctor screenshots.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <button
              type="button"
              onClick={() => fetchAllVivas({ silent: true })}
              style={STYLES.btnSecondary}
              title="Refresh list"
            >
              <RefreshCw
                size={15}
                style={{
                  animation: refreshing ? "spin 1s linear infinite" : "none",
                }}
              />
              Refresh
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
      </header>

      <main style={STYLES.container}>
        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "14px",
          }}
        >
          {[
            {
              label: "Total Vivas",
              value: stats.total,
              bucket: "ALL",
              accent: "#4f46e5",
              bg: "#eef2ff",
              icon: Layers,
            },
            {
              label: "Active Now",
              value: stats.active,
              bucket: "active",
              accent: "#15803d",
              bg: "#dcfce7",
              icon: CheckCircle2,
            },
            {
              label: "Upcoming",
              value: stats.upcoming,
              bucket: "upcoming",
              accent: "#0369a1",
              bg: "#e0f2fe",
              icon: Calendar,
            },
            {
              label: "Closed / Expired",
              value: stats.closed,
              bucket: "closed",
              accent: "#b91c1c",
              bg: "#fee2e2",
              icon: Clock,
            },
          ].map((card) => {
            const IconComp = card.icon;
            const selected = bucketFilter === card.bucket;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() =>
                  setBucketFilter((prev) =>
                    prev === card.bucket ? "ALL" : card.bucket
                  )
                }
                style={{
                  ...STYLES.card,
                  padding: "16px 18px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  textAlign: "left",
                  cursor: "pointer",
                  borderColor: selected ? card.accent : "#dbeafe",
                  boxShadow: selected
                    ? `0 0 0 2px ${card.accent}25`
                    : STYLES.card.boxShadow,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "12px",
                      fontWeight: 700,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {card.label}
                  </div>
                  <div
                    style={{
                      fontSize: "26px",
                      fontWeight: 800,
                      color: "#0f172a",
                      marginTop: "4px",
                    }}
                  >
                    {card.value}
                  </div>
                </div>
                <div
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "11px",
                    backgroundColor: card.bg,
                    color: card.accent,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <IconComp size={20} />
                </div>
              </button>
            );
          })}
        </section>

        <section
          style={{
            ...STYLES.card,
            padding: "14px 16px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <div style={{ position: "relative", flex: "1 1 260px" }}>
            <Search
              size={16}
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#64748b",
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, subject, or topic..."
              style={{ ...STYLES.input, paddingLeft: "36px" }}
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            style={STYLES.select}
          >
            <option value="ALL">All Classes</option>
            {CLASS_OPTIONS.map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={STYLES.select}
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Upcoming">Upcoming</option>
            <option value="Inactive">Inactive</option>
            <option value="Draft">Draft</option>
            <option value="Closed">Closed</option>
            <option value="Expired">Expired</option>
          </select>

          {(searchQuery ||
            classFilter !== "ALL" ||
            statusFilter !== "ALL" ||
            bucketFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setClassFilter("ALL");
                setStatusFilter("ALL");
                setBucketFilter("ALL");
              }}
              style={{ ...STYLES.btnSecondary, height: "39px" }}
            >
              <X size={14} />
              Clear Filters
            </button>
          )}
        </section>

        <section style={{ ...STYLES.card, overflow: "hidden" }}>
          {loading ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "#475569" }}>
              Loading AI Vivas...
            </div>
          ) : errorMessage ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "#b91c1c" }}>
              <p style={{ fontWeight: 700, marginBottom: "10px" }}>{errorMessage}</p>
              <button
                type="button"
                onClick={() => fetchAllVivas()}
                style={STYLES.btnSecondary}
              >
                Try Again
              </button>
            </div>
          ) : filteredVivas.length === 0 ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "#475569" }}>
              <p style={{ fontWeight: 700, margin: "0 0 6px" }}>
                No AI Vivas match your current view.
              </p>
              <p style={{ margin: 0, fontSize: "13px" }}>
                Click "Create New Viva" to schedule a new viva session.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  textAlign: "left",
                  fontSize: "13.5px",
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: "#f8fafc",
                      borderBottom: "1.5px solid #e2e8f0",
                      color: "#334155",
                      fontSize: "12px",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    <th style={{ padding: "13px 16px" }}>Title & Topics</th>
                    <th style={{ padding: "13px 14px" }}>Class / Subject</th>
                    <th style={{ padding: "13px 14px" }}>Schedule</th>
                    <th style={{ padding: "13px 14px" }}>Config</th>
                    <th style={{ padding: "13px 14px" }}>Status</th>
                    <th style={{ padding: "13px 16px", textAlign: "right" }}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVivas.map((viva) => {
                    const effective = getEffectiveVivaState(viva);
                    const badgeStyle = getStatusBadgeStyle(effective.effectiveStatus);
                    const isActive = effective.effectiveStatus === "Active";

                    return (
                      <tr
                        key={viva.id}
                        style={{ borderBottom: "1px solid #f1f5f9" }}
                      >
                        <td style={{ padding: "14px 16px", maxWidth: "300px" }}>
                          <div style={{ fontWeight: 800, color: "#0f172a" }}>
                            {viva.title || "Untitled Viva"}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: "5px",
                              marginTop: "6px",
                            }}
                          >
                            {viva.topics.length > 0 ? (
                              viva.topics.slice(0, 3).map((t) => (
                                <span
                                  key={t}
                                  style={{
                                    backgroundColor: "#eef2ff",
                                    color: "#3730a3",
                                    padding: "2px 8px",
                                    borderRadius: "999px",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                  }}
                                >
                                  {t}
                                </span>
                              ))
                            ) : (
                              <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                                No topics added
                              </span>
                            )}
                            {viva.topics.length > 3 && (
                              <span
                                style={{
                                  fontSize: "11.5px",
                                  color: "#64748b",
                                  fontWeight: 600,
                                }}
                              >
                                +{viva.topics.length - 3} more
                              </span>
                            )}
                          </div>
                        </td>

                        <td style={{ padding: "14px 14px", whiteSpace: "nowrap" }}>
                          <div style={{ fontWeight: 700, color: "#1e293b" }}>
                            Class {viva.class_name}
                          </div>
                          <div style={{ fontSize: "12.5px", color: "#475569" }}>
                            {viva.subject}
                          </div>
                        </td>

                        <td style={{ padding: "14px 14px", whiteSpace: "nowrap", fontSize: "12.5px" }}>
                          <div>Start: {formatDisplayDate(viva.start_date)}</div>
                          <div style={{ color: "#64748b" }}>
                            End: {formatDisplayDate(viva.end_date)}
                          </div>
                        </td>

                        <td style={{ padding: "14px 14px", whiteSpace: "nowrap", fontSize: "12.5px" }}>
                          <div>
                            <strong>{viva.total_questions}</strong> Qs ·{" "}
                            <strong>{viva.duration_minutes}</strong>m
                          </div>
                          <div style={{ color: "#64748b" }}>
                            {viva.difficulty} · Limit: {viva.attempt_limit}
                          </div>
                        </td>

                        <td style={{ padding: "14px 14px", whiteSpace: "nowrap" }}>
                          <span
                            style={{
                              ...badgeStyle,
                              display: "inline-block",
                              padding: "4px 10px",
                              borderRadius: "999px",
                              fontSize: "12px",
                              fontWeight: 700,
                            }}
                          >
                            {effective.effectiveStatus}
                          </span>
                        </td>

                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap", textAlign: "right" }}>
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => handleViewResults(viva)}
                              title="Results, Q&A & Proctor Screenshots"
                              style={{
                                padding: "7px 10px",
                                borderRadius: "8px",
                                border: "1px solid #c7d2fe",
                                backgroundColor: "#eef2ff",
                                color: "#3730a3",
                                fontWeight: 700,
                                fontSize: "12px",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                              }}
                            >
                              <Award size={14} />
                              Results & Photos
                            </button>

                            <button
                              type="button"
                              onClick={() => handleViewDetails(viva.id)}
                              title="View Details"
                              style={{
                                padding: "7px",
                                borderRadius: "8px",
                                border: "1px solid #cbd5e1",
                                backgroundColor: "#ffffff",
                                color: "#334155",
                                cursor: "pointer",
                              }}
                            >
                              <Eye size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(viva)}
                              title="Edit Viva"
                              style={{
                                padding: "7px",
                                borderRadius: "8px",
                                border: "1px solid #cbd5e1",
                                backgroundColor: "#ffffff",
                                color: "#0284c7",
                                cursor: "pointer",
                              }}
                            >
                              <Pencil size={15} />
                            </button>

                            <button
                              type="button"
                              disabled={togglingStatusId === viva.id}
                              onClick={() => handleToggleStatus(viva)}
                              title={isActive ? "Set Inactive" : "Set Active"}
                              style={{
                                padding: "7px",
                                borderRadius: "8px",
                                border: "1px solid #cbd5e1",
                                backgroundColor: isActive ? "#fef9c3" : "#dcfce7",
                                color: isActive ? "#854d0e" : "#15803d",
                                cursor: "pointer",
                              }}
                            >
                              <Power size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(viva)}
                              title="Delete Viva"
                              style={{
                                padding: "7px",
                                borderRadius: "8px",
                                border: "1px solid #fecaca",
                                backgroundColor: "#fef2f2",
                                color: "#dc2626",
                                cursor: "pointer",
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
        </section>
      </main>

      {/* CREATE / EDIT MODAL */}
      {formModalOpen && (
        <div style={STYLES.modalBackdrop}>
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "780px",
              maxHeight: "92vh",
              overflowY: "auto",
            }}
          >
            <div style={STYLES.modalHeader}>
              <div>
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>
                  {editingVivaId ? "Edit AI Viva" : "Create New AI Viva"}
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#475569" }}>
                  Configure topics, schedule, attempts, and AI examiner instructions.
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "6px",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            {loadingEditItem ? (
              <div style={{ padding: "40px", textAlign: "center" }}>
                Loading viva configuration...
              </div>
            ) : (
              <form
                onSubmit={handleFormSubmit}
                style={{ padding: "20px 22px", display: "grid", gap: "14px" }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                    gap: "12px",
                  }}
                >
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Viva Title *
                    </label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => {
                        setFormData((p) => ({ ...p, title: e.target.value }));
                        setFormErrors((p) => ({ ...p, title: "" }));
                      }}
                      placeholder="e.g., FINAL EXAM VIVA (SST)"
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                    {formErrors.title && (
                      <div style={{ color: "#dc2626", fontSize: "12px", marginTop: "3px" }}>
                        {formErrors.title}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Class *
                    </label>
                    <select
                      value={formData.class_name}
                      onChange={(e) => handleClassChange(e.target.value)}
                      style={{ ...STYLES.select, width: "100%", marginTop: "5px" }}
                    >
                      {CLASS_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          Class {cls}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Subject *
                    </label>
                    <select
                      value={formData.subject}
                      onChange={(e) => {
                        setFormData((p) => ({ ...p, subject: e.target.value }));
                        setFormErrors((p) => ({ ...p, subject: "" }));
                      }}
                      style={{ ...STYLES.select, width: "100%", marginTop: "5px" }}
                    >
                      {availableSubjectsForFormClass.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                    Description *
                  </label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={(e) => {
                      setFormData((p) => ({ ...p, description: e.target.value }));
                      setFormErrors((p) => ({ ...p, description: "" }));
                    }}
                    placeholder="Instructions or syllabus overview for students..."
                    style={{
                      ...STYLES.input,
                      height: "auto",
                      padding: "10px 12px",
                      marginTop: "5px",
                    }}
                  />
                  {formErrors.description && (
                    <div style={{ color: "#dc2626", fontSize: "12px", marginTop: "3px" }}>
                      {formErrors.description}
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                    Viva Topics (press Enter or comma to add) *
                  </label>
                  <div style={{ display: "flex", gap: "8px", marginTop: "5px" }}>
                    <input
                      type="text"
                      value={formData.topicInput}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, topicInput: e.target.value }))
                      }
                      onKeyDown={handleTopicKeyDown}
                      placeholder="e.g., Nationalism in India, Resources"
                      style={STYLES.input}
                    />
                    <button
                      type="button"
                      onClick={handleAddTopic}
                      style={STYLES.btnSecondary}
                    >
                      Add
                    </button>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
                    {formData.topics.map((topic) => (
                      <span
                        key={topic}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          backgroundColor: "#eef2ff",
                          color: "#3730a3",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: "12px",
                          fontWeight: 700,
                        }}
                      >
                        {topic}
                        <button
                          type="button"
                          onClick={() => handleRemoveTopic(topic)}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "#3730a3",
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                  {formErrors.topics && (
                    <div style={{ color: "#dc2626", fontSize: "12px", marginTop: "4px" }}>
                      {formErrors.topics}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: "12px",
                  }}
                >
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Start Date *
                    </label>
                    <input
                      type="date"
                      value={formData.start_date}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, start_date: e.target.value }))
                      }
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      End Date *
                    </label>
                    <input
                      type="date"
                      value={formData.end_date}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, end_date: e.target.value }))
                      }
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                    {formErrors.end_date && (
                      <div style={{ color: "#dc2626", fontSize: "12px", marginTop: "3px" }}>
                        {formErrors.end_date}
                      </div>
                    )}
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Total Questions *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={formData.total_questions}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          total_questions: Number(e.target.value),
                        }))
                      }
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Duration (Mins) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formData.duration_minutes}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          duration_minutes: Number(e.target.value),
                        }))
                      }
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Attempt Limit *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formData.attempt_limit}
                      onChange={(e) =>
                        setFormData((p) => ({
                          ...p,
                          attempt_limit: Number(e.target.value),
                        }))
                      }
                      style={{ ...STYLES.input, marginTop: "5px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Difficulty *
                    </label>
                    <select
                      value={formData.difficulty}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, difficulty: e.target.value }))
                      }
                      style={{ ...STYLES.select, width: "100%", marginTop: "5px" }}
                    >
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      Status *
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, status: e.target.value }))
                      }
                      style={{ ...STYLES.select, width: "100%", marginTop: "5px" }}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                    }}
                  >
                    <label style={{ fontSize: "12.5px", fontWeight: 700 }}>
                      AI Examiner System Prompt
                    </label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={handleRegeneratePrompt}
                        style={{ ...STYLES.btnSecondary, height: "30px", fontSize: "12px" }}
                      >
                        <Wand2 size={13} />
                        Auto-Build
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        style={{ ...STYLES.btnSecondary, height: "30px", fontSize: "12px" }}
                      >
                        {copiedPrompt ? <Check size={13} /> : <Copy size={13} />}
                        {copiedPrompt ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    value={formData.ai_prompt}
                    onChange={(e) => {
                      setPromptManuallyEdited(true);
                      setFormData((p) => ({ ...p, ai_prompt: e.target.value }));
                    }}
                    style={{
                      ...STYLES.input,
                      height: "auto",
                      padding: "10px 12px",
                      marginTop: "6px",
                      fontSize: "12.5px",
                    }}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "10px",
                    marginTop: "6px",
                  }}
                >
                  <button
                    type="button"
                    onClick={closeFormModal}
                    style={STYLES.btnSecondary}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingForm}
                    style={STYLES.btnPrimary}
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

      {/* DETAIL MODAL */}
      {detailModalOpen && (
        <div style={STYLES.modalBackdrop}>
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "620px",
              overflow: "hidden",
            }}
          >
            <div style={STYLES.modalHeader}>
              <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 800 }}>
                Viva Details
              </h2>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "6px",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: "20px 22px" }}>
              {loadingDetail ? (
                <p>Loading details...</p>
              ) : selectedVivaDetail ? (
                <div style={{ display: "grid", gap: "10px", fontSize: "13.5px" }}>
                  <div>
                    <strong>Title:</strong> {selectedVivaDetail.title}
                  </div>
                  <div>
                    <strong>Class & Subject:</strong> Class{" "}
                    {selectedVivaDetail.class_name} · {selectedVivaDetail.subject}
                  </div>
                  <div>
                    <strong>Schedule:</strong>{" "}
                    {formatDisplayDate(selectedVivaDetail.start_date)} to{" "}
                    {formatDisplayDate(selectedVivaDetail.end_date)}
                  </div>
                  <div>
                    <strong>Questions & Duration:</strong>{" "}
                    {selectedVivaDetail.total_questions} questions ·{" "}
                    {selectedVivaDetail.duration_minutes} mins ·{" "}
                    {selectedVivaDetail.difficulty}
                  </div>
                  <div>
                    <strong>Description:</strong>{" "}
                    {selectedVivaDetail.description || "—"}
                  </div>
                  <div>
                    <strong>Topics:</strong>{" "}
                    {selectedVivaDetail.topics.length
                      ? selectedVivaDetail.topics.join(", ")
                      : "—"}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* RESULTS, QUESTIONS & ANSWERS + PROCTOR SCREENSHOTS MODAL */}
      {resultsModalOpen && (
        <div style={STYLES.modalBackdrop}>
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "1020px",
              maxHeight: "92vh",
              overflowY: "auto",
            }}
          >
            <div style={STYLES.modalHeader}>
              <div>
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>
                  Results, Q&A & Proctor Screenshots · {resultsViva?.title || ""}
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#475569" }}>
                  Class {resultsViva?.class_name} · {resultsViva?.subject}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResultsModalOpen(false);
                  setSelectedAttempt(null);
                }}
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "6px",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "14px 22px 0", display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <button
                type="button"
                onClick={downloadClassWiseReport}
                disabled={loadingResults || resultsList.length === 0 || downloadingPdf}
                style={{ ...STYLES.btnPrimary, opacity: loadingResults || resultsList.length === 0 || downloadingPdf ? 0.55 : 1 }}
              >
                <Download size={15} />
                {downloadingPdf ? "Creating PDF..." : `Download Class ${resultsViva?.class_name || ""} PDF`}
              </button>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                One PDF file with student answers and the photos you add to each report.
              </span>
            </div>

            <div style={{ padding: "20px 22px" }}>
              {loadingResults ? (
                <div style={{ padding: "32px", textAlign: "center" }}>
                  Loading student attempts, questions, answers, and proctor screenshots...
                </div>
              ) : resultsList.length === 0 ? (
                <div style={{ padding: "32px", textAlign: "center", color: "#64748b" }}>
                  No student attempts recorded yet for this viva.
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(240px, 290px) 1fr",
                    gap: "18px",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ fontSize: "12px", fontWeight: 800, color: "#475569" }}>
                      STUDENT ATTEMPTS ({resultsList.length})
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button type="button" onClick={() => setAttemptListFilter("ALL")} style={{ ...STYLES.btnSecondary, padding: "6px 9px", fontSize: "11px", background: attemptListFilter === "ALL" ? "#e0e7ff" : "#fff" }}>All Students</button>
                      <button type="button" onClick={() => setAttemptListFilter("CHEATING")} style={{ ...STYLES.btnSecondary, padding: "6px 9px", fontSize: "11px", background: attemptListFilter === "CHEATING" ? "#fee2e2" : "#fff", color: "#b91c1c" }}>Cheating Students ({resultsList.filter(a => (reviewDecisions[getAttemptReviewKey(a)] || "Pending") === "Cheating").length})</button>
                    </div>
                    {resultsList.filter((att) => attemptListFilter === "ALL" || (reviewDecisions[getAttemptReviewKey(att)] || "Pending") === "Cheating").map((att, idx) => {
                      const isSelected = activeSelectedAttempt?.id === att.id;
                      const snapsCount = (att.snapshots || []).length;
                      const qaCount = (att.answers || []).length;
                      return (
                        <button
                          key={att.id ?? idx}
                          type="button"
                          onClick={() => {
                            setSelectedAttempt(att);
                            setSelectedPhotoIds([]);
                          }}
                          style={{
                            padding: "11px 12px",
                            borderRadius: "10px",
                            border: isSelected
                              ? "1.5px solid #4f46e5"
                              : "1px solid #e2e8f0",
                            backgroundColor: isSelected ? "#eef2ff" : "#ffffff",
                            textAlign: "left",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontWeight: 800, fontSize: "13.5px" }}>
                            {att.student_name ||
                              att.name ||
                              `Student #${att.student_id || idx + 1}`}
                          </div>
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#475569",
                              marginTop: "3px",
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>Score: {Number(att.total_score || 0)}</span>
                            <span>{att.status || "In Progress"}</span>
                          </div>
                          <select
                            aria-label={`Review ${att.student_name || att.name || "student"}`}
                            value={reviewDecisions[getAttemptReviewKey(att)] || "Pending"}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setAttemptReviewDecision(att, e.target.value)}
                            style={{ ...STYLES.select, width: "100%", marginTop: "7px", padding: "5px 7px", fontSize: "11px" }}
                          >
                            <option value="Pending">Not reviewed</option>
                            <option value="Cheating">Put in Cheating Students</option>
                            <option value="No Cheating">No Cheating</option>
                          </select>
                          <div
                            style={{
                              fontSize: "11.5px",
                              color: "#4338ca",
                              marginTop: "5px",
                              fontWeight: 700,
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                              <MessageSquareText size={12} />
                              {qaCount} Q&A
                            </span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "3px" }}>
                              <Camera size={12} />
                              {snapsCount} Photo{snapsCount === 1 ? "" : "s"}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeSelectedAttempt && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                      <div
                        style={{
                          padding: "14px 16px",
                          borderRadius: "12px",
                          backgroundColor: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          gap: "12px",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800, fontSize: "15px" }}>
                            {activeSelectedAttempt.student_name ||
                              activeSelectedAttempt.name ||
                              `Student #${activeSelectedAttempt.student_id}`}
                          </div>
                          <div style={{ fontSize: "12.5px", color: "#475569" }}>
                            Attempt #{activeSelectedAttempt.id} · Started:{" "}
                            {formatDateTime(activeSelectedAttempt.started_at)}
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "7px" }}>
                          <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>
                            Admin Review
                            <select
                              value={reviewDecisions[getAttemptReviewKey(activeSelectedAttempt)] || "Pending"}
                              onChange={(e) => setAttemptReviewDecision(activeSelectedAttempt, e.target.value)}
                              style={{ ...STYLES.select, display: "block", marginTop: "4px", minWidth: "150px" }}
                            >
                              <option value="Pending">Pending</option>
                              <option value="Cheating">Cheating</option>
                              <option value="No Cheating">No Cheating</option>
                            </select>
                          </label>
                          <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: "18px", fontWeight: 800, color: "#4f46e5" }}>
                            Score: {Number(activeSelectedAttempt.total_score || 0)}
                          </div>
                          <div style={{ fontSize: "12px", color: "#475569" }}>
                            Answered: {activeSelectedAttempt.attempted_questions ??
                              (activeSelectedAttempt.answers || []).length}{" "}
                            /{" "}
                            {activeSelectedAttempt.total_questions ??
                              resultsViva?.total_questions ??
                              "—"}
                          </div>
                          </div>
                        </div>
                      </div>

                      {/* QUESTIONS & STUDENT ANSWERS SECTION */}
                      <div
                        style={{
                          padding: "14px 16px",
                          borderRadius: "12px",
                          backgroundColor: "#ffffff",
                          border: "1.5px solid #dbeafe",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "7px",
                            fontWeight: 800,
                            fontSize: "14px",
                            color: "#0f172a",
                            marginBottom: "12px",
                          }}
                        >
                          <MessageSquareText size={16} color="#4f46e5" />
                          Questions & Student Answers (
                          {(activeSelectedAttempt.answers || []).length})
                        </div>

                        {(activeSelectedAttempt.answers || []).length === 0 ? (
                          <div
                            style={{
                              padding: "18px",
                              textAlign: "center",
                              backgroundColor: "#f8fafc",
                              borderRadius: "10px",
                              fontSize: "13px",
                              color: "#64748b",
                            }}
                          >
                            No answered questions found for this attempt yet.
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                            {(activeSelectedAttempt.answers || []).map((ans, idx) => (
                              <div
                                key={ans.id ?? idx}
                                style={{
                                  padding: "12px 14px",
                                  borderRadius: "10px",
                                  border: "1px solid #e2e8f0",
                                  backgroundColor: "#f8fafc",
                                  fontSize: "13px",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "flex-start",
                                    gap: "10px",
                                    fontWeight: 800,
                                    color: "#0f172a",
                                    marginBottom: "6px",
                                  }}
                                >
                                  <span>
                                    Q{ans.question_number || idx + 1}:{" "}
                                    {ans.question || "Question"}
                                  </span>
                                  <span
                                    style={{
                                      whiteSpace: "nowrap",
                                      padding: "2px 9px",
                                      borderRadius: "999px",
                                      fontSize: "12px",
                                      backgroundColor: ans.is_correct
                                        ? "#dcfce7"
                                        : "#eef2ff",
                                      color: ans.is_correct
                                        ? "#15803d"
                                        : "#3730a3",
                                    }}
                                  >
                                    {ans.score} / {ans.max_score}
                                  </span>
                                </div>

                                {ans.topic_name && (
                                  <div
                                    style={{
                                      fontSize: "11.5px",
                                      color: "#4338ca",
                                      fontWeight: 700,
                                      marginBottom: "6px",
                                    }}
                                  >
                                    Topic: {ans.topic_name}
                                  </div>
                                )}

                                <div
                                  style={{
                                    padding: "9px 11px",
                                    borderRadius: "8px",
                                    backgroundColor: "#ffffff",
                                    border: "1px solid #e2e8f0",
                                    color: "#1e293b",
                                    marginBottom: "6px",
                                  }}
                                >
                                  <strong style={{ color: "#0f172a" }}>
                                    Student Answer:
                                  </strong>{" "}
                                  {ans.student_answer || "[No answer provided]"}
                                </div>

                                {ans.feedback && (
                                  <div style={{ color: "#475569", fontSize: "12px" }}>
                                    <strong>AI Feedback:</strong> {ans.feedback}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* PROCTOR SCREENSHOTS SECTION */}
                      <div
                        style={{
                          padding: "14px 16px",
                          borderRadius: "12px",
                          backgroundColor: "#ffffff",
                          border: "1.5px solid #dbeafe",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginBottom: "12px",
                            gap: "8px",
                          }}
                        >
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "7px",
                              fontWeight: 800,
                              fontSize: "14px",
                              color: "#0f172a",
                            }}
                          >
                            <Camera size={16} color="#4f46e5" />
                            Proctor Screenshots (
                            {(activeSelectedAttempt.snapshots || []).length})
                          </div>

                          {(activeSelectedAttempt.snapshots || []).length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "7px" }}>
                            <button
                              type="button"
                              onClick={() => moveSelectedPhotosToReport(activeSelectedAttempt)}
                              disabled={selectedPhotoIds.length === 0}
                              style={{ ...STYLES.btnPrimary, height: "32px", padding: "0 10px", fontSize: "11.5px", opacity: selectedPhotoIds.length === 0 ? 0.5 : 1 }}
                            >
                              <Check size={13} />
                              Add {selectedPhotoIds.length || ""} Selected to Report
                            </button>
                            <button
                              type="button"
                              disabled={
                                deletingSnapshotsAttemptId ===
                                activeSelectedAttempt.id
                              }
                              onClick={() =>
                                handleDeleteAttemptSnapshots(activeSelectedAttempt)
                              }
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "6px 11px",
                                borderRadius: "8px",
                                border: "1px solid #fecaca",
                                backgroundColor: "#fef2f2",
                                color: "#dc2626",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              <Trash2 size={13} />
                              {deletingSnapshotsAttemptId ===
                              activeSelectedAttempt.id
                                ? "Deleting..."
                                : "Delete Photos"}
                            </button>
                            </div>
                          )}
                        </div>

                        {(activeSelectedAttempt.snapshots || []).length === 0 ? (
                          <div
                            style={{
                              padding: "20px",
                              textAlign: "center",
                              backgroundColor: "#f8fafc",
                              borderRadius: "10px",
                              fontSize: "13px",
                              color: "#64748b",
                            }}
                          >
                            No proctor screenshots captured for this attempt.
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fill, minmax(170px, 1fr))",
                              gap: "12px",
                            }}
                          >
                            {(activeSelectedAttempt.snapshots || []).map(
                              (snap, idx) => (
                                <div
                                  key={snap.id ?? idx}
                                  style={{
                                    borderRadius: "10px",
                                    overflow: "hidden",
                                    border: "1px solid #e2e8f0",
                                    backgroundColor: "#f8fafc",
                                    cursor: "default",
                                    outline: selectedPhotoIds.includes(String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? "")) ? "2px solid #4f46e5" : "none",
                                  }}
                                >
                                  <label
                                    onClick={(e) => e.stopPropagation()}
                                    style={{ display: "flex", gap: "6px", alignItems: "center", padding: "7px 9px", fontSize: "11.5px", fontWeight: 700, cursor: "pointer" }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selectedPhotoIds.includes(String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? ""))}
                                      onChange={() => toggleReportPhotoSelection(activeSelectedAttempt, snap)}
                                    />
                                    Select for report
                                  </label>
                                  <div onClick={() => setLightboxSnapshot(snap)} style={{ cursor: "zoom-in" }}>
                                  <div
                                    style={{
                                      position: "relative",
                                      aspectRatio: "4 / 4",
                                      backgroundColor: "#0f172a",
                                    }}
                                  >
                                    <img
                                      src={snap.public_url}
                                      alt={`Snapshot ${idx + 1}`}
                                      style={{
                                        width: "100%",
                                        height: "100%",
                                        objectFit: "contain",
                                        display: "block",
                                      }}
                                    />
                                    <span
                                      style={{
                                        position: "absolute",
                                        bottom: "6px",
                                        right: "6px",
                                        backgroundColor: "rgba(15, 23, 42, 0.72)",
                                        color: "#ffffff",
                                        borderRadius: "6px",
                                        padding: "4px",
                                        display: "inline-flex",
                                      }}
                                    >
                                      <Maximize2 size={12} />
                                    </span>
                                  </div>
                                  <div
                                    style={{
                                      padding: "7px 9px",
                                      fontSize: "11.5px",
                                      color: "#334155",
                                      display: "flex",
                                      justifyContent: "space-between",
                                      fontWeight: 600,
                                    }}
                                  >
                                    <span>
                                      {snap.question_number
                                        ? `Q#${snap.question_number}`
                                        : `Shot #${idx + 1}`}
                                    </span>
                                    <span style={{ color: "#64748b" }}>
                                      {snap.created_at
                                        ? new Date(
                                            snap.created_at
                                          ).toLocaleTimeString("en-IN", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })
                                        : ""}
                                    </span>
                                  </div>
                                  </div>
                                  {(reportPhotoSelections[getAttemptReviewKey(activeSelectedAttempt)] || []).includes(String(snap?.id ?? snap?.storage_path ?? snap?.public_url ?? "")) && (
                                    <div style={{ padding: "5px 9px", background: "#dcfce7", color: "#166534", fontSize: "11px", fontWeight: 800 }}>
                                      Included in report
                                    </div>
                                  )}
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SCREENSHOT LIGHTBOX PREVIEW */}
      {lightboxSnapshot && (
        <div
          onClick={() => setLightboxSnapshot(null)}
          style={{ ...STYLES.modalBackdrop, zIndex: 90 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              ...STYLES.card,
              maxWidth: "820px",
              width: "100%",
              overflow: "hidden",
            }}
          >
            <div style={STYLES.modalHeader}>
              <div style={{ fontWeight: 800, fontSize: "15px" }}>
                Proctor Snapshot Preview
                {lightboxSnapshot.question_number
                  ? ` · Question #${lightboxSnapshot.question_number}`
                  : ""}
              </div>
              <button
                type="button"
                onClick={() => setLightboxSnapshot(null)}
                style={{
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "6px",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: "16px", backgroundColor: "#0f172a" }}>
              <img
                src={lightboxSnapshot.public_url}
                alt="Full Proctor Snapshot"
                style={{
                  width: "100%",
                  maxHeight: "70vh",
                  objectFit: "contain",
                  borderRadius: "8px",
                  display: "block",
                }}
              />
            </div>
            <div
              style={{
                padding: "12px 18px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "12.5px",
                color: "#475569",
              }}
            >
              <span>
                Captured: {formatDateTime(lightboxSnapshot.created_at)}
              </span>
              <a
                href={lightboxSnapshot.public_url}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#4f46e5", fontWeight: 700 }}
              >
                Open Original Image
              </a>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div style={{ ...STYLES.modalBackdrop, zIndex: 70 }}>
          <div
            style={{
              ...STYLES.card,
              width: "100%",
              maxWidth: "430px",
              padding: "22px",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: "17px", fontWeight: 800 }}>
              Delete AI Viva?
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: "13.5px", color: "#475569" }}>
              Are you sure you want to delete <strong>{deleteTarget.title}</strong>?
              This action cannot be undone.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={STYLES.btnSecondary}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingId === deleteTarget.id}
                onClick={handleConfirmDelete}
                style={{
                  ...STYLES.btnPrimary,
                  background: "#dc2626",
                  boxShadow: "none",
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