import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";

const NEXT_QUESTION_ROUTES = [
  (attemptId) => `/api/student/viva/attempt/${attemptId}/next`,
  (attemptId) => `/api/student/viva/attempt/${attemptId}/next-question`,
  (attemptId) => `/api/student/viva/attempt/${attemptId}/question`,
];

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
  if (Number.isFinite(directSec) && directSec > 0) {
    return Math.round(directSec);
  }

  const mins = Number(
    sourceObj.duration_minutes ??
      sourceObj.durationMinutes ??
      sourceObj.duration ??
      sourceObj.total_minutes ??
      sourceObj.totalMinutes ??
      sourceObj.time_limit ??
      sourceObj.timeLimit
  );
  if (Number.isFinite(mins) && mins > 0) {
    return Math.round(mins * 60);
  }

  return 600;
};

const resolveQuestionMaxScore = (sourceObj, totalQuestions) => {
  const perQ = Number(
    sourceObj?.questionMaxScore ??
      sourceObj?.marks_per_question ??
      sourceObj?.question_marks
  );
  if (Number.isFinite(perQ) && perQ > 0) {
    return Math.round(perQ * 100) / 100;
  }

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
  if (
    Number.isFinite(attemptsUsed) &&
    Number.isFinite(maxAttempts) &&
    maxAttempts > 0 &&
    attemptsUsed >= maxAttempts
  ) {
    return true;
  }

  return false;
};

