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

const isHindiSubjectViva = (vivaObj) => {
  const subj = String(vivaObj?.subject || "").toLowerCase();
  const title = String(vivaObj?.title || "").toLowerCase();
  return (
    subj.includes("hindi") ||
    subj.includes("sanskrit") ||
    title.includes("hindi")
  );
};

const isMathsSubjectViva = (vivaObj) => {
  const subj = String(vivaObj?.subject || "").toLowerCase();
  const title = String(vivaObj?.title || "").toLowerCase();
  return (
    subj.includes("math") ||
    subj.includes("ganit") ||
    title.includes("math")
  );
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

const GOOD_PRAISE_EN = [
  "Good job! You answered that part clearly and accurately.",
  "Nice work! Your explanation makes complete sense.",
  "Great answer! You hit the main point well.",
  "Well done! That was a thoughtful response.",
];

const IMPROVE_COACH_EN = [
  "You should focus directly on the core definition and give one clear example.",
  "You should explain the key rule a bit more clearly.",
  "Close, but you should state the exact concept first.",
  "You should keep your answer crisp and point-to-point.",
];

const GOOD_PRAISE_HI = [
  "बहुत अच्छे! आपने उत्तर स्पष्ट और सही तरीके से दिया है।",
  "शाबाश! आपकी व्याख्या बिल्कुल सही है।",
  "बहुत बढ़िया! आपने मुख्य बिंदु सही पकड़ लिया है।",
  "उत्तम! आपका उत्तर सटीक और स्पष्ट रहा।",
];

const IMPROVE_COACH_HI = [
  "आपको मुख्य परिभाषा और एक स्पष्ट उदाहरण के साथ उत्तर देना चाहिए।",
  "आपको संबंधित नियम को और थोड़ा स्पष्ट रूप से बताना चाहिए।",
  "काफी करीब हैं, लेकिन पहले सही नाम या नियम स्पष्ट करें।",
  "आपको उत्तर संक्षिप्त और विषय से जुड़ा रखना चाहिए।",
];

const pickVariedPhrase = (list, seedNum) => {
  if (!Array.isArray(list) || !list.length) return "";
  const idx = Math.abs(Number(seedNum) || 0) % list.length;
  return list[idx];
};

const buildTeacherEvalSpeech = (
  evalData,
  questionNumber,
  qMaxScore,
  submittedAnswer,
  isHindiMode
) => {
  const score = Number(evalData?.score ?? 0);
  const maxQ = Number(evalData?.maxScore ?? evalData?.max_score ?? qMaxScore ?? 10);
  const backendText = String(evalData?.feedback || "")
    .replace(/\bfeedback\b/gi, "")
    .trim();
  const expected = String(evalData?.expectedAnswer || evalData?.expected_answer || "").trim();

  const isBlank =
    !submittedAnswer ||
    String(submittedAnswer).startsWith("[") ||
    score <= 0;
  const ratio = maxQ > 0 ? score / maxQ : 0;
  const isStrong =
    !isBlank &&
    (evalData?.isCorrect === true || evalData?.is_correct === true || ratio >= 0.6);

  if (isHindiMode) {
    const scoreLine = `${maxQ} में से ${score} अंक।`;
    if (isStrong) {
      const praise =
        backendText || pickVariedPhrase(GOOD_PRAISE_HI, questionNumber);
      return `${scoreLine} ${praise}`.trim();
    }
    const coachLine =
      backendText || pickVariedPhrase(IMPROVE_COACH_HI, questionNumber);
    const hintLine = expected ? ` सही उत्तर है: ${expected}।` : "";
    return `${scoreLine} ${coachLine}${hintLine}`.trim();
  }

  const scoreLine = `${score} out of ${maxQ}.`;
  if (isStrong) {
    const praise =
      backendText || pickVariedPhrase(GOOD_PRAISE_EN, questionNumber);
    return `${scoreLine} ${praise}`.trim();
  }
  const coachLine =
    backendText || pickVariedPhrase(IMPROVE_COACH_EN, questionNumber);
  const hintLine = expected ? ` The right answer is ${expected}.` : "";
  return `${scoreLine} ${coachLine}${hintLine}`.trim();
};

const PITCH_PRESETS = {
  low: { label: "Low Pitch", pitch: 0.84 },
  normal: { label: "Normal Pitch", pitch: 1.0 },
  high: { label: "High Pitch", pitch: 1.22 },
};

const VIVA_ASSISTANTS = [
  {
    id: "aarav",
    name: "Prof. Aarav",
    gender: "male",
    badge: "Male Teacher • Calm Voice",
    accent: "#38bdf8",
    bgStart: "#0b132b",
    bgEnd: "#1d4ed8",
    hairColor: "#0f172a",
    skinColor: "#eab676",
    suitColor: "#1e40af",
    pitchPreset: "low",
    pitch: 0.85,
    rate: 0.96,
    voiceHints: ["rishi", "prabhat", "madhur", "male", "david", "guy", "mark", "daniel"],
  },
  {
    id: "ananya",
    name: "Prof. Ananya",
    gender: "female",
    badge: "Female Teacher • Warm Voice",
    accent: "#f472b6",
    bgStart: "#1e1b4b",
    bgEnd: "#9d174d",
    hairColor: "#1e1b4b",
    skinColor: "#f3c69f",
    suitColor: "#be185d",
    pitchPreset: "high",
    pitch: 1.18,
    rate: 0.98,
    voiceHints: ["swara", "heera", "priya", "female", "zira", "aria", "samantha", "veena"],
  },
  {
    id: "kabir",
    name: "Dr. Kabir",
    gender: "male",
    badge: "Senior Male Teacher • Deep Voice",
    accent: "#34d399",
    bgStart: "#052e16",
    bgEnd: "#0f766e",
    hairColor: "#1e293b",
    skinColor: "#d99b66",
    suitColor: "#047857",
    pitchPreset: "low",
    pitch: 0.78,
    rate: 0.94,
    voiceHints: ["david", "mark", "rishi", "prabhat", "male", "alex", "tom", "george"],
  },
  {
    id: "meera",
    name: "Dr. Meera",
    gender: "female",
    badge: "Academic Female Teacher • Clear Voice",
    accent: "#a78bfa",
    bgStart: "#2e1065",
    bgEnd: "#4c1d95",
    hairColor: "#090d16",
    skinColor: "#f7cfa8",
    suitColor: "#6d28d9",
    pitchPreset: "high",
    pitch: 1.1,
    rate: 1.0,
    voiceHints: ["aria", "veena", "heera", "swara", "female", "victoria", "karen", "moira"],
  },
];

const pickBrowserVoiceForAssistant = (
  assistant,
  availableVoices,
  preferHindi = false
) => {
  const list =
    Array.isArray(availableVoices) && availableVoices.length > 0
      ? availableVoices
      : typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis.getVoices() || []
      : [];

  if (!list.length) return null;

  const hints = assistant?.voiceHints || [];
  const genderTag = assistant?.gender || "male";

  if (preferHindi) {
    const hiVoices = list.filter((v) =>
      String(v.lang || "").toLowerCase().replace("_", "-").startsWith("hi")
    );
    const matchedHi = hiVoices.find((v) => {
      const n = String(v.name || "").toLowerCase();
      return hints.some((h) => n.includes(h));
    });
    if (matchedHi) return matchedHi;
    if (hiVoices.length >= 2) {
      return genderTag === "female"
        ? hiVoices[hiVoices.length - 1]
        : hiVoices[0];
    }
    return hiVoices[0] || null;
  }

  // Strictly English voices first so French/other languages are avoided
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
      if (langMatches.length >= 2) {
        return genderTag === "female"
          ? langMatches[langMatches.length - 1]
          : langMatches[0];
      }
      return langMatches[0];
    }
  }

  const hintAnywhere = pool.find((v) => {
    const n = String(v.name || "").toLowerCase();
    return hints.some((h) => n.includes(h));
  });
  if (hintAnywhere) return hintAnywhere;

  if (pool.length >= 2) {
    return genderTag === "female" ? pool[pool.length - 1] : pool[0];
  }

  return pool[0] || null;
};
const FULLSCREEN_VIVA_CSS = `
  .sv-fullscreen-shell {
    width: 100%;
    max-width: 100%;
    min-height: 100dvh;
    box-sizing: border-box;
    padding: 18px 22px;
    margin: 0;
    background: #060913;
    color: #f8fafc;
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
    background: #040711;
    color: #f8fafc;
    padding: 18px 16px 28px;
  }
  .sv-fullscreen-shell.sv-dark-live.sv-correct-theme {
    background: radial-gradient(circle at top, #06281e 0%, #040b14 65%);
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
  const [stepStage, setStepStage] = useState("select_teacher");
  const [pitchMode, setPitchMode] = useState("normal");
  const [availableVoices, setAvailableVoices] = useState([]);

  const [vivas, setVivas] = useState([]);
  const [completedVivaIds, setCompletedVivaIds] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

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
  const [lastEvalStatus, setLastEvalStatus] = useState(null);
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
  const activeVivaRef = useRef(null);

  activeAttemptRef.current = attemptId;
  questionNumRef.current = questionNumber;
  activeVivaRef.current = activeViva;

  const isHindiViva = useMemo(
    () => isHindiSubjectViva(activeViva),
    [activeViva]
  );
  const isMathsViva = useMemo(
    () => isMathsSubjectViva(activeViva),
    [activeViva]
  );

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

  const isCorrectDarkTheme = useMemo(() => {
    if (!lastEvalStatus) return false;
    return (
      lastEvalStatus.isCorrect === true ||
      Number(lastEvalStatus.score) >= Number(lastEvalStatus.maxScore) * 0.6
    );
  }, [lastEvalStatus]);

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

  useEffect(() => {
    if (activeViva && !submitSuccess) {
      enterFullscreenSafe();
    }
  }, [activeViva, submitSuccess, enterFullscreenSafe]);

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

const tabSwitchCountRef = useRef(0);

const logProctorEvent = (level, payload) => {
  const entry = {
    ...payload,
    timestamp: new Date().toISOString(),
  };
  if (level === "error") {
    console.error("[PROCTOR]", entry);
  } else if (level === "warn") {
    console.warn("[PROCTOR]", entry);
  } else {
    console.log("[PROCTOR]", entry);
  }
};

const isCanvasMostlyBlack = (ctx, width, height) => {
  try {
    const sampleSize = 24;
    const stepX = Math.max(1, Math.floor(width / sampleSize));
    const stepY = Math.max(1, Math.floor(height / sampleSize));
    const data = ctx.getImageData(0, 0, width, height).data;

    let darkPixels = 0;
    let total = 0;

    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const idx = (y * width + x) * 4;
        const luma =
          0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (luma < 10) darkPixels++;
        total++;
      }
    }

    return total > 0 && darkPixels / total > 0.96;
  } catch {
    return false;
  }
};

const isFrameBlankOrBlack = (ctx, width, height) => {
  if (isCanvasMostlyBlack(ctx, width, height)) {
    return true;
  }

  try {
    const sampleSize = 32;
    const stepX = Math.max(1, Math.floor(width / sampleSize));
    const stepY = Math.max(1, Math.floor(height / sampleSize));
    const imgData = ctx.getImageData(0, 0, width, height).data;

    let totalLuma = 0;
    let count = 0;
    const lumas = [];

    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const idx = (y * width + x) * 4;
        const luma =
          0.299 * imgData[idx] +
          0.587 * imgData[idx + 1] +
          0.114 * imgData[idx + 2];
        totalLuma += luma;
        lumas.push(luma);
        count++;
      }
    }

    if (!count) return true;
    const avgLuma = totalLuma / count;
    if (avgLuma < 7) return true;

    let varianceSum = 0;
    for (let i = 0; i < lumas.length; i++) {
      const diff = lumas[i] - avgLuma;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / lumas.length);

    return stdDev < 2.2;
  } catch {
    return false;
  }
};

const captureAndUploadSnapshot = useCallback(
  async (proctorMeta = {}) => {
    const durationMins = Number(
      activeVivaRef.current?.duration_minutes ??
        activeVivaRef.current?.duration ??
        15
    );
    const minTenTarget = Math.max(10, Number(activeTargetPhotos) || 10);
    const effectiveMaxPhotos = Math.max(
      minTenTarget,
      Math.ceil((Math.max(1, durationMins) * 60) / 20)
    );

    const currentAttId = activeAttemptRef.current;
    const studentId = resolveStudentId();
    const baseMeta = {
      studentId,
      attemptId: currentAttId,
      questionNumber: questionNumRef.current,
      photosCaptured: photosCapturedRef.current,
      effectiveMaxPhotos,
      reason: proctorMeta.reason || "interval_20s_check",
    };

    logProctorEvent("log", { event: "SNAPSHOT_CAPTURE_STARTED", ...baseMeta });

    if (photosCapturedRef.current >= effectiveMaxPhotos) {
      logProctorEvent("warn", {
        ...baseMeta,
        event: "SNAPSHOT_SKIPPED",
        skipReason: "MAX_PHOTOS_REACHED",
      });
      return;
    }

    if (!currentAttId || !studentId) {
      logProctorEvent("warn", {
        ...baseMeta,
        event: "SNAPSHOT_SKIPPED",
        skipReason: "MISSING_ATTEMPT_OR_STUDENT_ID",
      });
      return;
    }

    const videoEl = videoRef.current;
    if (
      !videoEl ||
      videoEl.readyState < 2 ||
      !videoEl.videoWidth ||
      !videoEl.videoHeight
    ) {
      logProctorEvent("warn", {
        ...baseMeta,
        event: "SNAPSHOT_SKIPPED",
        skipReason: "VIDEO_NOT_READY",
        readyState: videoEl?.readyState ?? null,
        videoWidth: videoEl?.videoWidth ?? 0,
        videoHeight: videoEl?.videoHeight ?? 0,
      });
      await attachCameraStream();
      return;
    }

    const rawW = videoEl.videoWidth;
    const rawH = videoEl.videoHeight;
    const maxWidth = 480;
    const scale = rawW > maxWidth ? maxWidth / rawW : 1;
    const width = Math.round(rawW * scale);
    const height = Math.round(rawH * scale);

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(videoEl, 0, 0, width, height);

    let isBlank = isFrameBlankOrBlack(ctx, width, height);
    if (isBlank) {
      await new Promise((r) => setTimeout(r, 400));
      ctx.drawImage(videoEl, 0, 0, width, height);
      isBlank = isFrameBlankOrBlack(ctx, width, height);
      if (isBlank) {
        logProctorEvent("warn", {
          ...baseMeta,
          event: "SNAPSHOT_SKIPPED",
          skipReason: "BLANK_OR_LOW_VARIANCE_FRAME",
        });
        return;
      }
    }

    const imageBase64 = canvas.toDataURL("image/jpeg", 0.55);
    if (!imageBase64 || !imageBase64.startsWith("data:image/jpeg;base64,")) {
      logProctorEvent("warn", {
        ...baseMeta,
        event: "SNAPSHOT_SKIPPED",
        skipReason: "INVALID_BASE64_IMAGE",
      });
      return;
    }

    photosCapturedRef.current += 1;

    const videoTrack = streamRef.current?.getVideoTracks?.()?.[0];
    const audioTrack = streamRef.current?.getAudioTracks?.()?.[0];

    const cheatingDetails = {
      reason: proctorMeta.reason || "interval_20s_check",
      tabSwitchCount:
        proctorMeta.tabSwitchCount ?? tabSwitchCountRef.current ?? 0,
      isTabHidden: document.hidden,
      isFullscreen: Boolean(document.fullscreenElement),
      cameraLive: Boolean(
        videoTrack &&
          videoTrack.readyState === "live" &&
          videoTrack.enabled &&
          !videoTrack.muted
      ),
      micActive: Boolean(
        audioTrack &&
          audioTrack.readyState === "live" &&
          audioTrack.enabled &&
          !audioTrack.muted
      ),
      capturedAt: new Date().toISOString(),
    };

    logProctorEvent("log", { event: "SNAPSHOT_UPLOAD_STARTED", ...baseMeta });

    try {
      await api.post(`/api/student/viva/attempt/${currentAttId}/snapshot`, {
        studentId,
        student_id: studentId,
        questionNumber: questionNumRef.current,
        imageBase64,
        proctorDetails: cheatingDetails,
        cheatingDetails,
      });
      logProctorEvent("log", {
        ...baseMeta,
        event: "SNAPSHOT_UPLOAD_SUCCESS",
        photosCaptured: photosCapturedRef.current,
      });
    } catch (err) {
      logProctorEvent("error", {
        ...baseMeta,
        event: "SNAPSHOT_UPLOAD_FAILED",
        status: err?.response?.status ?? null,
        errorMessage:
          err?.response?.data?.message || err?.message || "Unknown error",
      });
    }
  },
  [activeTargetPhotos, resolveStudentId, attachCameraStream]
);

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
  let initialTimeoutId = null;
  let photoIntervalId = null;

  const durationMins = Number(
    activeViva?.duration_minutes ?? activeViva?.duration ?? 15
  );
  const minTenTarget = Math.max(10, Number(activeTargetPhotos) || 10);
  const maxSessionPhotos = Math.max(
    minTenTarget,
    Math.ceil((Math.max(1, durationMins) * 60) / 20)
  );

  const startSnapshots = async () => {
    const camOk = await attachCameraStream();
    if (!camOk || cancelled) return;

    initialTimeoutId = setTimeout(() => {
      if (!cancelled && photosCapturedRef.current < maxSessionPhotos) {
        captureAndUploadSnapshot({
          reason: "viva_start_check",
          tabSwitchCount: tabSwitchCountRef.current,
        });
      }
    }, 3000);

    photoIntervalId = setInterval(() => {
      if (!cancelled && photosCapturedRef.current < maxSessionPhotos) {
        captureAndUploadSnapshot({
          reason: "interval_20s_check",
          tabSwitchCount: tabSwitchCountRef.current,
        });
      }
    }, 20000);
  };

  startSnapshots();

  return () => {
    cancelled = true;
    if (initialTimeoutId) clearTimeout(initialTimeoutId);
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

    const hindiMode = isHindiSubjectViva(activeVivaRef.current || activeViva);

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
    rec.lang = hindiMode ? "hi-IN" : "en-IN";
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

  const speakSingleLine = useCallback(
    (lineText, onDone = null, overrideAssistant = null, preferHindi = false) => {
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
      const chosenVoice = pickBrowserVoiceForAssistant(
        activeBot,
        voices,
        preferHindi
      );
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
          utter.lang = chosenVoice.lang || (preferHindi ? "hi-IN" : "en-IN");
        } else {
          utter.lang = preferHindi ? "hi-IN" : "en-IN";
        }
        utter.rate = Math.min(10, Math.max(0.1, activeBot.rate || 0.98));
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
          if (vid !== undefined && vid !== null && checkVivaAlreadyAttempted(h)) {
            doneIds.add(String(vid));
          }
        });
      }

      const rawList = Array.isArray(availRes.value.data?.vivas)
        ? availRes.value.data.vivas
        : Array.isArray(availRes.value.data)
        ? availRes.value.data
        : [];

      const normalized = rawList
        .filter(isVivaAvailable)
        .map(normalizeAvailableViva)
        .filter(Boolean)
        .map((item) => ({
          ...item,
          alreadyAttempted:
            item.alreadyAttempted || doneIds.has(String(item.id)),
        }));

      setVivas(normalized);
      setCompletedVivaIds(
        normalized
          .filter((item) => item.alreadyAttempted)
          .map((item) => String(item.id))
      );
    } catch (err) {
      setErrorMsg(extractApiError(err, "Unable to load available vivas."));
    } finally {
      setLoading(false);
    }
  }, [resolveStudentId]);

  useEffect(() => {
    fetchVivas();
  }, [fetchVivas]);

  const subjectOptions = useMemo(() => {
    const set = new Set();
    vivas.forEach((v) => {
      if (v.subject) set.add(v.subject);
    });
    return ["ALL", ...Array.from(set)];
  }, [vivas]);

  const filteredVivas = useMemo(() => {
    if (selectedSubject === "ALL") return vivas;
    return vivas.filter((v) => v.subject === selectedSubject);
  }, [vivas, selectedSubject]);

  const handleOpenSystemCheckPopup = (vivaItem) => {
    if (!vivaItem) return;
    if (
      vivaItem.alreadyAttempted ||
      completedVivaIds.includes(String(vivaItem.id))
    ) {
      setErrorMsg("You have already completed this viva.");
      return;
    }
    setPendingStartViva(vivaItem);
    setCheckSteps({
      internet: "idle",
      camera: "idle",
      mic: "idle",
    });
    setAllChecksTicked(false);
    setCheckPopupError("");
    setCheckPopupOpen(true);
  };

  const handleRunSequentialSystemCheck = async () => {
    setCheckPopupError("");
    setAllChecksTicked(false);

    setCheckSteps({ internet: "checking", camera: "idle", mic: "idle" });
    const onlineOk =
      typeof navigator === "undefined" ? true : Boolean(navigator.onLine);
    await new Promise((r) => setTimeout(r, 250));

    if (!onlineOk) {
      setCheckSteps({ internet: "failed", camera: "idle", mic: "idle" });
      setCheckPopupError(
        "No internet connection detected. Please connect to the internet and try again."
      );
      return;
    }
    setCheckSteps({ internet: "passed", camera: "checking", mic: "idle" });

    const camOk = await attachCameraStream();
    if (!camOk) {
      setCheckSteps({ internet: "passed", camera: "failed", mic: "idle" });
      setCheckPopupError(
        "Camera permission failed. Please allow camera access in your browser."
      );
      return;
    }
    setCheckSteps({ internet: "passed", camera: "passed", mic: "checking" });

    const micOk = await requestMicPermissionAndUnlockVoice();
    if (!micOk) {
      setCheckSteps({ internet: "passed", camera: "passed", mic: "failed" });
      setCheckPopupError(
        "Microphone permission failed. Please allow microphone access to speak answers."
      );
      return;
    }

    setCheckSteps({ internet: "passed", camera: "passed", mic: "passed" });
    setAllChecksTicked(true);
  };

  const startVivaSession = useCallback(
    async (vivaItem) => {
      if (!vivaItem) return;
      if (
        vivaItem.alreadyAttempted ||
        completedVivaIds.includes(String(vivaItem.id))
      ) {
        setErrorMsg("You have already attempted this viva.");
        return;
      }

      const studentId = resolveStudentId();
      if (!studentId) {
        setErrorMsg("Student login not found. Please log in again.");
        return;
      }

      const hindiMode = isHindiSubjectViva(vivaItem);
      const mathsMode = isMathsSubjectViva(vivaItem);

      setErrorMsg("");
      setVivaError("");
      setPendingNextRetry(null);
      setLastEvalStatus(null);
      setIsGenerating(true);
      setSubmitSuccess(false);
      setShowSubmitConfirm(false);
      setSessionDone(false);
      setFinalReport(null);
      setQaPairs([]);
      setTotalScoreSoFar(0);
      setAnswerText("");
      setLiveTranscript("");
      committedSpeechRef.current = "";
      answerRef.current = "";
      advancingRef.current = false;
      photosCapturedRef.current = 0;
      switchCountRef.current = 0;
      lastSwitchTsRef.current = 0;
      setProctorWarning("");
      setTerminatedByProctor(false);

      try {
        enterFullscreenSafe();

        const res = await api.post(`/api/student/viva/${vivaItem.id}/start`, {
          studentId,
          student_id: studentId,
          ...(mathsMode ? { mathsDirectAnswerOnly: true } : {}),
        });

        const data = res.data || {};
        const createdAttemptId = data.attemptId ?? data.attempt_id;
        if (!createdAttemptId) {
          throw new Error("Start response missing attemptId.");
        }

        const firstQText =
          data.question ??
          data.firstQuestion ??
          data.first_question ??
          "";
        if (!String(firstQText).trim()) {
          throw new Error("Start response missing first question.");
        }

        const totalQ =
          Number(data.totalQuestions ?? data.total_questions) ||
          vivaItem.total_questions ||
          5;
        const qMax = resolveQuestionMaxScore(
          { ...vivaItem, ...data },
          totalQ
        );
        const durationSec = resolveDynamicDurationSeconds({
          ...vivaItem,
          ...data,
        });
        const snapshotsCount = resolveSnapshotCount({ ...vivaItem, ...data });

        const hydratedViva = {
          ...vivaItem,
          total_questions: totalQ,
          questionMaxScore: qMax,
          totalMaxScore: Math.round(qMax * totalQ * 100) / 100,
          durationSeconds: durationSec,
          targetPhotos: snapshotsCount,
        };

        setActiveViva(hydratedViva);
        setAttemptId(createdAttemptId);
        setQuestionNumber(1);
        setCurrentTopic(
          data.topic ||
            data.currentTopic ||
            hydratedViva.topics?.[0] ||
            hydratedViva.subject
        );
        setCurrentQuestion(firstQText);

        setTimeout(() => {
          enterFullscreenSafe();
          attachCameraStream();
        }, 120);

        const greetingLine = hindiMode
          ? `नमस्ते ${studentName || "छात्र"}। मैं ${selectedAssistant.name} हूँ। प्रश्न एक: ${firstQText}`
          : `Hello ${studentName || "Student"}. I am ${selectedAssistant.name}. Question 1: ${firstQText}`;

        speakSingleLine(
          greetingLine,
          () => {
            if (startListeningRef.current) startListeningRef.current();
          },
          selectedAssistant,
          hindiMode
        );
      } catch (err) {
        exitFullscreenSafe();
        stopCameraStream();
        setErrorMsg(extractApiError(err, "Unable to start viva."));
      } finally {
        setIsGenerating(false);
      }
    },
    [
      completedVivaIds,
      resolveStudentId,
      studentName,
      selectedAssistant,
      speakSingleLine,
      enterFullscreenSafe,
      exitFullscreenSafe,
      attachCameraStream,
      stopCameraStream,
    ]
  );

  const handleConfirmPopupAndStart = async () => {
    const vivaToLaunch = pendingStartViva;
    if (!vivaToLaunch || !allChecksTicked) return;
    enterFullscreenSafe();
    setCheckPopupOpen(false);
    setPendingStartViva(null);
    await startVivaSession(vivaToLaunch);
  };

  const fetchNextQuestionFromBackend = useCallback(
    async (attId, updatedPairs, nextQNum, vivaMeta) => {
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

      const nextQText =
        data.question ??
        data.nextQuestion ??
        data.next_question ??
        "";
      if (!String(nextQText).trim()) {
        throw new Error("Next question response missing question text.");
      }

      return {
        completed: false,
        question: nextQText,
        topic:
          data.topic ||
          data.nextTopic ||
          vivaMeta?.topics?.[(nextQNum - 1) % (vivaMeta?.topics?.length || 1)] ||
          vivaMeta?.subject ||
          "",
        questionNumber: Number(data.questionNumber) || nextQNum,
      };
    },
    [resolveStudentId]
  );

  const handleCompleteViva = useCallback(
    async (overridePairs = null, autoReason = "") => {
      if (!activeViva || !attemptId) return;
      stopListening();
      setIsSubmitting(true);
      setVivaError("");

      const pairsToSubmit = Array.isArray(overridePairs)
        ? overridePairs
        : qaPairs;
      const studentId = resolveStudentId();
      const hindiMode = isHindiSubjectViva(activeViva);

      try {
        await captureAndUploadSnapshot();

        const res = await api.post(
          `/api/student/viva/attempt/${attemptId}/submit`,
          {
            studentId,
            student_id: studentId,
            qaPairs: pairsToSubmit,
            autoSubmitted: Boolean(autoReason),
            reason: autoReason || undefined,
          }
        );

        const data = res.data || {};
        setFinalReport(data);
        setSessionDone(true);
        setSubmitSuccess(true);
        setShowSubmitConfirm(false);
        stopCameraStream();
        exitFullscreenSafe();

        if (activeViva?.id !== undefined && activeViva?.id !== null) {
          const vidStr = String(activeViva.id);
          setCompletedVivaIds((prev) =>
            prev.includes(vidStr) ? prev : [...prev, vidStr]
          );
          setVivas((prev) =>
            prev.map((v) =>
              String(v.id) === vidStr ? { ...v, alreadyAttempted: true } : v
            )
          );
        }

        const totalEarned =
          data.totalScore ??
          data.total_score ??
          pairsToSubmit.reduce((acc, item) => acc + (Number(item.score) || 0), 0);

        const endLine = hindiMode
          ? `मौखिक परीक्षा पूर्ण हुई। आपका कुल अंक ${totalEarned} है।`
          : `Viva completed. Your total score is ${totalEarned}.`;

        speakSingleLine(endLine, null, selectedAssistant, hindiMode);
      } catch (err) {
        setVivaError(extractApiError(err, "Unable to submit viva."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      activeViva,
      attemptId,
      qaPairs,
      resolveStudentId,
      captureAndUploadSnapshot,
      stopListening,
      stopCameraStream,
      exitFullscreenSafe,
      speakSingleLine,
      selectedAssistant,
    ]
  );

  const handleSubmitAnswer = useCallback(
    async (forcedAnswer = null) => {
      if (
        !activeViva ||
        !attemptId ||
        advancingRef.current ||
        isGenerating ||
        isSubmitting
      ) {
        return;
      }

      const rawAns =
        typeof forcedAnswer === "string"
          ? forcedAnswer
          : String(answerRef.current || "").trim();

      const submittedAnswer =
        rawAns ||
        (isHindiSubjectViva(activeViva)
          ? "[कोई उत्तर नहीं दिया गया]"
          : "[No answer spoken]");

      advancingRef.current = true;
      stopListening();
      setIsSubmitting(true);
      setVivaError("");
      setPendingNextRetry(null);

      const hindiMode = isHindiSubjectViva(activeViva);
      const mathsMode = isMathsSubjectViva(activeViva);
      const studentId = resolveStudentId();

      try {
        const evalRes = await api.post(
          `/api/student/viva/attempt/${attemptId}/answer`,
          {
            studentId,
            student_id: studentId,
            questionNumber: Number(questionNumber),
            question: String(currentQuestion || ""),
            answer: String(submittedAnswer),
            language: hindiMode ? "hi" : "en",
            ...(mathsMode ? { mathsDirectAnswerOnly: true } : {}),
          }
        );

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

        const rawEarned =
          evalData.score ??
          rootData.savedAnswer?.score ??
          rootData.score ??
          0;
        const earned = Number.isFinite(Number(rawEarned))
          ? Number(rawEarned)
          : 0;

        const isAnsCorrect = Boolean(
          evalData.isCorrect ?? evalData.is_correct ?? earned >= maxForQ * 0.6
        );

        const cleanFeedback = String(evalData.feedback || "")
          .replace(/\bfeedback\b/gi, "")
          .trim();

        const newPair = {
          questionNumber,
          topic: currentTopic,
          question: currentQuestion,
          answer: submittedAnswer,
          score: earned,
          maxScore: maxForQ,
          feedback: cleanFeedback,
          expectedAnswer: String(
            evalData.expectedAnswer || evalData.expected_answer || ""
          ).trim(),
          isCorrect: isAnsCorrect,
        };

        setLastEvalStatus({
          score: earned,
          maxScore: maxForQ,
          isCorrect: isAnsCorrect,
          feedback: cleanFeedback,
        });

        const alreadyRecorded = qaPairs.some(
          (p) => Number(p.questionNumber) === Number(questionNumber)
        );
        const updatedPairs = alreadyRecorded ? qaPairs : [...qaPairs, newPair];
        if (!alreadyRecorded) {
          setQaPairs(updatedPairs);
          setTotalScoreSoFar(
            (prev) => Math.round((prev + earned) * 100) / 100
          );
        }

        const evalSpeech = buildTeacherEvalSpeech(
          { ...evalData, score: earned, maxScore: maxForQ, isCorrect: isAnsCorrect },
          questionNumber,
          maxForQ,
          submittedAnswer,
          hindiMode
        );

        const isLastQuestion =
          questionNumber >= (activeViva.total_questions || 5);

        if (isLastQuestion) {
          setIsSubmitting(false);
          speakSingleLine(
            evalSpeech,
            () => {
              handleCompleteViva(updatedPairs);
            },
            selectedAssistant,
            hindiMode
          );
          return;
        }

        setIsSubmitting(false);
        setIsGenerating(true);

        const nextQNum = questionNumber + 1;
        const nextResult = await fetchNextQuestionFromBackend(
          attemptId,
          updatedPairs,
          nextQNum,
          activeViva
        );

        setIsGenerating(false);

        if (nextResult.completed) {
          handleCompleteViva(updatedPairs);
          return;
        }

        setQuestionNumber(nextResult.questionNumber);
        setCurrentTopic(nextResult.topic);
        setCurrentQuestion(nextResult.question);
        setAnswerText("");
        setLiveTranscript("");
        committedSpeechRef.current = "";
        answerRef.current = "";
        advancingRef.current = false;

        speakSingleLine(
          evalSpeech,
          () => {
            const nextQSpeech = hindiMode
              ? `अगला प्रश्न, प्रश्न ${nextResult.questionNumber}: ${nextResult.question}`
              : `Next question, Question ${nextResult.questionNumber}: ${nextResult.question}`;
            speakSingleLine(
              nextQSpeech,
              () => {
                if (startListeningRef.current) startListeningRef.current();
              },
              selectedAssistant,
              hindiMode
            );
          },
          selectedAssistant,
          hindiMode
        );
      } catch (err) {
        setIsSubmitting(false);
        setIsGenerating(false);
        advancingRef.current = false;
        const statusCode = err?.response?.status;
        const baseMsg = extractApiError(
          err,
          "Unable to evaluate or load next question."
        );
        setVivaError(
          statusCode ? `${baseMsg} (HTTP ${statusCode})` : baseMsg
        );
        setPendingNextRetry({ answer: submittedAnswer });
      }
    },
    [
      activeViva,
      attemptId,
      isGenerating,
      isSubmitting,
      stopListening,
      resolveStudentId,
      questionNumber,
      currentQuestion,
      activeQuestionMaxScore,
      currentTopic,
      qaPairs,
      fetchNextQuestionFromBackend,
      handleCompleteViva,
      speakSingleLine,
      selectedAssistant,
    ]
  );

  timeUpHandlerRef.current = () => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) return;
    const currentAns = String(answerRef.current || "").trim();
    const updated = currentAns
      ? [
          ...qaPairs,
          {
            questionNumber,
            topic: currentTopic,
            question: currentQuestion,
            answer: currentAns,
            score: 0,
            maxScore: activeQuestionMaxScore,
            feedback: isHindiSubjectViva(activeViva)
              ? "समय समाप्त होने पर उत्तर स्वतः दर्ज किया गया।"
              : "Recorded when viva timer ended.",
            expectedAnswer: "",
            isCorrect: false,
          },
        ]
      : qaPairs;
    handleCompleteViva(updated, "TIMER_EXPIRED");
  };

  useEffect(() => {
    if (
      !activeViva ||
      !attemptId ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor
    ) {
      return;
    }

    const handleTabOrWindowSwitch = () => {
      if (document.visibilityState === "hidden" || !document.hasFocus()) {
        const now = Date.now();
        if (now - lastSwitchTsRef.current < 1500) return;
        lastSwitchTsRef.current = now;
        switchCountRef.current += 1;

        if (switchCountRef.current === 1) {
          setProctorWarning(
            isHindiSubjectViva(activeViva)
              ? "चेतावनी 1/2: परीक्षा के दौरान टैब या विंडो न बदलें। दोबारा स्विच करने पर मौखिक परीक्षा स्वतः सबमिट हो जाएगी।"
              : "Warning 1/2: Do not switch tabs or leave the exam window. One more switch will auto-submit your viva."
          );
        } else {
          setTerminatedByProctor(true);
          stopListening();
          handleCompleteViva(qaPairs, "TAB_SWITCH_LIMIT");
        }
      }
    };

    document.addEventListener("visibilitychange", handleTabOrWindowSwitch);
    window.addEventListener("blur", handleTabOrWindowSwitch);
    return () => {
      document.removeEventListener("visibilitychange", handleTabOrWindowSwitch);
      window.removeEventListener("blur", handleTabOrWindowSwitch);
    };
  }, [
    activeViva,
    attemptId,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    qaPairs,
    handleCompleteViva,
    stopListening,
  ]);

  const [secondsLeft, setSecondsLeft] = useState(600);
  useEffect(() => {
    if (
      !activeViva ||
      !attemptId ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor
    ) {
      return;
    }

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
  }, [activeViva, attemptId, sessionDone, submitSuccess, terminatedByProctor]);

  const handleBackToList = () => {
    stopListening();
    stopCameraStream();
    exitFullscreenSafe();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setActiveViva(null);
    setAttemptId(null);
    setQaPairs([]);
    setFinalReport(null);
    setSubmitSuccess(false);
    setSessionDone(false);
    setLastEvalStatus(null);
    setVivaError("");
    setPendingNextRetry(null);
    fetchVivas();
  };

  if (activeViva && submitSuccess) {
    const computedTotal =
      finalReport?.totalScore ??
      finalReport?.total_score ??
      qaPairs.reduce((sum, item) => sum + (Number(item.score) || 0), 0);
    const computedMax =
      finalReport?.totalMaxScore ??
      finalReport?.total_max_score ??
      activeTotalMaxScore ??
      qaPairs.length * activeQuestionMaxScore;

    return (
      <div className="sv-fullscreen-shell">
        <style>{FULLSCREEN_VIVA_CSS}</style>
        <div className="sv-fullscreen-inner">
          <div
            style={{
              background: "#0b1120",
              border: "1px solid #1e293b",
              borderRadius: "18px",
              padding: "24px",
              boxShadow: "0 12px 32px rgba(0, 0, 0, 0.45)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "18px",
              }}
            >
              <div>
                <span
                  style={{
                    display: "inline-block",
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "rgba(16, 185, 129, 0.16)",
                    color: "#34d399",
                    fontSize: "12px",
                    fontWeight: 700,
                    marginBottom: "6px",
                  }}
                >
                  ✓ Viva Submitted
                </span>
                <h2
                  style={{
                    margin: 0,
                    fontSize: "22px",
                    fontWeight: 800,
                    color: "#f8fafc",
                  }}
                >
                  {activeViva.title} ({activeViva.subject})
                </h2>
              </div>

              <div
                style={{
                  background: "rgba(37, 99, 235, 0.16)",
                  border: "1px solid rgba(96, 165, 250, 0.35)",
                  borderRadius: "14px",
                  padding: "12px 18px",
                  textAlign: "right",
                }}
              >
                <div style={{ fontSize: "12px", color: "#93c5fd" }}>
                  Total Score
                </div>
                <div
                  style={{
                    fontSize: "24px",
                    fontWeight: 800,
                    color: "#60a5fa",
                  }}
                >
                  {computedTotal} / {computedMax}
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gap: "12px", marginBottom: "20px" }}>
              {qaPairs.map((item, idx) => (
                <div
                  key={`${item.questionNumber}-${idx}`}
                  style={{
                    border: "1px solid #1e293b",
                    borderRadius: "12px",
                    padding: "14px",
                    background: "#0f172a",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "10px",
                      marginBottom: "6px",
                    }}
                  >
                    <strong style={{ fontSize: "14px", color: "#f8fafc" }}>
                      Q.{item.questionNumber}: {item.question}
                    </strong>
                    <span
                      style={{
                        fontWeight: 800,
                        color: item.isCorrect ? "#34d399" : "#f8fafc",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.score} / {item.maxScore}
                    </span>
                  </div>
                  <div style={{ fontSize: "13px", color: "#cbd5e1" }}>
                    <strong>{isHindiViva ? "उत्तर:" : "Answer:"}</strong>{" "}
                    {item.answer}
                  </div>
                  {item.feedback && (
                    <div
                      style={{
                        fontSize: "12.5px",
                        color: "#93c5fd",
                        marginTop: "6px",
                      }}
                    >
                      <strong>
                        {isHindiViva ? "शिक्षक टिप्पणी:" : "Teacher Note:"}
                      </strong>{" "}
                      {item.feedback}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleBackToList}
              style={{
                padding: "11px 18px",
                borderRadius: "10px",
                border: "none",
                background: "#2563eb",
                color: "#ffffff",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Back to Vivas
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeViva) {
    return (
      <div
        className={`sv-fullscreen-shell sv-dark-live ${
          isCorrectDarkTheme ? "sv-correct-theme" : ""
        }`}
      >
        <style>{FULLSCREEN_VIVA_CSS}</style>
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{ display: "none" }}
        />

        <div className="sv-fullscreen-inner">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
              background: isCorrectDarkTheme
                ? "rgba(6, 40, 30, 0.85)"
                : "rgba(15, 23, 42, 0.92)",
              border: isCorrectDarkTheme
                ? "1px solid rgba(52, 211, 153, 0.4)"
                : "1px solid rgba(148, 163, 184, 0.25)",
              borderRadius: "16px",
              padding: "12px 16px",
              marginBottom: "14px",
            }}
          >
            <div>
              <div style={{ fontSize: "15px", fontWeight: 800 }}>
                {activeViva.title} • {activeViva.subject}
              </div>
              <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                {isHindiViva
                  ? `प्रश्न ${questionNumber} / ${activeViva.total_questions} • हिंदी माध्यम (hi-IN)`
                  : isMathsViva
                  ? `Question ${questionNumber} of ${activeViva.total_questions} • Direct Answer Mode`
                  : `Question ${questionNumber} of ${activeViva.total_questions}`}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  background: "rgba(56, 189, 248, 0.16)",
                  color: "#7dd3fc",
                  fontWeight: 800,
                  fontSize: "13px",
                }}
              >
                ⏱ {formatClock(secondsLeft)}
              </span>

              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  background: "rgba(52, 211, 153, 0.16)",
                  color: "#6ee7b7",
                  fontWeight: 800,
                  fontSize: "13px",
                }}
              >
                Score: {totalScoreSoFar}
              </span>

              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "10px",
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  background: "rgba(30, 41, 59, 0.9)",
                  color: "#f8fafc",
                  fontWeight: 700,
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                {voiceEnabled ? "Voice On" : "Voice Off"}
              </button>

              <button
                type="button"
                onClick={() => setShowSubmitConfirm(true)}
                disabled={isSubmitting || isGenerating}
                style={{
                  padding: "7px 14px",
                  borderRadius: "10px",
                  border: "none",
                  background: "#dc2626",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Finish & Submit
              </button>
            </div>
          </div>

          {proctorWarning && (
            <div
              style={{
                background: "rgba(245, 158, 11, 0.16)",
                border: "1px solid #f59e0b",
                color: "#fde68a",
                borderRadius: "12px",
                padding: "10px 14px",
                fontSize: "13px",
                marginBottom: "12px",
              }}
            >
              {proctorWarning}
            </div>
          )}

          <div
            style={{
              background: isCorrectDarkTheme
                ? "rgba(6, 36, 28, 0.9)"
                : "rgba(15, 23, 42, 0.94)",
              border: isCorrectDarkTheme
                ? "1px solid rgba(52, 211, 153, 0.38)"
                : "1px solid rgba(148, 163, 184, 0.25)",
              borderRadius: "18px",
              padding: "18px",
              marginBottom: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                marginBottom: "14px",
              }}
            >
              <AssistantAvatarCardArt
                assistant={selectedAssistant}
                size={68}
                isSpeaking={isSpeaking}
              />

              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ fontSize: "16px", color: "#f8fafc" }}>
                    {selectedAssistant.name}
                  </strong>
                  <span
                    style={{
                      fontSize: "11.5px",
                      padding: "3px 9px",
                      borderRadius: "999px",
                      background: isSpeaking
                        ? "rgba(56, 189, 248, 0.22)"
                        : isListening
                        ? "rgba(52, 211, 153, 0.22)"
                        : "rgba(148, 163, 184, 0.18)",
                      color: isSpeaking
                        ? "#7dd3fc"
                        : isListening
                        ? "#6ee7b7"
                        : "#cbd5e1",
                      fontWeight: 700,
                    }}
                  >
                    {isSpeaking
                      ? isHindiViva
                        ? "शिक्षक बोल रहे हैं..."
                        : "Teacher Speaking..."
                      : isListening
                      ? isHindiViva
                        ? "सुन रहे हैं (हिंदी)..."
                        : "Listening..."
                      : "Ready"}
                  </span>
                </div>

                {currentTopic && (
                  <div
                    style={{
                      fontSize: "12px",
                      color: "#94a3b8",
                      marginTop: "3px",
                    }}
                  >
                    {isHindiViva ? "विषय/प्रकरण:" : "Topic:"} {currentTopic}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                background: "rgba(30, 41, 59, 0.75)",
                border: "1px solid rgba(148, 163, 184, 0.22)",
                borderRadius: "14px",
                padding: "14px",
                marginBottom: "14px",
              }}
            >
              <div
                style={{
                  fontSize: "12px",
                  color: "#94a3b8",
                  marginBottom: "4px",
                }}
              >
                {isHindiViva
                  ? `प्रश्न ${questionNumber}`
                  : `Question ${questionNumber}`}
              </div>
              <div
                style={{
                  fontSize: "17px",
                  fontWeight: 700,
                  lineHeight: 1.55,
                  color: "#ffffff",
                }}
              >
                {isGenerating
                  ? isHindiViva
                    ? "अगला प्रश्न तैयार किया जा रहा है..."
                    : "Preparing next question..."
                  : currentQuestion}
              </div>
            </div>

            <label
              htmlFor="sv-answer-textarea"
              style={{
                display: "block",
                fontSize: "12.5px",
                fontWeight: 700,
                color: "#cbd5e1",
                marginBottom: "6px",
              }}
            >
              {isHindiViva
                ? "आपका उत्तर (बोलें या हिंदी में टाइप करें)"
                : isMathsViva
                ? "Your Answer (Speak or type only the final answer — no steps needed)"
                : "Your Answer (Speak or type below)"}
            </label>

            <textarea
              id="sv-answer-textarea"
              rows={4}
              value={answerText}
              onChange={(e) => {
                setAnswerText(e.target.value);
                committedSpeechRef.current = e.target.value;
              }}
              placeholder={
                isHindiViva
                  ? "यहाँ अपना उत्तर बोलें या लिखें..."
                  : isMathsViva
                  ? "Speak or type only the final value / formula..."
                  : "Speak or type your answer here..."
              }
              style={{
                width: "100%",
                boxSizing: "border-box",
                borderRadius: "12px",
                border: "1px solid rgba(148, 163, 184, 0.35)",
                background: "#070d19",
                color: "#f8fafc",
                padding: "12px",
                fontSize: "14px",
                lineHeight: 1.5,
                resize: "vertical",
              }}
            />

            {liveTranscript && (
              <div
                style={{
                  marginTop: "6px",
                  fontSize: "12px",
                  color: "#7dd3fc",
                }}
              >
                {isHindiViva ? "लाइव सुनाई दिया:" : "Hearing live:"}{" "}
                {liveTranscript}
              </div>
            )}

            {vivaError && (
              <div
                style={{
                  marginTop: "10px",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  background: "rgba(239, 68, 68, 0.16)",
                  border: "1px solid #ef4444",
                  color: "#fca5a5",
                  fontSize: "13px",
                }}
              >
                {vivaError}
              </div>
            )}

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                marginTop: "14px",
              }}
            >
              <button
                type="button"
                onClick={() => (isListening ? stopListening() : startListening())}
                disabled={isGenerating || isSubmitting}
                style={{
                  padding: "10px 16px",
                  borderRadius: "10px",
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  background: isListening ? "#059669" : "#1e293b",
                  color: "#ffffff",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {isListening ? "Stop Speaking" : "Speak Answer"}
              </button>

              <button
                type="button"
                onClick={() =>
                  speakSingleLine(
                    currentQuestion,
                    () => {
                      if (startListeningRef.current) {
                        startListeningRef.current();
                      }
                    },
                    selectedAssistant,
                    isHindiViva
                  )
                }
                disabled={!currentQuestion || isGenerating || isSubmitting}
                style={{
                  padding: "10px 16px",
                  borderRadius: "10px",
                  border: "1px solid rgba(148, 163, 184, 0.35)",
                  background: "#1e293b",
                  color: "#e2e8f0",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Listen Again
              </button>

              {pendingNextRetry ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer(pendingNextRetry.answer)}
                    style={{
                      padding: "10px 18px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#f59e0b",
                      color: "#0f172a",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    Save & Next
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCompleteViva(qaPairs)}
                    style={{
                      padding: "10px 18px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#16a34a",
                      color: "#ffffff",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    Finish & Submit
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSubmitAnswer()}
                  disabled={isGenerating || isSubmitting}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "10px",
                    border: "none",
                    background: "#2563eb",
                    color: "#ffffff",
                    fontWeight: 800,
                    cursor: "pointer",
                    opacity: isGenerating || isSubmitting ? 0.65 : 1,
                  }}
                >
                  {isSubmitting
                    ? "Saving..."
                    : questionNumber >= (activeViva.total_questions || 5)
                    ? "Save & Submit"
                    : "Save & Next"}
                </button>
              )}
            </div>
          </div>

          {showSubmitConfirm && (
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
                  maxWidth: "400px",
                  background: "#0f172a",
                  border: "1px solid rgba(148, 163, 184, 0.3)",
                  borderRadius: "16px",
                  padding: "20px",
                  color: "#f8fafc",
                }}
              >
                <h3 style={{ margin: "0 0 8px", fontSize: "17px" }}>
                  {isHindiViva ? "मौखिक परीक्षा सबमिट करें?" : "Submit Viva Now?"}
                </h3>
                <p
                  style={{
                    margin: "0 0 16px",
                    fontSize: "13px",
                    color: "#cbd5e1",
                  }}
                >
                  {isHindiViva
                    ? "सबमिट करने के बाद आप इस परीक्षा में और उत्तर नहीं दे पाएंगे।"
                    : "Once submitted, you cannot answer further questions in this viva."}
                </p>
                <div style={{ display: "flex", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => setShowSubmitConfirm(false)}
                    style={{
                      flex: 1,
                      padding: "10px",
                      borderRadius: "10px",
                      border: "1px solid #475569",
                      background: "transparent",
                      color: "#e2e8f0",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCompleteViva(qaPairs)}
                    style={{
                      flex: 1,
                      padding: "10px",
                      borderRadius: "10px",
                      border: "none",
                      background: "#16a34a",
                      color: "#ffffff",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Finish & Submit
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="sv-fullscreen-shell">
      <style>{FULLSCREEN_VIVA_CSS}</style>

      <div className="sv-fullscreen-inner">
        {stepStage === "select_teacher" ? (
          <div
            style={{
              background: "#0b1120",
              border: "1px solid #1e293b",
              borderRadius: "18px",
              padding: "22px",
              boxShadow: "0 10px 28px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#f8fafc" }}>
                  Step 1: Select Your AI Teacher
                </h2>
                <p
                  style={{
                    margin: "4px 0 0",
                    fontSize: "13px",
                    color: "#94a3b8",
                  }}
                >
                  {studentName ? `${studentName} • ` : ""}
                  {studentClass || "Student"} — Pick an examiner first, then view available vivas
                </p>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {Object.entries(PITCH_PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPitchMode(key)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "999px",
                      border:
                        pitchMode === key
                          ? "1px solid #60a5fa"
                          : "1px solid #334155",
                      background: pitchMode === key ? "#1d4ed8" : "#0f172a",
                      color: "#f8fafc",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor: "pointer",
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                gap: "12px",
                marginBottom: "18px",
              }}
            >
              {VIVA_ASSISTANTS.map((bot) => {
                const active = bot.id === selectedAssistantId;
                return (
                  <div
                    key={bot.id}
                    onClick={() => setSelectedAssistantId(bot.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "12px",
                      borderRadius: "14px",
                      border: active
                        ? `2px solid ${bot.accent}`
                        : "1px solid #1e293b",
                      background: active ? "#111c33" : "#0f172a",
                      cursor: "pointer",
                    }}
                  >
                    <AssistantAvatarCardArt
                      assistant={bot}
                      size={56}
                      isSpeaking={active && isSpeaking}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: "14px", color: "#f8fafc" }}>
                        {bot.name}
                      </div>
                      <div style={{ fontSize: "11.5px", color: "#94a3b8" }}>
                        {bot.badge}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAssistantId(bot.id);
                          speakSingleLine(
                            `Hello, I am ${bot.name}. Ready to take your viva.`,
                            null,
                            bot,
                            false
                          );
                        }}
                        style={{
                          marginTop: "6px",
                          padding: "4px 9px",
                          borderRadius: "8px",
                          border: "1px solid #334155",
                          background: "#1e293b",
                          color: "#f8fafc",
                          fontSize: "11px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Test Voice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setStepStage("available_vivas")}
              style={{
                padding: "11px 20px",
                borderRadius: "10px",
                border: "none",
                background: "#2563eb",
                color: "#ffffff",
                fontWeight: 800,
                fontSize: "13.5px",
                cursor: "pointer",
              }}
            >
              Continue to Available Vivas
            </button>
          </div>
        ) : (
          <div
            style={{
              background: "#0b1120",
              border: "1px solid #1e293b",
              borderRadius: "18px",
              padding: "20px",
              boxShadow: "0 10px 28px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setStepStage("select_teacher")}
                  style={{
                    padding: "7px 12px",
                    borderRadius: "10px",
                    border: "1px solid #334155",
                    background: "#0f172a",
                    color: "#f8fafc",
                    fontWeight: 700,
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  Change Teacher
                </button>
                <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#f8fafc" }}>
                  Available Vivas ({selectedAssistant.name})
                </h2>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {subjectOptions.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSelectedSubject(subj)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "999px",
                      border:
                        selectedSubject === subj
                          ? "1px solid #60a5fa"
                          : "1px solid #334155",
                      background:
                        selectedSubject === subj ? "#2563eb" : "#0f172a",
                      color: "#ffffff",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor: "pointer",
                    }}
                  >
                    {subj === "ALL" ? "All Subjects" : subj}
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  marginBottom: "14px",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  background: "rgba(239, 68, 68, 0.16)",
                  border: "1px solid #ef4444",
                  color: "#fca5a5",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div style={{ padding: "24px", color: "#94a3b8" }}>
                Loading vivas...
              </div>
            ) : filteredVivas.length === 0 ? (
              <div style={{ padding: "24px", color: "#94a3b8" }}>
                No vivas available right now.
              </div>
            ) : (
              <div className="sv-viva-grid">
                {filteredVivas.map((vivaItem) => {
                  const done =
                    vivaItem.alreadyAttempted ||
                    completedVivaIds.includes(String(vivaItem.id));
                  const hindiViva = isHindiSubjectViva(vivaItem);

                  return (
                    <div
                      key={vivaItem.id}
                      style={{
                        border: "1px solid #1e293b",
                        borderRadius: "14px",
                        padding: "16px",
                        background: "#0f172a",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <span
                            style={{
                              padding: "4px 10px",
                              borderRadius: "999px",
                              background: hindiViva
                                ? "rgba(245, 158, 11, 0.18)"
                                : "rgba(59, 130, 246, 0.2)",
                              color: hindiViva ? "#fcd34d" : "#93c5fd",
                              fontSize: "11.5px",
                              fontWeight: 700,
                            }}
                          >
                            {vivaItem.subject}{" "}
                            {hindiViva ? "• हिंदी" : ""}
                          </span>

                          <span
                            style={{
                              fontSize: "12px",
                              fontWeight: 700,
                              color: "#94a3b8",
                            }}
                          >
                            {vivaItem.total_questions} Qs •{" "}
                            {formatClock(vivaItem.durationSeconds)}
                          </span>
                        </div>

                        <h3
                          style={{
                            margin: "0 0 6px",
                            fontSize: "16px",
                            fontWeight: 800,
                            color: "#f8fafc",
                          }}
                        >
                          {vivaItem.title}
                        </h3>

                        {vivaItem.description && (
                          <p
                            style={{
                              margin: 0,
                              fontSize: "12.5px",
                              color: "#94a3b8",
                              lineHeight: 1.45,
                            }}
                          >
                            {vivaItem.description}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={done || isGenerating}
                        onClick={() => handleOpenSystemCheckPopup(vivaItem)}
                        style={{
                          width: "100%",
                          padding: "10px 14px",
                          borderRadius: "10px",
                          border: "none",
                          background: done ? "#334155" : "#2563eb",
                          color: "#ffffff",
                          fontWeight: 700,
                          fontSize: "13px",
                          cursor: done ? "not-allowed" : "pointer",
                        }}
                      >
                        {done ? "Completed" : "Start Viva"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {checkPopupOpen && pendingStartViva && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(2, 6, 23, 0.82)",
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
              background: "#0f172a",
              border: "1px solid #334155",
              color: "#f8fafc",
              borderRadius: "18px",
              padding: "22px",
              boxShadow: "0 20px 45px rgba(0, 0, 0, 0.55)",
            }}
          >
            <h3 style={{ margin: "0 0 6px", fontSize: "18px", fontWeight: 800 }}>
              System Readiness Check
            </h3>
            <p
              style={{
                margin: "0 0 14px",
                fontSize: "13px",
                color: "#94a3b8",
              }}
            >
              Verify internet, camera, and microphone before starting{" "}
              <strong style={{ color: "#f8fafc" }}>{pendingStartViva.title}</strong>.
            </p>

            <div
              style={{
                display: "grid",
                gap: "8px",
                marginBottom: "14px",
                fontSize: "13px",
                color: "#cbd5e1",
              }}
            >
              <div>
                <strong>1. Internet:</strong> {checkSteps.internet}
              </div>
              <div>
                <strong>2. Camera:</strong> {checkSteps.camera}
              </div>
              <div>
                <strong>3. Microphone:</strong> {checkSteps.mic}
              </div>
            </div>

            {checkPopupError && (
              <div
                style={{
                  marginBottom: "12px",
                  padding: "10px",
                  borderRadius: "10px",
                  background: "rgba(239, 68, 68, 0.16)",
                  border: "1px solid #ef4444",
                  color: "#fca5a5",
                  fontSize: "12.5px",
                  fontWeight: 600,
                }}
              >
                {checkPopupError}
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handleRunSequentialSystemCheck}
                style={{
                  flex: 1,
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "1px solid #475569",
                  background: "#1e293b",
                  color: "#f8fafc",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Run Check
              </button>

              <button
                type="button"
                disabled={!allChecksTicked || isGenerating}
                onClick={handleConfirmPopupAndStart}
                style={{
                  flex: 1,
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "none",
                  background: allChecksTicked ? "#16a34a" : "#334155",
                  color: "#ffffff",
                  fontWeight: 700,
                  cursor: allChecksTicked ? "pointer" : "not-allowed",
                }}
              >
                {isGenerating ? "Starting..." : "Start Viva"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCheckPopupOpen(false);
                  setPendingStartViva(null);
                  stopCameraStream();
                }}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "10px",
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default StudentViva;