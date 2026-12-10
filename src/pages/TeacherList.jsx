import React, { useState, useEffect, useRef, useCallback } from "react";

const QUESTIONS = [
  { id: 1, hindi: "मुझे नहीं पता कि वह मुझसे सच बोल रहा है या नहीं" },
  { id: 2, hindi: "तुमने मुझे पहले क्यों नहीं बताया कि तुम परेशान थे?" },
  { id: 3, hindi: "वह ऐसे बर्ताव कर रहा है जैसे उसे सब कुछ पता हो।" },
  { id: 4, hindi: "सफलता उन्हीं को मिलती है जो लगातार मेहनत करते हैं।" },
  { id: 5, hindi: "समय किसी का इंतज़ार नहीं करता, इसलिए इसका सही उपयोग करें।" },
  { id: 6, hindi: "उसने मुझसे वादा किया था कि वह दोबारा ऐसी गलती नहीं करेगा।" },
  { id: 7, hindi: "क्या आप मुझे बता सकते हैं कि यह रास्ता कहाँ जाता है?" },
  { id: 8, hindi: "मुझे लगता है कि वह जानबूझकर मुझे नज़रअंदाज़ कर रहा है।" },
];

const QUESTION_TIME = 70; // 1 Minute 15 Seconds (01:15)

