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
    [stopListening, clearSilenceCounter]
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

  // Submits ONLY questions where the student actually provided an answer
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

        const answeredQa = (Array.isArray(finalQaList) ? finalQaList : [])
          .map((item, idx) => ({
            question_number: item.questionNumber ?? idx + 1,
            topic_name: item.topic || item.topic_name || vivaObj?.subject || "General",
            question: item.question,
            answer: String(item.answer || "").trim(),
          }))
          .filter((item) => item.answer.length > 0);

        const payload = {
          viva_id: vivaObj?.id,
          attempt_id: targetAttemptId,
          student_id: studentId,
          subject: vivaObj?.subject,
          answered_count: answeredQa.length,
          total_questions: vivaObj?.total_questions ?? 5,
          is_partial: answeredQa.length < (vivaObj?.total_questions ?? 5),
          questions: answeredQa.map((item) => item.question),
          answers: answeredQa.map((item) => item.answer),
          qa: answeredQa,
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
            answers: answeredQa,
          };

        setFinalReport(reportPayload);
        setSubmitSuccess(true);
        setSessionDone(true);
        setShowSubmitConfirm(false);

        if (vivaObj?.id !== undefined && vivaObj?.id !== null) {
          setCompletedVivaIds((prev) =>
            prev.includes(String(vivaObj.id)) ? prev : [...prev, String(vivaObj.id)]
          );
        }

        await exitFullScreenSafe();
      } catch (err) {
        setVivaError(extractApiError(err, "Failed to submit viva answers."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, clearSilenceCounter, stopListening, userId, exitFullScreenSafe]
  );

  const buildAnsweredListWithCurrent = useCallback(
    (baseQaList) => {
      const list = Array.isArray(baseQaList) ? [...baseQaList] : [];
      const currentAns = String(answerRef.current || "").trim();
      if (currentQuestion && currentAns) {
        const alreadySaved = list.some(
          (item) =>
            Number(item.questionNumber) === Number(questionNumber) &&
            item.question === currentQuestion
        );
        if (!alreadySaved) {
          list.push({
            questionNumber,
            topic: currentTopic || activeViva?.subject || "General",
            question: currentQuestion,
            answer: currentAns,
          });
        }
      }
      return list;
    },
    [currentQuestion, questionNumber, currentTopic, activeViva]
  );

  const handleTimeUp = useCallback(async () => {
    if (!activeViva || isSubmitting || sessionDone || submitSuccess) return;
    const answeredOnly = buildAnsweredListWithCurrent(qaPairs);
    await submitAllToBackend(activeViva, attemptId, answeredOnly);
  }, [
    activeViva,
    isSubmitting,
    sessionDone,
    submitSuccess,
    buildAnsweredListWithCurrent,
    qaPairs,
    attemptId,
    submitAllToBackend,
  ]);

  timeUpHandlerRef.current = handleTimeUp;

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (timeUpHandlerRef.current) {
            timeUpHandlerRef.current();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeViva, sessionDone, submitSuccess, terminatedByProctor]);

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }

    const triggerProctorSwitch = () => {
      const now = Date.now();
      if (now - lastSwitchTsRef.current < 800) return;
      lastSwitchTsRef.current = now;

      switchCountRef.current += 1;
      if (switchCountRef.current === 1) {
        setProctorWarning(
          "Proctor Warning (1/2): Tab or window switching detected. One more switch will terminate your viva."
        );
      } else {
        setTerminatedByProctor(true);
        setSessionDone(true);
        clearSilenceCounter();
        stopListening();
        stopCameraAndPhotos();
        exitFullScreenSafe();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) triggerProctorSwitch();
    };

    const onWindowBlur = () => {
      triggerProctorSwitch();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    clearSilenceCounter,
    stopListening,
    stopCameraAndPhotos,
    exitFullScreenSafe,
  ]);

  const handleSelectViva = (viva) => {
    if (!viva || viva.alreadyAttempted) return;
    setStagedViva(viva);
    setHasClickedStartOnce(false);
    setErrorMsg("");
  };

  const handleBeginVivaSession = async (vivaToStart) => {
    if (!vivaToStart || vivaToStart.alreadyAttempted) return;
    setErrorMsg("");
    setVivaError("");
    setProctorWarning("");
    setTerminatedByProctor(false);
    setSubmitSuccess(false);
    setSessionDone(false);
    setFinalReport(null);
    setShowSubmitConfirm(false);
    switchCountRef.current = 0;
    photosCapturedRef.current = 0;
    setCapturedPhotosCount(0);
    setRemainingSeconds(VIVA_DURATION_SECONDS);
    setQaPairs([]);
    setAskedQuestions([]);
    setUsedTopics([]);
    setQuestionNumber(1);
    setLiveTranscript("");
    setAnswerText("");
    setRecognizedAnswer("");
    setReviewedAnswer("");
    setIsGenerating(true);

    try {
      const studentId = userId || getLoggedInStudentId();
      const startRes = await api.post(
        `/api/student/viva/${vivaToStart.id}/start`,
        {
          student_id: studentId,
        }
      );

      const resolvedAttemptId =
        startRes?.data?.attempt_id ??
        startRes?.data?.attemptId ??
        startRes?.data?.attempt?.id ??
        startRes?.data?.id ??
        vivaToStart.attempt_id ??
        null;

      if (!resolvedAttemptId) {
        throw new Error("Could not start viva attempt. Missing attempt ID.");
      }

      const firstTopic = pickRandomTopic(
        vivaToStart.topics,
        [],
        vivaToStart.subject
      );

      const firstQuestion = await generateQuestionFromModel({
        viva: vivaToStart,
        topic: firstTopic,
        questionNumber: 1,
        askedQuestions: [],
      });

      setActiveViva(vivaToStart);
      setAttemptId(resolvedAttemptId);
      setCurrentTopic(firstTopic);
      setUsedTopics([firstTopic]);
      setCurrentQuestion(firstQuestion);
      setAskedQuestions([firstQuestion]);
      setIsGenerating(false);

      await requestAutoFullScreen();
      speakText(firstQuestion);
    } catch (err) {
      setIsGenerating(false);
      setErrorMsg(extractApiError(err, "Unable to start viva session."));
    }
  };

  const handleStartButtonClick = async () => {
    if (!stagedViva || stagedViva.alreadyAttempted) return;
    if (!hasClickedStartOnce) {
      setHasClickedStartOnce(true);
      await requestAutoFullScreen();
      return;
    }
    await handleBeginVivaSession(stagedViva);
  };

  const advanceToNextOrFinish = useCallback(async () => {
    if (
      advancingRef.current ||
      !activeViva ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor ||
      isGenerating ||
      isSubmitting
    ) {
      return;
    }

    advancingRef.current = true;
    clearSilenceCounter();
    stopListening();

    const trimmedAns = String(answerRef.current || "").trim();
    const updatedQa = [...qaPairs];

    if (trimmedAns) {
      updatedQa.push({
        questionNumber,
        topic: currentTopic || activeViva.subject || "General",
        question: currentQuestion,
        answer: trimmedAns,
      });
      setQaPairs(updatedQa);
    }

    const isLast = questionNumber >= activeViva.total_questions;

    try {
      setIsGenerating(true);
      setVivaError("");

      if (trimmedAns) {
        const reply = await generateReplyFromModel({
          viva: activeViva,
          topic: currentTopic,
          question: currentQuestion,
          studentAnswer: trimmedAns,
          isLastQuestion: isLast,
        });
        if (reply) {
          setIsSpeaking(true);
          await new Promise((resolve) => {
            if (typeof window === "undefined" || !("speechSynthesis" in window)) {
              setIsSpeaking(false);
              resolve();
              return;
            }
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(reply);
            utter.rate = 1;
            utter.pitch = 1.05;
            utter.onend = () => {
              setIsSpeaking(false);
              resolve();
            };
            utter.onerror = () => {
              setIsSpeaking(false);
              resolve();
            };
            window.speechSynthesis.speak(utter);
          });
        }
      }

      if (isLast) {
        setIsGenerating(false);
        await submitAllToBackend(activeViva, attemptId, updatedQa);
      } else {
        const nextNum = questionNumber + 1;
        const nextTopic = pickRandomTopic(
          activeViva.topics,
          usedTopics,
          activeViva.subject
        );
        const nextQuestion = await generateQuestionFromModel({
          viva: activeViva,
          topic: nextTopic,
          questionNumber: nextNum,
          askedQuestions,
        });

        setQuestionNumber(nextNum);
        setCurrentTopic(nextTopic);
        setUsedTopics((prev) => [...prev, nextTopic]);
        setCurrentQuestion(nextQuestion);
        setAskedQuestions((prev) => [...prev, nextQuestion]);
        setLiveTranscript("");
        setAnswerText("");
        setRecognizedAnswer("");
        setReviewedAnswer("");
        setIsGenerating(false);

        speakText(nextQuestion);
      }
    } catch (err) {
      setIsGenerating(false);
      setVivaError(extractApiError(err, "Error generating next viva question."));
      startListening();
    } finally {
      advancingRef.current = false;
    }
  }, [
    activeViva,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    isGenerating,
    isSubmitting,
    clearSilenceCounter,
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
  ]);

  autoAdvanceHandlerRef.current = advanceToNextOrFinish;

  const handleReviewAnswer = () => {
    const clean = String(answerText || "").trim();
    if (!clean) return;
    setReviewedAnswer(clean);
  };

  const handleConfirmSubmitClick = () => {
    setShowSubmitConfirm(true);
  };

  const handleFinalSubmitConfirmed = async () => {
    if (!activeViva) return;
    const answeredOnly = buildAnsweredListWithCurrent(qaPairs);
    await submitAllToBackend(activeViva, attemptId, answeredOnly);
  };

  const handleBackToList = async () => {
    stopListening();
    stopCameraAndPhotos();
    clearSilenceCounter();
    await exitFullScreenSafe();
    setActiveViva(null);
    setStagedViva(null);
    setHasClickedStartOnce(false);
    setAttemptId(null);
    setSessionDone(false);
    setSubmitSuccess(false);
    setTerminatedByProctor(false);
    setProctorWarning("");
    setShowSubmitConfirm(false);
    setFinalReport(null);
    setQaPairs([]);
    setAnswerText("");
    setRecognizedAnswer("");
    setReviewedAnswer("");
    setLiveTranscript("");
    fetchVivas();
  };

  const answeredCountPreview = useMemo(() => {
    return buildAnsweredListWithCurrent(qaPairs).length;
  }, [buildAnsweredListWithCurrent, qaPairs]);

  // --------------------------------------------------
  // RENDER: TERMINATED BY PROCTORING
  // --------------------------------------------------
  if (terminatedByProctor) {
    return (
      <div style={vivaStyles.pageWrap}>
        <style>{vivaCss}</style>
        <div style={vivaStyles.card}>
          <h2 style={vivaStyles.dangerTitle}>Viva Terminated</h2>
          <p style={vivaStyles.mutedText}>
            Your viva session was ended after 2 tab or window switches.
          </p>
          <button style={vivaStyles.primaryBtn} onClick={handleBackToList}>
            Back to Available Vivas
          </button>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // RENDER: SUBMITTED / REPORT VIEW
  // --------------------------------------------------
  if (submitSuccess) {
    const submittedAnswers = Array.isArray(finalReport?.answers)
      ? finalReport.answers
      : qaPairs.filter((item) => String(item.answer || "").trim().length > 0);

    return (
      <div style={vivaStyles.pageWrap}>
        <style>{vivaCss}</style>
        <div style={vivaStyles.card}>
          <div style={vivaStyles.topRow}>
            <div>
              <h2 style={vivaStyles.title}>Viva Submitted</h2>
              <p style={vivaStyles.mutedText}>
                {activeViva?.title || "Viva"} • Answered Questions:{" "}
                {submittedAnswers.length}
              </p>
            </div>
            <button style={vivaStyles.primaryBtn} onClick={handleBackToList}>
              Back to Vivas
            </button>
          </div>

          {typeof finalReport?.score !== "undefined" && (
            <div style={vivaStyles.reportBox}>
              <strong>Score:</strong> {finalReport.score}
              {finalReport?.feedback && (
                <p style={vivaStyles.reportFeedback}>{finalReport.feedback}</p>
              )}
            </div>
          )}

          {submittedAnswers.length > 0 ? (
            <div style={vivaStyles.qaList}>
              {submittedAnswers.map((item, idx) => (
                <div key={idx} style={vivaStyles.qaItem}>
                  <div style={vivaStyles.qaQ}>
                    Q{item.question_number ?? item.questionNumber ?? idx + 1}:{" "}
                    {item.question}
                  </div>
                  <div style={vivaStyles.qaA}>Answer: {item.answer}</div>
                </div>
              ))}
            </div>
          ) : (
            <p style={vivaStyles.mutedText}>
              No spoken answers were recorded for this submission.
            </p>
          )}
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // RENDER: ACTIVE VIVA SESSION
  // --------------------------------------------------
  if (activeViva) {
    return (
      <div
        style={{
          ...vivaStyles.pageWrap,
          ...(isFullscreenSessionActive ? vivaStyles.fullscreenActiveWrap : {}),
        }}
      >
        <style>{vivaCss}</style>

        <div style={vivaStyles.sessionShell}>
          <div style={vivaStyles.sessionTopBar}>
            <div>
              <div style={vivaStyles.sessionTitle}>{activeViva.title}</div>
              <div style={vivaStyles.sessionMeta}>
                {activeViva.subject}
                {activeViva.class_name ? ` • ${activeViva.class_name}` : ""} •
                Question {questionNumber} of {activeViva.total_questions} • Focus:{" "}
                <strong>{currentTopic || activeViva.subject}</strong>
              </div>
            </div>

            <div style={vivaStyles.rightStats}>
              <span style={vivaStyles.answeredPill}>
                Answered: {answeredCountPreview}
              </span>
              <span style={vivaStyles.timerPill}>
                {formatClock(remainingSeconds)}
              </span>
              <button
                style={vivaStyles.submitTopBtn}
                disabled={isSubmitting}
                onClick={handleConfirmSubmitClick}
              >
                {isSubmitting ? "Submitting..." : "Finish & Submit"}
              </button>
            </div>
          </div>

          {proctorWarning && (
            <div style={vivaStyles.warnBanner}>{proctorWarning}</div>
          )}
          {faceAlert && <div style={vivaStyles.faceAlertBanner}>{faceAlert}</div>}
          {vivaError && <div style={vivaStyles.errorBanner}>{vivaError}</div>}

          <div style={vivaStyles.twoWindowsGrid}>
            <VivaBot3DPanel
              isSpeaking={isSpeaking}
              isListening={isListening}
              isGenerating={isGenerating}
              isSubmitting={isSubmitting}
              pupilOffset={pupilOffset}
            />

            <div style={vivaStyles.boxCard}>
              <div style={vivaStyles.boxHeaderRow}>
                <span style={vivaStyles.botTitle}>📷 Candidate Camera</span>
                <span style={vivaStyles.photoCounterBadge}>
                  Photos: {capturedPhotosCount}/{MAX_ADMIN_PHOTOS}
                </span>
              </div>

              <div
                style={{
                  ...vivaStyles.cameraFrame,
                  ...(lastPhotoFlash ? vivaStyles.cameraFlash : {}),
                }}
              >
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={vivaStyles.videoEl}
                />
                {!cameraReady && (
                  <div style={vivaStyles.cameraPlaceholder}>
                    Starting camera...
                  </div>
                )}
              </div>

              <div style={vivaStyles.faceStatusText}>{faceStatusMsg}</div>
            </div>
          </div>

          {silenceNumber !== null && (
            <div style={vivaStyles.silenceCounterWrap}>
              <div style={vivaStyles.silenceCircle}>{silenceNumber}</div>
              <div style={vivaStyles.silenceCaption}>
                Silence timer — continues automatically at 0
              </div>
            </div>
          )}

          <div style={vivaStyles.questionCard}>
            <div style={vivaStyles.qLabel}>Examiner Question</div>
            <div style={vivaStyles.qText}>
              {isGenerating ? "Generating question..." : currentQuestion}
            </div>

            {liveTranscript && (
              <div style={vivaStyles.liveTranscriptBox}>
                <strong>Hearing:</strong> {liveTranscript}
              </div>
            )}

            <label style={vivaStyles.fieldLabel}>Your Answer (Spoken or Typed)</label>
            <textarea
              rows={3}
              value={answerText}
              onChange={(e) => {
                setAnswerText(e.target.value);
                setRecognizedAnswer(e.target.value);
                setReviewedAnswer("");
              }}
              placeholder="Speak your answer or type it here..."
              style={vivaStyles.textarea}
            />

            {recognizedAnswer && (
              <div style={vivaStyles.recognizedTag}>
                Captured Answer: {recognizedAnswer}
              </div>
            )}

            {reviewedAnswer && (
              <div style={vivaStyles.reviewedBox}>
                <strong>Reviewed Answer:</strong> {reviewedAnswer}
              </div>
            )}

            <div style={vivaStyles.actionRow}>
              <button
                type="button"
                style={vivaStyles.secondaryBtn}
                onClick={() => (isListening ? stopListening() : startListening())}
                disabled={isGenerating || isSubmitting}
              >
                {isListening ? "Stop Mic" : "Start Mic"}
              </button>

              <button
                type="button"
                style={vivaStyles.secondaryBtn}
                onClick={handleReviewAnswer}
                disabled={!String(answerText || "").trim() || isSubmitting}
              >
                Review Answer
              </button>

              <button
                type="button"
                style={vivaStyles.primaryBtn}
                onClick={advanceToNextOrFinish}
                disabled={isGenerating || isSubmitting}
              >
                {questionNumber >= activeViva.total_questions
                  ? "Complete Viva"
                  : "Next Question"}
              </button>
            </div>
          </div>

          {showSubmitConfirm && (
            <div style={vivaStyles.confirmCard}>
              <div style={vivaStyles.confirmTitle}>Submit Viva Now?</div>
              <p style={vivaStyles.mutedText}>
                You have answered <strong>{answeredCountPreview}</strong>{" "}
                question(s). Only answered questions will be submitted—unanswered
                questions are not required.
              </p>
              <div style={vivaStyles.actionRow}>
                <button
                  type="button"
                  style={vivaStyles.secondaryBtn}
                  onClick={() => setShowSubmitConfirm(false)}
                  disabled={isSubmitting}
                >
                  Continue Answering
                </button>
                <button
                  type="button"
                  style={vivaStyles.primaryBtn}
                  onClick={handleFinalSubmitConfirmed}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Submitting..." : "Confirm Submit"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // RENDER: AVAILABLE VIVAS LIST
  // --------------------------------------------------
  return (
    <div style={vivaStyles.pageWrap}>
      <style>{vivaCss}</style>

      <div style={vivaStyles.card}>
        <div style={vivaStyles.topRow}>
          <div>
            <h2 style={vivaStyles.title}>
              Student Viva {studentName ? `— ${studentName}` : ""}
            </h2>
            <p style={vivaStyles.mutedText}>
              {studentClass ? `Class: ${studentClass} • ` : ""}Select an active
              viva to begin.
            </p>
          </div>

          <div style={vivaStyles.filterRow}>
            {subjects.map((subj) => {
              const active = selectedSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => setSelectedSubject(subj)}
                  style={{
                    ...vivaStyles.filterChip,
                    ...(active ? vivaStyles.filterChipActive : {}),
                  }}
                >
                  {subj}
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && <div style={vivaStyles.errorBanner}>{errorMsg}</div>}

        {stagedViva && !stagedViva.alreadyAttempted && (
          <div style={vivaStyles.stagedBox}>
            <div>
              <div style={vivaStyles.stagedTitle}>
                Ready: {stagedViva.title} ({stagedViva.subject})
              </div>
              <div style={vivaStyles.mutedText}>
                {hasClickedStartOnce
                  ? "Fullscreen enabled. Click Start Viva again to launch your session."
                  : "Click Start Viva to enter fullscreen and begin."}
              </div>
            </div>
            <button
              type="button"
              style={vivaStyles.primaryBtn}
              onClick={handleStartButtonClick}
              disabled={isGenerating}
            >
              {isGenerating
                ? "Preparing..."
                : hasClickedStartOnce
                ? "Start Viva Now"
                : "Start Viva"}
            </button>
          </div>
        )}

        {loading ? (
          <div style={vivaStyles.mutedText}>Loading available vivas...</div>
        ) : filteredVivas.length === 0 ? (
          <div style={vivaStyles.mutedText}>
            No vivas available for this filter right now.
          </div>
        ) : (
          <div style={vivaStyles.vivaGrid}>
            {filteredVivas.map((viva) => {
              const isDone =
                viva.alreadyAttempted ||
                completedVivaIds.includes(String(viva.id));
              const isSelected = stagedViva?.id === viva.id;

              return (
                <div
                  key={viva.id}
                  style={{
                    ...vivaStyles.vivaCard,
                    ...(isSelected ? vivaStyles.vivaCardSelected : {}),
                  }}
                >
                  <div style={vivaStyles.vivaCardTop}>
                    <span style={vivaStyles.subjectBadge}>{viva.subject}</span>
                    <span style={vivaStyles.diffBadge}>{viva.difficulty}</span>
                  </div>

                  <h3 style={vivaStyles.vivaTitle}>{viva.title}</h3>
                  {viva.description && (
                    <p style={vivaStyles.vivaDesc}>{viva.description}</p>
                  )}

                  <div style={vivaStyles.vivaMeta}>
                    Questions: {viva.total_questions}
                    {viva.class_name ? ` • Class: ${viva.class_name}` : ""}
                  </div>

                  <button
                    type="button"
                    disabled={isDone}
                    onClick={() => handleSelectViva(viva)}
                    style={{
                      ...vivaStyles.selectBtn,
                      ...(isDone ? vivaStyles.disabledBtn : {}),
                    }}
                  >
                    {isDone ? "Already Attempted" : "Select Viva"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const vivaCss = `
  @keyframes vivaFloat {
    0%, 100% { transform: translateY(0px); }
    50% { transform: translateY(-5px); }
  }
  @keyframes vivaOrbitA {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
  @keyframes vivaOrbitB {
    0% { transform: rotate(360deg); }
    100% { transform: rotate(0deg); }
  }
  @keyframes vivaTalk {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.04); }
  }
  @keyframes vivaBlink {
    0%, 92%, 100% { transform: scaleY(1); }
    96% { transform: scaleY(0.1); }
  }
  @keyframes vivaWave {
    0%, 100% { transform: scaleY(0.5); }
    50% { transform: scaleY(1.35); }
  }
  .viva-3d-float { animation: vivaFloat 4s ease-in-out infinite; }
  .viva-3d-orbit-a { animation: vivaOrbitA 9s linear infinite; }
  .viva-3d-orbit-b { animation: vivaOrbitB 13s linear infinite; }
  .viva-3d-talk { animation: vivaTalk 0.45s ease-in-out infinite; }
  .viva-eye-blink { animation: vivaBlink 4.2s infinite; }
  .viva-wave-anim { animation: vivaWave 0.75s ease-in-out infinite; }
`;

const vivaStyles = {
  pageWrap: {
    minHeight: "100vh",
    background: "#f8fafc",
    padding: "20px",
    fontFamily: "system-ui, -apple-system, sans-serif",
    color: "#0f172a",
  },
  fullscreenActiveWrap: {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    overflowY: "auto",
  },
  card: {
    maxWidth: "1040px",
    margin: "0 auto",
    background: "#ffffff",
    borderRadius: "14px",
    padding: "24px",
    boxShadow: "0 6px 24px rgba(15, 23, 42, 0.06)",
    border: "1px solid #e2e8f0",
  },
  sessionShell: {
    maxWidth: "1080px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  },
  sessionTopBar: {
    background: "#ffffff",
    borderRadius: "12px",
    padding: "16px 20px",
    border: "1px solid #e2e8f0",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
  },
  sessionTitle: { fontSize: "20px", fontWeight: 700 },
  sessionMeta: { fontSize: "13px", color: "#475569", marginTop: "4px" },
  rightStats: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" },
  answeredPill: {
    background: "#ecfdf5",
    color: "#047857",
    border: "1px solid #a7f3d0",
    borderRadius: "999px",
    padding: "6px 12px",
    fontSize: "13px",
    fontWeight: 600,
  },
  timerPill: {
    background: "#eff6ff",
    color: "#1d4ed8",
    border: "1px solid #bfdbfe",
    borderRadius: "999px",
    padding: "6px 12px",
    fontSize: "13px",
    fontWeight: 700,
  },
  submitTopBtn: {
    background: "#0f172a",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "8px 14px",
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
  },
  topRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "18px",
  },
  title: { margin: 0, fontSize: "24px", fontWeight: 700 },
  dangerTitle: { margin: "0 0 8px", fontSize: "22px", fontWeight: 700, color: "#b91c1c" },
  mutedText: { margin: "4px 0 0", color: "#64748b", fontSize: "14px" },
  filterRow: { display: "flex", gap: "8px", flexWrap: "wrap" },
  filterChip: {
    padding: "6px 12px",
    borderRadius: "999px",
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#334155",
    cursor: "pointer",
    fontSize: "13px",
    fontWeight: 500,
  },
  filterChipActive: {
    background: "#1d4ed8",
    color: "#ffffff",
    borderColor: "#1d4ed8",
  },
  stagedBox: {
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    borderRadius: "12px",
    padding: "16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "18px",
  },
  stagedTitle: { fontWeight: 700, fontSize: "16px", color: "#1e3a8a" },
  vivaGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
    gap: "16px",
  },
  vivaCard: {
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  vivaCardSelected: { borderColor: "#2563eb", boxShadow: "0 0 0 2px rgba(37,99,235,0.15)" },
  vivaCardTop: { display: "flex", justifyContent: "space-between", gap: "8px" },
  subjectBadge: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "3px 10px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 600,
  },
  diffBadge: {
    background: "#f1f5f9",
    color: "#334155",
    padding: "3px 10px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 600,
  },
  vivaTitle: { margin: 0, fontSize: "17px", fontWeight: 700 },
  vivaDesc: { margin: 0, fontSize: "13px", color: "#475569" },
  vivaMeta: { fontSize: "12px", color: "#64748b" },
  selectBtn: {
    marginTop: "auto",
    padding: "9px 14px",
    borderRadius: "8px",
    border: "none",
    background: "#1d4ed8",
    color: "#ffffff",
    fontWeight: 600,
    cursor: "pointer",
  },
  disabledBtn: { background: "#cbd5e1", color: "#475569", cursor: "not-allowed" },
  twoWindowsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
    gap: "16px",
  },
  boxCard: {
    background: "#ffffff",
    borderRadius: "12px",
    padding: "16px",
    border: "1px solid #e2e8f0",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  boxHeaderRow: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  botTitle: { fontWeight: 700, fontSize: "14px" },
  botBadge: {
    background: "#e0f2fe",
    color: "#0369a1",
    padding: "3px 10px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 600,
  },
  photoCounterBadge: {
    background: "#f1f5f9",
    color: "#0f172a",
    padding: "3px 10px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 600,
  },
  bot3DStage: {
    position: "relative",
    height: "170px",
    borderRadius: "10px",
    background: "linear-gradient(135deg, #0f172a, #1e293b)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  bot3DOrbitA: {
    position: "absolute",
    width: "130px",
    height: "130px",
    borderRadius: "50%",
    border: "1px dashed rgba(56, 189, 248, 0.45)",
  },
  bot3DOrbitB: {
    position: "absolute",
    width: "155px",
    height: "155px",
    borderRadius: "50%",
    border: "1px dotted rgba(52, 211, 153, 0.35)",
  },
  bot3DCharacter: {
    position: "relative",
    zIndex: 2,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "6px",
  },
  bot3DHead: {
    position: "relative",
    width: "84px",
    height: "54px",
    borderRadius: "16px",
    background: "#f8fafc",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "12px",
  },
  botAntenna: {
    position: "absolute",
    top: "-10px",
    width: "4px",
    height: "10px",
    background: "#38bdf8",
    borderRadius: "4px",
  },
  botEyeSocket: {
    width: "22px",
    height: "22px",
    borderRadius: "50%",
    background: "#0f172a",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  botEyeBall: {
    width: "14px",
    height: "14px",
    borderRadius: "50%",
    background: "#38bdf8",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "transform 0.08s linear",
  },
  botPupil: {
    width: "7px",
    height: "7px",
    borderRadius: "50%",
    background: "#0f172a",
    position: "relative",
  },
  botGlint: {
    position: "absolute",
    top: "1px",
    right: "1px",
    width: "3px",
    height: "3px",
    borderRadius: "50%",
    background: "#ffffff",
  },
  bot3DBody: {
    width: "58px",
    height: "26px",
    borderRadius: "10px",
    background: "#cbd5e1",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  botCoreLight: {
    width: "12px",
    height: "12px",
    borderRadius: "50%",
    background: "#10b981",
  },
  waveStrip: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "6px",
    height: "26px",
  },
  waveBar: {
    width: "5px",
    borderRadius: "999px",
    transition: "height 0.15s ease",
  },
  cameraFrame: {
    position: "relative",
    height: "170px",
    borderRadius: "10px",
    background: "#0f172a",
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraFlash: { boxShadow: "0 0 0 3px #10b981" },
  videoEl: { width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" },
  cameraPlaceholder: { color: "#cbd5e1", fontSize: "13px" },
  faceStatusText: { fontSize: "12px", color: "#475569", textAlign: "center" },
  silenceCounterWrap: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "6px",
    padding: "6px 0",
  },
  silenceCircle: {
    width: "46px",
    height: "46px",
    borderRadius: "50%",
    background: "#1d4ed8",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "20px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  silenceCaption: { fontSize: "12px", color: "#475569" },
  questionCard: {
    background: "#ffffff",
    borderRadius: "12px",
    padding: "20px",
    border: "1px solid #e2e8f0",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  qLabel: { fontSize: "12px", fontWeight: 700, color: "#1d4ed8", textTransform: "uppercase" },
  qText: { fontSize: "18px", fontWeight: 600, lineHeight: 1.45 },
  liveTranscriptBox: {
    background: "#f8fafc",
    border: "1px dashed #94a3b8",
    borderRadius: "8px",
    padding: "8px 12px",
    fontSize: "13px",
    color: "#334155",
  },
  fieldLabel: { fontSize: "13px", fontWeight: 600, color: "#334155" },
  textarea: {
    width: "100%",
    boxSizing: "border-box",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    padding: "10px 12px",
    fontSize: "14px",
    fontFamily: "inherit",
    resize: "vertical",
  },
  recognizedTag: { fontSize: "12px", color: "#047857", fontWeight: 500 },
  reviewedBox: {
    background: "#f0fdf4",
    border: "1px solid #bbf7d0",
    borderRadius: "8px",
    padding: "10px 12px",
    fontSize: "13px",
  },
  actionRow: { display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "4px" },
  primaryBtn: {
    background: "#1d4ed8",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "10px 16px",
    fontSize: "14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  secondaryBtn: {
    background: "#f1f5f9",
    color: "#0f172a",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    padding: "10px 14px",
    fontSize: "14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  confirmCard: {
    background: "#fffbeb",
    border: "1px solid #fde68a",
    borderRadius: "12px",
    padding: "16px 20px",
  },
  confirmTitle: { fontWeight: 700, fontSize: "16px", color: "#92400e" },
  warnBanner: {
    background: "#fef3c7",
    border: "1px solid #f59e0b",
    color: "#92400e",
    padding: "10px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: 600,
  },
  faceAlertBanner: {
    background: "#fee2e2",
    border: "1px solid #ef4444",
    color: "#991b1b",
    padding: "10px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: 600,
  },
  errorBanner: {
    background: "#fef2f2",
    border: "1px solid #fecaca",
    color: "#b91c1c",
    padding: "10px 14px",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: 500,
    marginBottom: "14px",
  },
  reportBox: {
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    borderRadius: "10px",
    padding: "14px",
    marginBottom: "16px",
  },
  reportFeedback: { margin: "8px 0 0", color: "#1e3a8a" },
  qaList: { display: "flex", flexDirection: "column", gap: "10px" },
  qaItem: {
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    padding: "12px 14px",
    background: "#f8fafc",
  },
  qaQ: { fontWeight: 600, fontSize: "14px", marginBottom: "4px" },
  qaA: { fontSize: "14px", color: "#334155" },
};

export default StudentViva;