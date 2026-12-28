import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";

const extractApiError = (err, fallback) =>
  err?.response?.data?.message ||
  err?.response?.data?.error ||
  err?.message ||
  fallback;

const formatClock = (totalSec) => {
  const safe = Math.max(0, Number(totalSec) || 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

const isEnglishCommunicationViva = (vivaObj) => {
  const subj = String(vivaObj?.subject || "").trim().toLowerCase();
  const title = String(vivaObj?.title || "").trim().toLowerCase();
  return (
    subj === "english communication" ||
    subj.includes("english communication") ||
    title.includes("english communication")
  );
};

const extractLevelLabel = (...sources) => {
  for (const src of sources) {
    if (src === null || src === undefined) continue;
    const raw = String(src).trim();
    if (!raw) continue;
    const match = raw.match(/\blevel\s*\d+\b/i);
    if (match) return match[0].toUpperCase().replace(/\s+/, " ");
    if (/^\d+$/.test(raw)) return `LEVEL ${raw}`;
  }
  return "";
};

const resolveDynamicDurationSeconds = (sourceObj) => {
  if (!sourceObj || typeof sourceObj !== "object") return 600;
  const directSec = Number(
    sourceObj.duration_seconds ??
      sourceObj.durationSeconds ??
      sourceObj.total_seconds ??
      sourceObj.totalSeconds ??
      sourceObj.time_limit_seconds ??
      sourceObj.timeLimitSeconds
  );
  if (Number.isFinite(directSec) && directSec > 0) return Math.round(directSec);

  const mins = Number(
    sourceObj.duration_minutes ??
      sourceObj.durationMinutes ??
      sourceObj.duration ??
      sourceObj.total_minutes ??
      sourceObj.totalMinutes ??
      sourceObj.time_limit ??
      sourceObj.timeLimit
  );
  if (Number.isFinite(mins) && mins > 0) return Math.round(mins * 60);
  return 600;
};

const resolveQuestionMaxScore = (sourceObj, totalQuestions) => {
  const perQ = Number(
    sourceObj?.questionMaxScore ??
      sourceObj?.marks_per_question ??
      sourceObj?.question_marks
  );
  if (Number.isFinite(perQ) && perQ > 0) return Math.round(perQ * 100) / 100;

  const totalMarks = Number(
    sourceObj?.total_marks ?? sourceObj?.max_marks ?? sourceObj?.totalMaxScore
  );
  const qCount = Number(totalQuestions || sourceObj?.total_questions || 0);
  if (Number.isFinite(totalMarks) && totalMarks > 0 && qCount > 0) {
    return Math.round((totalMarks / qCount) * 100) / 100;
  }
  return 10;
};

const resolveSnapshotCount = (sourceObj) => {
  const raw = Number(
    sourceObj?.snapshot_count ??
      sourceObj?.snapshotCount ??
      sourceObj?.proctor_photos_count ??
      7
  );
  if (!Number.isFinite(raw)) return 7;
  return Math.min(8, Math.max(6, Math.round(raw)));
};

const getLoggedInStudentId = () => {
  try {
    const rawUser = localStorage.getItem("user");
    if (!rawUser) return null;
    const parsed = JSON.parse(rawUser);
    const userObj = parsed?.user || parsed;
    const candidate =
      userObj?.id ?? userObj?.studentId ?? userObj?.student_id ?? null;
    const numericId = Number(candidate);
    return Number.isInteger(numericId) && numericId > 0 ? numericId : null;
  } catch {
    return null;
  }
};

const parseTopicsList = (raw) => {
  if (Array.isArray(raw)) {
    return raw
      .map((item) =>
        typeof item === "string"
          ? item.trim()
          : String(item?.topic_name || item?.name || "").trim()
      )
      .filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parseTopicsList(parsed);
    } catch {
      // ignore parse error
    }
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const checkVivaAlreadyAttempted = (row) => {
  if (!row || typeof row !== "object") return false;
  if (row.already_attempted === true || row.alreadyAttempted === true) return true;
  if (row.is_attempted === true || row.isAttempted === true) return true;
  if (row.has_attempted === true || row.hasAttempted === true) return true;
  if (row.eligible === false) return true;

  const attemptStatus = String(
    row.attempt_status || row.attemptStatus || row.submission_status || ""
  ).toLowerCase();
  if (
    ["completed", "submitted", "evaluated", "done", "attempted", "finished"].includes(
      attemptStatus
    )
  ) {
    return true;
  }

  const remaining = row.remaining_attempts ?? row.remainingAttempts;
  if (remaining !== undefined && remaining !== null && Number(remaining) <= 0) {
    return true;
  }

  const attemptsUsed = Number(
    row.attempts_used ?? row.attempt_count ?? row.attemptCount ?? 0
  );
  const maxAttempts = Number(
    row.max_attempts ?? row.maxAttempts ?? row.allowed_attempts ?? 1
  );
  return (
    Number.isFinite(attemptsUsed) &&
    Number.isFinite(maxAttempts) &&
    maxAttempts > 0 &&
    attemptsUsed >= maxAttempts
  );
};

const isVivaAvailable = (row) => {
  const status = String(row?.status || "").toLowerCase();
  const availStatus = String(row?.availability_status || "").toLowerCase();
  if (availStatus && !["available", "attempted", "upcoming"].includes(availStatus)) {
    return false;
  }
  if (status && !["active", "available", "upcoming"].includes(status)) {
    return false;
  }
  return true;
};

const normalizeAvailableViva = (row) => {
  if (!row || typeof row !== "object") return null;
  const totalQ = Number(row.total_questions ?? row.totalQuestions ?? 5) || 5;
  const qMax = resolveQuestionMaxScore(row, totalQ);
  const title = row.title || "English Communication Competition";
  const levelLabel = extractLevelLabel(row.level, row.level_name, title);

  return {
    id: row.id ?? row.viva_id,
    attempt_id:
      row.attempt_id ?? row.attemptId ?? row.active_attempt_id ?? null,
    title,
    levelLabel,
    isLevel1: levelLabel === "LEVEL 1",
    class_name: row.class_name ?? row.className ?? "",
    subject: row.subject || "English Communication",
    description: row.description || "",
    difficulty: row.difficulty || "Medium",
    availability_status: row.availability_status || "Available",
    topics: parseTopicsList(row.topics ?? row.viva_topics ?? row.admin_viva_topics),
    total_questions: totalQ,
    questionMaxScore: qMax,
    totalMaxScore: Math.round(qMax * totalQ * 100) / 100,
    durationSeconds: resolveDynamicDurationSeconds(row),
    duration_minutes:
      Number(row.duration_minutes ?? row.durationMinutes ?? 15) || 15,
    targetPhotos: resolveSnapshotCount(row),
    alreadyAttempted: checkVivaAlreadyAttempted(row),
  };
};

const buildNeutralEvalSpeech = (evalData, questionNumber, submittedAnswer) => {
  const score = Number(evalData?.score ?? 0);
  const maxQ = Number(evalData?.maxScore ?? evalData?.max_score ?? 10);
  const backendText = String(evalData?.feedback || "")
    .replace(/\bfeedback\b/gi, "")
    .replace(/\b(correct|incorrect|wrong|right|marks?|score|out of)\b/gi, "")
    .trim();

  const isBlank = !submittedAnswer || String(submittedAnswer).startsWith("[");
  const isStrong =
    !isBlank &&
    (evalData?.isCorrect === true ||
      evalData?.is_correct === true ||
      (maxQ > 0 && score / maxQ >= 0.6));

  const fallback = isStrong
    ? "Good response. Moving to the next question."
    : "Thank you for your response. Moving to the next question.";

  return backendText ? `${backendText} Moving to the next question.` : fallback;
};

const PITCH_PRESETS = {
  low: { label: "Low Pitch", pitch: 0.84 },
  normal: { label: "Normal Pitch", pitch: 1.0 },
  high: { label: "High Pitch", pitch: 1.22 },
};

const VIVA_ASSISTANTS = [
  {
    id: "aarav",
    name: "Mr. Aarav",
    gender: "male",
    badge: "Male Examiner",
    accent: "#38bdf8",
    pitch: 0.85,
    rate: 0.96,
    voiceHints: ["ravi", "prabhat", "david", "mark", "daniel", "male"],
  },
  {
    id: "ananya",
    name: "Ms. Ananya",
    gender: "female",
    badge: "Female Examiner",
    accent: "#f472b6",
    pitch: 1.18,
    rate: 0.98,
    voiceHints: ["neerja", "priya", "zira", "samantha", "female"],
  },
  {
    id: "kabir",
    name: "Mr. Kabir",
    gender: "male",
    badge: "Senior Examiner",
    accent: "#34d399",
    pitch: 0.78,
    rate: 0.94,
    voiceHints: ["rishi", "arthur", "george", "male"],
  },
  {
    id: "meera",
    name: "Ms. Meera",
    gender: "female",
    badge: "Viva Specialist",
    accent: "#a78bfa",
    pitch: 1.1,
    rate: 1.0,
    voiceHints: ["aria", "hazel", "victoria", "female"],
  },
];

const pickBrowserVoiceForAssistant = (assistant, availableVoices) => {
  const list =
    Array.isArray(availableVoices) && availableVoices.length > 0
      ? availableVoices
      : typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis.getVoices() || []
      : [];

  if (!list.length) return null;
  const hints = assistant?.voiceHints || [];
  const genderTag = assistant?.gender || "male";

  const strictEnVoices = list.filter((v) => {
    const lang = String(v.lang || "").toLowerCase().replace("_", "-");
    return lang === "en" || lang.startsWith("en-");
  });

  const pool = strictEnVoices.length > 0 ? strictEnVoices : list;
  const preferredLangOrder = ["en-in", "en-us", "en-gb"];

  for (const targetLang of preferredLangOrder) {
    const langMatches = pool.filter((v) =>
      String(v.lang || "").toLowerCase().replace("_", "-").startsWith(targetLang)
    );
    if (langMatches.length > 0) {
      const hintMatch = langMatches.find((v) => {
        const n = String(v.name || "").toLowerCase();
        return hints.some((h) => n.includes(h));
      });
      if (hintMatch) return hintMatch;
      return genderTag === "female"
        ? langMatches[langMatches.length - 1]
        : langMatches[0];
    }
  }
  return pool[0] || null;
};

const INTERVIEW_CSS = `
  .ai-shell {
    width: 100%;
    min-height: 100dvh;
    box-sizing: border-box;
    padding: 20px;
    color: #f8fafc;
    font-family: Inter, Segoe UI, system-ui, sans-serif;
    background:
      radial-gradient(ellipse 80% 45% at 50% -10%, rgba(56, 189, 248, 0.16), transparent 60%),
      radial-gradient(ellipse 60% 45% at 85% 90%, rgba(99, 102, 241, 0.12), transparent 55%),
      linear-gradient(180deg, #060913 0%, #090f1d 55%, #040711 100%);
  }
  .ai-shell.ai-live {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    overflow-y: auto;
    z-index: 99999;
  }
  .ai-inner {
    max-width: 1180px;
    margin: 0 auto;
  }
  .ai-shell.ai-live .ai-inner {
    max-width: 860px;
  }
  .ai-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
    gap: 16px;
  }
  .ai-level-badge {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #fef08a;
    background: rgba(234, 179, 8, 0.18);
    border: 1px solid rgba(250, 204, 21, 0.65);
  }
  .ai-level-gold-text {
    color: #facc15;
    text-shadow: 0 0 14px rgba(250, 204, 21, 0.35);
    font-weight: 800;
  }
  @keyframes pulseRing {
    0%, 100% { transform: scale(1); opacity: 0.9; }
    50% { transform: scale(1.08); opacity: 0.45; }
  }
`;

const renderTitleWithGoldenLevel = (title) => {
  const text = String(title || "");
  const match = text.match(/\blevel\s*\d+\b/i);
  if (!match) return text;
  const start = match.index ?? 0;
  const end = start + match[0].length;
  return (
    <>
      {text.slice(0, start)}
      <span className="ai-level-gold-text">{text.slice(start, end)}</span>
      {text.slice(end)}
    </>
  );
};

const CHECK_STEP_META = {
  idle: { label: "Pending", color: "#94a3b8", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.28)" },
  checking: { label: "Checking...", color: "#38bdf8", bg: "rgba(56,189,248,0.16)", border: "rgba(56,189,248,0.55)" },
  passed: { label: "Passed", color: "#34d399", bg: "rgba(16,185,129,0.18)", border: "rgba(52,211,153,0.55)" },
  failed: { label: "Failed", color: "#f87171", bg: "rgba(248,113,113,0.18)", border: "rgba(248,113,113,0.55)" },
};

const CHECK_STEP_ITEMS = [
  { key: "internet", title: "Internet Connection" },
  { key: "camera", title: "Camera Access" },
  { key: "mic", title: "Microphone Access" },
];

export default function AIInterview({ userId, studentName, studentClass }) {
  const [selectedAssistantId, setSelectedAssistantId] = useState(VIVA_ASSISTANTS[0].id);
  const [pitchMode, setPitchMode] = useState("normal");
  const [availableVoices, setAvailableVoices] = useState([]);

  const [competitions, setCompetitions] = useState([]);
  const [completedVivaIds, setCompletedVivaIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [checkPopupOpen, setCheckPopupOpen] = useState(false);
  const [pendingStartViva, setPendingStartViva] = useState(null);
  const [checkSteps, setCheckSteps] = useState({ internet: "idle", camera: "idle", mic: "idle" });
  const [checkPopupError, setCheckPopupError] = useState("");
  const [allChecksTicked, setAllChecksTicked] = useState(false);
  const [limitPopupOpen, setLimitPopupOpen] = useState(false);
  const [limitPopupMessage, setLimitPopupMessage] = useState("");

  const [activeViva, setActiveViva] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [qaPairs, setQaPairs] = useState([]);
  const [vivaError, setVivaError] = useState("");
  const [pendingNextRetry, setPendingNextRetry] = useState(null);

  const [liveTranscript, setLiveTranscript] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [statusBanner, setStatusBanner] = useState("");
  const [questionVisible, setQuestionVisible] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [proctorWarning, setProctorWarning] = useState("");
  const [terminatedByProctor, setTerminatedByProctor] = useState(false);
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [snapshotStatus, setSnapshotStatus] = useState("Idle");

  const activeAudioRef = useRef(null);
  const speechSeqRef = useRef(0);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const recognitionRef = useRef(null);
  const startListeningRef = useRef(null);
  const shouldListenRef = useRef(false);
  const committedSpeechRef = useRef("");
  const answerRef = useRef("");
  const advancingRef = useRef(false);
  const timeUpHandlerRef = useRef(null);
  const photosCapturedRef = useRef(0);
  const activeAttemptRef = useRef(null);
  const questionNumRef = useRef(1);
  const activeVivaRef = useRef(null);
  const qaPairsRef = useRef([]);
  const switchCountRef = useRef(0);
  const lastSwitchTsRef = useRef(0);

  activeAttemptRef.current = attemptId;
  questionNumRef.current = questionNumber;
  activeVivaRef.current = activeViva;
  qaPairsRef.current = qaPairs;

  const selectedAssistant = useMemo(
    () => VIVA_ASSISTANTS.find((item) => item.id === selectedAssistantId) || VIVA_ASSISTANTS[0],
    [selectedAssistantId]
  );

  const displayName = studentName || "Student";
  const activeQuestionMaxScore = activeViva?.questionMaxScore ?? 10;

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length) setAvailableVoices(list);
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const resolveStudentId = useCallback(() => {
    const localId = getLoggedInStudentId();
    if (localId) return localId;
    const propId = Number(userId);
    return Number.isInteger(propId) && propId > 0 ? propId : null;
  }, [userId]);

  useEffect(() => {
    answerRef.current = answerText;
  }, [answerText]);

  const stopAllSpeech = useCallback(() => {
    speechSeqRef.current += 1;
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {}
      activeAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setIsSpeaking(false);
  }, []);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    setIsListening(false);
    setLiveTranscript("");
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.onerror = null;
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
  }, []);

  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    stopAllSpeech();
    stopListening();

    committedSpeechRef.current = answerRef.current ? `${answerRef.current} ` : "";
    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      if (!shouldListenRef.current) return;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const txt = event.results[i][0].transcript;
        if (event.results[i].isFinal) committedSpeechRef.current += `${txt} `;
        else interim += txt;
      }
      setLiveTranscript(interim);
      const combined = `${committedSpeechRef.current}${interim}`.trim();
      answerRef.current = combined;
      setAnswerText(combined);
    };

    rec.onend = () => {
      if (shouldListenRef.current && activeAttemptRef.current && !advancingRef.current) {
        try {
          rec.start();
        } catch {}
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = rec;
    shouldListenRef.current = true;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  }, [stopAllSpeech, stopListening]);

  startListeningRef.current = startListening;

  const speakLinesSequentially = useCallback(
    (lines, onDone = null, assistantObj = selectedAssistant) => {
      const queue = (Array.isArray(lines) ? lines : [lines])
        .map((t) => String(t || "").trim())
        .filter(Boolean);

      if (!voiceEnabled || !queue.length || typeof window === "undefined" || !("speechSynthesis" in window)) {
        setIsSpeaking(false);
        setStatusBanner("");
        if (typeof onDone === "function") onDone();
        return;
      }

      stopAllSpeech();
      const seq = speechSeqRef.current;
      setIsSpeaking(true);
      setStatusBanner("Teacher is speaking");

      let idx = 0;
      const playNext = () => {
        if (seq !== speechSeqRef.current) return;
        if (idx >= queue.length) {
          setIsSpeaking(false);
          setStatusBanner("");
          if (typeof onDone === "function") onDone();
          return;
        }

        const utter = new SpeechSynthesisUtterance(queue[idx]);
        const voice = pickBrowserVoiceForAssistant(assistantObj, availableVoices);
        if (voice) utter.voice = voice;
        utter.lang = "en-IN";
        utter.pitch = PITCH_PRESETS[pitchMode]?.pitch ?? assistantObj?.pitch ?? 1.0;
        utter.rate = assistantObj?.rate ?? 0.96;

        let moved = false;
        const next = () => {
          if (moved) return;
          moved = true;
          idx += 1;
          playNext();
        };

        utter.onend = next;
        utter.onerror = next;

        try {
          window.speechSynthesis.speak(utter);
        } catch {
          next();
        }
      };

      playNext();
    },
    [voiceEnabled, stopAllSpeech, selectedAssistant, availableVoices, pitchMode]
  );

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const syncVideoElement = useCallback(async (stream) => {
    const targetStream = stream || streamRef.current;
    const videoEl = videoRef.current;
    if (!targetStream || !videoEl) return false;

    if (videoEl.srcObject !== targetStream) {
      videoEl.srcObject = targetStream;
    }
    try {
      await videoEl.play();
    } catch {}

    if (videoEl.readyState < 2) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1200);
        videoEl.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    return videoEl.videoWidth > 0;
  }, []);

  const enterFullscreenSafe = useCallback(() => {
    if (typeof document === "undefined") return;
    const rootEl = document.documentElement;
    if (!document.fullscreenElement && typeof rootEl?.requestFullscreen === "function") {
      rootEl.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitFullscreenSafe = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const attachCameraStream = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return false;

    if (streamRef.current) {
      const liveTracks = streamRef.current.getVideoTracks().filter((tr) => tr.readyState === "live");
      if (liveTracks.length > 0) {
        await syncVideoElement(streamRef.current);
        return true;
      }
      stopCameraStream();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      await syncVideoElement(stream);
      return true;
    } catch {
      return false;
    }
  }, [stopCameraStream, syncVideoElement]);

  useEffect(() => {
    if (activeViva && !submitSuccess && streamRef.current) {
      syncVideoElement(streamRef.current);
    }
  }, [activeViva, submitSuccess, syncVideoElement]);

  const requestMicPermissionAndUnlockVoice = useCallback(async () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.getVoices();
        const unlock = new SpeechSynthesisUtterance(" ");
        unlock.volume = 0;
        window.speechSynthesis.speak(unlock);
      } catch {}
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return Boolean(
        typeof window !== "undefined" &&
          (window.SpeechRecognition || window.webkitSpeechRecognition)
      );
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      micStream.getTracks().forEach((tr) => tr.stop());
      return true;
    } catch {
      return false;
    }
  }, []);

  const captureAndUploadSnapshot = useCallback(
    async (overrideAttemptId = null) => {
      const currentAttId = overrideAttemptId ?? activeAttemptRef.current;
      const studentId = resolveStudentId();
      if (!currentAttId || !studentId) return;

      const camReady = await attachCameraStream();
      const videoEl = videoRef.current;
      if (!camReady || !videoEl || !videoEl.videoWidth) {
        setSnapshotStatus("Camera not ready");
        return;
      }

      if (!canvasRef.current) canvasRef.current = document.createElement("canvas");
      const canvas = canvasRef.current;
      canvas.width = Math.min(480, videoEl.videoWidth);
      canvas.height = Math.round((canvas.width / videoEl.videoWidth) * videoEl.videoHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.55);
      const nextCount = photosCapturedRef.current + 1;
      setSnapshotStatus("Uploading...");

      try {
        await api.post(`/api/student/viva/attempt/${currentAttId}/snapshot`, {
          studentId,
          student_id: studentId,
          questionNumber: questionNumRef.current,
          snapshotIndex: nextCount,
          imageBase64,
        });
        photosCapturedRef.current = nextCount;
        setSnapshotCount(nextCount);
        setSnapshotStatus("Captured");
      } catch {
        setSnapshotStatus("Retry pending");
      }
    },
    [resolveStudentId, attachCameraStream]
  );

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    const studentId = resolveStudentId();

    try {
      const res = await api.get("/api/student/viva/available", {
        params: { studentId, student_id: studentId },
      });
      const rawList = Array.isArray(res?.data?.vivas) ? res.data.vivas : [];
      const englishOnly = rawList
        .filter((row) => isVivaAvailable(row) && isEnglishCommunicationViva(row))
        .map(normalizeAvailableViva)
        .filter(Boolean);
      setCompetitions(englishOnly);
    } catch (err) {
      setErrorMsg(extractApiError(err, "Unable to load English Communication competitions."));
    } finally {
      setLoading(false);
    }
  }, [resolveStudentId]);

  useEffect(() => {
    fetchCompetitions();
  }, [fetchCompetitions]);

  const startVivaSession = useCallback(
    async (vivaObj) => {
      if (!vivaObj) return;
      stopAllSpeech();
      stopListening();
      setVivaError("");
      setPendingNextRetry(null);
      setQaPairs([]);
      setSubmitSuccess(false);
      setQuestionVisible(false);
      setIsGenerating(true);
      setStatusBanner("Teacher is speaking");
      setActiveViva(vivaObj);
      photosCapturedRef.current = 0;
      setSnapshotCount(0);
      setSnapshotStatus("Starting...");

      const studentId = resolveStudentId();

      try {
        await attachCameraStream();
        const res = await api.post(`/api/student/viva/${vivaObj.id}/start`, {
          studentId,
          student_id: studentId,
        });
        const data = res.data || {};
        const createdAttemptId = data.attemptId ?? data.attempt_id;
        const firstQuestion = String(
          data.question ?? data.firstQuestion ?? data.first_question ?? ""
        ).trim();
        const backendLevel =
          extractLevelLabel(data.level, data.level_name, data.title, vivaObj.title) ||
          vivaObj.levelLabel;
        const totalQ =
          Number(data.totalQuestions ?? vivaObj.total_questions) || vivaObj.total_questions;

        activeAttemptRef.current = createdAttemptId;
        setActiveViva((prev) => ({
          ...(prev || vivaObj),
          levelLabel: backendLevel,
          total_questions: totalQ,
        }));
        setAttemptId(createdAttemptId);
        setQuestionNumber(1);
        setCurrentQuestion(firstQuestion);
        setAnswerText("");
        setLiveTranscript("");
        answerRef.current = "";
        committedSpeechRef.current = "";
        advancingRef.current = false;
        setIsGenerating(false);

        setTimeout(() => {
          captureAndUploadSnapshot(createdAttemptId);
        }, 400);

        const introParts = [
          `Hello student.`,
          backendLevel ? `${backendLevel} English Communication test.` : "English Communication test.",
          `Total questions: ${totalQ}.`,
          "Do not cheat or switch tabs, and keep your camera on. Lets begin with your test.....",
          firstQuestion,
        ];

        speakLinesSequentially(
          introParts,
          () => {
            setQuestionVisible(true);
            if (startListeningRef.current) startListeningRef.current();
          },
          selectedAssistant
        );
      } catch (err) {
        setIsGenerating(false);
        setStatusBanner("");
        setVivaError(extractApiError(err, "Unable to start competition."));
      }
    },
    [
      stopAllSpeech,
      stopListening,
      resolveStudentId,
      attachCameraStream,
      captureAndUploadSnapshot,
      speakLinesSequentially,
      selectedAssistant,
    ]
  );

  const handleOpenCheckPopup = async (vivaObj) => {
    if (vivaObj.alreadyAttempted || completedVivaIds.includes(String(vivaObj.id))) {
      setLimitPopupMessage("You have already attempted this competition.");
      setLimitPopupOpen(true);
      return;
    }

    setPendingStartViva(vivaObj);
    setCheckPopupError("");
    setAllChecksTicked(false);
    setCheckSteps({ internet: "checking", camera: "idle", mic: "idle" });
    setCheckPopupOpen(true);

    const onlineOk = typeof navigator === "undefined" ? true : navigator.onLine;
    if (!onlineOk) {
      setCheckSteps({ internet: "failed", camera: "idle", mic: "idle" });
      setCheckPopupError("No internet connection detected.");
      return;
    }

    setCheckSteps({ internet: "passed", camera: "checking", mic: "idle" });
    const camOk = await attachCameraStream();
    if (!camOk) {
      setCheckSteps({ internet: "passed", camera: "failed", mic: "idle" });
      setCheckPopupError("Camera access is required.");
      return;
    }

    setCheckSteps({ internet: "passed", camera: "passed", mic: "checking" });
    const micOk = await requestMicPermissionAndUnlockVoice();
    if (!micOk) {
      setCheckSteps({ internet: "passed", camera: "passed", mic: "failed" });
      setCheckPopupError("Microphone access is required.");
      return;
    }

    setCheckSteps({ internet: "passed", camera: "passed", mic: "passed" });
    setAllChecksTicked(true);
  };

  const handleConfirmPopupAndStart = async () => {
    const vivaToLaunch = pendingStartViva;
    if (!vivaToLaunch || !allChecksTicked) return;
    enterFullscreenSafe();
    setCheckPopupOpen(false);
    setPendingStartViva(null);
    await startVivaSession(vivaToLaunch);
  };

  const fetchNextQuestionFromBackend = useCallback(
    async (attId, updatedPairs, nextQNum) => {
      const studentId = resolveStudentId();
      const res = await api.get(`/api/student/viva/attempt/${attId}/next`, {
        params: {
          studentId,
          student_id: studentId,
          questionNumber: nextQNum,
          answeredCount: updatedPairs.length,
        },
      });

      const data = res.data || {};
      if (data.completed === true || data.done === true) {
        return { completed: true };
      }

      const nextQText = String(
        data.question ?? data.nextQuestion ?? data.next_question ?? ""
      ).trim();
      if (!nextQText) {
        throw new Error("Next question response missing question text.");
      }

      return {
        completed: false,
        question: nextQText,
        questionNumber: Number(data.questionNumber) || nextQNum,
      };
    },
    [resolveStudentId]
  );

  const handleCompleteViva = useCallback(
    async (overridePairs = null, autoReason = "") => {
      if (!activeViva || !attemptId) return;
      stopAllSpeech();
      stopListening();
      setIsSubmitting(true);
      setStatusBanner("Evaluating your answer");
      setVivaError("");

      const pairsToSubmit = Array.isArray(overridePairs) ? overridePairs : qaPairsRef.current;
      const studentId = resolveStudentId();

      try {
        await captureAndUploadSnapshot(attemptId);
        await api.post(`/api/student/viva/attempt/${attemptId}/submit`, {
          studentId,
          student_id: studentId,
          qaPairs: pairsToSubmit,
          autoSubmitted: Boolean(autoReason),
          reason: autoReason || undefined,
        });

        setSubmitSuccess(true);
        setShowSubmitConfirm(false);
        setQuestionVisible(false);
        setStatusBanner("");
        stopCameraStream();
        exitFullscreenSafe();

        if (activeViva?.id !== undefined && activeViva?.id !== null) {
          const vidStr = String(activeViva.id);
          setCompletedVivaIds((prev) => (prev.includes(vidStr) ? prev : [...prev, vidStr]));
          setCompetitions((prev) =>
            prev.map((v) => (String(v.id) === vidStr ? { ...v, alreadyAttempted: true } : v))
          );
        }

        speakLinesSequentially(
          ["The competition has been completed! The results will be announced on WhatsApp. Get ready for LEVEL 2!"],
          null,
          selectedAssistant
        );
      } catch (err) {
        setStatusBanner("");
        setVivaError(extractApiError(err, "Unable to submit interview."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      activeViva,
      attemptId,
      stopAllSpeech,
      stopListening,
      resolveStudentId,
      captureAndUploadSnapshot,
      stopCameraStream,
      exitFullscreenSafe,
      speakLinesSequentially,
      selectedAssistant,
    ]
  );

  const handleSubmitAnswer = useCallback(
    async (forcedAnswer = null) => {
      if (!activeViva || !attemptId || advancingRef.current || isGenerating || isSubmitting) return;

      const rawAns =
        typeof forcedAnswer === "string"
          ? forcedAnswer
          : String(answerRef.current || "").trim();
      const submittedAnswer = rawAns || "[No answer spoken]";

      advancingRef.current = true;
      stopAllSpeech();
      stopListening();
      setQuestionVisible(false);
      setIsSubmitting(true);
      setStatusBanner("Evaluating your answer");
      setVivaError("");
      setPendingNextRetry(null);

      const studentId = resolveStudentId();

      try {
        const evalRes = await api.post(`/api/student/viva/attempt/${attemptId}/answer`, {
          studentId,
          student_id: studentId,
          questionNumber: Number(questionNumber),
          question: String(currentQuestion || ""),
          answer: String(submittedAnswer),
          language: "en",
        });

        const rootData = evalRes.data || {};
        const evalData =
          rootData.evaluation && typeof rootData.evaluation === "object"
            ? rootData.evaluation
            : rootData;
        const maxForQ = Number(
          evalData.maxScore ??
            evalData.max_score ??
            rootData.savedAnswer?.max_score ??
            activeQuestionMaxScore
        );
        const rawEarned = evalData.score ?? rootData.savedAnswer?.score ?? rootData.score ?? 0;
        const earned = Number.isFinite(Number(rawEarned)) ? Number(rawEarned) : 0;

        const newPair = {
          questionNumber,
          question: currentQuestion,
          answer: submittedAnswer,
          score: earned,
          maxScore: maxForQ,
        };

        const alreadyRecorded = qaPairsRef.current.some(
          (p) => Number(p.questionNumber) === Number(questionNumber)
        );
        const updatedPairs = alreadyRecorded
          ? qaPairsRef.current
          : [...qaPairsRef.current, newPair];
        if (!alreadyRecorded) setQaPairs(updatedPairs);

        const evalSpeech = buildNeutralEvalSpeech(evalData, questionNumber, submittedAnswer);
        const isLastQuestion = questionNumber >= (activeViva.total_questions || 5);

        await captureAndUploadSnapshot(attemptId);

        if (isLastQuestion) {
          setIsSubmitting(false);
          speakLinesSequentially(
            [evalSpeech],
            () => handleCompleteViva(updatedPairs),
            selectedAssistant
          );
          return;
        }

        setIsSubmitting(false);
        setIsGenerating(true);
        setStatusBanner("Teacher is speaking");

        const nextQNum = questionNumber + 1;
        const nextResult = await fetchNextQuestionFromBackend(attemptId, updatedPairs, nextQNum);
        setIsGenerating(false);

        if (nextResult.completed) {
          handleCompleteViva(updatedPairs);
          return;
        }

        setQuestionNumber(nextResult.questionNumber);
        setCurrentQuestion(nextResult.question);
        setAnswerText("");
        setLiveTranscript("");
        committedSpeechRef.current = "";
        answerRef.current = "";
        advancingRef.current = false;

        speakLinesSequentially(
          [evalSpeech, nextResult.question],
          () => {
            setQuestionVisible(true);
            if (startListeningRef.current) startListeningRef.current();
          },
          selectedAssistant
        );
      } catch (err) {
        setIsSubmitting(false);
        setIsGenerating(false);
        setStatusBanner("");
        advancingRef.current = false;
        setVivaError(extractApiError(err, "Unable to evaluate or load next question."));
        setPendingNextRetry({ answer: submittedAnswer });
      }
    },
    [
      activeViva,
      attemptId,
      isGenerating,
      isSubmitting,
      stopAllSpeech,
      stopListening,
      resolveStudentId,
      questionNumber,
      currentQuestion,
      activeQuestionMaxScore,
      captureAndUploadSnapshot,
      fetchNextQuestionFromBackend,
      handleCompleteViva,
      speakLinesSequentially,
      selectedAssistant,
    ]
  );

  timeUpHandlerRef.current = () => {
    if (!activeViva || submitSuccess || terminatedByProctor) return;
    const currentAns = String(answerRef.current || "").trim();
    const updated = currentAns
      ? [
          ...qaPairsRef.current,
          {
            questionNumber,
            question: currentQuestion,
            answer: currentAns,
            score: 0,
            maxScore: activeQuestionMaxScore,
          },
        ]
      : qaPairsRef.current;
    handleCompleteViva(updated, "TIMER_EXPIRED");
  };

  useEffect(() => {
    if (!activeViva || !attemptId || submitSuccess || terminatedByProctor) return;
    const interval = setInterval(() => {
      captureAndUploadSnapshot(attemptId);
    }, 20000);
    return () => clearInterval(interval);
  }, [activeViva, attemptId, submitSuccess, terminatedByProctor, captureAndUploadSnapshot]);

  useEffect(() => {
    if (!activeViva || !attemptId || submitSuccess || terminatedByProctor) return;

    const handleTabOrWindowSwitch = () => {
      if (document.visibilityState === "hidden" || !document.hasFocus()) {
        const now = Date.now();
        if (now - lastSwitchTsRef.current < 1500) return;
        lastSwitchTsRef.current = now;
        switchCountRef.current += 1;

        if (switchCountRef.current === 1) {
          setProctorWarning("Warning 1/2: Do not switch tabs or leave this screen.");
        } else {
          setTerminatedByProctor(true);
          stopListening();
          handleCompleteViva(qaPairsRef.current, "TAB_SWITCH_LIMIT");
        }
      }
    };

    document.addEventListener("visibilitychange", handleTabOrWindowSwitch);
    window.addEventListener("blur", handleTabOrWindowSwitch);
    return () => {
      document.removeEventListener("visibilitychange", handleTabOrWindowSwitch);
      window.removeEventListener("blur", handleTabOrWindowSwitch);
    };
  }, [activeViva, attemptId, submitSuccess, terminatedByProctor, handleCompleteViva, stopListening]);

  const [secondsLeft, setSecondsLeft] = useState(600);
  useEffect(() => {
    if (!activeViva || !attemptId || submitSuccess || terminatedByProctor) return;
    setSecondsLeft(activeViva.durationSeconds || 600);
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (timeUpHandlerRef.current) timeUpHandlerRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [activeViva, attemptId, submitSuccess, terminatedByProctor]);

  useEffect(() => {
    return () => {
      stopAllSpeech();
      stopListening();
      stopCameraStream();
    };
  }, [stopAllSpeech, stopListening, stopCameraStream]);

  const handleBackToList = () => {
    stopAllSpeech();
    stopListening();
    stopCameraStream();
    exitFullscreenSafe();
    setActiveViva(null);
    setAttemptId(null);
    setQaPairs([]);
    setSubmitSuccess(false);
    setQuestionVisible(false);
    setStatusBanner("");
    setVivaError("");
    setPendingNextRetry(null);
    setProctorWarning("");
    setTerminatedByProctor(false);
    setSnapshotStatus("Idle");
    switchCountRef.current = 0;
    fetchCompetitions();
  };

  if (activeViva && submitSuccess) {
    return (
      <div className="ai-shell">
        <style>{INTERVIEW_CSS}</style>
        <div className="ai-inner">
          <div style={{ background: "#0c1324", border: "1px solid #1e293b", borderRadius: 18, padding: 24 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
                  {renderTitleWithGoldenLevel(activeViva.title)}
                </h2>
                <div style={{ fontSize: 13, color: "#34d399", marginTop: 6, fontWeight: 700 }}>
                  Competition Completed • Results will be announced on WhatsApp
                </div>
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                Snapshots: {snapshotCount} ({snapshotStatus})
              </div>
            </div>

            <div style={{ display: "grid", gap: 12, marginBottom: 20 }}>
              {qaPairs.map((item, idx) => (
                <div key={`${item.questionNumber}-${idx}`} style={{ border: "1px solid #1e293b", borderRadius: 12, padding: 14, background: "#0f172a" }}>
                  <strong style={{ fontSize: 14 }}>
                    Q.{item.questionNumber}: {item.question}
                  </strong>
                  <div style={{ fontSize: 13, color: "#cbd5e1", marginTop: 6 }}>
                    <strong>Answer:</strong> {item.answer}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleBackToList}
              style={{ padding: "11px 18px", borderRadius: 10, border: "none", background: "#2563eb", color: "#fff", fontWeight: 700, cursor: "pointer" }}
            >
              Back to Competitions
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeViva) {
    const activeStateLabel =
      isSubmitting || statusBanner === "Evaluating your answer"
        ? "Evaluating your answer"
        : isSpeaking || isGenerating
        ? "Teacher is speaking"
        : isListening
        ? "Listening..."
        : "Ready";

    return (
      <div className="ai-shell ai-live">
        <style>{INTERVIEW_CSS}</style>
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{
            position: "fixed",
            width: 1,
            height: 1,
            opacity: 0.01,
            pointerEvents: "none",
            bottom: 0,
            right: 0,
          }}
        />

        <div className="ai-inner">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "rgba(15,23,42,0.92)", border: "1px solid rgba(148,163,184,0.22)", borderRadius: 16, padding: "14px 18px", marginBottom: 14 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 16, fontWeight: 800 }}>
                <span>{renderTitleWithGoldenLevel(activeViva.title)}</span>
                {activeViva.levelLabel && <span className="ai-level-badge">{activeViva.levelLabel}</span>}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                English Communication • Question {questionNumber} of {activeViva.total_questions}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ padding: "6px 12px", borderRadius: 999, background: "rgba(56,189,248,0.16)", color: "#7dd3fc", fontWeight: 800, fontSize: 13 }}>
                {formatClock(secondsLeft)}
              </span>
              <span style={{ padding: "6px 11px", borderRadius: 999, background: "rgba(16,185,129,0.14)", border: "1px solid rgba(52,211,153,0.35)", color: "#6ee7b7", fontWeight: 700, fontSize: 12 }}>
                Cam {snapshotCount} • {snapshotStatus}
              </span>
              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                style={{ padding: "6px 12px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.35)", background: "#1e293b", color: "#f8fafc", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                {voiceEnabled ? "Voice On" : "Voice Off"}
              </button>
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(true)}
                disabled={isSubmitting || isGenerating}
                style={{ padding: "7px 14px", borderRadius: 10, border: "none", background: "#dc2626", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                Finish &amp; Submit
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10, marginBottom: 14 }}>
            <div style={{ background: "rgba(15,23,42,0.88)", border: "1px solid rgba(148,163,184,0.2)", borderRadius: 12, padding: "10px 14px", fontSize: 12.5, color: "#cbd5e1" }}>
              1. Do not switch tabs, minimize, or cheat during the test.
            </div>
            <div style={{ background: "rgba(15,23,42,0.88)", border: "1px solid rgba(148,163,184,0.2)", borderRadius: 12, padding: "10px 14px", fontSize: 12.5, color: "#cbd5e1" }}>
              2. Keep your camera active; snapshots are captured every 20 seconds.
            </div>
          </div>

          {proctorWarning && (
            <div style={{ background: "rgba(245,158,11,0.16)", border: "1px solid #f59e0b", color: "#fde68a", borderRadius: 12, padding: "10px 14px", fontSize: 13.5, marginBottom: 12 }}>
              {proctorWarning}
            </div>
          )}

          <div style={{ background: "rgba(15,23,42,0.95)", border: "1px solid rgba(148,163,184,0.24)", borderRadius: 18, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: 15,
                    background: "rgba(56,189,248,0.16)",
                    border: `1.5px solid ${selectedAssistant.accent}`,
                    color: selectedAssistant.accent,
                    animation: isSpeaking ? "pulseRing 1.4s infinite" : "none",
                  }}
                >
                  AI
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{selectedAssistant.name}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>{selectedAssistant.badge}</div>
                </div>
              </div>

              <span
                style={{
                  fontSize: 12.5,
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontWeight: 700,
                  background: isSubmitting
                    ? "rgba(250,204,21,0.16)"
                    : isSpeaking || isGenerating
                    ? "rgba(56,189,248,0.18)"
                    : "rgba(52,211,153,0.18)",
                  color: isSubmitting ? "#fde047" : isSpeaking || isGenerating ? "#7dd3fc" : "#6ee7b7",
                }}
              >
                {activeStateLabel}
              </span>
            </div>

            <div style={{ background: "rgba(30,41,59,0.72)", border: "1px solid rgba(148,163,184,0.22)", borderRadius: 14, padding: 16, marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Question {questionNumber}</div>
              <div style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.55 }}>
                {isSubmitting
                  ? "Evaluating your answer"
                  : isGenerating
                  ? "Preparing next question..."
                  : questionVisible
                  ? currentQuestion
                  : "Teacher is speaking"}
              </div>
            </div>

            <textarea
              rows={4}
              value={answerText}
              onChange={(e) => {
                setAnswerText(e.target.value);
                committedSpeechRef.current = e.target.value;
              }}
              placeholder="Speak or type your answer here..."
              style={{ width: "100%", boxSizing: "border-box", borderRadius: 12, border: "1px solid rgba(148,163,184,0.35)", background: "#070d19", color: "#f8fafc", padding: 12, fontSize: 14, lineHeight: 1.5, resize: "vertical" }}
            />

            {liveTranscript && <div style={{ marginTop: 6, fontSize: 12, color: "#7dd3fc" }}>Hearing live: {liveTranscript}</div>}

            {vivaError && (
              <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, background: "rgba(239,68,68,0.16)", border: "1px solid #ef4444", color: "#fca5a5", fontSize: 13 }}>
                {vivaError}
                {pendingNextRetry && (
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer(pendingNextRetry.answer)}
                    style={{ marginLeft: 10, padding: "4px 10px", borderRadius: 6, border: "none", background: "#ef4444", color: "#fff", fontWeight: 700, cursor: "pointer" }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
              <button
                type="button"
                onClick={() => (isListening ? stopListening() : startListening())}
                disabled={isGenerating || isSubmitting}
                style={{ padding: "10px 16px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.35)", background: isListening ? "#059669" : "#1e293b", color: "#fff", fontWeight: 700, cursor: "pointer" }}
              >
                {isListening ? "Stop Speaking" : "Speak Answer"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!currentQuestion || isGenerating || isSubmitting) return;
                  stopListening();
                  speakLinesSequentially(
                    [currentQuestion],
                    () => {
                      setQuestionVisible(true);
                      if (startListeningRef.current) startListeningRef.current();
                    },
                    selectedAssistant
                  );
                }}
                disabled={isGenerating || isSubmitting || !currentQuestion}
                style={{ padding: "10px 16px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.35)", background: "#0f172a", color: "#e2e8f0", fontWeight: 700, cursor: "pointer" }}
              >
                Repeat Question
              </button>
              <button
                type="button"
                onClick={() => handleSubmitAnswer()}
                disabled={isGenerating || isSubmitting}
                style={{ padding: "10px 18px", borderRadius: 10, border: "none", background: "#fafafa", color: "#1d1010", fontWeight: 700, cursor: "pointer" }}
              >
                {isSubmitting ? "Evaluating your answer" : "Save & Next"}
              </button>
            </div>
          </div>

          {showSubmitConfirm && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.78)", display: "grid", placeItems: "center", padding: 16, zIndex: 100000 }}>
              <div style={{ width: "100%", maxWidth: 420, background: "#0f172a", border: "1px solid rgba(148,163,184,0.35)", borderRadius: 16, padding: 20 }}>
                <h3 style={{ margin: 0, fontSize: 18 }}>Finish &amp; Submit Interview?</h3>
                <p style={{ color: "#cbd5e1", fontSize: 13.5 }}>Results will be announced on WhatsApp.</p>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
                  <button type="button" onClick={() => setShowSubmitConfirm(false)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#e2e8f0", cursor: "pointer" }}>Cancel</button>
                  <button type="button" onClick={() => handleCompleteViva(qaPairsRef.current)} disabled={isSubmitting} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#dc2626", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Confirm Submit</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ai-shell">
      <style>{INTERVIEW_CSS}</style>
      <div className="ai-inner">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>AI Interview — English Communication</h2>
            <div style={{ fontSize: 13, color: "#94a3b8" }}>
              {displayName}
              {studentClass ? ` • Class ${studentClass}` : ""}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {Object.entries(PITCH_PRESETS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPitchMode(key)}
                style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.3)", background: pitchMode === key ? "#2563eb" : "#0f172a", color: "#f8fafc", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                {cfg.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginBottom: 20 }}>
          {VIVA_ASSISTANTS.map((item) => {
            const active = item.id === selectedAssistant.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedAssistantId(item.id)}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 14, border: active ? `2px solid ${item.accent}` : "1px solid rgba(148,163,184,0.25)", background: active ? "#111c33" : "#0b1120", color: "#f8fafc", textAlign: "left", cursor: "pointer" }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>{item.badge}</div>
                </div>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: item.accent }} />
              </button>
            );
          })}
        </div>

        {loading ? (
          <div style={{ color: "#94a3b8" }}>Loading English Communication competitions...</div>
        ) : errorMsg ? (
          <div style={{ color: "#fca5a5" }}>{errorMsg}</div>
        ) : competitions.length === 0 ? (
          <div style={{ color: "#94a3b8" }}>No English Communication competitions available right now.</div>
        ) : (
          <div className="ai-grid">
            {competitions.map((v) => {
              const done = v.alreadyAttempted || completedVivaIds.includes(String(v.id));
              return (
                <div key={v.id} style={{ background: "#0b1120", border: "1px solid #1e293b", borderRadius: 16, padding: 18, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 700 }}>English Communication</span>
                      {v.levelLabel && <span className="ai-level-badge">{v.levelLabel}</span>}
                    </div>
                    <h3 style={{ margin: "8px 0 6px", fontSize: 17 }}>
                      {renderTitleWithGoldenLevel(v.title)}
                    </h3>
                    <div style={{ fontSize: 13, color: "#94a3b8" }}>{v.description || "English Communication interview competition."}</div>
                  </div>

                  <button
                    type="button"
                    disabled={done}
                    onClick={() => handleOpenCheckPopup(v)}
                    style={{ padding: "10px 14px", borderRadius: 10, border: "none", background: done ? "#334155" : "#2563eb", color: "#fff", fontWeight: 700, cursor: done ? "not-allowed" : "pointer" }}
                  >
                    {done ? "Completed" : "Start Competition"}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {checkPopupOpen && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.8)", display: "grid", placeItems: "center", padding: 16, zIndex: 100000 }}>
            <div style={{ width: "100%", maxWidth: 430, background: "#0f172a", border: "1px solid rgba(148,163,184,0.35)", borderRadius: 16, padding: 20 }}>
              <h3 style={{ margin: "0 0 12px" }}>System Check</h3>
              <div style={{ display: "grid", gap: 8 }}>
                {CHECK_STEP_ITEMS.map((step) => {
                  const meta = CHECK_STEP_META[checkSteps[step.key] || "idle"];
                  return (
                    <div key={step.key} style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", borderRadius: 10, background: meta.bg, border: `1px solid ${meta.border}`, color: meta.color, fontWeight: 700, fontSize: 13 }}>
                      <span>{step.title}</span>
                      <span>{meta.label}</span>
                    </div>
                  );
                })}
              </div>
              {checkPopupError && <div style={{ color: "#fca5a5", fontSize: 13, marginTop: 10 }}>{checkPopupError}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
                <button type="button" onClick={() => setCheckPopupOpen(false)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "#e2e8f0", cursor: "pointer" }}>Cancel</button>
                <button type="button" disabled={!allChecksTicked} onClick={handleConfirmPopupAndStart} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: allChecksTicked ? "#16a34a" : "#334155", color: "#fff", fontWeight: 700, cursor: allChecksTicked ? "pointer" : "not-allowed" }}>
                  Start Competition
                </button>
              </div>
            </div>
          </div>
        )}

        {limitPopupOpen && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(2,6,23,0.8)", display: "grid", placeItems: "center", padding: 16, zIndex: 100000 }}>
            <div style={{ width: "100%", maxWidth: 380, background: "#0f172a", border: "1px solid rgba(148,163,184,0.35)", borderRadius: 16, padding: 20 }}>
              <h3 style={{ margin: "0 0 8px" }}>Notice</h3>
              <p style={{ color: "#cbd5e1", fontSize: 14 }}>{limitPopupMessage}</p>
              <button type="button" onClick={() => setLimitPopupOpen(false)} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#2563eb", color: "#fff", fontWeight: 700, cursor: "pointer" }}>OK</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}