const TeacherList = () => {
  const [started, setStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME);
  const [isThunderTimeUp, setIsThunderTimeUp] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speakEverySecond, setSpeakEverySecond] = useState(false);
  const [isSpeakingQuestion, setIsSpeakingQuestion] = useState(false);
  const [isClockRunning, setIsClockRunning] = useState(false);

  const pageRef = useRef(null);
  const voicesRef = useRef([]);
  const prevMinsRef = useRef(null);
  const speakTimeoutRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length > 0) {
        voicesRef.current = list;
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      if (speakTimeoutRef.current) clearTimeout(speakTimeoutRef.current);
      window.speechSynthesis.cancel();
    };
  }, []);

  // Chrome-safe Speech Helper (cancel -> 60ms gap -> speak + resume)
  const speakText = useCallback(
    (text, { lang = "en-US", rate = 0.88, pitch = 1.0, onStart, onEnd, interrupt = true } = {}) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
        if (onEnd) onEnd();
        return;
      }

      if (speakTimeoutRef.current) {
        clearTimeout(speakTimeoutRef.current);
      }

      if (interrupt) {
        window.speechSynthesis.cancel();
      }

      speakTimeoutRef.current = setTimeout(() => {
        try {
          const allVoices = window.speechSynthesis.getVoices() || voicesRef.current;
          const langPrefix = lang.split("-")[0].toLowerCase();

          const matchedVoice =
            allVoices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase())) ||
            allVoices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
            allVoices.find((v) => v.default) ||
            allVoices[0] ||
            null;

          const utterance = new SpeechSynthesisUtterance(text);
          if (matchedVoice) {
            utterance.voice = matchedVoice;
          }
          utterance.lang = matchedVoice?.lang || lang;
          utterance.volume = 1.0;
          utterance.rate = rate;
          utterance.pitch = pitch;

          utterance.onstart = () => {
            if (onStart) onStart();
          };
          utterance.onend = () => {
            if (onEnd) onEnd();
          };
          utterance.onerror = () => {
            if (onEnd) onEnd();
          };

          window.speechSynthesis.resume();
          window.speechSynthesis.speak(utterance);
        } catch {
          if (onEnd) onEnd();
        }
      }, interrupt ? 60 : 0);
    },
    [voiceEnabled]
  );

  // Step 1: Speak Hindi Question FIRST while clock stays paused at 01:15
  // Step 2: Start clock ONLY AFTER question finishes speaking
  useEffect(() => {
    if (!started || isCompleted) return;

    prevMinsRef.current = null;
    setIsClockRunning(false);
    setTimeLeft(QUESTION_TIME);

    const currentHindi = QUESTIONS[currentIndex]?.hindi;
    if (!currentHindi) return;

    let clockStarted = false;
    const startClockNow = () => {
      if (clockStarted) return;
      clockStarted = true;
      setIsSpeakingQuestion(false);
      setIsClockRunning(true);
    };

    if (!voiceEnabled) {
      startClockNow();
      return;
    }

    setIsSpeakingQuestion(true);

    const fallbackTimer = setTimeout(() => {
      startClockNow();
    }, 8000);

    speakText(currentHindi, {
      lang: "hi-IN",
      rate: 0.88,
      pitch: 1.0,
      interrupt: true,
      onStart: () => setIsSpeakingQuestion(true),
      onEnd: () => {
        clearTimeout(fallbackTimer);
        startClockNow();
      },
    });

    return () => clearTimeout(fallbackTimer);
  }, [started, currentIndex, isCompleted, voiceEnabled, speakText]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  // Unlock browser speech synthesis directly on user click
  const handleStart = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const unlockUtterance = new SpeechSynthesisUtterance(" ");
      unlockUtterance.volume = 0;
      window.speechSynthesis.speak(unlockUtterance);
    }

    if (pageRef.current && pageRef.current.requestFullscreen) {
      pageRef.current.requestFullscreen().catch((err) => {
        console.warn("Fullscreen request blocked or unsupported:", err);
      });
    }

    prevMinsRef.current = null;
    setCurrentIndex(0);
    setTimeLeft(QUESTION_TIME);
    setIsCompleted(false);
    setIsThunderTimeUp(false);
    setIsClockRunning(false);
    setStarted(true);
  };

  const handleReplayQuestion = () => {
    const currentHindi = QUESTIONS[currentIndex]?.hindi;
    if (!currentHindi || !voiceEnabled) return;
    setIsSpeakingQuestion(true);
    speakText(currentHindi, {
      lang: "hi-IN",
      rate: 0.88,
      pitch: 1.0,
      interrupt: true,
      onStart: () => setIsSpeakingQuestion(true),
      onEnd: () => setIsSpeakingQuestion(false),
    });
  };

  const triggerTimeUpAndNext = useCallback(() => {
    setIsClockRunning(false);
    setIsThunderTimeUp(true);
    prevMinsRef.current = null;

    speakText("Time up. Next question.", {
      lang: "en-US",
      rate: 0.9,
      pitch: 1.05,
      interrupt: true,
    });

    setTimeout(() => {
      if (currentIndex + 1 < QUESTIONS.length) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        setIsCompleted(true);
        setIsSpeakingQuestion(false);
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
      setIsThunderTimeUp(false);
    }, 1450);
  }, [currentIndex, speakText]);

  // Step 3: Run Clock + Calm Speaking Countdown ONLY when isClockRunning is true
  useEffect(() => {
    if (!started || isCompleted || isThunderTimeUp || !isClockRunning) return;

    if (timeLeft === 0) {
      triggerTimeUpAndNext();
      return;
    }

    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;
    const minuteChanged = prevMinsRef.current !== null && prevMinsRef.current !== mins;
    const isInitialMinute = prevMinsRef.current === null;

    prevMinsRef.current = mins;

    if (voiceEnabled && !isSpeakingQuestion) {
      if (minuteChanged || isInitialMinute) {
        const minLabel = mins === 1 ? "1 minute" : `${mins} minutes`;
        const spokenPhrase = mins > 0 ? `${minLabel} ${secs} seconds` : `${secs}`;
        speakText(spokenPhrase, {
          lang: "en-US",
          rate: 0.9,
          pitch: 1.0,
          interrupt: true,
        });
      } else if (secs <= 10 || speakEverySecond) {
        speakText(`${secs}`, {
          lang: "en-US",
          rate: 0.9,
          pitch: 1.0,
          interrupt: true,
        });
      }
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [
    started,
    timeLeft,
    isCompleted,
    isThunderTimeUp,
    isClockRunning,
    voiceEnabled,
    speakEverySecond,
    isSpeakingQuestion,
    speakText,
    triggerTimeUpAndNext,
  ]);

  const handleRestart = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    prevMinsRef.current = null;
    setStarted(false);
    setCurrentIndex(0);
    setTimeLeft(QUESTION_TIME);
    setIsCompleted(false);
    setIsThunderTimeUp(false);
    setIsSpeakingQuestion(false);
    setIsClockRunning(false);
  };

  const isUrgent = isClockRunning && timeLeft <= 10 && timeLeft > 0;
  const progressPercent = Math.round(((QUESTION_TIME - timeLeft) / QUESTION_TIME) * 100);

  return (
    <div ref={pageRef} style={styles.pageWrapper}>
      <style>{`
        @keyframes headerShimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes badge3DFloat {
          0%, 100% { transform: perspective(600px) translateY(0px) rotateX(6deg) scale(1); }
          50% { transform: perspective(600px) translateY(-4px) rotateX(12deg) scale(1.05); }
        }
        @keyframes pulse3DGlow {
          0%, 100% { box-shadow: 0 6px 0 #93c5fd, 0 12px 24px rgba(37, 99, 235, 0.22); }
          50% { box-shadow: 0 6px 0 #60a5fa, 0 18px 34px rgba(37, 99, 235, 0.35); }
        }
        @keyframes clock3DTilt {
          0%, 100% { transform: perspective(1000px) rotateX(10deg) rotateY(-10deg) translateZ(16px) scale(1); }
          50% { transform: perspective(1000px) rotateX(10deg) rotateY(10deg) translateZ(24px) scale(1.04); }
        }
        @keyframes urgent3DPulse {
          0%, 100% { transform: perspective(1000px) rotateX(8deg) translateZ(18px) scale(1); }
          50% { transform: perspective(1000px) rotateX(14deg) translateZ(32px) scale(1.1); }
        }
        @keyframes clock3DJump {
          0% { transform: perspective(1000px) translateY(0) rotateX(10deg) rotateY(0deg) scale(1); }
          25% { transform: perspective(1000px) translateY(-56px) rotateX(24deg) rotateY(-24deg) scale(1.32); }
          50% { transform: perspective(1000px) translateY(-74px) rotateX(-18deg) rotateY(24deg) scale(1.42); }
          75% { transform: perspective(1000px) translateY(-22px) rotateX(12deg) rotateY(-10deg) scale(1.18); }
          100% { transform: perspective(1000px) translateY(0) rotateX(10deg) rotateY(0deg) scale(1); }
        }
        @keyframes thunderFlash {
          0% { background-color: rgba(250, 204, 21, 0); }
          15% { background-color: rgba(250, 204, 21, 0.72); }
          30% { background-color: rgba(255, 255, 255, 0.96); }
          45% { background-color: rgba(245, 158, 11, 0.65); }
          65% { background-color: rgba(255, 255, 255, 0.92); }
          100% { background-color: rgba(255, 255, 255, 0); }
        }
        @keyframes question3DPopIn {
          0% { opacity: 0; transform: perspective(1200px) scale(0.9) rotateX(14deg) translateY(38px); }
          70% { opacity: 1; transform: perspective(1200px) scale(1.02) rotateX(2deg) translateY(-4px); }
          100% { opacity: 1; transform: perspective(1200px) scale(1) rotateX(2deg) translateY(0); }
        }
        @keyframes waveBar {
          0%, 100% { height: 8px; }
          50% { height: 26px; }
        }
      `}</style>

      {isThunderTimeUp && (
        <div style={styles.thunderOverlay}>
          <div style={styles.thunderBadge}>⚡ TIME'S UP! NEXT QUESTION ⚡</div>
        </div>
      )}

      {/* 3D Elevated Header */}
      <div style={styles.topBar}>
        <div style={styles.headerAnimatedStrip} />
        <div style={styles.brandGroup}>
          <span style={styles.roundBadge}>⚡ ROUND 2</span>
          <h1 style={styles.headerTitle}>English Communication Assessment</h1>
        </div>

        <div style={styles.headerControls}>
          <button
            type="button"
            style={{
              ...styles.voiceToggleBtn3D,
              backgroundColor: voiceEnabled ? "#ecfdf5" : "#f1f5f9",
              borderColor: voiceEnabled ? "#10b981" : "#cbd5e1",
              boxShadow: voiceEnabled
                ? "0 4px 0 #059669, 0 8px 16px rgba(16, 185, 129, 0.18)"
                : "0 4px 0 #94a3b8",
              color: voiceEnabled ? "#047857" : "#475569",
            }}
            onClick={() => setVoiceEnabled((prev) => !prev)}
          >
            {voiceEnabled ? "🔊 Voice ON" : "🔇 Voice OFF"}
          </button>

          {voiceEnabled && (
            <button
              type="button"
              style={{
                ...styles.voiceToggleBtn3D,
                backgroundColor: speakEverySecond ? "#eff6ff" : "#f8fafc",
                borderColor: speakEverySecond ? "#3b82f6" : "#cbd5e1",
                boxShadow: speakEverySecond
                  ? "0 4px 0 #2563eb, 0 8px 16px rgba(37, 99, 235, 0.18)"
                  : "0 4px 0 #94a3b8",
                color: speakEverySecond ? "#1d4ed8" : "#475569",
              }}
              onClick={() => setSpeakEverySecond((prev) => !prev)}
            >
              {speakEverySecond ? "🔢 Count: Every Sec" : "🔟 Count: Last 10s"}
            </button>
          )}

          {started && !isCompleted && (
            <div style={styles.counterBadge3D}>
              Q <strong>{currentIndex + 1}</strong> / {QUESTIONS.length}
            </div>
          )}
        </div>
      </div>

      {/* 3D Stage */}
      <div style={styles.mainContent}>
        <div style={styles.floorDepthGrid} />

        {!started && !isCompleted && (
          <div style={styles.centerCard3D}>
            <div style={styles.heroIcon}>⏱️⚡</div>
            <h2 style={styles.heroHeading}>Hindi to English Translation</h2>
            <p style={styles.instructionText}>
              • Total Questions: <strong>{QUESTIONS.length}</strong><br />
              • Time per Question: <strong>01:15 (1 Min 15 Sec)</strong><br />
              • Clock starts right after the question finishes speaking<br />
              • View-Only Fullscreen 3D Mode
            </p>
            <button type="button" style={styles.startBtn3D} onClick={handleStart}>
              Start Round 2 🚀
            </button>
          </div>
        )}

        {started && !isCompleted && (
          <div key={currentIndex} style={styles.activeContainer3D}>
            {/* EXTRA LARGE 3D CLOCK */}
            <div style={styles.timerWrapper}>
              <div style={styles.clock3DOuter}>
                <div
                  style={{
                    ...styles.clock3DBezel,
                    borderColor: isThunderTimeUp
                      ? "#f59e0b"
                      : !isClockRunning
                      ? "#94a3b8"
                      : isUrgent
                      ? "#dc2626"
                      : "#1d4ed8",
                    boxShadow: isThunderTimeUp
                      ? "0 30px 62px rgba(245, 158, 11, 0.58), 0 12px 0 #b45309, inset 0 5px 14px rgba(255,255,255,0.9)"
                      : !isClockRunning
                      ? "0 20px 42px rgba(100, 116, 139, 0.24), 0 12px 0 #64748b, inset 0 5px 14px rgba(255,255,255,0.9)"
                      : isUrgent
                      ? "0 30px 60px rgba(220, 38, 38, 0.48), 0 12px 0 #991b1b, inset 0 5px 14px rgba(255,255,255,0.9)"
                      : "0 28px 56px rgba(30, 58, 138, 0.28), 0 12px 0 #1e40af, inset 0 5px 14px rgba(255,255,255,0.95)",
                    transform: !isClockRunning
                      ? "perspective(1000px) rotateX(10deg) rotateY(0deg) scale(0.98)"
                      : undefined,
                    animation: isThunderTimeUp
                      ? "clock3DJump 1.1s ease-in-out"
                      : !isClockRunning
                      ? "none"
                      : isUrgent
                      ? "urgent3DPulse 0.65s infinite"
                      : "clock3DTilt 3s ease-in-out infinite",
                  }}
                >
                  <div
                    style={{
                      ...styles.clock3DDial,
                      background: isUrgent
                        ? "radial-gradient(circle at 35% 30%, #ffffff 0%, #fef2f2 75%, #fee2e2 100%)"
                        : "radial-gradient(circle at 35% 30%, #ffffff 0%, #f8fafc 75%, #e2e8f0 100%)",
                      color: isThunderTimeUp
                        ? "#d97706"
                        : !isClockRunning
                        ? "#64748b"
                        : isUrgent
                        ? "#dc2626"
                        : "#0f172a",
                    }}
                  >
                    <span style={styles.clockEmoji}>
                      {isThunderTimeUp ? "⚡⏰⚡" : !isClockRunning ? "⏸️" : "⏰"}
                    </span>
                    <span style={styles.timeText}>{formatTime(timeLeft)}</span>
                    <span style={styles.progressMini}>
                      {!isClockRunning ? "LISTENING..." : `${progressPercent}% ELAPSED`}
                    </span>
                  </div>
                </div>
                <div style={styles.clock3DShadow} />
              </div>

              <span
                style={{
                  ...styles.statusLabel,
                  color: isUrgent ? "#dc2626" : !isClockRunning ? "#047857" : "#1e3a8a",
                }}
              >
                {isThunderTimeUp
                  ? "⚡ TIME OVER! JUMPING..."
                  : !isClockRunning
                  ? "🎙️ LISTENING TO QUESTION... CLOCK STARTS AFTER"
                  : isUrgent
                  ? "🔥 FINAL COUNTDOWN!"
                  : "🗣️ SPEAK TRANSLATION IN ENGLISH"}
              </span>
            </div>

            {/* 3D Elevated Hindi Sentence Card */}
            <div
              style={{
                ...styles.sentenceCard3D,
                borderColor: isSpeakingQuestion ? "#10b981" : "#cbd5e1",
                transform: isSpeakingQuestion
                  ? "perspective(1200px) rotateX(3deg) translateY(-4px)"
                  : "perspective(1200px) rotateX(2deg)",
                boxShadow: isSpeakingQuestion
                  ? "0 28px 56px rgba(16, 185, 129, 0.22), 0 10px 0 #059669"
                  : "0 24px 50px rgba(15, 23, 42, 0.11), 0 10px 0 #cbd5e1",
              }}
            >
              <div style={styles.cardTopMeta}>
                <span style={styles.translateTag3D}>TRANSLATE TO ENGLISH</span>

                {voiceEnabled && (
                  <button
                    type="button"
                    style={styles.replayBtn3D}
                    onClick={handleReplayQuestion}
                  >
                    🔊 Replay Question
                  </button>
                )}

                {isSpeakingQuestion && (
                  <div style={styles.speakingIndicator}>
                    <span style={{ ...styles.waveBar, animationDelay: "0s" }} />
                    <span style={{ ...styles.waveBar, animationDelay: "0.15s" }} />
                    <span style={{ ...styles.waveBar, animationDelay: "0.3s" }} />
                    <span style={styles.speakingText}>Speaking Question...</span>
                  </div>
                )}
              </div>
              <p style={styles.hindiSentence}>“{QUESTIONS[currentIndex].hindi}”</p>
            </div>
          </div>
        )}

        {isCompleted && (
          <div style={styles.centerCard3D}>
            <div style={styles.heroIcon}>🎉</div>
            <h2 style={styles.heroHeading}>Round 2 Completed!</h2>
            <p style={styles.instructionText}>
              All <strong>{QUESTIONS.length}</strong> questions finished.
            </p>
            <button type="button" style={styles.startBtn3D} onClick={handleRestart}>
              Restart Round 2 ↻
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const styles = {
  pageWrapper: {
    width: "100%",
    minHeight: "100vh",
    background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 55%, #eef2ff 100%)",
    color: "#0f172a",
    display: "flex",
    flexDirection: "column",
    fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    position: "relative",
    overflow: "hidden",
    boxSizing: "border-box",
  },
  floorDepthGrid: {
    position: "absolute",
    inset: 0,
    backgroundImage:
      "radial-gradient(circle at 50% 18%, rgba(37, 99, 235, 0.08) 0%, rgba(255, 255, 255, 0) 65%)",
    pointerEvents: "none",
    zIndex: 0,
  },
  thunderOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    animation: "thunderFlash 1.3s ease-in-out",
    pointerEvents: "none",
  },
  thunderBadge: {
    backgroundColor: "#facc15",
    color: "#0f172a",
    padding: "22px 44px",
    borderRadius: "999px",
    fontWeight: "900",
    fontSize: "30px",
    letterSpacing: "1.5px",
    border: "4px solid #0f172a",
    boxShadow: "0 10px 0 #0f172a, 0 22px 48px rgba(250, 204, 21, 0.85)",
  },
  topBar: {
    width: "100%",
    padding: "16px 36px",
    background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
    borderBottom: "2px solid #cbd5e1",
    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08), inset 0 -3px 0 #e2e8f0",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    boxSizing: "border-box",
    position: "relative",
    overflow: "hidden",
    zIndex: 2,
  },
  headerAnimatedStrip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "6px",
    background: "linear-gradient(90deg, #2563eb, #06b6d4, #10b981, #f59e0b, #2563eb)",
    backgroundSize: "300% 300%",
    animation: "headerShimmer 4s ease infinite",
  },
  brandGroup: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
  },
  roundBadge: {
    background: "linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)",
    color: "#ffffff",
    fontSize: "15px",
    fontWeight: "900",
    padding: "8px 18px",
    borderRadius: "999px",
    letterSpacing: "1px",
    boxShadow: "0 5px 0 #1e3a8a, 0 10px 20px rgba(37, 99, 235, 0.28)",
    animation: "badge3DFloat 2.4s ease-in-out infinite",
  },
  headerTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "800",
    background: "linear-gradient(90deg, #0f172a, #2563eb, #0d9488, #0f172a)",
    backgroundSize: "250% 250%",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
    animation: "headerShimmer 5s ease infinite",
  },
  headerControls: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
  },
  voiceToggleBtn3D: {
    padding: "8px 16px",
    borderRadius: "999px",
    border: "2px solid #cbd5e1",
    fontSize: "14px",
    fontWeight: "700",
    cursor: "pointer",
    transition: "transform 0.15s ease, box-shadow 0.15s ease",
  },
  counterBadge3D: {
    background: "linear-gradient(180deg, #eff6ff 0%, #dbeafe 100%)",
    color: "#1d4ed8",
    padding: "9px 22px",
    borderRadius: "999px",
    fontSize: "20px",
    fontWeight: "700",
    border: "2px solid #93c5fd",
    animation: "pulse3DGlow 2.2s infinite",
  },
  mainContent: {
    flex: 1,
    width: "100%",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "24px 32px",
    boxSizing: "border-box",
    position: "relative",
    zIndex: 1,
  },
  centerCard3D: {
    background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
    border: "2px solid #cbd5e1",
    borderRadius: "26px",
    padding: "56px 48px",
    maxWidth: "760px",
    width: "100%",
    textAlign: "center",
    transform: "perspective(1100px) rotateX(2deg)",
    boxShadow: "0 24px 48px rgba(15, 23, 42, 0.1), 0 10px 0 #cbd5e1",
    position: "relative",
    zIndex: 2,
  },
  heroIcon: {
    fontSize: "72px",
    marginBottom: "18px",
    animation: "badge3DFloat 2.2s ease-in-out infinite",
  },
  heroHeading: {
    fontSize: "38px",
    fontWeight: "800",
    color: "#0f172a",
    margin: "0 0 20px 0",
  },
  instructionText: {
    fontSize: "21px",
    color: "#334155",
    lineHeight: "1.95",
    marginBottom: "34px",
  },
  startBtn3D: {
    background: "linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)",
    color: "#ffffff",
    border: "none",
    padding: "20px 44px",
    fontSize: "24px",
    fontWeight: "800",
    borderRadius: "18px",
    cursor: "pointer",
    boxShadow: "0 7px 0 #1e3a8a, 0 16px 32px rgba(37, 99, 235, 0.34)",
  },
  activeContainer3D: {
    width: "100%",
    maxWidth: "1180px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    transformStyle: "preserve-3d",
    animation: "question3DPopIn 0.55s cubic-bezier(0.22, 1, 0.36, 1)",
    position: "relative",
    zIndex: 2,
  },
  timerWrapper: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    marginBottom: "28px",
  },
  clock3DOuter: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  clock3DBezel: {
    width: "280px",
    height: "280px",
    borderRadius: "50%",
    border: "12px solid #1d4ed8",
    background: "linear-gradient(145deg, #f8fafc, #cbd5e1)",
    padding: "12px",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    transformStyle: "preserve-3d",
    transition: "border-color 0.25s ease, box-shadow 0.25s ease",
  },
  clock3DDial: {
    width: "100%",
    height: "100%",
    borderRadius: "50%",
    border: "4px solid #94a3b8",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    boxShadow: "inset 0 8px 20px rgba(15, 23, 42, 0.16)",
  },
  clock3DShadow: {
    width: "210px",
    height: "28px",
    borderRadius: "50%",
    background: "radial-gradient(ellipse at center, rgba(15, 23, 42, 0.35) 0%, rgba(15, 23, 42, 0) 75%)",
    marginTop: "16px",
  },
  clockEmoji: {
    fontSize: "46px",
    lineHeight: 1,
  },
  timeText: {
    fontSize: "64px",
    fontWeight: "900",
    marginTop: "6px",
    letterSpacing: "2px",
    lineHeight: 1.05,
  },
  progressMini: {
    fontSize: "15px",
    fontWeight: "800",
    color: "#64748b",
    marginTop: "6px",
    letterSpacing: "0.8px",
  },
  statusLabel: {
    marginTop: "12px",
    fontSize: "21px",
    fontWeight: "800",
    letterSpacing: "0.8px",
  },
  sentenceCard3D: {
    width: "100%",
    background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
    border: "2px solid #cbd5e1",
    borderTop: "8px solid #2563eb",
    borderRadius: "26px",
    padding: "46px 48px",
    textAlign: "center",
    boxSizing: "border-box",
    transformStyle: "preserve-3d",
    transition: "transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease",
  },
  cardTopMeta: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "14px",
    flexWrap: "wrap",
    marginBottom: "22px",
  },
  translateTag3D: {
    display: "inline-block",
    background: "linear-gradient(180deg, #eff6ff 0%, #dbeafe 100%)",
    color: "#1d4ed8",
    fontSize: "16px",
    fontWeight: "900",
    padding: "8px 22px",
    borderRadius: "999px",
    letterSpacing: "1.5px",
    border: "2px solid #93c5fd",
    boxShadow: "0 4px 0 #93c5fd, 0 8px 16px rgba(37, 99, 235, 0.14)",
  },
  replayBtn3D: {
    background: "linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)",
    color: "#0f172a",
    border: "2px solid #94a3b8",
    boxShadow: "0 4px 0 #94a3b8",
    borderRadius: "999px",
    padding: "7px 16px",
    fontSize: "14px",
    fontWeight: "800",
    cursor: "pointer",
  },
  speakingIndicator: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    backgroundColor: "#ecfdf5",
    border: "2px solid #6ee7b7",
    boxShadow: "0 4px 0 #34d399",
    color: "#047857",
    padding: "6px 14px",
    borderRadius: "999px",
    fontSize: "14px",
    fontWeight: "700",
  },
  waveBar: {
    width: "4px",
    height: "14px",
    backgroundColor: "#10b981",
    borderRadius: "4px",
    display: "inline-block",
    animation: "waveBar 0.7s ease-in-out infinite",
  },
  speakingText: {
    marginLeft: "4px",
  },
  hindiSentence: {
    fontSize: "52px",
    fontWeight: "800",
    color: "#0f172a",
    lineHeight: "1.45",
    margin: 0,
    textShadow: "0 3px 0 rgba(15, 23, 42, 0.06)",
  },
};

export default TeacherList;