const isVivaAvailable = (row) => {
  const status = String(row?.status || "").toLowerCase();
  const availStatus = String(row?.availability_status || "").toLowerCase();
  if (
    availStatus &&
    !["available", "attempted", "upcoming"].includes(availStatus)
  ) {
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

  return {
    id: row.id ?? row.viva_id,
    attempt_id:
      row.attempt_id ?? row.attemptId ?? row.active_attempt_id ?? null,
    title: row.title || "Viva",
    class_name: row.class_name ?? row.className ?? "",
    subject: row.subject || "General",
    description: row.description || "",
    difficulty: row.difficulty || "Medium",
    availability_status: row.availability_status || "Available",
    topics: parseTopicsList(
      row.topics ?? row.viva_topics ?? row.admin_viva_topics
    ),
    total_questions: totalQ,
    questionMaxScore: qMax,
    totalMaxScore: Math.round(qMax * totalQ * 100) / 100,
    durationSeconds: resolveDynamicDurationSeconds(row),
    targetPhotos: resolveSnapshotCount(row),
    alreadyAttempted: checkVivaAlreadyAttempted(row),
  };
};

const GOOD_PRAISE_PHRASES = [
  "Good job! Well done, you nailed it.",
  "Nice work! That was clear and well explained.",
  "Great answer! You got the main idea right.",
  "Well done! Solid explanation.",
  "Awesome! You explained that really well.",
];

const IMPROVE_PHRASES = [
  "You should say it like this: keep it clear and focus on the key point.",
  "You should explain that a bit more clearly next time.",
  "Close, but you should answer it more directly.",
  "You should give a clearer explanation for this one.",
];

const pickVariedPhrase = (list, seedNum) => {
  if (!Array.isArray(list) || !list.length) return "";
  const idx = Math.abs(Number(seedNum) || 0) % list.length;
  return list[idx];
};

// Varied teacher speech without "feedback" word; does NOT repeat next question twice
const buildTeacherEvalSpeech = (
  evalData,
  questionNumber,
  qMaxScore,
  submittedAnswer
) => {
  const score = Number(evalData?.score ?? 0);
  const maxQ = Number(evalData?.maxScore ?? qMaxScore ?? 10);
  const backendText = String(evalData?.feedback || "")
    .replace(/\bfeedback\b/gi, "")
    .trim();
  const expected = String(evalData?.expectedAnswer || "").trim();

  const isBlank =
    !submittedAnswer ||
    String(submittedAnswer).startsWith("[") ||
    score <= 0;
  const ratio = maxQ > 0 ? score / maxQ : 0;
  const isStrong = !isBlank && (evalData?.isCorrect === true || ratio >= 0.6);

  const scoreLine = `${score} out of ${maxQ}.`;

  if (isStrong) {
    const praise =
      backendText || pickVariedPhrase(GOOD_PRAISE_PHRASES, questionNumber);
    return `${scoreLine} ${praise}`.trim();
  }

  const coachLine =
    backendText || pickVariedPhrase(IMPROVE_PHRASES, questionNumber);
  const guidedCoach = /you should/i.test(coachLine)
    ? coachLine
    : `You should answer like this: ${coachLine}`;

  const correctHint = expected
    ? ` The right answer is ${expected}.`
    : "";

  return `${scoreLine} ${guidedCoach}${correctHint}`.trim();
};

const PITCH_PRESETS = {
  low: { label: "Low Pitch", pitch: 0.82 },
  normal: { label: "Normal Pitch", pitch: 1.0 },
  high: { label: "High Pitch", pitch: 1.24 },
};

const VIVA_ASSISTANTS = [
  {
    id: "aarav",
    name: "Prof. Aarav",
    gender: "male",
    badge: "3D Male AI Examiner",
    accent: "#38bdf8",
    bgStart: "#0b132b",
    bgEnd: "#1d4ed8",
    hairColor: "#0f172a",
    skinColor: "#eab676",
    suitColor: "#1e40af",
    pitchPreset: "low",
    pitch: 0.86,
    rate: 1.0,
    voiceHints: ["rishi", "prabhat", "male", "david", "guy", "mark", "daniel"],
  },
  {
    id: "ananya",
    name: "Prof. Ananya",
    gender: "female",
    badge: "3D Female AI Examiner",
    accent: "#f472b6",
    bgStart: "#1e1b4b",
    bgEnd: "#9d174d",
    hairColor: "#1e1b4b",
    skinColor: "#f3c69f",
    suitColor: "#be185d",
    pitchPreset: "high",
    pitch: 1.15,
    rate: 1.02,
    voiceHints: ["heera", "priya", "female", "zira", "aria", "samantha", "veena"],
  },
  {
    id: "kabir",
    name: "Dr. Kabir",
    gender: "male",
    badge: "3D Male Senior Examiner",
    accent: "#34d399",
    bgStart: "#052e16",
    bgEnd: "#0f766e",
    hairColor: "#1e293b",
    skinColor: "#d99b66",
    suitColor: "#047857",
    pitchPreset: "low",
    pitch: 0.8,
    rate: 0.98,
    voiceHints: ["david", "mark", "rishi", "male", "alex", "tom", "george"],
  },
  {
    id: "meera",
    name: "Dr. Meera",
    gender: "female",
    badge: "3D Female Academic Examiner",
    accent: "#a78bfa",
    bgStart: "#2e1065",
    bgEnd: "#4c1d95",
    hairColor: "#090d16",
    skinColor: "#f7cfa8",
    suitColor: "#6d28d9",
    pitchPreset: "high",
    pitch: 1.08,
    rate: 1.04,
    voiceHints: ["aria", "veena", "heera", "female", "victoria", "karen", "moira"],
  },
];

const pickBrowserVoiceForAssistant = (assistant, availableVoices) => {
  const list = Array.isArray(availableVoices) ? availableVoices : [];
  if (!list.length) return null;

  const hints = assistant?.voiceHints || [];
  const genderTag = assistant?.gender || "male";

  const matched =
    list.find((v) => {
      const n = String(v.name || "").toLowerCase();
      const l = String(v.lang || "").toLowerCase();
      return (
        hints.some((h) => n.includes(h)) &&
        (l.includes("en") || l.includes("hi"))
      );
    }) ||
    list.find((v) => {
      const n = String(v.name || "").toLowerCase();
      return hints.some((h) => n.includes(h));
    });

  if (matched) return matched;

  const enVoices = list.filter((v) => {
    const l = String(v.lang || "").toLowerCase();
    return (
      l.includes("en-in") ||
      l.includes("en-us") ||
      l.includes("en-gb") ||
      l.includes("en")
    );
  });

  if (enVoices.length >= 2) {
    return genderTag === "female" ? enVoices[enVoices.length - 1] : enVoices[0];
  }

  return enVoices[0] || list[0] || null;
};

const FULLSCREEN_VIVA_CSS = `
  .sv-fullscreen-shell {
    width: 100%;
    max-width: 100%;
    min-height: 100dvh;
    box-sizing: border-box;
    padding: 18px 22px;
    margin: 0;
    background: #f8fafc;
    color: #0f172a;
    font-family: Inter, Segoe UI, system-ui, sans-serif;
  }
  .sv-fullscreen-shell.sv-dark-live {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    max-width: 100vw;
    overflow-y: auto;
    z-index: 99999;
    background: #050814;
    color: #f8fafc;
    padding: 18px 16px 28px;
  }
  .sv-fullscreen-inner {
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    box-sizing: border-box;
  }
  .sv-fullscreen-shell.sv-dark-live .sv-fullscreen-inner {
    max-width: 880px;
    min-height: calc(100dvh - 46px);
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .sv-viva-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 14px;
  }
  @media (max-width: 768px) {
    .sv-fullscreen-shell {
      padding: 10px 10px 24px;
      min-height: 100dvh;
    }
    .sv-fullscreen-shell.sv-dark-live {
      padding: 12px 10px 24px;
    }
    .sv-viva-grid {
      grid-template-columns: 1fr;
    }
  }
`;

function AssistantAvatarCardArt({ assistant, size = 72, isSpeaking = false }) {
  const isGirl = assistant.gender === "female";
  const gradId = `viva3dBg_${assistant.id}_${size}`;
  const skinGradId = `viva3dSkin_${assistant.id}_${size}`;
  const suitGradId = `viva3dSuit_${assistant.id}_${size}`;

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "22px",
        overflow: "hidden",
        border: `2.5px solid ${assistant.accent}`,
        boxShadow: isSpeaking
          ? `0 0 22px ${assistant.accent}, 0 8px 20px rgba(0,0,0,0.45)`
          : "0 8px 18px rgba(0,0,0,0.35)",
        flexShrink: 0,
        transform: isSpeaking ? "scale(1.04) translateY(-1px)" : "scale(1)",
        transition: "transform 0.2s ease, box-shadow 0.2s ease",
      }}
    >
      <svg viewBox="0 0 120 120" width={size} height={size}>
        <defs>
          <radialGradient id={gradId} cx="35%" cy="25%" r="80%">
            <stop offset="0%" stopColor={assistant.accent} stopOpacity="0.45" />
            <stop offset="45%" stopColor={assistant.bgEnd} />
            <stop offset="100%" stopColor={assistant.bgStart} />
          </radialGradient>
          <linearGradient id={skinGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.25" />
            <stop offset="30%" stopColor={assistant.skinColor} />
            <stop offset="100%" stopColor="#9a5b32" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={suitGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={assistant.suitColor} />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
        </defs>

        <rect width="120" height="120" rx="22" fill={`url(#${gradId})`} />
        <circle cx="60" cy="56" r="38" fill={assistant.accent} opacity="0.16" />

        {isGirl && (
          <path
            d="M30 50 C28 24, 92 24, 90 50 L95 94 C78 100, 42 100, 25 94 Z"
            fill={assistant.hairColor}
          />
        )}

        <path
          d="M18 120 C20 90, 40 84, 60 84 C80 84, 100 90, 102 120 Z"
          fill={`url(#${suitGradId})`}
        />
        <polygon points="50,84 60,104 70,84" fill="#f8fafc" />
        <polygon points="57,88 63,88 62,102 58,102" fill={assistant.accent} />

        <rect
          x="52"
          y="71"
          width="16"
          height="16"
          rx="6"
          fill={`url(#${skinGradId})`}
        />

        <ellipse
          cx="60"
          cy="53"
          rx="21.5"
          ry="24.5"
          fill={`url(#${skinGradId})`}
        />
        <circle cx="45" cy="59" r="4.5" fill="#fb7185" opacity="0.22" />
        <circle cx="75" cy="59" r="4.5" fill="#fb7185" opacity="0.22" />

        <path
          d="M37.5 48 C39 26, 81 26, 82.5 48 C76 35, 44 35, 37.5 48 Z"
          fill={assistant.hairColor}
        />

        <path
          d="M36.5 51 A23.5 23.5 0 0 1 83.5 51"
          fill="none"
          stroke={assistant.accent}
          strokeWidth="3.2"
        />
        <rect
          x="32"
          y="46"
          width="6.5"
          height="15"
          rx="3.2"
          fill={assistant.accent}
        />
        <rect
          x="81.5"
          y="46"
          width="6.5"
          height="15"
          rx="3.2"
          fill={assistant.accent}
        />

        <circle cx="52" cy="51.5" r="3" fill="#0f172a" />
        <circle cx="68" cy="51.5" r="3" fill="#0f172a" />
        <circle cx="51" cy="50.3" r="1.1" fill="#ffffff" />
        <circle cx="67" cy="50.3" r="1.1" fill="#ffffff" />

        {isSpeaking ? (
          <ellipse cx="60" cy="64.5" rx="6" ry="3.8" fill="#be123c" />
        ) : (
          <path
            d="M53.5 63.5 Q60 68.5 66.5 63.5"
            fill="none"
            stroke="#7f1d1d"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        )}
      </svg>
    </div>
  );
}

