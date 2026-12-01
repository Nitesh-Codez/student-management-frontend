import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";

const GROQ_API_KEY = (process.env.REACT_APP_GROQ_API_KEY || "").trim();
const GROQ_MODEL = (
  process.env.REACT_APP_GROQ_MODEL || "openai/gpt-oss-20b"
).trim();

const VIVA_DURATION_SECONDS = 5 * 60;
const SILENCE_COUNTDOWN_START = 6;
const SILENCE_COUNTDOWN_END = 0;
const MAX_ADMIN_PHOTOS = 5;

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

const getLoggedInStudentId = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    return user.id || user.studentId || user.student_id || null;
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
          : String(item?.topic_name || "").trim()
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

const pickRandomTopic = (topics = [], usedTopics = [], fallbackSubject = "General") => {
  if (Array.isArray(topics) && topics.length > 0) {
    const unused = topics.filter((t) => !usedTopics.includes(t));
    const pool = unused.length > 0 ? unused : topics;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  return fallbackSubject || "General";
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
  if (availStatus && availStatus !== "available" && availStatus !== "attempted") {
    return false;
  }
  if (status && status !== "active" && status !== "available") return false;
  return true;
};

const normalizeAvailableViva = (row) => {
  if (!row || typeof row !== "object") return null;
  return {
    id: row.id ?? row.viva_id,
    attempt_id:
      row.attempt_id ?? row.attemptId ?? row.active_attempt_id ?? null,
    title: row.title || "Viva",
    class_name: row.class_name ?? row.className ?? "",
    subject: row.subject || "General",
    description: row.description || "",
    difficulty: row.difficulty || "Medium",
    topics: parseTopicsList(
      row.topics ?? row.viva_topics ?? row.admin_viva_topics
    ),
    total_questions: Number(row.total_questions ?? row.totalQuestions ?? 5) || 5,
    alreadyAttempted: checkVivaAlreadyAttempted(row),
  };
};

// --------------------------------------------------
// GROQ MODEL CALLER (STRICT SINGLE QUESTION)
// --------------------------------------------------

function withTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Groq request timed out")), ms)
    ),
  ]);
}

function extractGroqText(data) {
  const msg = data?.choices?.[0]?.message;
  if (!msg) return "";

  if (typeof msg.content === "string" && msg.content.trim()) {
    return msg.content.trim();
  }

  if (Array.isArray(msg.content)) {
    const joined = msg.content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join(" ")
      .trim();
    if (joined) return joined;
  }

  if (typeof data?.choices?.[0]?.text === "string" && data.choices[0].text.trim()) {
    return data.choices[0].text.trim();
  }

  return "";
}

function sanitizeSingleQuestion(rawText) {
  const cleaned = String(rawText || "")
    .replace(/^(question\s*\d*\s*[:.-]\s*)/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const firstQuestionMatch = cleaned.match(/[^?]+\?/);
  if (firstQuestionMatch) {
    return firstQuestionMatch[0].trim();
  }

  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
  return firstSentence.trim();
}

async function callGroqChat(messages) {
  if (!GROQ_API_KEY) {
    throw new Error("Missing REACT_APP_GROQ_API_KEY");
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await withTimeout(
      fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages,
          temperature: 0.65,
          max_tokens: 220,
        }),
      }),
      12000
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Groq HTTP ${res.status}`);
    }

    const content = extractGroqText(data);
    if (content) {
      return content;
    }
  }

  throw new Error("Empty response from Groq model");
}

async function generateQuestionFromModel({
  viva,
  topic,
  questionNumber,
  askedQuestions,
}) {
  const messages = [
    {
      role: "system",
      content:
        "You are a viva examiner. Ask ONLY ONE single short question at a time from a random angle on the given focus. Never combine two questions or ask follow-up parts in the same question. No intro, no numbering, no extra text.",
    },
    {
      role: "user",
      content: `Class: ${viva.class_name || "10th"}, Subject: ${viva.subject}, Difficulty: ${viva.difficulty || "Medium"}.
Random focus: "${topic}".
Question ${questionNumber} of ${viva.total_questions}.
Already asked questions: ${JSON.stringify(askedQuestions)}.
Output ONLY one single question.`,
    },
  ];

  const raw = await callGroqChat(messages);
  return sanitizeSingleQuestion(raw);
}

async function generateReplyFromModel({
  viva,
  topic,
  question,
  studentAnswer,
  isLastQuestion,
}) {
  const cleanAns = String(studentAnswer || "").trim();
  if (!cleanAns) return "";

  const messages = [
    {
      role: "system",
      content:
        "You are a spoken viva examiner. Output ONLY 1 short sentence acknowledging the student's actual answer.",
    },
    {
      role: "user",
      content: `Subject: ${viva.subject}, Class: ${viva.class_name || "10th"}, Focus: "${topic}".
