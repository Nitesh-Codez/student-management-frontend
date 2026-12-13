import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";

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
    total_questions: Number(row.total_questions ?? row.totalQuestions ?? 5) || 5,
    alreadyAttempted: checkVivaAlreadyAttempted(row),
  };
};

function StudentViva({ userId, studentName, studentClass }) {
  const [vivas, setVivas] = useState([]);
  const [completedVivaIds, setCompletedVivaIds] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [stagedViva, setStagedViva] = useState(null);
  const [hasClickedStartOnce, setHasClickedStartOnce] = useState(false);

  const [activeViva, setActiveViva] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [currentTopic, setCurrentTopic] = useState("");
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [qaPairs, setQaPairs] = useState([]);
  const [vivaError, setVivaError] = useState("");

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

  const [remainingSeconds, setRemainingSeconds] = useState(VIVA_DURATION_SECONDS);
  const [silenceNumber, setSilenceNumber] = useState(null);
  const [userCurrentlySpeaking, setUserCurrentlySpeaking] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const faceDetectorRef = useRef(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState("Keep face straight & centered");
  const [faceAlert, setFaceAlert] = useState("");
  const [capturedPhotosCount, setCapturedPhotosCount] = useState(0);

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
  const speechResumeTimerRef = useRef(null);
  const timeUpHandlerRef = useRef(null);
  const photosCapturedRef = useRef(0);

  const resolveStudentId = useCallback(() => {
    const localId = getLoggedInStudentId();
    if (localId) return localId;
    const propId = Number(userId);
    return Number.isInteger(propId) && propId > 0 ? propId : null;
  }, [userId]);

  useEffect(() => {
    answerRef.current = answerText;
  }, [answerText]);

  const clearSilenceCounter = useCallback(() => {
    if (silenceIntervalRef.current) {
      clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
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
    }, 1000);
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
        setFaceStatusMsg("Camera unavailable");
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
                setFaceAlert("Face not in frame");
                setFaceStatusMsg("No face detected");
              } else if (faces.length > 1) {
                setFaceAlert("Multiple persons detected");
                setFaceStatusMsg("Multiple faces detected");
              } else {
                const box = faces[0].boundingBox;
                const vidW = vid.videoWidth || 1;
                const centerX = (box.x + box.width / 2) / vidW;
                if (centerX < 0.28 || centerX > 0.72) {
                  setFaceAlert("Keep face straight & centered");
                  setFaceStatusMsg("Face off-center");
                } else {
                  setFaceAlert("");
                  setFaceStatusMsg("Face straight • Single person");
                }
              }
            } catch {
              setFaceAlert("");
              setFaceStatusMsg("Camera active");
            }
          } else {
            setFaceAlert("");
            setFaceStatusMsg("Camera active");
          }
        }, 2500);
      } catch {
        if (!cancelled) {
          setCameraReady(false);
          setFaceStatusMsg("Camera permission not granted");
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
      if (fullCurrent) {
        setAnswerText(fullCurrent);
      }
      handleStudentSilenceResume();
    };

    rec.onspeechstart = handleStudentInterruptOrSpeak;
    rec.onspeechend = handleStudentSilenceResume;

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
      if (!voiceEnabled || !text || typeof window === "undefined") {
        window.setTimeout(() => startListeningRef.current?.(), 200);
        return;
      }
      if (!("speechSynthesis" in window)) {
        window.setTimeout(() => startListeningRef.current?.(), 200);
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
          window.setTimeout(() => startListeningRef.current?.(), 200);
        };
        utter.onerror = () => {
          setIsSpeaking(false);
          window.setTimeout(() => startListeningRef.current?.(), 200);
        };

        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    [stopListening, clearSilenceCounter, voiceEnabled]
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

  const submitAllToBackend = useCallback(
    async (vivaObj, currentAttemptId) => {
      if (isSubmitting) return;

      const studentId = resolveStudentId();
      if (!studentId || !currentAttemptId) {
        setVivaError("Invalid student or attempt ID");
        return;
      }

      setIsSubmitting(true);
      setVivaError("");

      clearSilenceCounter();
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

        setCompletedVivaIds((prev) =>
          prev.includes(String(vivaObj.id))
            ? prev
            : [...prev, String(vivaObj.id)]
        );
      } catch (err) {
        setVivaError(extractApiError(err, "Failed to submit viva."));
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, resolveStudentId, clearSilenceCounter, stopListening]
  );

  const handleBeginVivaSession = async (vivaToStart) => {
    if (!vivaToStart || vivaToStart.alreadyAttempted) return;

    const studentId = resolveStudentId();
    if (!studentId) {
      setErrorMsg("Invalid student or attempt ID");
      return;
    }

    setErrorMsg("");
    setVivaError("");
    setIsGenerating(true);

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
    setQuestionNumber(1);
    setAnswerText("");
    setLiveTranscript("");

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

      const data = startRes.data;
      const resolvedAttemptId = Number(data.attemptId || data.attempt_id);

      if (!resolvedAttemptId || !data.question) {
        throw new Error("First question or attempt ID missing.");
      }

      setActiveViva({
        ...vivaToStart,
        total_questions:
          Number(data.totalQuestions) || vivaToStart.total_questions,
      });

      setAttemptId(resolvedAttemptId);
      setCurrentQuestion(data.question);
      setCurrentTopic(data.topic || vivaToStart.subject);
      setQuestionNumber(Number(data.questionNumber) || 1);

      setIsGenerating(false);
      speakText(data.question);
    } catch (err) {
      setIsGenerating(false);
      setHasClickedStartOnce(false);
      setErrorMsg(extractApiError(err, "Unable to start viva session."));
    }
  };

  const advanceToNextOrFinish = useCallback(async () => {
    if (
      advancingRef.current ||
      !activeViva ||
      !attemptId ||
      sessionDone ||
      submitSuccess ||
      terminatedByProctor ||
      isGenerating ||
      isSubmitting
    ) {
      return;
    }

    const studentId = resolveStudentId();
    const numericAttemptId = Number(attemptId);
    if (!studentId || !Number.isInteger(numericAttemptId) || numericAttemptId <= 0) {
      setVivaError("Invalid student or attempt ID");
      return;
    }

    const trimmedAns = String(answerRef.current || "").trim();
    if (!trimmedAns) {
      setVivaError("Please answer the current question first.");
      return;
    }

    advancingRef.current = true;

    clearSilenceCounter();
    stopListening();

    setIsGenerating(true);
    setVivaError("");

    try {
      const answerRes = await api.post(
        `/api/student/viva/attempt/${numericAttemptId}/answer`,
        {
          answer: trimmedAns,
          studentId,
          student_id: studentId,
        },
        {
          params: { studentId, student_id: studentId },
        }
      );

      if (answerRes.data?.success === false) {
        throw new Error(
          answerRes.data.message || "Answer submission failed."
        );
      }

      const updatedQa = [
        ...qaPairs,
        {
          questionNumber,
          topic: currentTopic,
          question: currentQuestion,
          answer: trimmedAns,
          score: answerRes.data?.evaluation?.score,
          feedback: answerRes.data?.evaluation?.feedback,
        },
      ];

      setQaPairs(updatedQa);

      if (questionNumber >= activeViva.total_questions) {
        setIsGenerating(false);
        await submitAllToBackend(activeViva, numericAttemptId);
        return;
      }

      const nextRes = await api.get(
        `/api/student/viva/attempt/${numericAttemptId}/next`,
        {
          params: { studentId, student_id: studentId },
        }
      );

      const data = nextRes.data;

      if (data?.completed || !data?.question) {
        setIsGenerating(false);
        await submitAllToBackend(activeViva, numericAttemptId);
        return;
      }

      const nextQuestionNumber =
        Number(data.questionNumber) || questionNumber + 1;

      setQuestionNumber(nextQuestionNumber);
      setCurrentQuestion(data.question);
      setCurrentTopic(data.topic || activeViva.subject);

      setLiveTranscript("");
      setAnswerText("");

      setIsGenerating(false);
      speakText(data.question);
    } catch (err) {
      setIsGenerating(false);
      setVivaError(extractApiError(err, "Unable to process your answer."));
      startListening();
    } finally {
      advancingRef.current = false;
    }
  }, [
    activeViva,
    attemptId,
    sessionDone,
    submitSuccess,
    terminatedByProctor,
    isGenerating,
    isSubmitting,
    resolveStudentId,
    clearSilenceCounter,
    stopListening,
    qaPairs,
    questionNumber,
    currentTopic,
    currentQuestion,
    submitAllToBackend,
    speakText,
    startListening,
  ]);

  const handleFinalSubmitConfirmed = async () => {
    if (!activeViva || !attemptId) return;

    if (qaPairs.length < activeViva.total_questions) {
      setVivaError(
        `Please answer all ${activeViva.total_questions} questions before submitting your viva (${qaPairs.length}/${activeViva.total_questions} answered).`
      );
      setShowSubmitConfirm(false);
      return;
    }

    await submitAllToBackend(activeViva, attemptId);
  };

  const handleTimeUp = useCallback(async () => {
    if (!activeViva || isSubmitting || sessionDone || submitSuccess) {
      return;
    }

    setVivaError(
      "Time is over. Please complete the pending answer before submission."
    );
  }, [activeViva, isSubmitting, sessionDone, submitSuccess]);

  timeUpHandlerRef.current = handleTimeUp;

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }
    const timerId = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timerId);
          setTimeout(() => {
            timeUpHandlerRef.current?.();
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerId);
  }, [activeViva, sessionDone, submitSuccess, terminatedByProctor]);

  useEffect(() => {
    if (!activeViva || sessionDone || submitSuccess || terminatedByProctor) {
      return;
    }

    const recordTabOrWindowSwitch = (reason) => {
      const now = Date.now();
      if (now - lastSwitchTsRef.current < 1200) return;
      lastSwitchTsRef.current = now;

      switchCountRef.current += 1;
      if (switchCountRef.current === 1) {
        setProctorWarning(
          `Warning (1/2): ${reason}. Another switch will end the viva.`
        );
      } else {
        setTerminatedByProctor(true);
        setSessionDone(true);
        clearSilenceCounter();
        stopListening();
        stopCameraAndPhotos();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordTabOrWindowSwitch("Tab switched");
      }
    };

    const onWindowBlur = () => {
      setTimeout(() => {
        if (!document.hidden && !document.hasFocus()) {
          recordTabOrWindowSwitch("Left viva window");
        }
      }, 150);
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
  ]);

  const handleStageSelect = (vivaItem) => {
    if (!vivaItem || vivaItem.alreadyAttempted) return;
    setStagedViva(vivaItem);
    setHasClickedStartOnce(false);
    setErrorMsg("");
  };

  const handlePrimaryStartClick = async () => {
    if (!stagedViva || stagedViva.alreadyAttempted || hasClickedStartOnce) return;
    setHasClickedStartOnce(true);
    await handleBeginVivaSession(stagedViva);
  };

  const handleReturnToLobby = () => {
    stopListening();
    stopCameraAndPhotos();
    setActiveViva(null);
    setAttemptId(null);
    setStagedViva(null);
    setHasClickedStartOnce(false);
    setSessionDone(false);
    setSubmitSuccess(false);
    setTerminatedByProctor(false);
    setProctorWarning("");
    setVivaError("");
    setFinalReport(null);
    setShowSubmitConfirm(false);
    fetchVivas();
  };

  if (loading) {
    return <div style={{ padding: "20px" }}>Loading vivas...</div>;
  }

  return (
    <div style={{ padding: "20px", maxWidth: "1000px", margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "16px" }}>
        <div>
          <h2 style={{ margin: 0 }}>AI Viva</h2>
          <div style={{ fontSize: "13px", color: "#555" }}>
            {studentName || "Student"} {studentClass ? `• Class ${studentClass}` : ""}
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <button type="button" onClick={() => setVoiceEnabled((v) => !v)}>
            {voiceEnabled ? "Voice ON" : "Voice OFF"}
          </button>
          {!activeViva && (
            <button type="button" onClick={fetchVivas}>
              Refresh
            </button>
          )}
          {activeViva && !sessionDone && !submitSuccess && (
            <>
              <strong>Time: {formatClock(remainingSeconds)}</strong>
              {silenceNumber !== null && <span>Silence: {silenceNumber}s</span>}
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(true)}
                disabled={isSubmitting || isGenerating}
              >
                Submit Viva
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: "10px", marginBottom: "12px", background: "#fee2e2", color: "#991b1b" }}>
          {errorMsg}
        </div>
      )}

      {proctorWarning && !terminatedByProctor && !submitSuccess && (
        <div style={{ padding: "10px", marginBottom: "12px", background: "#fef3c7", color: "#92400e" }}>
          {proctorWarning}
        </div>
      )}

      {vivaError && (
        <div style={{ padding: "10px", marginBottom: "12px", background: "#fee2e2", color: "#991b1b" }}>
          {vivaError}
        </div>
      )}

      {!activeViva ? (
        <div>
          <div style={{ display: "flex", gap: "8px", marginBottom: "14px", flexWrap: "wrap" }}>
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSelectedSubject(subj)}
                style={{
                  fontWeight: selectedSubject === subj ? "bold" : "normal",
                }}
              >
                {subj}
              </button>
            ))}
          </div>

          {filteredVivas.length === 0 ? (
            <div>No available vivas found.</div>
          ) : (
            <div style={{ display: "grid", gap: "12px" }}>
              {filteredVivas.map((v) => {
                const isDone =
                  v.alreadyAttempted || completedVivaIds.includes(String(v.id));
                const isSelected = stagedViva?.id === v.id;

                return (
                  <div
                    key={v.id}
                    style={{
                      border: "1px solid #ccc",
                      padding: "12px",
                      borderRadius: "6px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <div>
                      <strong>{v.title}</strong> ({v.subject} • {v.total_questions} Qs)
                      {v.description && <div style={{ fontSize: "13px" }}>{v.description}</div>}
                    </div>
                    <button
                      type="button"
                      disabled={isDone}
                      onClick={() => handleStageSelect(v)}
                    >
                      {isDone ? "Completed" : isSelected ? "Selected" : "Select"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {stagedViva && !stagedViva.alreadyAttempted && (
            <div style={{ marginTop: "16px", padding: "12px", border: "1px solid #aaa" }}>
              <div>Selected: <strong>{stagedViva.title}</strong></div>
              <button
                type="button"
                onClick={handlePrimaryStartClick}
                disabled={hasClickedStartOnce || isGenerating}
                style={{ marginTop: "8px" }}
              >
                {hasClickedStartOnce || isGenerating ? "Starting..." : "Start Viva"}
              </button>
            </div>
          )}
        </div>
      ) : submitSuccess || terminatedByProctor ? (
        <div style={{ border: "1px solid #ccc", padding: "16px", borderRadius: "6px" }}>
          <h3>
            {terminatedByProctor
              ? "Viva Terminated Due to Proctor Rules"
              : "Viva Submitted"}
          </h3>
          {finalReport && (
            <pre style={{ background: "#f4f4f4", padding: "10px", overflowX: "auto" }}>
              {JSON.stringify(finalReport, null, 2)}
            </pre>
          )}
          <button type="button" onClick={handleReturnToLobby}>
            Back to Vivas
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "16px" }}>
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "flex-start" }}>
            <div style={{ border: "1px solid #ccc", padding: "10px" }}>
              <div>
                <strong>SmartBot</strong>:{" "}
                {isSubmitting
                  ? "Submitting"
                  : isGenerating
                  ? "Thinking"
                  : isSpeaking
                  ? "Speaking"
                  : isListening
                  ? "Listening"
                  : "Ready"}
              </div>
            </div>

            <div style={{ border: "1px solid #ccc", padding: "10px" }}>
              <div>
                <strong>Camera</strong> ({cameraReady ? "Live" : "Off"}) • Snaps: {capturedPhotosCount}/{MAX_ADMIN_PHOTOS}
              </div>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: "220px", height: "150px", background: "#000", marginTop: "6px" }}
              />
              <div style={{ fontSize: "12px" }}>{faceStatusMsg}</div>
              {faceAlert && <div style={{ fontSize: "12px", color: "#b91c1c" }}>{faceAlert}</div>}
            </div>
          </div>

          <div style={{ border: "1px solid #ccc", padding: "14px", borderRadius: "6px" }}>
            <div style={{ fontSize: "13px", marginBottom: "6px" }}>
              Question {questionNumber} of {activeViva.total_questions}
              {currentTopic ? ` • ${currentTopic}` : ""}
            </div>
            <h3 style={{ margin: "0 0 12px" }}>
              {isGenerating ? "Loading question..." : currentQuestion}
            </h3>

            {liveTranscript && (
              <div style={{ fontSize: "13px", color: "#0369a1", marginBottom: "6px" }}>
                Listening: {liveTranscript}
              </div>
            )}

            <textarea
              rows={4}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Speak or type your answer..."
              style={{ width: "100%", boxSizing: "border-box", padding: "8px" }}
            />

            <div style={{ display: "flex", gap: "10px", marginTop: "10px" }}>
              <button
                type="button"
                onClick={advanceToNextOrFinish}
                disabled={isGenerating || isSubmitting || !answerText.trim()}
              >
                {isGenerating
                  ? "Saving..."
                  : questionNumber >= activeViva.total_questions
                  ? "Save & Finish"
                  : "Save & Next"}
              </button>

              <button
                type="button"
                onClick={() => (isListening ? stopListening() : startListening())}
                disabled={isGenerating || isSubmitting}
              >
                {isListening ? "Stop Mic" : "Start Mic"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSubmitConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ background: "#fff", padding: "18px", borderRadius: "6px", maxWidth: "360px" }}>
            <h4 style={{ marginTop: 0 }}>Submit Viva?</h4>
            <p>Answered {qaPairs.length} of {activeViva?.total_questions || 0} questions.</p>
            <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setShowSubmitConfirm(false)} disabled={isSubmitting}>
                Cancel
              </button>
              <button type="button" onClick={handleFinalSubmitConfirmed} disabled={isSubmitting}>
                {isSubmitting ? "Submitting..." : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default StudentViva;