function StudentViva({ userId, studentName, studentClass }) {
  const [selectedAssistantId, setSelectedAssistantId] = useState(
    VIVA_ASSISTANTS[0].id
  );
  const [assistantStepDone, setAssistantStepDone] = useState(false);
  const [pitchMode, setPitchMode] = useState("normal");
  const [availableVoices, setAvailableVoices] = useState([]);

  const [vivas, setVivas] = useState([]);
  const [completedVivaIds, setCompletedVivaIds] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // System Check Popup State (Internet -> Camera ON -> Mic)
  const [checkPopupOpen, setCheckPopupOpen] = useState(false);
  const [pendingStartViva, setPendingStartViva] = useState(null);
  const [checkSteps, setCheckSteps] = useState({
    internet: "idle",
    camera: "idle",
    mic: "idle",
  });
  const [checkPopupError, setCheckPopupError] = useState("");
  const [allChecksTicked, setAllChecksTicked] = useState(false);

  const [activeViva, setActiveViva] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [currentTopic, setCurrentTopic] = useState("");
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [qaPairs, setQaPairs] = useState([]);
  const [totalScoreSoFar, setTotalScoreSoFar] = useState(0);
  const [vivaError, setVivaError] = useState("");
  const [pendingNextRetry, setPendingNextRetry] = useState(null);

  const [liveTranscript, setLiveTranscript] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [finalReport, setFinalReport] = useState(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);

  const [proctorWarning, setProctorWarning] = useState("");
  const [terminatedByProctor, setTerminatedByProctor] = useState(false);
  const switchCountRef = useRef(0);
  const lastSwitchTsRef = useRef(0);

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

  activeAttemptRef.current = attemptId;
  questionNumRef.current = questionNumber;

  const isLiveDarkScreen = Boolean(activeViva && !submitSuccess);

  const selectedAssistant = useMemo(
    () =>
      VIVA_ASSISTANTS.find((item) => item.id === selectedAssistantId) ||
      VIVA_ASSISTANTS[0],
    [selectedAssistantId]
  );

  const activeTargetPhotos = activeViva?.targetPhotos ?? 7;
  const activeQuestionMaxScore = activeViva?.questionMaxScore ?? 10;
  const activeTotalMaxScore =
    activeViva?.totalMaxScore ??
    (activeViva?.total_questions || 0) * activeQuestionMaxScore;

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

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const exitFullscreenSafe = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const enterFullscreenSafe = useCallback(() => {
    if (typeof document === "undefined") return;
    const rootEl = document.documentElement;
    if (
      !document.fullscreenElement &&
      rootEl &&
      typeof rootEl.requestFullscreen === "function"
    ) {
      rootEl.requestFullscreen().catch(() => {});
    }
  }, []);

  const attachCameraStream = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return false;
    }

    if (streamRef.current) {
      const activeTracks = streamRef.current
        .getVideoTracks()
        .filter((tr) => tr.readyState === "live");
      if (activeTracks.length > 0) {
        if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
        }
        return true;
      }
      stopCameraStream();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      return true;
    } catch {
      return false;
    }
  }, [stopCameraStream]);

  const requestMicPermissionAndUnlockVoice = useCallback(async () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.getVoices();
        const unlockUtter = new SpeechSynthesisUtterance(" ");
        unlockUtter.volume = 0;
        window.speechSynthesis.speak(unlockUtter);
      } catch {
        // ignore unlock error
      }
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      const hasSpeechApi =
        typeof window !== "undefined" &&
        Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      return hasSpeechApi;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      micStream.getTracks().forEach((track) => track.stop());
      return true;
    } catch {
      return false;
    }
  }, []);

  const captureAndUploadSnapshot = useCallback(async () => {
    if (photosCapturedRef.current >= activeTargetPhotos) return;
    const videoEl = videoRef.current;
    const currentAttId = activeAttemptRef.current;
    const studentId = resolveStudentId();

    if (!videoEl || videoEl.readyState < 2 || !currentAttId || !studentId) return;

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    canvas.width = videoEl.videoWidth || 480;
    canvas.height = videoEl.videoHeight || 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const imageBase64 = canvas.toDataURL("image/jpeg", 0.72);

    photosCapturedRef.current += 1;

    try {
      await api.post(`/api/student/viva/attempt/${currentAttId}/snapshot`, {
        studentId,
        student_id: studentId,
        questionNumber: questionNumRef.current,
        imageBase64,
      });
    } catch {
      // silent background snapshot upload
    }
  }, [activeTargetPhotos, resolveStudentId]);

  useEffect(() => {
    if (
      !activeViva ||
      !attemptId ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor
    ) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    let photoIntervalId = null;

    const startSnapshots = async () => {
      const camOk = await attachCameraStream();
      if (!camOk || cancelled) return;

      setTimeout(() => {
        if (!cancelled) captureAndUploadSnapshot();
      }, 2000);

      photoIntervalId = setInterval(() => {
        if (!cancelled && photosCapturedRef.current < activeTargetPhotos) {
          captureAndUploadSnapshot();
        }
      }, 40000);
    };

    startSnapshots();

    return () => {
      cancelled = true;
      if (photoIntervalId) clearInterval(photoIntervalId);
      stopCameraStream();
    };
  }, [
    activeViva,
    attemptId,
    activeTargetPhotos,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    attachCameraStream,
    stopCameraStream,
    captureAndUploadSnapshot,
  ]);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (
      !SpeechRecognition ||
      !activeViva ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor ||
      isGenerating ||
      isSubmitting
    ) {
      return;
    }

    shouldListenRef.current = true;
    committedSpeechRef.current = String(answerRef.current || "").trim();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    const rec = new SpeechRecognition();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 3;

    rec.onstart = () => {
      setIsListening(true);
    };

    rec.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const resItem = event.results[i];
        const altText = String(resItem[0]?.transcript || "").trim();
        if (!altText) continue;
        if (resItem.isFinal) {
          finalChunk += `${altText} `;
        } else {
          interimChunk += `${altText} `;
        }
      }

      const cleanFinal = finalChunk.trim();
      const cleanInterim = interimChunk.trim();

      if (cleanFinal) {
        const base = committedSpeechRef.current;
        committedSpeechRef.current = base
          ? `${base} ${cleanFinal}`.trim()
          : cleanFinal;
      }

      setLiveTranscript(cleanInterim);

      const combinedDisplay = [committedSpeechRef.current, cleanInterim]
        .filter(Boolean)
        .join(" ")
        .trim();

      if (combinedDisplay) {
        setAnswerText(combinedDisplay);
      }
    };

    rec.onerror = (e) => {
      if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
        shouldListenRef.current = false;
      }
      setIsListening(false);
    };

    rec.onend = () => {
      setIsListening(false);
      committedSpeechRef.current = String(answerRef.current || "").trim();
      if (
        shouldListenRef.current &&
        !sessionDone &&
        !submitSuccess &&
        !terminatedByProctor &&
        !isGenerating &&
        !isSubmitting
      ) {
        setTimeout(() => {
          if (!shouldListenRef.current) return;
          try {
            rec.start();
          } catch {
            // ignore restart error
          }
        }, 120);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    isGenerating,
    isSubmitting,
  ]);

  startListeningRef.current = startListening;

  // Speaks a single line cleanly (no duplicate repeating)
  const speakSingleLine = useCallback(
    (lineText, onDone = null, overrideAssistant = null) => {
      stopListening();
      const cleanLine = String(lineText || "").trim();

      if (!voiceEnabled || !cleanLine || typeof window === "undefined") {
        if (typeof onDone === "function") onDone();
        return;
      }

      if (!("speechSynthesis" in window)) {
        if (typeof onDone === "function") onDone();
        return;
      }

      const activeBot = overrideAssistant || selectedAssistant;
      const voices = availableVoices.length
        ? availableVoices
        : window.speechSynthesis.getVoices() || [];
      const chosenVoice = pickBrowserVoiceForAssistant(activeBot, voices);
      const preset = PITCH_PRESETS[pitchMode];
      const computedPitch =
        pitchMode === "normal"
          ? activeBot.pitch || 1.0
          : preset?.pitch ?? activeBot.pitch ?? 1.0;

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleanLine);
        if (chosenVoice) {
          utter.voice = chosenVoice;
        }
        utter.rate = Math.min(10, Math.max(0.1, activeBot.rate || 1.0));
        utter.pitch = Math.min(2, Math.max(0.1, computedPitch));

        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => {
          setIsSpeaking(false);
          if (typeof onDone === "function") onDone();
        };
        utter.onerror = () => {
          setIsSpeaking(false);
          if (typeof onDone === "function") onDone();
        };

        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
        if (typeof onDone === "function") onDone();
      }
    },
    [stopListening, voiceEnabled, selectedAssistant, availableVoices, pitchMode]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopCameraStream();
      exitFullscreenSafe();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopListening, stopCameraStream, exitFullscreenSafe]);

  const fetchVivas = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const studentId = resolveStudentId();
      const [availRes, histRes] = await Promise.allSettled([
        api.get("/api/student/viva/available", {
          params: studentId ? { studentId, student_id: studentId } : {},
        }),
        api.get("/api/student/viva/history", {
          params: studentId ? { studentId, student_id: studentId } : {},
        }),
      ]);

      if (availRes.status !== "fulfilled") {
        throw availRes.reason;
      }

      const doneIds = new Set();
      if (histRes.status === "fulfilled") {
        const histRows = Array.isArray(histRes.value.data?.history)
          ? histRes.value.data.history
          : Array.isArray(histRes.value.data?.attempts)
          ? histRes.value.data.attempts
          : Array.isArray(histRes.value.data?.vivas)
          ? histRes.value.data.vivas
          : [];
        histRows.forEach((h) => {
          const vid = h?.viva_id ?? h?.vivaId ?? h?.id;
          const st = String(h?.status || "").toLowerCase();
          if (
            vid &&
            (!st || ["completed", "submitted", "evaluated"].includes(st))
          ) {
            doneIds.add(String(vid));
          }
        });
      }
      setCompletedVivaIds(Array.from(doneIds));

      const rawList = Array.isArray(availRes.value.data?.vivas)
        ? availRes.value.data.vivas
        : [];
      const cleanList = rawList
        .filter(isVivaAvailable)
        .map((row) => {
          const norm = normalizeAvailableViva(row);
          if (!norm) return null;
          const matchedDone = doneIds.has(String(norm.id));
          return {
            ...norm,
            alreadyAttempted: norm.alreadyAttempted || matchedDone,
          };
        })
        .filter((v) => v && v.id !== undefined && v.id !== null);

      setVivas(cleanList);
    } catch (err) {
      setErrorMsg(extractApiError(err, "Unable to fetch available vivas."));
    } finally {
      setLoading(false);
    }
  }, [resolveStudentId]);

  useEffect(() => {
    fetchVivas();
  }, [fetchVivas]);

  const subjects = useMemo(() => {
    const set = new Set();
    vivas.forEach((v) => v.subject && set.add(v.subject));
    return ["ALL", ...Array.from(set)];
  }, [vivas]);

  const filteredVivas = useMemo(() => {
    if (selectedSubject === "ALL") return vivas;
    return vivas.filter(
      (v) => String(v.subject).toLowerCase() === selectedSubject.toLowerCase()
    );
  }, [vivas, selectedSubject]);

  const runCheckPopupSequence = useCallback(async () => {
    setCheckPopupError("");
    setAllChecksTicked(false);
    setCheckSteps({
      internet: "checking",
      camera: "idle",
      mic: "idle",
    });

    await new Promise((r) => setTimeout(r, 350));
    const online =
      typeof navigator === "undefined" ? true : navigator.onLine !== false;
    if (!online) {
      setCheckSteps({ internet: "fail", camera: "idle", mic: "idle" });
      setCheckPopupError("No internet connection.");
      return false;
    }
    setCheckSteps({ internet: "done", camera: "checking", mic: "idle" });

    await new Promise((r) => setTimeout(r, 350));
    const camOk = await attachCameraStream();
    if (!camOk) {
      setCheckSteps({ internet: "done", camera: "fail", mic: "idle" });
      setCheckPopupError("Camera permission denied.");
      return false;
    }
    setCheckSteps({ internet: "done", camera: "done", mic: "checking" });

    await new Promise((r) => setTimeout(r, 350));
    const micOk = await requestMicPermissionAndUnlockVoice();
    if (!micOk) {
      setCheckSteps({ internet: "done", camera: "done", mic: "fail" });
      setCheckPopupError("Microphone permission denied.");
      return false;
    }

    setCheckSteps({ internet: "done", camera: "done", mic: "done" });
    setAllChecksTicked(true);
    return true;
  }, [attachCameraStream, requestMicPermissionAndUnlockVoice]);

  const openCheckPopupForViva = useCallback(
    async (vivaObj) => {
      if (!vivaObj || vivaObj.alreadyAttempted) return;
      setPendingStartViva(vivaObj);
      setCheckPopupOpen(true);
      await runCheckPopupSequence();
    },
    [runCheckPopupSequence]
  );

  const fetchNextVivaQuestionFromApi = useCallback(
    async (currentAttemptId, studentId) => {
      let lastErr = null;
      for (const buildUrl of NEXT_QUESTION_ROUTES) {
        const url = buildUrl(currentAttemptId);
        try {
          const res = await api.get(url, {
            params: { studentId, student_id: studentId },
          });
          return res.data || {};
        } catch (err) {
          lastErr = err;
          const status = Number(err?.response?.status);
          if (status !== 404) {
            throw err;
          }
        }
      }
      throw lastErr || new Error("Next question route not found.");
    },
    []
  );

  const applyNextQuestionPayload = useCallback(
    (nextData, fallbackNextNum, fallbackTopic) => {
      const totalConfiguredQ =
        Number(activeViva?.total_questions ?? activeViva?.totalQuestions) || 5;

      const nextQText = String(
        nextData?.question ??
          nextData?.nextQuestion ??
          nextData?.next_question ??
          ""
      ).trim();

      if (nextData?.completed === true || !nextQText) {
        setSessionDone(true);
        setPendingNextRetry(null);
        speakSingleLine("All questions completed. Click Submit Viva.", null);
        return;
      }

      const nextQNum =
        Number(nextData?.questionNumber ?? nextData?.question_number) ||
        fallbackNextNum;
      const nextTopic = String(
        nextData?.topic ?? nextData?.topicName ?? fallbackTopic ?? ""
      ).trim();

      setPendingNextRetry(null);
      setVivaError("");
      setQuestionNumber(nextQNum);
      setCurrentTopic(nextTopic);
      setCurrentQuestion(nextQText);

      // Speak only the new question once (no duplicate prefix)
      speakSingleLine(`Question ${nextQNum}: ${nextQText}`, () => {
        if (typeof startListeningRef.current === "function") {
          startListeningRef.current();
        }
      });
    },
    [activeViva, speakSingleLine]
  );

  const handleRetryNextQuestion = useCallback(async () => {
    if (!pendingNextRetry || isGenerating) return;
    setIsGenerating(true);
    setVivaError("");
    try {
      const nextData = await fetchNextVivaQuestionFromApi(
        pendingNextRetry.attemptId,
        pendingNextRetry.studentId
      );
      applyNextQuestionPayload(
        nextData,
        pendingNextRetry.nextNum,
        pendingNextRetry.topic
      );
    } catch (err) {
      setVivaError(extractApiError(err, "Next question route not found."));
    } finally {
      setIsGenerating(false);
    }
  }, [
    pendingNextRetry,
    isGenerating,
    fetchNextVivaQuestionFromApi,
    applyNextQuestionPayload,
  ]);

  const submitAllToBackend = useCallback(
    async (vivaObj, currentAttemptId, spokenClosing = "") => {
      if (isSubmitting) return;

      const studentId = resolveStudentId();
      if (!studentId || !currentAttemptId) {
        setVivaError("Invalid student or attempt ID");
        return;
      }

      setIsSubmitting(true);
      setVivaError("");
      setPendingNextRetry(null);
      stopListening();

      try {
        const res = await api.post(
          `/api/student/viva/attempt/${currentAttemptId}/submit`,
          {
            studentId,
            student_id: studentId,
          },
          {
            params: { studentId, student_id: studentId },
          }
        );

        if (res.data?.success === false) {
          throw new Error(res.data.message || "Viva submission failed");
        }

        setFinalReport(res.data);
        setSubmitSuccess(true);
        setSessionDone(true);
        setShowSubmitConfirm(false);
        stopCameraStream();
        exitFullscreenSafe();

        setCompletedVivaIds((prev) =>
          prev.includes(String(vivaObj.id))
            ? prev
            : [...prev, String(vivaObj.id)]
        );

        const doneMsg = spokenClosing
          ? `${spokenClosing} Viva submitted. Total score ${res.data?.totalScore ?? 0} out of ${res.data?.maxScore ?? 0}.`
          : `Viva submitted. Total score ${res.data?.totalScore ?? 0} out of ${res.data?.maxScore ?? 0}.`;
        speakSingleLine(doneMsg, null);
      } catch (err) {
        setVivaError(extractApiError(err, "Failed to submit viva."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      resolveStudentId,
      stopListening,
      stopCameraStream,
      exitFullscreenSafe,
      speakSingleLine,
    ]
  );

  const launchVivaAfterPopup = useCallback(async () => {
    const vivaToStart = pendingStartViva;
    if (!vivaToStart || vivaToStart.alreadyAttempted) return;

    const studentId = resolveStudentId();
    if (!studentId) {
      setCheckPopupError("Invalid student ID.");
      return;
    }

    setCheckPopupOpen(false);
    setErrorMsg("");
    setVivaError("");
    setPendingNextRetry(null);
    setIsGenerating(true);
    setTotalScoreSoFar(0);

    setProctorWarning("");
    setTerminatedByProctor(false);
    setSubmitSuccess(false);
    setSessionDone(false);
    setFinalReport(null);
    setShowSubmitConfirm(false);

    switchCountRef.current = 0;
    photosCapturedRef.current = 0;

    setQaPairs([]);
    setQuestionNumber(1);
    committedSpeechRef.current = "";
    setAnswerText("");
    setLiveTranscript("");

    enterFullscreenSafe();

    try {
      const startRes = await api.post(
        `/api/student/viva/${vivaToStart.id}/start`,
        {
          studentId,
          student_id: studentId,
        },
        {
          params: { studentId, student_id: studentId },
        }
      );

      const data = startRes.data || {};
      const resolvedAttemptId = Number(data.attemptId || data.attempt_id);

      if (!resolvedAttemptId || !data.question) {
        throw new Error("First question or attempt ID missing.");
      }

      const totalQ =
        Number(data.totalQuestions ?? data.total_questions) ||
        vivaToStart.total_questions;
      const qMax = resolveQuestionMaxScore(
        { ...vivaToStart, ...data, ...(data.viva || {}) },
        totalQ
      );
      const dynamicDurationSec = resolveDynamicDurationSeconds({
        ...vivaToStart,
        ...data,
        ...(data.viva || {}),
        ...(data.attempt || {}),
      });

      const startedViva = {
        ...vivaToStart,
        total_questions: totalQ,
        questionMaxScore: qMax,
        totalMaxScore: Math.round(qMax * totalQ * 100) / 100,
        durationSeconds: dynamicDurationSec,
      };

      const q1 = Number(data.questionNumber ?? data.question_number ?? 1) || 1;
      setActiveViva(startedViva);
      setAttemptId(resolvedAttemptId);
      setQuestionNumber(q1);
      setCurrentTopic(data.topic || data.topicName || data.topic_name || "");
      setCurrentQuestion(data.question);

      speakSingleLine(`Question ${q1}: ${data.question}`, () => {
        if (typeof startListeningRef.current === "function") {
          startListeningRef.current();
        }
      });
    } catch (err) {
      exitFullscreenSafe();
      setErrorMsg(extractApiError(err, "Unable to start viva."));
    } finally {
      setIsGenerating(false);
    }
  }, [
    pendingStartViva,
    resolveStudentId,
    enterFullscreenSafe,
    exitFullscreenSafe,
    speakSingleLine,
  ]);

  const handleSaveAndNextQuestion = useCallback(async () => {
    if (
      !activeViva ||
      !attemptId ||
      advancingRef.current ||
      isGenerating ||
      isSubmitting ||
      sessionDone ||
      submitSuccess
    ) {
      return;
    }

    const studentId = resolveStudentId();
    if (!studentId) {
      setVivaError("Invalid student or attempt ID");
      return;
    }

    advancingRef.current = true;
    setIsGenerating(true);
    setVivaError("");
    setPendingNextRetry(null);
    stopListening();

    const spokenAnswer = String(answerRef.current || "").trim();
    const submittedAnswer = spokenAnswer || "[Skipped / No answer]";

    const totalConfiguredQ =
      Number(activeViva.total_questions ?? activeViva.totalQuestions) || 5;

    try {
      const ansRes = await api.post(
        `/api/student/viva/attempt/${attemptId}/answer`,
        {
          studentId,
          student_id: studentId,
          questionNumber,
          question_number: questionNumber,
          topicName: currentTopic,
          question: currentQuestion,
          answer: submittedAnswer,
        },
        {
          params: { studentId, student_id: studentId },
        }
      );

      const ansData = ansRes.data || {};
      const evalObj = ansData.evaluation || {
        score: 0,
        maxScore: activeQuestionMaxScore,
        feedback: "",
        expectedAnswer: "",
        isCorrect: false,
      };

      const earned = Number(evalObj.score ?? 0) || 0;
      setTotalScoreSoFar((prev) => Math.round((prev + earned) * 100) / 100);

      setQaPairs((prev) => [
        ...prev,
        {
          questionNumber,
          topicName: currentTopic,
          question: currentQuestion,
          answer: submittedAnswer,
          evaluation: evalObj,
        },
      ]);

      committedSpeechRef.current = "";
      setAnswerText("");
      setLiveTranscript("");

      const teacherSpeech = buildTeacherEvalSpeech(
        evalObj,
        questionNumber,
        activeQuestionMaxScore,
        submittedAnswer
      );

      const hasNextAvailable =
        ansData.nextQuestionAvailable === true ||
        (ansData.nextQuestionAvailable === undefined &&
          questionNumber < totalConfiguredQ);

      if (!hasNextAvailable || questionNumber >= totalConfiguredQ) {
        setSessionDone(true);
        speakSingleLine(
          `${teacherSpeech} All questions done. Click Submit Viva.`,
          null
        );
        return;
      }

      // Speak teacher remark once, then fetch and speak next question once
      speakSingleLine(teacherSpeech, async () => {
        try {
          const nextData = await fetchNextVivaQuestionFromApi(
            attemptId,
            studentId
          );
          applyNextQuestionPayload(nextData, questionNumber + 1, currentTopic);
        } catch (nextErr) {
          const nextErrMsg = extractApiError(
            nextErr,
            "Next question route not found."
          );
          setVivaError(nextErrMsg);
          setPendingNextRetry({
            attemptId,
            studentId,
            nextNum: questionNumber + 1,
            topic: currentTopic,
          });
        }
      });
    } catch (err) {
      setVivaError(extractApiError(err, "Failed to evaluate answer."));
    } finally {
      setIsGenerating(false);
      advancingRef.current = false;
    }
  }, [
    activeViva,
    attemptId,
    isGenerating,
    isSubmitting,
    sessionDone,
    submitSuccess,
    resolveStudentId,
    stopListening,
    questionNumber,
    currentTopic,
    currentQuestion,
    activeQuestionMaxScore,
    fetchNextVivaQuestionFromApi,
    applyNextQuestionPayload,
    speakSingleLine,
  ]);

  useEffect(() => {
    timeUpHandlerRef.current = () => {
      if (!sessionDone) {
        handleSaveAndNextQuestion();
      } else {
        submitAllToBackend(activeViva, attemptId, "Time is up.");
      }
    };
  }, [
    sessionDone,
    handleSaveAndNextQuestion,
    submitAllToBackend,
    activeViva,
    attemptId,
  ]);

  useEffect(() => {
    if (!activeViva || !attemptId || submitSuccess || terminatedByProctor) {
      return;
    }

    const registerViolation = () => {
      const now = Date.now();
      if (now - lastSwitchTsRef.current < 1500) return;
      lastSwitchTsRef.current = now;
      switchCountRef.current += 1;

      if (switchCountRef.current >= 3) {
        setTerminatedByProctor(true);
        stopListening();
        submitAllToBackend(
          activeViva,
          attemptId,
          "Session ended due to repeated screen switch."
        );
      } else {
        setProctorWarning(
          `Warning ${switchCountRef.current}/2: Stay on this screen.`
        );
      }
    };

    const onVisibility = () => {
      if (document.hidden) registerViolation();
    };
    const onBlur = () => registerViolation();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    activeViva,
    attemptId,
    submitSuccess,
    terminatedByProctor,
    stopListening,
    submitAllToBackend,
  ]);

  const handleBackToList = () => {
    stopListening();
    stopCameraStream();
    exitFullscreenSafe();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setActiveViva(null);
    setPendingStartViva(null);
    setCheckPopupOpen(false);
    setAttemptId(null);
    setQaPairs([]);
    setTotalScoreSoFar(0);
    setFinalReport(null);
    setSessionDone(false);
    setSubmitSuccess(false);
    setShowSubmitConfirm(false);
    setVivaError("");
    setPendingNextRetry(null);
    fetchVivas();
  };

  const displayedQuestionNum = sessionDone
    ? activeViva?.total_questions || questionNumber
    : Math.min(questionNumber, activeViva?.total_questions || questionNumber);

  const renderCheckIcon = (state) => {
    if (state === "done") return "✓";
    if (state === "checking") return "•••";
    if (state === "fail") return "✕";
    return "•";
  };

  return (
    <div
      className={`sv-fullscreen-shell ${isLiveDarkScreen ? "sv-dark-live" : ""}`}
      data-student-name={studentName || ""}
      data-student-class={studentClass || ""}
    >
      <style>{FULLSCREEN_VIVA_CSS}</style>

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          position: "fixed",
          width: "1px",
          height: "1px",
          opacity: 0,
          pointerEvents: "none",
        }}
      />

      {/* SYSTEM CHECK POPUP */}
      {checkPopupOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(2, 6, 23, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 100000,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "430px",
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: "16px",
              padding: "22px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
              boxSizing: "border-box",
            }}
          >
            <h2 style={{ margin: "0 0 6px", fontSize: "19px", fontWeight: 800 }}>
              System Check
            </h2>
            <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#475569" }}>
              Checking internet, camera, and microphone before starting viva.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {[
                { key: "internet", label: "Internet Connection" },
                { key: "camera", label: "Camera ON" },
                { key: "mic", label: "Microphone Allowed" },
              ].map((row) => {
                const st = checkSteps[row.key];
                const isDone = st === "done";
                const isFail = st === "fail";
                return (
                  <div
                    key={row.key}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "11px 14px",
                      borderRadius: "11px",
                      background: isDone
                        ? "#ecfdf5"
                        : isFail
                        ? "#fef2f2"
                        : "#f8fafc",
                      border: isDone
                        ? "1px solid #6ee7b7"
                        : isFail
                        ? "1px solid #fca5a5"
                        : "1px solid #e2e8f0",
                      fontWeight: 700,
                      fontSize: "14px",
                    }}
                  >
                    <span>{row.label}</span>
                    <span
                      style={{
                        color: isDone
                          ? "#047857"
                          : isFail
                          ? "#b91c1c"
                          : "#4f46e5",
                      }}
                    >
                      {st === "checking"
                        ? "Checking..."
                        : `${renderCheckIcon(st)} ${
                            isDone ? "Ready" : isFail ? "Failed" : ""
                          }`}
                    </span>
                  </div>
                );
              })}
            </div>

            {checkPopupError && (
              <div
                style={{
                  marginTop: "12px",
                  fontSize: "12.5px",
                  fontWeight: 700,
                  color: "#b91c1c",
                }}
              >
                {checkPopupError}
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                marginTop: "18px",
              }}
            >
              <button
                type="button"
                onClick={() => setCheckPopupOpen(false)}
                style={{
                  padding: "9px 14px",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              {!allChecksTicked ? (
                <button
                  type="button"
                  onClick={runCheckPopupSequence}
                  style={{
                    padding: "9px 16px",
                    borderRadius: "10px",
                    border: "none",
                    background: "#4f46e5",
                    color: "#ffffff",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Retry Check
                </button>
              ) : (
                <button
                  type="button"
                  onClick={launchVivaAfterPopup}
                  style={{
                    padding: "9px 18px",
                    borderRadius: "10px",
                    border: "none",
                    background: "#059669",
                    color: "#ffffff",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Confirm Start Viva →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="sv-fullscreen-inner">
        {/* FULL DARK SCREEN: QUESTION, SCORE, USER ANSWER & BUTTONS */}
        {isLiveDarkScreen ? (
          <div
            style={{
              background: "#0c1224",
              border: "1px solid #253c60",
              borderRadius: "16px",
              padding: "22px",
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "16px",
              }}
            >
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 800,
                  padding: "5px 12px",
                  borderRadius: "999px",
                  background: "#1e293b",
                  color: "#93c5fd",
                }}
              >
                Q.{displayedQuestionNum} / {activeViva.total_questions}
              </span>

              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 800,
                  padding: "5px 14px",
                  borderRadius: "999px",
                  background: "#064e3b",
                  color: "#6ee7b7",
                }}
              >
                Score: {totalScoreSoFar} / {activeTotalMaxScore}
              </span>
            </div>

            {proctorWarning && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: "10px",
                  background: "#451a03",
                  border: "1px solid #f59e0b",
                  color: "#fde68a",
                  fontSize: "13px",
                  fontWeight: 700,
                  marginBottom: "14px",
                }}
              >
                {proctorWarning}
              </div>
            )}

            <div
              style={{
                padding: "18px",
                borderRadius: "12px",
                background: "#111936",
                border: "1px solid #26335e",
                fontSize: "18px",
                fontWeight: 700,
                lineHeight: 1.5,
                color: "#f8fafc",
                marginBottom: "16px",
              }}
            >
              {sessionDone
                ? `All ${activeViva.total_questions} questions completed. Click Submit Viva.`
                : isGenerating
                ? "Checking answer..."
                : `Q.${questionNumber}: ${currentQuestion}`}
            </div>

            {!sessionDone && (
              <div>
                <textarea
                  rows={4}
                  value={answerText}
                  disabled={isGenerating || isSubmitting}
                  onChange={(e) => {
                    committedSpeechRef.current = e.target.value;
                    setAnswerText(e.target.value);
                  }}
                  placeholder="Speak into mic or type your answer..."
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "12px",
                    borderRadius: "10px",
                    border: "1px solid #334155",
                    background: "#070b16",
                    color: "#f8fafc",
                    fontSize: "15px",
                  }}
                />
                {liveTranscript && (
                  <div
                    style={{
                      marginTop: "6px",
                      fontSize: "12.5px",
                      color: "#94a3b8",
                    }}
                  >
                    {liveTranscript}
                  </div>
                )}
              </div>
            )}

            {vivaError && (
              <div
                style={{
                  marginTop: "10px",
                  fontSize: "13px",
                  fontWeight: 700,
                  color: "#fca5a5",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "10px",
                }}
              >
                <span>{vivaError}</span>
                {pendingNextRetry && (
                  <button
                    type="button"
                    onClick={handleRetryNextQuestion}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: "1px solid #f87171",
                      background: "#7f1d1d",
                      color: "#ffffff",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Retry Next
                  </button>
                )}
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                gap: "10px",
                marginTop: "16px",
              }}
            >
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {!sessionDone && (
                  <>
                    <button
                      type="button"
                      disabled={isGenerating || isSubmitting || isSpeaking}
                      onClick={() =>
                        isListening ? stopListening() : startListening()
                      }
                      style={{
                        padding: "10px 16px",
                        borderRadius: "10px",
                        border: "1px solid #334155",
                        background: "#1e293b",
                        color: "#f8fafc",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {isListening ? "Stop Mic" : "Start Mic"}
                    </button>

                    <button
                      type="button"
                      disabled={
                        isGenerating || isSubmitting || !currentQuestion
                      }
                      onClick={() =>
                        speakSingleLine(
                          `Question ${questionNumber}: ${currentQuestion}`,
                          startListening
                        )
                      }
                      style={{
                        padding: "10px 16px",
                        borderRadius: "10px",
                        border: "1px solid #334155",
                        background: "#1e293b",
                        color: "#f8fafc",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Speak Question
                    </button>
                  </>
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {!sessionDone ? (
                  <button
                    type="button"
                    disabled={isGenerating || isSubmitting}
                    onClick={handleSaveAndNextQuestion}
                    style={{
                      padding: "10px 20px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#4f46e5",
                      color: "#ffffff",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {isGenerating ? "Checking..." : "Save & Next"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowSubmitConfirm(true)}
                    style={{
                      padding: "10px 20px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#059669",
                      color: "#ffffff",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {isSubmitting ? "Submitting..." : "Submit Viva"}
                  </button>
                )}
              </div>
            </div>

            {showSubmitConfirm && (
              <div
                style={{
                  marginTop: "14px",
                  padding: "14px",
                  borderRadius: "10px",
                  background: "#111936",
                  border: "1px solid #334155",
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: "8px" }}>
                  Submit viva now?
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      submitAllToBackend(activeViva, attemptId)
                    }
                    style={{
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#059669",
                      color: "#ffffff",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Confirm Submit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSubmitConfirm(false)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "1px solid #475569",
                      background: "#1e293b",
                      color: "#f8fafc",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : submitSuccess && finalReport ? (
          /* FINAL REPORT AFTER SUBMISSION */
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: "14px",
              padding: "20px",
              boxSizing: "border-box",
            }}
          >
            <h2 style={{ marginTop: 0, fontSize: "21px", fontWeight: 800 }}>
              Viva Submitted Successfully
            </h2>
            <p style={{ fontSize: "15px" }}>
              Total Score:{" "}
              <strong>
                {finalReport.totalScore ?? totalScoreSoFar} /{" "}
                {finalReport.maxScore ?? activeTotalMaxScore}
              </strong>
            </p>
            {finalReport.overallFeedback && (
              <p style={{ color: "#334155" }}>{finalReport.overallFeedback}</p>
            )}

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                marginTop: "14px",
              }}
            >
              {qaPairs.map((item) => (
                <div
                  key={item.questionNumber}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div style={{ fontWeight: 700 }}>
                    Q.{item.questionNumber}: {item.question}
                  </div>
                  <div
                    style={{
                      fontSize: "13px",
                      color: "#334155",
                      marginTop: "4px",
                    }}
                  >
                    Answer: {item.answer}
                  </div>
                  <div
                    style={{
                      fontSize: "12.5px",
                      fontWeight: 700,
                      marginTop: "4px",
                    }}
                  >
                    Score: {item.evaluation?.score ?? 0} /{" "}
                    {item.evaluation?.maxScore ?? activeQuestionMaxScore}
                    {item.evaluation?.feedback
                      ? ` • ${item.evaluation.feedback}`
                      : ""}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleBackToList}
              style={{
                marginTop: "18px",
                padding: "10px 18px",
                borderRadius: "10px",
                border: "none",
                background: "#4f46e5",
                color: "#ffffff",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Back to Vivas
            </button>
          </div>
        ) : (
          /* SETUP & VIVA SELECTION */
          <>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                padding: "16px 20px",
                borderRadius: "14px",
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                marginBottom: "16px",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "3px 10px",
                    borderRadius: "999px",
                    background: "#e0e7ff",
                    color: "#3730a3",
                  }}
                >
                  {!assistantStepDone
                    ? "STEP 1 • SELECT YOUR VIVA TEACHER"
                    : "STUDENT VIVA"}
                </span>
                <h1
                  style={{
                    margin: "6px 0 2px",
                    fontSize: "21px",
                    fontWeight: 800,
                    color: "#0f172a",
                  }}
                >
                  {!assistantStepDone
                    ? "SELECT YOUR VIVA TEACHER"
                    : "Available Viva Sessions"}
                </h1>
                <p style={{ margin: 0, fontSize: "13px", color: "#475569" }}>
                  Examiner: {selectedAssistant.name} ({selectedAssistant.badge})
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <select
                  aria-label="Voice Pitch"
                  value={pitchMode}
                  onChange={(e) => setPitchMode(e.target.value)}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    fontWeight: 700,
                    fontSize: "12.5px",
                    cursor: "pointer",
                  }}
                >
                  <option value="low">Low Pitch</option>
                  <option value="normal">Normal Pitch</option>
                  <option value="high">High Pitch</option>
                </select>

                {assistantStepDone && (
                  <button
                    type="button"
                    onClick={() => setAssistantStepDone(false)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "10px",
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Change Assistant
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "10px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {voiceEnabled ? "Voice On" : "Voice Muted"}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  padding: "12px 16px",
                  borderRadius: "12px",
                  background: "#fef2f2",
                  border: "1px solid #fca5a5",
                  color: "#991b1b",
                  fontWeight: 700,
                  marginBottom: "14px",
                }}
              >
                {errorMsg}
              </div>
            )}

            {!assistantStepDone ? (
              <div
                style={{
                  width: "100%",
                  maxWidth: "820px",
                  margin: "0 auto",
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "16px",
                  padding: "20px",
                  boxSizing: "border-box",
                }}
              >
                <h2
                  style={{
                    margin: "0 0 6px",
                    fontSize: "19px",
                    fontWeight: 800,
                    color: "#0f172a",
                  }}
                >
                  Choose the Viva Assistant
                </h2>
                <p
                  style={{
                    margin: "0 0 16px",
                    fontSize: "13px",
                    color: "#475569",
                  }}
                >
                  Pick a male or female 3D examiner and test voice pitch.
                </p>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  {VIVA_ASSISTANTS.map((bot) => {
                    const isSelected = bot.id === selectedAssistantId;
                    return (
                      <div
                        key={bot.id}
                        onClick={() => setSelectedAssistantId(bot.id)}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                          padding: "12px 16px",
                          borderRadius: "14px",
                          border: isSelected
                            ? "2px solid #4f46e5"
                            : "1px solid #e2e8f0",
                          background: isSelected ? "#eef2ff" : "#f8fafc",
                          cursor: "pointer",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "14px",
                          }}
                        >
                          <AssistantAvatarCardArt
                            assistant={bot}
                            size={72}
                            isSpeaking={
                              isSpeaking && selectedAssistantId === bot.id
                            }
                          />
                          <div>
                            <div
                              style={{
                                fontSize: "16px",
                                fontWeight: 800,
                                color: "#0f172a",
                              }}
                            >
                              {bot.name}
                            </div>
                            <div
                              style={{
                                fontSize: "12.5px",
                                color: "#475569",
                                marginTop: "2px",
                              }}
                            >
                              {bot.badge} •{" "}
                              {bot.gender === "male"
                                ? "Male Voice"
                                : "Female Voice"}
                            </div>
                          </div>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedAssistantId(bot.id);
                              speakSingleLine(
                                `Hello, I am ${bot.name}. Let's begin your viva.`,
                                null,
                                bot
                              );
                            }}
                            style={{
                              padding: "7px 12px",
                              borderRadius: "9px",
                              border: "1px solid #cbd5e1",
                              background: "#ffffff",
                              fontWeight: 700,
                              fontSize: "12px",
                              cursor: "pointer",
                            }}
                          >
                            Test Voice
                          </button>
                          <span
                            style={{
                              padding: "6px 12px",
                              borderRadius: "999px",
                              fontSize: "12px",
                              fontWeight: 700,
                              background: isSelected ? "#4f46e5" : "#e2e8f0",
                              color: isSelected ? "#ffffff" : "#334155",
                            }}
                          >
                            {isSelected ? "Selected" : "Choose"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ marginTop: "18px", textAlign: "right" }}>
                  <button
                    type="button"
                    onClick={() => setAssistantStepDone(true)}
                    style={{
                      padding: "11px 22px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#4f46e5",
                      color: "#ffffff",
                      fontWeight: 800,
                      fontSize: "14px",
                      cursor: "pointer",
                    }}
                  >
                    Continue with {selectedAssistant.name} →
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: "flex",
                    gap: "8px",
                    flexWrap: "wrap",
                    marginBottom: "14px",
                  }}
                >
                  {subjects.map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setSelectedSubject(subj)}
                      style={{
                        padding: "8px 14px",
                        borderRadius: "10px",
                        border: "1px solid #cbd5e1",
                        background:
                          selectedSubject === subj ? "#4f46e5" : "#ffffff",
                        color:
                          selectedSubject === subj ? "#ffffff" : "#0f172a",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {subj === "ALL" ? "All Subjects" : subj}
                    </button>
                  ))}
                </div>

                {loading ? (
                  <div
                    style={{
                      padding: "20px",
                      background: "#ffffff",
                      borderRadius: "14px",
                    }}
                  >
                    Loading vivas...
                  </div>
                ) : filteredVivas.length === 0 ? (
                  <div
                    style={{
                      padding: "20px",
                      background: "#ffffff",
                      borderRadius: "14px",
                    }}
                  >
                    No vivas available.
                  </div>
                ) : (
                  <div className="sv-viva-grid">
                    {filteredVivas.map((v) => {
                      const isDone =
                        v.alreadyAttempted ||
                        completedVivaIds.includes(String(v.id));

                      return (
                        <div
                          key={v.id}
                          style={{
                            padding: "18px",
                            borderRadius: "14px",
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: "12px",
                            }}
                          >
                            <strong>{v.subject}</strong>
                            <span>{v.difficulty}</span>
                          </div>
                          <h3
                            style={{
                              margin: "10px 0 6px",
                              fontSize: "17px",
                              fontWeight: 800,
                            }}
                          >
                            {v.title}
                          </h3>
                          <p
                            style={{
                              margin: "0 0 12px",
                              fontSize: "13px",
                              color: "#475569",
                            }}
                          >
                            {v.description ||
                              `${v.total_questions} Questions • Max ${v.totalMaxScore} Marks`}
                          </p>
                          <button
                            type="button"
                            disabled={isDone || isGenerating}
                            onClick={() => openCheckPopupForViva(v)}
                            style={{
                              width: "100%",
                              padding: "10px 14px",
                              borderRadius: "10px",
                              border: "none",
                              background: isDone ? "#cbd5e1" : "#4f46e5",
                              color: "#ffffff",
                              fontWeight: 700,
                              cursor: isDone ? "not-allowed" : "pointer",
                            }}
                          >
                            {isDone ? "Completed" : "Start Viva"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default StudentViva;