Question: "${question}"
Student answered: "${cleanAns}"
Is last question: ${isLastQuestion ? "yes" : "no"}.
Output ONLY the spoken reply.`,
    },
  ];

  return await callGroqChat(messages);
}

// --------------------------------------------------
// 3D SMARTBOT PANEL (WINDOW 1 OF 2)
// --------------------------------------------------

function VivaBot3DPanel({
  isSpeaking,
  isListening,
  isGenerating,
  isSubmitting,
  pupilOffset,
}) {
  const statusLabel = isSubmitting
    ? "Submitting..."
    : isGenerating
    ? "Thinking..."
    : isSpeaking
    ? "Speaking..."
    : isListening
    ? "Listening..."
    : "Monitoring";

  const waveBars = [1, 2, 3, 4, 5, 6, 7, 8];

  return (
    <div style={vivaStyles.boxCard} className="viva-3d-float">
      <div style={vivaStyles.boxHeaderRow}>
        <span style={vivaStyles.botTitle}>◆ SmartBot 3D</span>
        <span style={vivaStyles.botBadge}>{statusLabel}</span>
      </div>

      <div style={vivaStyles.bot3DStage}>
        <div className="viva-3d-orbit-a" style={vivaStyles.bot3DOrbitA} />
        <div className="viva-3d-orbit-b" style={vivaStyles.bot3DOrbitB} />

        <div
          className={isSpeaking ? "viva-3d-talk" : ""}
          style={vivaStyles.bot3DCharacter}
        >
          <div style={vivaStyles.bot3DHead}>
            <div style={vivaStyles.botAntenna} />
            <div style={vivaStyles.botEyeSocket}>
              <div
                className="viva-eye-blink"
                style={{
                  ...vivaStyles.botEyeBall,
                  transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
                }}
              >
                <div style={vivaStyles.botPupil}>
                  <div style={vivaStyles.botGlint} />
                </div>
              </div>
            </div>

            <div style={vivaStyles.botEyeSocket}>
              <div
                className="viva-eye-blink"
                style={{
                  ...vivaStyles.botEyeBall,
                  transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)`,
                }}
              >
                <div style={vivaStyles.botPupil}>
                  <div style={vivaStyles.botGlint} />
                </div>
              </div>
            </div>
          </div>

          <div style={vivaStyles.bot3DBody}>
            <div style={vivaStyles.botCoreLight} />
          </div>
        </div>
      </div>

      <div style={vivaStyles.waveStrip} aria-hidden="true">
        {waveBars.map((bar) => (
          <span
            key={bar}
            className={isListening || isSpeaking ? "viva-wave-anim" : ""}
            style={{
              ...vivaStyles.waveBar,
              background: isSpeaking
                ? "linear-gradient(180deg, #38bdf8, #818cf8)"
                : "linear-gradient(180deg, #34d399, #10b981)",
              height:
                isListening || isSpeaking
                  ? `${10 + ((bar * 6) % 16)}px`
                  : "6px",
              animationDelay: `${bar * 0.08}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

function StudentViva({ userId, studentName, studentClass }) {
  const [vivas, setVivas] = useState([]);
  const [completedVivaIds, setCompletedVivaIds] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Selected viva before clicking "Start Viva" once
  const [stagedViva, setStagedViva] = useState(null);
  const [hasClickedStartOnce, setHasClickedStartOnce] = useState(false);

  // Active viva session state
  const [activeViva, setActiveViva] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [currentTopic, setCurrentTopic] = useState("");
  const [usedTopics, setUsedTopics] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [askedQuestions, setAskedQuestions] = useState([]);
  const [qaPairs, setQaPairs] = useState([]);
  const [vivaError, setVivaError] = useState("");

  // Spoken answer: live transcript + recognized answer
  const [liveTranscript, setLiveTranscript] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [recognizedAnswer, setRecognizedAnswer] = useState("");
  const [reviewedAnswer, setReviewedAnswer] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [finalReport, setFinalReport] = useState(null);

  // Timer + center 6 -> 0 silence counter
  const [remainingSeconds, setRemainingSeconds] = useState(VIVA_DURATION_SECONDS);
  const [silenceNumber, setSilenceNumber] = useState(null);
  const [userCurrentlySpeaking, setUserCurrentlySpeaking] = useState(false);
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });

  // Student Camera + Straight Face + Single Person + 5 Admin Snapshot Captures (WINDOW 2 OF 2)
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const faceDetectorRef = useRef(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState(
    "Keep your face straight & centered"
  );
  const [faceAlert, setFaceAlert] = useState("");
  const [capturedPhotosCount, setCapturedPhotosCount] = useState(0);
  const [lastPhotoFlash, setLastPhotoFlash] = useState(false);

  // AI Proctoring (warning on 1st switch, terminate on 2nd switch)
  const [proctorWarning, setProctorWarning] = useState("");
  const [terminatedByProctor, setTerminatedByProctor] = useState(false);
  const switchCountRef = useRef(0);
  const lastSwitchTsRef = useRef(0);

  const recognitionRef = useRef(null);
  const startListeningRef = useRef(null);
  const shouldListenRef = useRef(false);
  const answerRef = useRef("");
  const advancingRef = useRef(false);
  const silenceIntervalRef = useRef(null);
  const silenceTimeoutRef = useRef(null);
  const speechResumeTimerRef = useRef(null);
  const autoAdvanceHandlerRef = useRef(null);
  const timeUpHandlerRef = useRef(null);
  const photosCapturedRef = useRef(0);

  const isFullscreenSessionActive = Boolean(
    activeViva && !sessionDone && !submitSuccess && !terminatedByProctor
  );

  useEffect(() => {
    answerRef.current = answerText;
  }, [answerText]);

  const requestAutoFullScreen = useCallback(async () => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) return;
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen
    }
  }, []);

  const exitFullScreenSafe = useCallback(async () => {
    if (typeof document === "undefined") return;
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const onPointerMove = (e) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = (e.clientX - cx) / Math.max(1, cx);
      const dy = (e.clientY - cy) / Math.max(1, cy);
      setPupilOffset({
        x: Math.max(-5, Math.min(5, dx * 5)),
        y: Math.max(-4, Math.min(4, dy * 4)),
      });
    };
    window.addEventListener("pointermove", onPointerMove);
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  const clearSilenceCounter = useCallback(() => {
    if (silenceIntervalRef.current) {
      clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
    }
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    setSilenceNumber(null);
  }, []);

  const startSixToZeroSilenceCounter = useCallback(() => {
    clearSilenceCounter();
    if (
      !activeViva ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor ||
      isGenerating ||
      isSubmitting ||
      isSpeaking ||
      userCurrentlySpeaking
    ) {
      return;
    }

    let current = SILENCE_COUNTDOWN_START;
    setSilenceNumber(current);

    const stepMs = 1000;
    const totalSteps = SILENCE_COUNTDOWN_START - SILENCE_COUNTDOWN_END;

    silenceIntervalRef.current = setInterval(() => {
      if (userCurrentlySpeaking) {
        clearSilenceCounter();
        return;
      }
      current -= 1;
      if (current >= SILENCE_COUNTDOWN_END) {
        setSilenceNumber(current);
      } else if (silenceIntervalRef.current) {
        clearInterval(silenceIntervalRef.current);
        silenceIntervalRef.current = null;
      }
    }, stepMs);

    silenceTimeoutRef.current = setTimeout(() => {
      clearSilenceCounter();
      if (userCurrentlySpeaking) return;
      if (autoAdvanceHandlerRef.current) {
        autoAdvanceHandlerRef.current();
      }
    }, totalSteps * stepMs);
  }, [
    clearSilenceCounter,
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    isGenerating,
    isSubmitting,
    isSpeaking,
    userCurrentlySpeaking,
  ]);

  const handleStudentInterruptOrSpeak = useCallback(() => {
    setUserCurrentlySpeaking(true);
    clearSilenceCounter();
    if (speechResumeTimerRef.current) {
      clearTimeout(speechResumeTimerRef.current);
      speechResumeTimerRef.current = null;
    }
  }, [clearSilenceCounter]);

  const handleStudentSilenceResume = useCallback(() => {
    setUserCurrentlySpeaking(false);
    setLiveTranscript("");
    if (answerRef.current.trim()) {
      setRecognizedAnswer(answerRef.current.trim());
    }
    if (speechResumeTimerRef.current) {
      clearTimeout(speechResumeTimerRef.current);
    }
    speechResumeTimerRef.current = setTimeout(() => {
      startSixToZeroSilenceCounter();
    }, 500);
  }, [startSixToZeroSilenceCounter]);

  const stopCameraAndPhotos = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  // Local snapshot capture for admin count without hitting /answer endpoint
  const captureAdminSnapshot = useCallback(() => {
    if (photosCapturedRef.current >= MAX_ADMIN_PHOTOS) return;
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.readyState < 2) return;

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    canvas.width = videoEl.videoWidth || 320;
    canvas.height = videoEl.videoHeight || 240;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    photosCapturedRef.current += 1;
    setCapturedPhotosCount(photosCapturedRef.current);
    setLastPhotoFlash(true);
    setTimeout(() => setLastPhotoFlash(false), 450);
  }, []);

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      stopCameraAndPhotos();
      return;
    }

    let cancelled = false;
    let photoIntervalId = null;
    let faceCheckIntervalId = null;

    const initCamera = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setFaceStatusMsg("Camera unavailable • Stay centered");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);

        if (typeof window !== "undefined" && "FaceDetector" in window) {
          try {
            faceDetectorRef.current = new window.FaceDetector({
              fastMode: true,
              maxDetectedFaces: 3,
            });
          } catch {
            faceDetectorRef.current = null;
          }
        }

        setTimeout(() => {
          if (!cancelled) captureAdminSnapshot();
        }, 1200);

        photoIntervalId = setInterval(() => {
          if (!cancelled && photosCapturedRef.current < MAX_ADMIN_PHOTOS) {
            captureAdminSnapshot();
          }
        }, 7000);

        faceCheckIntervalId = setInterval(async () => {
          const vid = videoRef.current;
          if (cancelled || !vid || vid.readyState < 2) return;

          if (faceDetectorRef.current) {
            try {
              const faces = await faceDetectorRef.current.detect(vid);
              if (!faces || faces.length === 0) {
                setFaceAlert("Face not in frame — look straight at camera");
                setFaceStatusMsg("No face detected");
              } else if (faces.length > 1) {
                setFaceAlert("Multiple persons detected — only 1 person allowed");
                setFaceStatusMsg("Multiple faces detected");
              } else {
                const box = faces[0].boundingBox;
                const vidW = vid.videoWidth || 1;
                const centerX = (box.x + box.width / 2) / vidW;
                if (centerX < 0.28 || centerX > 0.72) {
                  setFaceAlert("Keep your face straight & centered");
                  setFaceStatusMsg("Face off-center");
                } else {
                  setFaceAlert("");
                  setFaceStatusMsg("Face straight • Single person verified");
                }
              }
            } catch {
              setFaceAlert("");
              setFaceStatusMsg("Face straight • Camera active");
            }
          } else {
            setFaceAlert("");
            setFaceStatusMsg("Face straight • Camera active");
          }
        }, 2500);
      } catch {
        if (!cancelled) {
          setCameraReady(false);
          setFaceStatusMsg("Allow camera for straight-face monitoring");
        }
      }
    };

    initCamera();

    return () => {
      cancelled = true;
      if (photoIntervalId) clearInterval(photoIntervalId);
      if (faceCheckIntervalId) clearInterval(faceCheckIntervalId);
      stopCameraAndPhotos();
    };
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    stopCameraAndPhotos,
    captureAdminSnapshot,
  ]);

  const stopListening = useCallback(() => {
    clearSilenceCounter();
    if (speechResumeTimerRef.current) {
      clearTimeout(speechResumeTimerRef.current);
      speechResumeTimerRef.current = null;
    }
    setUserCurrentlySpeaking(false);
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
  }, [clearSilenceCounter]);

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

    rec.onstart = () => {
      setIsListening(true);
      startSixToZeroSilenceCounter();
    };

    rec.onresult = (event) => {
      handleStudentInterruptOrSpeak();
      let finalCombined = "";
      let interimCombined = "";
      for (let i = 0; i < event.results.length; i++) {
        const piece = String(event.results[i][0]?.transcript || "").trim();
        if (!piece) continue;
        if (event.results[i].isFinal) {
          finalCombined += `${piece} `;
        } else {
          interimCombined += `${piece} `;
        }
      }
      const cleanFinal = finalCombined.trim();
      const cleanInterim = interimCombined.trim();
      const fullCurrent = [cleanFinal, cleanInterim].filter(Boolean).join(" ").trim();

      setLiveTranscript(cleanInterim || fullCurrent);
      if (cleanFinal) {
        setRecognizedAnswer(cleanFinal);
        setReviewedAnswer("");
      }
      if (fullCurrent) {
        setAnswerText(fullCurrent);
        setReviewedAnswer("");
      }
      handleStudentSilenceResume();
    };

    rec.onspeechstart = () => {
      handleStudentInterruptOrSpeak();
    };

    rec.onspeechend = () => {
      handleStudentSilenceResume();
    };

    rec.onerror = () => {
      setIsListening(false);
      startSixToZeroSilenceCounter();
    };

    rec.onend = () => {
      setIsListening(false);
      if (
        shouldListenRef.current &&
        !sessionDone &&
        !submitSuccess &&
        !terminatedByProctor &&
        !isGenerating &&
        !isSubmitting
      ) {
        try {
          rec.start();
        } catch {
          startSixToZeroSilenceCounter();
        }
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setIsListening(false);
      startSixToZeroSilenceCounter();
    }
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    isGenerating,
    isSubmitting,
    startSixToZeroSilenceCounter,
    handleStudentInterruptOrSpeak,
    handleStudentSilenceResume,
  ]);

  // Keep the latest listener callback so speech completion uses current session state.
  startListeningRef.current = startListening;

  const speakText = useCallback(
    (text) => {
      stopListening();
      if (!text || typeof window === "undefined") return;
      if (!("speechSynthesis" in window)) {
        window.setTimeout(() => startListeningRef.current?.(), 250);
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1;
        utter.pitch = 1.05;

        utter.onstart = () => {
          setIsSpeaking(true);
          clearSilenceCounter();
        };
        utter.onend = () => {
          setIsSpeaking(false);
          // Start the microphone only after SmartBot finishes speaking.
          window.setTimeout(() => startListeningRef.current?.(), 250);
        };
        utter.onerror = () => {
          setIsSpeaking(false);
          window.setTimeout(() => startListeningRef.current?.(), 250);
        };

        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    [stopListening, clearSilenceCounter, startListening]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopCameraAndPhotos();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopListening, stopCameraAndPhotos]);

  const fetchVivas = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const studentId = userId || getLoggedInStudentId();
      const [availRes, histRes] = await Promise.allSettled([
        api.get("/api/student/viva/available", {
          params: studentId ? { studentId } : {},
        }),
        api.get("/api/student/viva/history", {
          params: studentId ? { studentId } : {},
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
          if (vid && (!st || ["completed", "submitted", "evaluated"].includes(st))) {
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
  }, [userId]);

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

  const submitAllToBackend = useCallback(
    async (vivaObj, currentAttemptId, finalQaList) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setVivaError("");
      clearSilenceCounter();
      stopListening();

      try {
        const targetAttemptId = currentAttemptId;
        if (!targetAttemptId) {
          throw new Error("Valid attempt ID is missing. Please restart the viva.");
        }
        const studentId = userId || getLoggedInStudentId();

        const normalizedQa = finalQaList.map((item, idx) => ({
          question_number: item.questionNumber ?? idx + 1,
          topic_name: item.topic || item.topic_name || vivaObj?.subject || "General",
          question: item.question,
          answer: String(item.answer || "").trim() || "No spoken answer provided.",
        }));

        const payload = {
          viva_id: vivaObj?.id,
          attempt_id: targetAttemptId,
          student_id: studentId,
          subject: vivaObj?.subject,
          questions: normalizedQa.map((item) => item.question),
          answers: normalizedQa.map((item) => item.answer),
          qa: normalizedQa,
        };

        const res = await api.post(
          `/api/student/viva/attempt/${targetAttemptId}/submit`,
          payload
        );

        if (res.data?.success === false) {
          throw new Error(res.data?.message || "Submit rejected by server");
        }

        const reportPayload =
          res?.data?.report ||
          res?.data?.result ||
          res?.data?.evaluation ||
          res?.data || {
            status: "Submitted",
            answers: normalizedQa,
          };

        setFinalReport(reportPayload);
        setCompletedVivaIds((prev) =>
          prev.includes(String(vivaObj?.id)) ? prev : [...prev, String(vivaObj?.id)]
        );
        setVivas((prev) =>
          prev.map((item) =>
            String(item.id) === String(vivaObj?.id)
              ? { ...item, alreadyAttempted: true }
              : item
          )
        );

        setSubmitSuccess(true);
        setSessionDone(true);
        setCurrentQuestion("");
        stopCameraAndPhotos();
        await exitFullScreenSafe();
      } catch (err) {
        setVivaError(extractApiError(err, "Failed to submit viva answers."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      clearSilenceCounter,
      stopListening,
      userId,
      stopCameraAndPhotos,
      exitFullScreenSafe,
    ]
  );

  const proceedQuestionOrSubmit = useCallback(
    async ({ spokenAnswer, forceSubmitAll = false }) => {
      if (
        !activeViva ||
        isGenerating ||
        isSubmitting ||
        sessionDone ||
        advancingRef.current
      ) {
        return;
      }

      advancingRef.current = true;
      stopListening();
      setVivaError("");

      const cleanAns = String(spokenAnswer ?? answerRef.current ?? "").trim();
      const existingIdx = qaPairs.findIndex(
        (p) => Number(p.questionNumber) === Number(questionNumber)
      );
      const previousAnswer = existingIdx >= 0 ? String(qaPairs[existingIdx].answer || "").trim() : "";
      const recordedAnswer =
        cleanAns ||
        (previousAnswer && !previousAnswer.toLowerCase().includes("no spoken answer")
          ? previousAnswer
          : forceSubmitAll
          ? ""
          : "No spoken answer recorded during turn.");

      const entry = {
        questionNumber,
        topic: currentTopic,
        question: currentQuestion,
        answer: recordedAnswer,
      };

      const updatedQa =
        existingIdx >= 0
          ? qaPairs.map((p, idx) => (idx === existingIdx ? entry : p))
          : [...qaPairs, entry];

      setQaPairs(updatedQa);
      setRecognizedAnswer(cleanAns);
      setLiveTranscript("");
      setAnswerText("");

      const reachedTargetCount =
        forceSubmitAll || questionNumber >= activeViva.total_questions;

      if (reachedTargetCount) {
        if (cleanAns) {
          try {
            await generateReplyFromModel({
              viva: activeViva,
              topic: currentTopic,
              question: currentQuestion,
              studentAnswer: cleanAns,
              isLastQuestion: true,
            });
          } catch {
            // ignore reply error before submit
          }
        }
        setShowSubmitConfirm(true);
        advancingRef.current = false;
        return;
      }

      const nextQNum = questionNumber + 1;
      const nextTopic = pickRandomTopic(
        activeViva.topics,
        usedTopics,
        activeViva.subject
      );

      const alreadyGeneratedNext = updatedQa.find(
        (item) => Number(item.questionNumber) === nextQNum
      );

      setQuestionNumber(nextQNum);
      if (alreadyGeneratedNext) {
        setCurrentTopic(alreadyGeneratedNext.topic || activeViva.subject);
        setCurrentQuestion(alreadyGeneratedNext.question || "");
        setAnswerText("");
        setRecognizedAnswer("");
        setLiveTranscript("");
        advancingRef.current = false;
        speakText(alreadyGeneratedNext.question || "");
        return;
      }

      setCurrentTopic(nextTopic);
      setUsedTopics((prev) => [...prev, nextTopic]);
      setIsGenerating(true);

      let nextQuestion = "";
      try {
        nextQuestion = await generateQuestionFromModel({
          viva: activeViva,
          topic: nextTopic,
          questionNumber: nextQNum,
          askedQuestions,
        });
      } catch (err) {
        setVivaError(extractApiError(err, "Unable to generate next question."));
      } finally {
        setIsGenerating(false);
        advancingRef.current = false;
      }

      if (nextQuestion) {
        setCurrentQuestion(nextQuestion);
        setAskedQuestions((prev) => [...prev, nextQuestion]);

        let spokenReply = "";
        if (cleanAns) {
          try {
            spokenReply = await generateReplyFromModel({
              viva: activeViva,
              topic: currentTopic,
              question: currentQuestion,
              studentAnswer: cleanAns,
              isLastQuestion: false,
            });
          } catch {
            spokenReply = "";
          }
        }

        speakText([spokenReply, nextQuestion].filter(Boolean).join(" "));
      } else {
        startListening();
      }
    },
    [
      activeViva,
      isGenerating,
      isSubmitting,
      sessionDone,
      stopListening,
      qaPairs,
      questionNumber,
      currentTopic,
      currentQuestion,
      submitAllToBackend,
      attemptId,
      usedTopics,
      askedQuestions,
      speakText,
      startListening,
    ]
  );

  useEffect(() => {
    autoAdvanceHandlerRef.current = () => {
      // Question changes only when the student presses Done Answer.
    };
  }, [proceedQuestionOrSubmit]);

  useEffect(() => {
    timeUpHandlerRef.current = () => {
      if (activeViva && !sessionDone && !submitSuccess && !terminatedByProctor) {
        proceedQuestionOrSubmit({
          spokenAnswer: answerRef.current,
          forceSubmitAll: true,
        });
      }
    };
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    proceedQuestionOrSubmit,
  ]);

 const startVivaSession = useCallback(
  async (vivaItem) => {
    if (!vivaItem) return;

    if (
      vivaItem.alreadyAttempted ||
      completedVivaIds.includes(String(vivaItem.id))
    ) {
      setErrorMsg("You have already completed this viva.");
      return;
    }

    stopListening();
    clearSilenceCounter();

    advancingRef.current = false;
    switchCountRef.current = 0;
    lastSwitchTsRef.current = 0;
    photosCapturedRef.current = 0;

    setCapturedPhotosCount(0);
    setFaceAlert("");
    setProctorWarning("");
    setTerminatedByProctor(false);
    setVivaError("");
    setFinalReport(null);
    setQaPairs([]);
    setAskedQuestions([]);
    setAnswerText("");
    setRecognizedAnswer("");
    setReviewedAnswer("");
    setLiveTranscript("");
    setSessionDone(false);
    setSubmitSuccess(false);
    setShowSubmitConfirm(false);
    setRemainingSeconds(VIVA_DURATION_SECONDS);

    await requestAutoFullScreen();

    let currentAttemptId = null;
    const studentId = userId || getLoggedInStudentId();

    // Create attempt in backend
    try {
      const res = await api.post(
        `/api/student/viva/${vivaItem.id}/start`,
        {
          student_id: studentId,
        }
      );

      if (
        res?.data?.already_attempted ||
        res?.data?.alreadyAttempted
      ) {
        setErrorMsg("You have already attempted this viva.");

        setCompletedVivaIds((prev) =>
          prev.includes(String(vivaItem.id))
            ? prev
            : [...prev, String(vivaItem.id)]
        );

        await exitFullScreenSafe();
        return;
      }

      currentAttemptId =
        res?.data?.attempt_id ||
        res?.data?.attemptId ||
        res?.data?.id ||
        null;

      if (!currentAttemptId) {
        throw new Error(
          "Backend did not return a valid attempt ID."
        );
      }
    } catch (err) {
      const msg = extractApiError(err, "Unable to start Viva.");

      setErrorMsg(msg);
      await exitFullScreenSafe();
      return;
    }

    // Initialize Viva
    const firstTopic = pickRandomTopic(
      vivaItem.topics,
      [],
      vivaItem.subject
    );

    setActiveViva(vivaItem);
    setAttemptId(currentAttemptId);
    setQuestionNumber(1);
    setCurrentTopic(firstTopic);
    setUsedTopics([firstTopic]);
    setIsGenerating(true);

    // Generate first question
    let firstQuestion = "";

    try {
      firstQuestion = await generateQuestionFromModel({
        viva: vivaItem,
        topic: firstTopic,
        questionNumber: 1,
        askedQuestions: [],
      });
    } catch (err) {
      setVivaError(
        extractApiError(
          err,
          "Unable to generate the first question."
        )
      );
    } finally {
      setIsGenerating(false);
    }

    setCurrentQuestion(firstQuestion);
    setAskedQuestions(firstQuestion ? [firstQuestion] : []);

    if (firstQuestion) {
      speakText(firstQuestion);
    } else {
      startListening();
    }
  },
  [
    completedVivaIds,
    stopListening,
    clearSilenceCounter,
    requestAutoFullScreen,
    userId,
    exitFullScreenSafe,
    speakText,
    startListening,
  ]
);

const handleSelectVivaCard = useCallback((vivaItem) => {
  setErrorMsg("");
  setStagedViva(vivaItem);
  setHasClickedStartOnce(false);
}, []);


  const handleSingleStartClick = useCallback(async () => {
    if (!stagedViva || hasClickedStartOnce) return;
    setHasClickedStartOnce(true);
    await startVivaSession(stagedViva);
  }, [stagedViva, hasClickedStartOnce, startVivaSession]);

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (timeUpHandlerRef.current) {
            timeUpHandlerRef.current();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeViva, sessionDone, submitSuccess, terminatedByProctor]);

  const triggerProctorViolation = useCallback(
    async (reasonLabel) => {
      if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
        return;
      }

      const now = Date.now();
      if (now - lastSwitchTsRef.current < 900) return;
      lastSwitchTsRef.current = now;

      const nextCount = switchCountRef.current + 1;
      switchCountRef.current = nextCount;

      if (nextCount === 1) {
        const warnText = `Warning 1/2: ${reasonLabel} detected during viva. One more tab/screen switch will end your viva automatically.`;
        setProctorWarning(warnText);
        speakText(warnText);
        return;
      }

      stopListening();
      clearSilenceCounter();
      stopCameraAndPhotos();
      setTerminatedByProctor(true);
      setSessionDone(true);
      setProctorWarning("");
      await exitFullScreenSafe();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
    [
      activeViva,
      sessionDone,
      submitSuccess,
      terminatedByProctor,
      speakText,
      stopListening,
      clearSilenceCounter,
      stopCameraAndPhotos,
      exitFullScreenSafe,
    ]
  );

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerProctorViolation("Tab switch or minimizing window");
      }
    };

    const onWindowBlur = () => {
      setTimeout(() => {
        if (
          document.hidden ||
          (typeof document.hasFocus === "function" && !document.hasFocus())
        ) {
          triggerProctorViolation("Leaving the viva window");
        }
      }, 150);
    };

    const onKeyDown = (e) => {
      if (
        e.key === "F12" ||
        (e.altKey && e.key === "Tab") ||
        ((e.ctrlKey || e.metaKey) &&
          e.shiftKey &&
          ["i", "I", "j", "J", "c", "C"].includes(e.key))
      ) {
        e.preventDefault();
        triggerProctorViolation("Restricted shortcut key");
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    triggerProctorViolation,
  ]);

  const handleBackToList = useCallback(async () => {
    stopListening();
    clearSilenceCounter();
    stopCameraAndPhotos();
    await exitFullScreenSafe();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setActiveViva(null);
    setAttemptId(null);
    setStagedViva(null);
    setHasClickedStartOnce(false);
    setCurrentQuestion("");
    setAskedQuestions([]);
    setQaPairs([]);
    setAnswerText("");
    setRecognizedAnswer("");
    setReviewedAnswer("");
    setLiveTranscript("");
    setFinalReport(null);
    setSessionDone(false);
    setSubmitSuccess(false);
    setShowSubmitConfirm(false);
    setTerminatedByProctor(false);
    setProctorWarning("");
    setFaceAlert("");
    setVivaError("");
    fetchVivas();
  }, [
    stopListening,
    clearSilenceCounter,
    stopCameraAndPhotos,
    exitFullScreenSafe,
    fetchVivas,
  ]);

  const handleQuestionCircleClick = useCallback(
    (number) => {
      if (!activeViva || isGenerating || isSubmitting || advancingRef.current) return;
      const item = qaPairs.find((entry) => Number(entry.questionNumber) === Number(number));
      if (!item) return; // Future questions are not available until generated.

      stopListening();
      clearSilenceCounter();
      setShowSubmitConfirm(false);
      setQuestionNumber(Number(number));
      setCurrentTopic(item.topic || activeViva.subject);
      setCurrentQuestion(item.question || "");
      setAnswerText("");
      setRecognizedAnswer("");
      setReviewedAnswer(String(item.answer || "").trim());
      setLiveTranscript("");
      speakText(item.question || "");
    },
    [activeViva, qaPairs, isGenerating, isSubmitting, stopListening, clearSilenceCounter, speakText]
  );

  const handleConfirmSubmit = useCallback(() => {
    if (!activeViva || !attemptId || isSubmitting) return;
    submitAllToBackend(activeViva, attemptId, qaPairs);
  }, [activeViva, attemptId, isSubmitting, submitAllToBackend, qaPairs]);

  const displayName = studentName || "Student";
  const displayClass = studentClass ? `Class ${studentClass}` : "";

  if (terminatedByProctor) {
    return (
      <div style={vivaStyles.summaryCard}>
        <style>{vivaKeyframesCss}</style>
        <h3 style={{ marginTop: 0, color: "#991b1b" }}>
          Viva Terminated by AI Proctoring
        </h3>
        <p style={vivaStyles.mutedText}>
          Tab or window switching was detected a second time. Your session has ended.
        </p>
        <button
          type="button"
          onClick={handleBackToList}
          style={{ ...vivaStyles.primaryBtn, marginTop: "16px" }}
        >
          Back to Viva List
        </button>
      </div>
    );
  }

  if (activeViva && (sessionDone || submitSuccess)) {
    return (
      <div style={vivaStyles.summaryCard}>
        <style>{vivaKeyframesCss}</style>
        <h3 style={{ marginTop: 0, color: "#0f172a" }}>
          {isSubmitting
            ? "Submitting Viva..."
            : submitSuccess
            ? "Viva Submitted Successfully"
            : "Viva Completed"}
        </h3>
        {vivaError && <div style={vivaStyles.errorBanner}>{vivaError}</div>}
        {finalReport && (
          <div
            style={{
              textAlign: "left",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "10px",
              padding: "14px",
              marginTop: "12px",
              fontSize: "14px",
              color: "#0f172a",
            }}
          >
            {(finalReport.score !== undefined ||
              finalReport.total_score !== undefined) && (
              <div>
                <strong>Score:</strong>{" "}
                {finalReport.score ?? finalReport.total_score}
                {finalReport.max_score ? ` / ${finalReport.max_score}` : ""}
              </div>
            )}
            {finalReport.percentage !== undefined && (
              <div>
                <strong>Percentage:</strong> {finalReport.percentage}%
              </div>
            )}
            {(finalReport.feedback || finalReport.summary) && (
              <div style={{ marginTop: "6px" }}>
                <strong>Feedback:</strong>{" "}
                {finalReport.feedback || finalReport.summary}
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={handleBackToList}
          style={{ ...vivaStyles.primaryBtn, marginTop: "16px" }}
        >
          Back to Viva List
        </button>
      </div>
    );
  }

  if (isFullscreenSessionActive) {
    const displayedSpeechText =
      liveTranscript || recognizedAnswer || answerText || "";

    return (
      <div style={vivaStyles.fullscreenShell}>
        <style>{vivaKeyframesCss}</style>

        <div style={vivaStyles.fullscreenTopBar}>
          <div style={vivaStyles.fullscreenMeta}>
            {displayName}
            {displayClass ? ` • ${displayClass}` : ""} • {activeViva.title} • Q{" "}
            {questionNumber}/{activeViva.total_questions} • ⏱{" "}
            {formatClock(remainingSeconds)}
          </div>

          <div style={vivaStyles.fullscreenActions}>
            <button
              type="button"
              onClick={() => {
                setAnswerText("");
                setRecognizedAnswer("");
                setReviewedAnswer("");
                setLiveTranscript("");
                startListening();
              }}
              disabled={isSpeaking || isGenerating || isSubmitting || isListening}
              style={{
                ...vivaStyles.speakAnswerBtn,
                ...(isSpeaking || isGenerating || isSubmitting || isListening
                  ? vivaStyles.disabledBtn
                  : {}),
              }}
            >
              {isListening ? "Listening..." : "Speak Answer"}
            </button>

            <button
              type="button"
              onClick={() =>
                proceedQuestionOrSubmit({
                  spokenAnswer: answerRef.current,
                  forceSubmitAll: false,
                })
              }
              disabled={isGenerating || isSubmitting || isSpeaking}
              style={{
                ...vivaStyles.doneAnswerBtn,
                ...(isGenerating || isSubmitting || isSpeaking
                  ? vivaStyles.disabledBtn
                  : {}),
              }}
            >
              {questionNumber >= activeViva.total_questions
                ? (isSubmitting ? "Submitting..." : "Submit Viva")
                : "Done Answer"}
            </button>

            <button
              type="button"
              onClick={handleBackToList}
              style={vivaStyles.secondaryBtn}
            >
              Exit
            </button>
          </div>
        </div>

        {proctorWarning && (
          <div style={vivaStyles.warningBanner}>{proctorWarning}</div>
        )}
        {faceAlert && <div style={vivaStyles.warningBanner}>{faceAlert}</div>}
        {vivaError && <div style={vivaStyles.errorBanner}>{vivaError}</div>}

        <div style={vivaStyles.singleQuestionStrip}>
          <div style={vivaStyles.questionText}>
            {isGenerating && !currentQuestion
              ? "SmartBot is thinking..."
              : currentQuestion || "Waiting for SmartBot question..."}
          </div>
          {displayedSpeechText && (
            <div
              style={{
                marginTop: "6px",
                fontSize: "14px",
                color: "#ffffff",
                fontWeight: 600,
                textShadow: "0 1px 3px rgba(0,0,0,0.65)",
              }}
            >
              {liveTranscript && isListening
                ? `Listening: ${liveTranscript}`
                : reviewedAnswer && !answerText && !recognizedAnswer
                ? `Previously saved answer: ${reviewedAnswer}`
                : `Your answer: ${recognizedAnswer || answerText}`}
            </div>
          )}
        </div>

        {showSubmitConfirm && (
          <div style={vivaStyles.confirmOverlay}>
            <div style={vivaStyles.confirmCard}>
              <h2 style={{ margin: "0 0 6px", color: "#0f172a" }}>Review your Viva answers</h2>
              <p style={{ margin: "0 0 12px", color: "#475569", fontSize: "13px" }}>
                Check each question and answer. Use the numbered circles to edit an answer before final submission.
              </p>
              <div style={vivaStyles.confirmList}>
                {Array.from({ length: Number(activeViva.total_questions) || 5 }, (_, index) => {
                  const number = index + 1;
                  const item = qaPairs.find((entry) => Number(entry.questionNumber) === number);
                  const answer = String(item?.answer || "").trim();
                  const answered = answer && !answer.toLowerCase().includes("no spoken answer");
                  return (
                    <div key={number} style={vivaStyles.confirmItem}>
                      <div style={{ fontWeight: 800, color: "#0f172a" }}>Q{number}. {item?.question || "Question not generated"}</div>
                      <div style={{ marginTop: 5, color: answered ? "#166534" : "#b91c1c" }}>
                        {answered ? `Answer: ${answer}` : "Not answered"}
                      </div>
                      <button type="button" style={vivaStyles.editAnswerBtn} onClick={() => handleQuestionCircleClick(number)}>
                        Review / Edit
                      </button>
                    </div>
                  );
                })}
              </div>
              <div style={vivaStyles.confirmActions}>
                <button type="button" style={vivaStyles.secondaryBtn} onClick={() => setShowSubmitConfirm(false)}>Continue Editing</button>
                <button type="button" style={vivaStyles.confirmSubmitBtn} disabled={isSubmitting} onClick={handleConfirmSubmit}>
                  {isSubmitting ? "Submitting..." : "Confirm & Submit Viva"}
                </button>
              </div>
              {vivaError && <div style={vivaStyles.errorBanner}>{vivaError}</div>}
            </div>
          </div>
        )}

        {silenceNumber !== null && (
          <div style={vivaStyles.centerSilenceNumber}>{silenceNumber}</div>
        )}

        <div style={vivaStyles.sessionMainLayout}>
          <aside style={vivaStyles.questionProgressRail} aria-label="Question progress">
            <div style={vivaStyles.progressLegend}>Q</div>
            {Array.from(
              { length: Number(activeViva.total_questions) || 5 },
              (_, index) => {
                const number = index + 1;
                const saved = qaPairs.find(
                  (item) => Number(item.questionNumber) === number
                );
                const answer = String(saved?.answer || "").trim();
                const hasAnswer =
                  Boolean(answer) &&
                  !answer.toLowerCase().includes("no spoken answer");

                const isPast = number < questionNumber;
                const isCurrent = number === questionNumber;
                const circleStyle = hasAnswer
                  ? vivaStyles.questionCircleAnswered
                  : saved || isPast
                  ? vivaStyles.questionCircleSkipped
                  : isCurrent
                  ? vivaStyles.questionCircleCurrent
                  : vivaStyles.questionCirclePending;

                return (
                  <button
                    key={number}
                    type="button"
                    onClick={() => handleQuestionCircleClick(number)}
                    disabled={!saved || isGenerating || isSubmitting}
                    title={
                      hasAnswer
                        ? `Question ${number}: answered — click to review or re-answer`
                        : saved || isPast
                        ? `Question ${number}: skipped — click to answer again`
                        : isCurrent
                        ? `Question ${number}: current`
                        : `Question ${number}: pending`
                    }
                    style={{
                      ...vivaStyles.questionCircle,
                      ...circleStyle,
                      ...(saved ? vivaStyles.questionCircleClickable : {}),
                      ...(!saved ? vivaStyles.questionCircleDisabled : {}),
                    }}
                  >
                    {number}
                  </button>
                );
              }
            )}
          </aside>

          <div style={vivaStyles.twoBoxesGrid}>
          <VivaBot3DPanel
            isSpeaking={isSpeaking}
            isListening={isListening}
            isGenerating={isGenerating}
            isSubmitting={isSubmitting}
            pupilOffset={pupilOffset}
          />

          <div
            style={{
              ...vivaStyles.boxCard,
              ...(lastPhotoFlash ? vivaStyles.photoFlashRing : {}),
            }}
          >
            <div style={vivaStyles.boxHeaderRow}>
              <span style={vivaStyles.camBadge}>● Student Camera</span>
              <span style={vivaStyles.photoCountText}>
                Photos {capturedPhotosCount}/{MAX_ADMIN_PHOTOS}
              </span>
            </div>

            <div style={vivaStyles.videoBox}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={vivaStyles.videoElement}
              />
              {!cameraReady && (
                <div style={vivaStyles.videoPlaceholder}>
                  Starting camera...
                </div>
              )}
            </div>

            <div style={vivaStyles.camFooterText}>{faceStatusMsg}</div>
          </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={vivaStyles.lobbyContainer}>
      <style>{vivaKeyframesCss}</style>

      <div style={vivaStyles.lobbyHeader}>
        <div>
          <h2 style={vivaStyles.lobbyTitle}>AI Voice Viva</h2>
          <p style={vivaStyles.mutedText}>
            {displayName}
            {displayClass ? ` • ${displayClass}` : ""}
          </p>
        </div>
      </div>

      {errorMsg && <div style={vivaStyles.errorBanner}>{errorMsg}</div>}

      {stagedViva && !stagedViva.alreadyAttempted && (
        <div style={vivaStyles.startGateCard}>
          <div>
            <div style={vivaStyles.stagedTitle}>{stagedViva.title}</div>
            <div style={vivaStyles.mutedText}>
              {stagedViva.subject} • {stagedViva.total_questions} Questions •{" "}
              {stagedViva.difficulty}
            </div>
          </div>
          <button
            type="button"
            disabled={hasClickedStartOnce}
            onClick={handleSingleStartClick}
            style={{
              ...vivaStyles.startVivaBtn,
              ...(hasClickedStartOnce ? vivaStyles.disabledBtn : {}),
            }}
          >
            {hasClickedStartOnce ? "Starting..." : "Start Viva"}
          </button>
        </div>
      )}

      <div style={vivaStyles.filterRow}>
        {subjects.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => setSelectedSubject(subj)}
            style={{
              ...vivaStyles.filterChip,
              ...(selectedSubject === subj ? vivaStyles.filterChipActive : {}),
            }}
          >
            {subj}
          </button>
        ))}
      </div>

      {loading ? (
        <p style={vivaStyles.mutedText}>Loading available vivas...</p>
      ) : filteredVivas.length === 0 ? (
        <p style={vivaStyles.mutedText}>No vivas available right now.</p>
      ) : (
        <div style={vivaStyles.vivaGrid}>
          {filteredVivas.map((v) => {
            const isDone =
              v.alreadyAttempted || completedVivaIds.includes(String(v.id));
            const isSelected = stagedViva && String(stagedViva.id) === String(v.id);
            return (
              <div key={v.id} style={vivaStyles.vivaCard}>
                <div>
                  <div style={vivaStyles.cardTop}>
                    <span style={vivaStyles.subjectTag}>{v.subject}</span>
                    <span style={vivaStyles.qCountTag}>
                      {v.total_questions} Qs
                    </span>
                  </div>
                  <h3 style={vivaStyles.cardTitle}>{v.title}</h3>
                  {v.description && (
                    <p style={vivaStyles.cardDesc}>{v.description}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isDone}
                  onClick={() => handleSelectVivaCard(v)}
                  style={{
                    ...vivaStyles.primaryBtn,
                    ...(isDone ? vivaStyles.disabledBtn : {}),
                  }}
                >
                  {isDone
                    ? "Already Attempted"
                    : isSelected
                    ? "Selected"
                    : "Select Viva"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------
// STYLES & ANIMATIONS
// --------------------------------------------------

const vivaKeyframesCss = `
@keyframes vivaFloat {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-6px); }
}
@keyframes vivaOrbitSpin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes vivaBlink {
  0%, 92%, 100% { transform: scaleY(1); }
  95%, 97% { transform: scaleY(0.08); }
}
@keyframes vivaTalkPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.04); }
}
@keyframes vivaWave {
  0%, 100% { transform: scaleY(0.5); }
  50% { transform: scaleY(1.35); }
}
.viva-3d-float {
  animation: vivaFloat 3.6s ease-in-out infinite;
}
.viva-3d-orbit-a {
  animation: vivaOrbitSpin 9s linear infinite;
}
.viva-3d-orbit-b {
  animation: vivaOrbitSpin 13s linear infinite reverse;
}
.viva-eye-blink {
  animation: vivaBlink 4.2s infinite;
}
.viva-3d-talk {
  animation: vivaTalkPulse 0.65s ease-in-out infinite;
}
.viva-wave-anim {
  animation: vivaWave 0.75s ease-in-out infinite;
}
`;

const vivaStyles = {
  fullscreenShell: {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    background: "#070b14",
    color: "#f8fafc",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: "18px 24px",
    overflow: "hidden",
  },
  fullscreenTopBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    flexWrap: "wrap",
  },
  fullscreenMeta: {
    fontSize: "14px",
    fontWeight: 600,
    color: "#cbd5e1",
  },
  fullscreenActions: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap",
  },
  speakAnswerBtn: {
    background: "#7c3aed",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 16px",
    fontWeight: 700,
    cursor: "pointer",
  },
  doneAnswerBtn: {
    background: "#0ea5e9",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 16px",
    fontWeight: 600,
    cursor: "pointer",
  },
  submitVivaBtn: {
    background: "#16a34a",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 16px",
    fontWeight: 600,
    cursor: "pointer",
  },
  singleQuestionStrip: {
    textAlign: "center",
    padding: "8px 16px",
  },
  questionText: {
    fontSize: "20px",
    fontWeight: 600,
    color: "#f1f5f9",
    lineHeight: 1.45,
  },
  centerSilenceNumber: {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    zIndex: 10020,
    fontSize: "88px",
    fontWeight: 800,
    lineHeight: 1,
    color: "#38bdf8",
    textShadow: "0 0 28px rgba(56, 189, 248, 0.55)",
    pointerEvents: "none",
    userSelect: "none",
  },
  sessionMainLayout: {
    display: "grid",
    gridTemplateColumns: "58px minmax(0, 1fr)",
    gap: "16px",
    alignItems: "stretch",
    width: "100%",
    maxWidth: "1180px",
    margin: "0 auto",
    flex: 1,
    minHeight: 0,
  },
  questionProgressRail: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: "12px",
    padding: "10px 4px",
    overflowY: "auto",
    maxHeight: "74vh",
    borderRadius: "14px",
    background: "rgba(15, 23, 42, 0.72)",
    border: "1px solid rgba(148, 163, 184, 0.20)",
  },
  questionCircle: {
    width: "38px",
    height: "38px",
    minWidth: "38px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "14px",
    fontWeight: 800,
    border: "2px solid transparent",
    boxShadow: "0 2px 10px rgba(0,0,0,0.25)",
    padding: 0,
    fontFamily: "inherit",
  },
  questionCircleAnswered: {
    color: "#052e16",
    background: "#4ade80",
    borderColor: "#22c55e",
  },
  questionCircleSkipped: {
    color: "#ffffff",
    background: "#dc2626",
    borderColor: "#f87171",
  },
  questionCircleCurrent: {
    color: "#ffffff",
    background: "#2563eb",
    borderColor: "#93c5fd",
    boxShadow: "0 0 0 4px rgba(37,99,235,0.20)",
  },
  questionCirclePending: {
    color: "#cbd5e1",
    background: "#334155",
    borderColor: "#64748b",
  },
  progressLegend: {
    color: "#cbd5e1",
    fontSize: "11px",
    fontWeight: 800,
    letterSpacing: "0.08em",
    paddingBottom: "2px",
  },
  questionCircleClickable: {
    cursor: "pointer",
    transition: "transform 0.15s ease, box-shadow 0.15s ease",
  },
  questionCircleDisabled: {
    cursor: "not-allowed",
    opacity: 0.55,
  },
  confirmOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 10030,
    background: "rgba(2, 6, 23, 0.82)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "18px",
  },
  confirmCard: {
    width: "min(760px, 96vw)",
    maxHeight: "86vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    background: "#ffffff",
    borderRadius: "16px",
    padding: "20px",
    boxShadow: "0 24px 70px rgba(0,0,0,0.4)",
  },
  confirmList: {
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    padding: "2px 4px 8px 0",
  },
  confirmItem: {
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "12px",
    fontSize: "13px",
    lineHeight: 1.5,
  },
  editAnswerBtn: {
    marginTop: "8px",
    border: "1px solid #0284c7",
    background: "#eff6ff",
    color: "#0369a1",
    borderRadius: "7px",
    padding: "6px 10px",
    fontWeight: 700,
    cursor: "pointer",
  },
  confirmActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    flexWrap: "wrap",
    paddingTop: "12px",
    borderTop: "1px solid #e2e8f0",
    marginTop: "8px",
  },
  confirmSubmitBtn: {
    border: "none",
    background: "#16a34a",
    color: "#ffffff",
    borderRadius: "8px",
    padding: "9px 14px",
    fontWeight: 800,
    cursor: "pointer",
  },
  twoBoxesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "24px",
    alignItems: "stretch",
    width: "100%",
    maxWidth: "1100px",
    margin: "0 auto",
    flex: 1,
    maxHeight: "74vh",
  },
  boxCard: {
    background: "rgba(15, 23, 42, 0.92)",
    border: "1px solid rgba(148, 163, 184, 0.25)",
    borderRadius: "18px",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    overflow: "hidden",
  },
  photoFlashRing: {
    boxShadow: "0 0 0 3px #38bdf8",
  },
  boxHeaderRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px",
  },
  botTitle: {
    fontWeight: 700,
    color: "#38bdf8",
    fontSize: "14px",
  },
  botBadge: {
    fontSize: "12px",
    padding: "3px 10px",
    borderRadius: "999px",
    background: "rgba(56, 189, 248, 0.16)",
    color: "#7dd3fc",
    fontWeight: 600,
  },
  bot3DStage: {
    position: "relative",
    flex: 1,
    minHeight: "230px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "14px",
    background:
      "radial-gradient(circle at 50% 40%, rgba(56, 189, 248, 0.18), rgba(2, 6, 23, 0.9))",
    overflow: "hidden",
  },
  bot3DOrbitA: {
    position: "absolute",
    width: "190px",
    height: "190px",
    borderRadius: "50%",
    border: "1px dashed rgba(56, 189, 248, 0.35)",
  },
  bot3DOrbitB: {
    position: "absolute",
    width: "230px",
    height: "230px",
    borderRadius: "50%",
    border: "1px solid rgba(129, 140, 248, 0.22)",
  },
  bot3DCharacter: {
    position: "relative",
    zIndex: 2,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "8px",
  },
  bot3DHead: {
    position: "relative",
    width: "112px",
    height: "92px",
    borderRadius: "28px",
    background: "linear-gradient(145deg, #1e293b, #0f172a)",
    border: "2px solid #38bdf8",
    boxShadow: "0 12px 28px rgba(2, 132, 199, 0.35)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "16px",
  },
  botAntenna: {
    position: "absolute",
    top: "-12px",
    left: "50%",
    transform: "translateX(-50%)",
    width: "10px",
    height: "10px",
    borderRadius: "50%",
    background: "#34d399",
    boxShadow: "0 0 10px #34d399",
  },
  botEyeSocket: {
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    background: "#020617",
    border: "1px solid rgba(125, 211, 252, 0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  botEyeBall: {
    width: "20px",
    height: "20px",
    borderRadius: "50%",
    background: "#e0f2fe",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "transform 0.08s linear",
  },
  botPupil: {
    position: "relative",
    width: "10px",
    height: "10px",
    borderRadius: "50%",
    background: "#0284c7",
  },
  botGlint: {
    position: "absolute",
    top: "1px",
    right: "1px",
    width: "4px",
    height: "4px",
    borderRadius: "50%",
    background: "#ffffff",
  },
  bot3DBody: {
    width: "136px",
    height: "56px",
    borderRadius: "24px 24px 14px 14px",
    background: "linear-gradient(180deg, #1e293b, #090d16)",
    border: "1.5px solid rgba(56, 189, 248, 0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 10px 24px rgba(0, 0, 0, 0.45)",
  },
  botCoreLight: {
    width: "22px",
    height: "10px",
    borderRadius: "999px",
    background: "#38bdf8",
    boxShadow: "0 0 12px #38bdf8",
  },
  waveStrip: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    height: "28px",
    marginTop: "10px",
  },
  waveBar: {
    width: "5px",
    borderRadius: "999px",
    transition: "height 0.15s ease",
  },
  camBadge: {
    fontSize: "12px",
    fontWeight: 700,
    color: "#4ade80",
  },
  photoCountText: {
    fontSize: "12px",
    color: "#cbd5e1",
  },
  videoBox: {
    position: "relative",
    flex: 1,
    minHeight: "230px",
    borderRadius: "14px",
    overflow: "hidden",
    background: "#020617",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  videoElement: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    transform: "scaleX(-1)",
  },
  videoPlaceholder: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
    textAlign: "center",
    color: "#94a3b8",
    fontSize: "14px",
  },
  camFooterText: {
    marginTop: "10px",
    fontSize: "13px",
    color: "#e2e8f0",
    textAlign: "center",
  },
  warningBanner: {
    background: "rgba(234, 179, 8, 0.16)",
    border: "1px solid #eab308",
    color: "#fde047",
    padding: "8px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    textAlign: "center",
  },
  errorBanner: {
    background: "rgba(239, 68, 68, 0.16)",
    border: "1px solid #ef4444",
    color: "#fca5a5",
    padding: "8px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    marginBottom: "12px",
  },
  lobbyContainer: {
    padding: "20px",
    maxWidth: "1080px",
    margin: "0 auto",
  },
  lobbyHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "16px",
  },
  lobbyTitle: {
    margin: 0,
    fontSize: "24px",
  },
  mutedText: {
    color: "#64748b",
    margin: "4px 0 0",
    fontSize: "14px",
  },
  startGateCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    padding: "16px",
    borderRadius: "12px",
    border: "1px solid #0284c7",
    background: "#f0f9ff",
    marginBottom: "16px",
  },
  stagedTitle: {
    fontWeight: 700,
    fontSize: "16px",
    color: "#0f172a",
  },
  startVivaBtn: {
    background: "#0284c7",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "10px 20px",
    fontWeight: 700,
    cursor: "pointer",
  },
  filterRow: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    marginBottom: "16px",
  },
  filterChip: {
    padding: "6px 14px",
    borderRadius: "999px",
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    cursor: "pointer",
    fontSize: "13px",
  },
  filterChipActive: {
    background: "#0f172a",
    color: "#ffffff",
    borderColor: "#0f172a",
  },
  vivaGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: "16px",
  },
  vivaCard: {
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "16px",
    background: "#ffffff",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: "10px",
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  subjectTag: {
    fontSize: "12px",
    fontWeight: 700,
    color: "#0284c7",
  },
  qCountTag: {
    fontSize: "12px",
    color: "#64748b",
  },
  cardTitle: {
    margin: 0,
    fontSize: "17px",
    color: "#0f172a",
  },
  cardDesc: {
    margin: 0,
    fontSize: "13px",
    color: "#475569",
  },
  primaryBtn: {
    background: "#0f172a",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  secondaryBtn: {
    background: "#f1f5f9",
    color: "#0f172a",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    padding: "8px 14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  disabledBtn: {
    background: "#94a3b8",
    cursor: "not-allowed",
  },
  summaryCard: {
    maxWidth: "480px",
    margin: "48px auto",
    padding: "24px",
    borderRadius: "14px",
    border: "1px solid #e2e8f0",
    background: "#ffffff",
    textAlign: "center",
  },
};

export default StudentViva;