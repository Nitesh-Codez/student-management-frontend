import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";

const OTP_VALIDITY_SECONDS = 300; // 5 minutes
const RESEND_COOLDOWN_SECONDS = 30;

const resolveStudentData = (propUser) => {
  if (propUser && typeof propUser === "object") {
    const u = propUser.user || propUser;
    return {
      id: u.id ?? u.studentId ?? u.student_id ?? u.userId ?? "",
      name: u.name ?? u.fullName ?? u.studentName ?? ""
    };
  }

  const keys = [
    "user", "currentUser", "studentUser",
    "authUser", "loggedInUser"
  ];

  for (const key of keys) {
    try {
      const raw =
        localStorage.getItem(key) || sessionStorage.getItem(key);

      if (!raw) continue;

      const parsed = JSON.parse(raw);
      const obj = parsed?.user || parsed;
      const id =
        obj?.id ?? obj?.studentId ??
        obj?.student_id ?? obj?.userId;

      if (id) {
        return {
          id,
          name: obj?.name ?? obj?.fullName ?? obj?.studentName ?? ""
        };
      }
    } catch {
      // Ignore invalid stored data
    }
  }

  return { id: "", name: "" };
};

const formatSecondsToClock = (totalSeconds) => {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export default function VivaVerificationPage({ user, onVerified }) {
  const navigate = useNavigate();
  const otpInputRef = useRef(null);
  const hasSpokenInitialRef = useRef(false);

  const stored = useMemo(
    () => resolveStudentData(user),
    [user]
  );

  const [studentId, setStudentId] = useState(stored.id);
  const [otp, setOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState(
    () => sessionStorage.getItem("viva_verified_email") || ""
  );
  const [otpSent, setOtpSent] = useState(false);

  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [resendTimer, setResendTimer] = useState(0);
  const [otpExpiryTimer, setOtpExpiryTimer] = useState(0);

  const [isVerified, setIsVerified] = useState(
    () =>
      sessionStorage.getItem("viva_verified") === "true" &&
      sessionStorage.getItem("viva_verified_student_id") ===
        String(stored.id)
  );

  const [popup, setPopup] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  const [isOnline, setIsOnline] = useState(
    () => navigator.onLine
  );

  const [cameraStatus, setCameraStatus] = useState("not-checked");
  const [cameraLoading, setCameraLoading] = useState(false);
  const [botSpeaking, setBotSpeaking] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  // --------------------------------
  // CONTEXT-AWARE SMARTBOT MESSAGE
  // --------------------------------

  const studentLabel = stored.name?.trim() || "Student";

  const botMessage = useMemo(() => {
    if (isVerified) {
      return (
        `Hello ${studentLabel}. Welcome back to Smart Students Classes. ` +
        `Your identity verification is already complete. ` +
        `You do not need to request or enter another verification code. ` +
        `Please check that your internet connection and camera are ready, and click Continue to AI Interview whenever you are set.`
      );
    }

    if (otpSent) {
      return (
        `Hello ${studentLabel}. I have already sent a six-digit verification code to ${
          maskedEmail || "your registered email address"
        }. ` +
        `The code is valid for five minutes. Please enter the code below to verify your identity.`
      );
    }

    return (
      `Hello ${studentLabel}. Welcome to Smart Students Classes. ` +
      `I am SmartBot, your examination assistant. ` +
      `Before we begin your AI Interview, let's verify your identity using a six-digit code sent to your registered email. ` +
      `Once sent, the code stays valid for five minutes. Please also check your internet and camera readiness.`
    );
  }, [isVerified, otpSent, maskedEmail, studentLabel]);

  const pickPreferredVoice = useCallback(() => {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    return (
      voices.find((v) => /en-IN/i.test(v.lang)) ||
      voices.find(
        (v) =>
          /en-(GB|US)/i.test(v.lang) &&
          /natural|google|microsoft|neural/i.test(v.name)
      ) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      voices[0]
    );
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const handleVoicesChanged = () => setVoiceReady(true);
    if (window.speechSynthesis.getVoices().length > 0) {
      setVoiceReady(true);
    }
    window.speechSynthesis.addEventListener("voiceschanged", handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", handleVoicesChanged);
    };
  }, []);

  const stopBot = useCallback(() => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setBotSpeaking(false);
  }, []);

  const speakBot = useCallback(
    (message = botMessage) => {
      if (!("speechSynthesis" in window)) {
        setErrorMsg("Voice support is not available in this browser.");
        return;
      }

      const cleanText = String(message || "").replace(/\s+/g, " ").trim();
      if (!cleanText) return;

      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const selectedVoice = pickPreferredVoice();

      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = "en-IN";
      }

      utterance.rate = 0.96;
      utterance.pitch = 1.02;
      utterance.volume = 1;

      utterance.onstart = () => setBotSpeaking(true);
      utterance.onend = () => setBotSpeaking(false);
      utterance.onerror = (e) => {
        setBotSpeaking(false);
        if (e?.error && e.error !== "interrupted" && e.error !== "canceled") {
          setErrorMsg("Unable to play SmartBot voice. Please click Hear SmartBot again.");
        }
      };

      window.speechSynthesis.speak(utterance);
    },
    [botMessage, pickPreferredVoice, voiceReady]
  );

  // Speak once logically when entering the page
  useEffect(() => {
    if (hasSpokenInitialRef.current) return;
    hasSpokenInitialRef.current = true;

    const timer = setTimeout(() => {
      speakBot(botMessage);
    }, 550);

    return () => {
      clearTimeout(timer);
    };
  }, [botMessage, speakBot]);

  useEffect(() => {
    return () => {
      stopBot();
    };
  }, [stopBot]);

  // --------------------------------
  // POPUP KEYBOARD CLOSE (ESC)
  // --------------------------------

  useEffect(() => {
    if (!popup) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setPopup(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popup]);

  // --------------------------------
  // INTERNET STATUS
  // --------------------------------

  useEffect(() => {
    const online = () => {
      setIsOnline(true);
      setErrorMsg((prev) =>
        prev === "Internet connection is unavailable." ? "" : prev
      );
    };
    const offline = () => setIsOnline(false);

    window.addEventListener("online", online);
    window.addEventListener("offline", offline);

    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  // --------------------------------
  // RESEND COOLDOWN TIMER
  // --------------------------------

  useEffect(() => {
    if (resendTimer <= 0 || isVerified) return;

    const timer = setTimeout(() => {
      setResendTimer((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [resendTimer, isVerified]);

  // --------------------------------
  // OTP VALIDITY COUNTDOWN TIMER (5 MIN)
  // --------------------------------

  useEffect(() => {
    if (!otpSent || isVerified || otpExpiryTimer <= 0) return;

    const timer = setTimeout(() => {
      setOtpExpiryTimer((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) {
          setErrorMsg(
            "Your 5-minute verification code has expired. Please request a new code."
          );
        }
        return next;
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [otpSent, isVerified, otpExpiryTimer]);

  // --------------------------------
  // SUBTLE 3D PARALLAX HANDLER
  // --------------------------------

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const normX = (e.clientX - rect.left) / rect.width - 0.5;
    const normY = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((-normY * 3.5).toFixed(2)),
      y: Number((normX * 4.5).toFixed(2))
    });
  };

  const handleMouseLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  // --------------------------------
  // CAMERA CHECK
  // --------------------------------

  const checkCamera = async () => {
    setCameraLoading(true);
    setCameraStatus("checking");
    setErrorMsg("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not supported on this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });

      stream.getTracks().forEach((track) => track.stop());

      setCameraStatus("ready");
    } catch (error) {
      console.error("Camera check:", error);
      setCameraStatus("error");
    } finally {
      setCameraLoading(false);
    }
  };

  // --------------------------------
  // SEND OTP (ONLY WHEN NOT VERIFIED)
  // --------------------------------

  const handleSendOtp = async (e) => {
    e.preventDefault();

    if (isVerified || sending || resendTimer > 0) return;

    setErrorMsg("");

    const cleanId = String(studentId).trim();

    if (!cleanId) {
      setErrorMsg("Please enter a valid Student ID.");
      return;
    }

    if (!navigator.onLine) {
      setErrorMsg("Internet connection is unavailable.");
      return;
    }

    setSending(true);

    try {
      const res = await api.post(
        "/api/interview/email-verification",
        {
          studentId: cleanId,
          action: "send"
        }
      );

      if (!res.data?.success) {
        throw new Error(
          res.data?.message || "Unable to send verification code."
        );
      }

      const recipientEmail = res.data.email || "your registered email";
      const validitySec =
        Number(res.data?.expiresInSeconds) > 0
          ? Number(res.data.expiresInSeconds)
          : OTP_VALIDITY_SECONDS;

      setOtpSent(true);
      setMaskedEmail(recipientEmail);
      setOtp("");
      setResendTimer(RESEND_COOLDOWN_SECONDS);
      setOtpExpiryTimer(validitySec);

      setPopup({
        type: "success",
        title: "Verification Code Sent!",
        message: `A 6-digit verification code has been sent to ${recipientEmail}. Check your inbox or spam folder and enter it within ${formatSecondsToClock(validitySec)} (5 minutes).`,
        actionLabel: "Enter Verification Code",
        onAction: () => {
          setPopup(null);
          setTimeout(() => {
            otpInputRef.current?.focus() ||
              document.getElementById("viva-otp-input")?.focus();
          }, 120);
        }
      });

      speakBot(
        `I have sent the six-digit verification code to ${recipientEmail}. ` +
        `Please enter it within five minutes.`
      );
    } catch (error) {
      console.error("Send OTP:", error);

      setErrorMsg(
        error.response?.data?.message ||
        error.message ||
        "Could not send verification code."
      );
    } finally {
      setSending(false);
    }
  };

  // --------------------------------
  // VERIFY OTP
  // --------------------------------

  const handleVerifyOtp = async (e) => {
    e.preventDefault();

    if (isVerified || verifying) return;

    setErrorMsg("");

    const cleanId = String(studentId).trim();
    const cleanOtp = String(otp).trim();

    if (!cleanId || !/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg("Please enter a valid 6-digit verification code.");
      return;
    }

    if (otpExpiryTimer <= 0) {
      setErrorMsg(
        "This verification code has expired. Please click Resend Verification Code."
      );
      return;
    }

    if (!navigator.onLine) {
      setErrorMsg("Internet connection is unavailable.");
      return;
    }

    setVerifying(true);

    try {
      const res = await api.post(
        "/api/interview/email-verification",
        {
          studentId: cleanId,
          otp: cleanOtp,
          action: "verify"
        }
      );

      if (!res.data?.success || !res.data?.verified) {
        throw new Error(
          res.data?.message || "Invalid or expired verification code."
        );
      }

      setIsVerified(true);
      setOtpSent(false);
      setOtpExpiryTimer(0);
      setResendTimer(0);

      sessionStorage.setItem("viva_verified", "true");
      sessionStorage.setItem(
        "viva_verified_student_id",
        cleanId
      );
      if (maskedEmail) {
        sessionStorage.setItem("viva_verified_email", maskedEmail);
      }

      onVerified?.({
        studentId: cleanId,
        email: maskedEmail
      });

      setPopup({
        type: "success",
        title: "Identity Verified Successfully!",
        message:
          "Your identity is now verified. You can proceed straight to your AI Interview.",
        actionLabel: "Continue to AI Interview",
        onAction: () => {
          setPopup(null);
          stopBot();
          navigate(
            "/student/interview-english-practice",
            { replace: true }
          );
        }
      });

      speakBot(
        `Great job, ${studentLabel}. Your identity verification is now complete. You can proceed to your AI Interview.`
      );
    } catch (error) {
      console.error("Verify OTP:", error);

      setErrorMsg(
        error.response?.data?.message ||
        error.message ||
        "Verification failed. Please check the code and try again."
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleContinueToInterview = () => {
    stopBot();
    navigate("/student/interview-english-practice", { replace: true });
  };

  const isOtpExpired = otpSent && !isVerified && otpExpiryTimer <= 0;

  // --------------------------------
  // UI
  // --------------------------------

  return (
    <div
      style={styles.screen}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* 3D AMBIENT DEPTH ORBS */}
      <div style={styles.orbTopRight} aria-hidden="true" />
      <div style={styles.orbBottomLeft} aria-hidden="true" />

      {/* POPUP MODAL */}
      {popup && (
        <div
          style={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="viva-popup-title"
          onClick={() => setPopup(null)}
        >
          <div
            style={styles.popup}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close popup"
              onClick={() => setPopup(null)}
              style={styles.popupClose}
            >
              ×
            </button>

            <div
              style={{
                ...styles.popupIcon,
                background: popup.type === "success" ? "#dcfce7" : "#fef2f2",
                color: popup.type === "success" ? "#15803d" : "#dc2626"
              }}
            >
              {popup.type === "success" ? "✓" : "!"}
            </div>

            <h2 id="viva-popup-title" style={styles.popupTitle}>
              {popup.title}
            </h2>

            <p style={styles.popupText}>
              {popup.message}
            </p>

            <button
              type="button"
              onClick={popup.onAction}
              style={styles.popupButton}
            >
              {popup.actionLabel}
            </button>
          </div>
        </div>
      )}

      {/* FULL-SCREEN 3D STAGE */}
      <div style={styles.perspectiveStage}>
        <div
          style={{
            ...styles.main3D,
            transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`
          }}
        >
          {/* TOP BAR */}
          <div style={styles.header}>
            <div style={styles.logo3D}>SS</div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={styles.brand}>
                Smart Students Classes • AI Viva Portal
              </h2>
              <p style={styles.brandSub}>
                Full-Screen Examination & Identity Readiness Workspace
              </p>
            </div>

            <div
              style={{
                ...styles.topBadge,
                background: isVerified ? "#dcfce7" : "#dbeafe",
                color: isVerified ? "#15803d" : "#1d4ed8"
              }}
            >
              {isVerified ? "✓ Verified" : "Step 1 of 3"}
            </div>
          </div>

          {/* STEP PROGRESS */}
          <div style={styles.progress}>
            <div style={isVerified ? styles.stepDone : styles.stepActive}>
              <span style={styles.stepCircle}>{isVerified ? "✓" : "1"}</span>
              <small>Identity Verification</small>
            </div>

            <div
              style={{
                ...styles.progressLine,
                background: isVerified ? "#16a34a" : "#cbd5e1"
              }}
            />

            <div style={isVerified ? styles.stepActive : styles.step}>
              <span style={styles.stepCircle}>2</span>
              <small>AI Interview</small>
            </div>

            <div style={styles.progressLine} />

            <div style={styles.step}>
              <span style={styles.stepCircle}>3</span>
              <small>Completion</small>
            </div>
          </div>

          {/* FULL-WIDTH 2-COLUMN 3D GRID */}
          <div style={styles.grid}>
            {/* LEFT COLUMN: SMARTBOT + STUDENT CARD */}
            <div style={styles.leftColumn}>
              {/* SMARTBOT 3D CARD */}
              <div style={styles.botCard3D}>
                <div style={styles.botTop}>
                  <div style={styles.botAvatar3D}>🤖</div>

                  <div style={{ flex: 1 }}>
                    <h3 style={styles.botName}>SmartBot</h3>
                    <p style={styles.botStatus}>
                      <span
                        style={{
                          ...styles.onlineDot,
                          background: botSpeaking ? "#2563eb" : "#16a34a"
                        }}
                      />
                      {botSpeaking
                        ? "Speaking logically..."
                        : isVerified
                        ? "Verification Complete • Ready for Viva"
                        : "Examination Assistant"}
                    </p>
                  </div>

                  <span style={styles.botTag}>3D VOICE AI</span>
                </div>

                <div style={styles.botMessage}>
                  <p style={styles.botGreeting}>
                    Hello <strong>{studentLabel}</strong>,
                  </p>
                  <p style={styles.botBodyText}>{botMessage}</p>
                </div>

                <div style={styles.voiceActions}>
                  <button
                    type="button"
                    onClick={() => speakBot(botMessage)}
                    style={styles.voiceButton}
                  >
                    {botSpeaking ? "🔊 Replay SmartBot" : "🔊 Hear SmartBot"}
                  </button>

                  {botSpeaking && (
                    <button
                      type="button"
                      onClick={stopBot}
                      style={styles.stopVoiceButton}
                    >
                      ⏹ Stop Voice
                    </button>
                  )}
                </div>
              </div>

              {/* STUDENT PROFILE 3D CARD */}
              <div style={styles.studentCard3D}>
                <div style={styles.studentIcon3D}>👨‍🎓</div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <small style={styles.metaLabel}>Student Name</small>
                  <strong style={styles.metaValue}>{studentLabel}</strong>
                </div>

                <div style={styles.idBox}>
                  <small style={styles.metaLabel}>Student ID</small>
                  <strong style={styles.metaValue}>
                    {studentId || "Not available"}
                  </strong>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: VERIFICATION OR ALREADY VERIFIED + READINESS */}
            <div style={styles.rightColumn}>
              <div style={styles.section3D}>
                {isVerified ? (
                  <div>
                    <div style={styles.sectionHeaderRow}>
                      <h3 style={styles.sectionTitle}>✅ Identity Verified</h3>
                      <span style={styles.verifiedPill}>Already Verified</span>
                    </div>

                    <p style={styles.description}>
                      Your identity verification is already completed. No verification code request or OTP entry is needed.
                    </p>

                    <div style={styles.verifiedBox}>
                      ✓ Your verification is already done. You can go straight to your AI Interview.
                    </div>

                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={handleContinueToInterview}
                      style={{
                        ...styles.continueButton3D,
                        opacity: isOnline ? 1 : 0.6
                      }}
                    >
                      Continue to AI Interview →
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={styles.sectionHeaderRow}>
                      <h3 style={styles.sectionTitle}>📧 Email Verification</h3>

                      {otpSent && (
                        <span
                          style={{
                            ...styles.validityPill,
                            background: isOtpExpired
                              ? "#fee2e2"
                              : otpExpiryTimer <= 60
                              ? "#fef3c7"
                              : "#eff6ff",
                            color: isOtpExpired
                              ? "#b91c1c"
                              : otpExpiryTimer <= 60
                              ? "#b45309"
                              : "#1d4ed8"
                          }}
                        >
                          {isOtpExpired
                            ? "Code Expired"
                            : `Valid for ${formatSecondsToClock(otpExpiryTimer)}`}
                        </span>
                      )}
                    </div>

                    <p style={styles.description}>
                      Request a 6-digit verification code for your registered email. Once sent, it remains valid for <strong>5 minutes</strong>.
                    </p>

                    <form onSubmit={handleSendOtp}>
                      {!stored.id && (
                        <div style={{ marginBottom: 14 }}>
                          <label style={styles.label} htmlFor="viva-student-id">
                            Student ID
                          </label>

                          <input
                            id="viva-student-id"
                            value={studentId}
                            onChange={(e) => setStudentId(e.target.value)}
                            placeholder="Enter your Student ID"
                            style={styles.input}
                            required
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={sending || resendTimer > 0}
                        style={{
                          ...styles.sendButton3D,
                          opacity: sending || resendTimer > 0 ? 0.65 : 1
                        }}
                      >
                        {sending
                          ? "Sending Code..."
                          : resendTimer > 0
                          ? `Resend Code in ${resendTimer}s`
                          : otpSent
                          ? "Resend Verification Code"
                          : "Send Verification Code"}
                      </button>
                    </form>

                    {otpSent && (
                      <div style={styles.otpSection}>
                        <div style={styles.emailNotice}>
                          <span style={{ fontSize: 18 }}>✉️</span>
                          <div style={{ flex: 1 }}>
                            <strong>Check your inbox or spam folder</strong>
                            <p style={styles.emailNoticeSub}>
                              Code sent to{" "}
                              <strong>{maskedEmail || "your registered email"}</strong>.
                            </p>
                          </div>
                        </div>

                        <form onSubmit={handleVerifyOtp}>
                          <label style={styles.label} htmlFor="viva-otp-input">
                            Enter 6-Digit Verification Code
                          </label>

                          <input
                            ref={otpInputRef}
                            id="viva-otp-input"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            disabled={isOtpExpired || verifying}
                            value={otp}
                            onChange={(e) =>
                              setOtp(e.target.value.replace(/\D/g, ""))
                            }
                            placeholder="000000"
                            style={{
                              ...styles.otpInput,
                              background: isOtpExpired ? "#f8fafc" : "#ffffff",
                              borderColor: isOtpExpired ? "#fca5a5" : "#93c5fd"
                            }}
                            required
                          />

                          <div style={styles.otpMetaRow}>
                            <span style={styles.otpHint}>
                              6-digit numeric code only
                            </span>
                            <span
                              style={{
                                ...styles.otpTimerText,
                                color: isOtpExpired
                                  ? "#dc2626"
                                  : otpExpiryTimer <= 60
                                  ? "#d97706"
                                  : "#1e40af"
                              }}
                            >
                              {isOtpExpired
                                ? "Expired (00:00)"
                                : `Expires in ${formatSecondsToClock(otpExpiryTimer)}`}
                            </span>
                          </div>

                          <button
                            type="submit"
                            disabled={verifying || otp.length !== 6 || isOtpExpired}
                            style={{
                              ...styles.verifyButton3D,
                              opacity:
                                verifying || otp.length !== 6 || isOtpExpired
                                  ? 0.6
                                  : 1
                            }}
                          >
                            {verifying
                              ? "Verifying..."
                              : isOtpExpired
                              ? "Code Expired — Resend Above"
                              : "Verify Identity →"}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <div style={styles.errorBox} role="alert">
                    ⚠️ {errorMsg}
                  </div>
                )}
              </div>

              {/* READINESS CHECK CARD */}
              <div style={styles.section3D}>
                <h3 style={styles.sectionTitle}>🖥️ Examination Readiness Check</h3>

                <p style={styles.description}>
                  Verify your internet connection and camera before entering the AI Interview.
                </p>

                <div style={styles.checkRow}>
                  <div>
                    <strong style={styles.checkTitle}>🌐 Internet Connection</strong>
                    <small style={styles.checkSub}>Network connectivity status</small>
                  </div>

                  <span
                    style={{
                      ...styles.status,
                      background: isOnline ? "#dcfce7" : "#fee2e2",
                      color: isOnline ? "#15803d" : "#dc2626"
                    }}
                  >
                    {isOnline ? "Online ✓" : "Offline"}
                  </span>
                </div>

                <div style={{ ...styles.checkRow, borderBottom: "none" }}>
                  <div>
                    <strong style={styles.checkTitle}>📷 Camera Availability</strong>
                    <small style={styles.checkSub}>Camera permission and availability</small>
                  </div>

                  <span
                    style={{
                      ...styles.status,
                      background:
                        cameraStatus === "ready"
                          ? "#dcfce7"
                          : cameraStatus === "error"
                          ? "#fee2e2"
                          : "#f1f5f9",
                      color:
                        cameraStatus === "ready"
                          ? "#15803d"
                          : cameraStatus === "error"
                          ? "#dc2626"
                          : "#475569"
                    }}
                  >
                    {cameraStatus === "ready"
                      ? "Ready ✓"
                      : cameraStatus === "error"
                      ? "Check Failed"
                      : cameraStatus === "checking"
                      ? "Checking..."
                      : "Not Checked"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={checkCamera}
                  disabled={cameraLoading}
                  style={styles.cameraButton3D}
                >
                  {cameraLoading ? "Checking Camera..." : "Test Camera"}
                </button>

                <p style={styles.cameraHint}>
                  Camera testing is optional here, though your AI Interview may request camera access.
                </p>
              </div>
            </div>
          </div>

          <p style={styles.footer}>
            Secure Student Verification • Smart Students Classes • Academic Session 2026–27
          </p>
        </div>
      </div>
    </div>
  );
}

// --------------------------------
// FULL-SCREEN 3D STYLES
// --------------------------------

const styles = {
  screen: {
    position: "relative",
    minHeight: "100vh",
    width: "100%",
    boxSizing: "border-box",
    overflowX: "hidden",
    background:
      "radial-gradient(circle at 15% 15%, #dbeafe 0%, #eef2ff 45%, #e2e8f0 100%)",
    padding: "20px 24px",
    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
    color: "#0f172a"
  },

  orbTopRight: {
    position: "fixed",
    top: "-120px",
    right: "-120px",
    width: "360px",
    height: "360px",
    borderRadius: "50%",
    background: "radial-gradient(circle, rgba(37,99,235,0.22), rgba(37,99,235,0))",
    pointerEvents: "none",
    zIndex: 0
  },

  orbBottomLeft: {
    position: "fixed",
    bottom: "-140px",
    left: "-120px",
    width: "380px",
    height: "380px",
    borderRadius: "50%",
    background: "radial-gradient(circle, rgba(16,185,129,0.18), rgba(16,185,129,0))",
    pointerEvents: "none",
    zIndex: 0
  },

  perspectiveStage: {
    position: "relative",
    zIndex: 1,
    width: "100%",
    minHeight: "calc(100vh - 40px)",
    display: "flex",
    alignItems: "stretch",
    perspective: "1400px"
  },

  main3D: {
    width: "100%",
    minHeight: "100%",
    background: "rgba(255, 255, 255, 0.92)",
    backdropFilter: "blur(12px)",
    borderRadius: "22px",
    border: "1px solid rgba(255, 255, 255, 0.9)",
    boxShadow:
      "0 28px 70px rgba(15, 23, 42, 0.14), 0 8px 0 #cbd5e1, inset 0 1px 0 rgba(255,255,255,0.95)",
    transition: "transform 180ms ease-out",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    overflow: "hidden"
  },

  header: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px",
    padding: "20px 28px",
    borderBottom: "1px solid #e2e8f0",
    background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)"
  },

  logo3D: {
    width: "52px",
    height: "52px",
    borderRadius: "14px",
    background: "linear-gradient(145deg, #2563eb, #1e3a8a)",
    color: "#ffffff",
    display: "grid",
    placeItems: "center",
    fontWeight: 800,
    fontSize: "19px",
    boxShadow: "0 6px 0 #172554, 0 12px 20px rgba(30, 58, 138, 0.3)",
    flexShrink: 0
  },

  brand: {
    margin: 0,
    fontSize: "20px",
    fontWeight: 800,
    color: "#1e3a8a",
    lineHeight: 1.25
  },

  brandSub: {
    margin: "4px 0 0",
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.4
  },

  topBadge: {
    fontSize: "12.5px",
    fontWeight: 800,
    padding: "7px 14px",
    borderRadius: "999px",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.7)"
  },

  progress: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    padding: "18px 20px",
    background: "#f8fafc",
    borderBottom: "1px solid #e2e8f0"
  },

  stepCircle: {
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    display: "grid",
    placeItems: "center",
    background: "currentColor",
    color: "#ffffff",
    fontSize: "12px",
    fontWeight: 800
  },

  stepActive: {
    display: "flex",
    alignItems: "center",
    flexDirection: "column",
    gap: "6px",
    color: "#1d4ed8",
    fontWeight: 700,
    fontSize: "12.5px",
    textAlign: "center"
  },

  stepDone: {
    display: "flex",
    alignItems: "center",
    flexDirection: "column",
    gap: "6px",
    color: "#15803d",
    fontWeight: 700,
    fontSize: "12.5px",
    textAlign: "center"
  },

  step: {
    display: "flex",
    alignItems: "center",
    flexDirection: "column",
    gap: "6px",
    color: "#94a3b8",
    fontSize: "12.5px",
    textAlign: "center"
  },

  progressLine: {
    width: "72px",
    height: "3px",
    borderRadius: "999px",
    margin: "0 12px 22px"
  },

  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
    gap: "22px",
    padding: "24px 28px",
    alignItems: "start",
    flex: 1
  },

  leftColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "20px"
  },

  rightColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "20px"
  },

  botCard3D: {
    padding: "22px",
    border: "1px solid #bfdbfe",
    background: "linear-gradient(160deg, #eff6ff 0%, #dbeafe 100%)",
    borderRadius: "16px",
    boxShadow: "0 14px 30px rgba(37, 99, 235, 0.14), 0 5px 0 #93c5fd"
  },

  botTop: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },

  botAvatar3D: {
    width: "50px",
    height: "50px",
    borderRadius: "15px",
    background: "#ffffff",
    display: "grid",
    placeItems: "center",
    fontSize: "26px",
    boxShadow: "0 6px 14px rgba(30, 58, 138, 0.18)",
    flexShrink: 0
  },

  botName: {
    margin: 0,
    fontSize: "17px",
    fontWeight: 800,
    color: "#1e3a8a"
  },

  botStatus: {
    margin: "4px 0 0",
    fontSize: "12.5px",
    color: "#334155",
    display: "flex",
    alignItems: "center",
    fontWeight: 600
  },

  onlineDot: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    marginRight: "6px"
  },

  botTag: {
    fontSize: "10px",
    fontWeight: 800,
    color: "#1d4ed8",
    background: "#ffffff",
    padding: "5px 10px",
    borderRadius: "999px",
    letterSpacing: "0.6px",
    boxShadow: "0 2px 6px rgba(29, 78, 216, 0.12)"
  },

  botMessage: {
    marginTop: "16px",
    background: "rgba(255, 255, 255, 0.78)",
    padding: "14px 16px",
    borderRadius: "12px",
    border: "1px solid rgba(147, 197, 253, 0.65)"
  },

  botGreeting: {
    margin: "0 0 6px",
    fontSize: "14.5px",
    lineHeight: 1.55,
    color: "#0f172a"
  },

  botBodyText: {
    margin: 0,
    fontSize: "14px",
    lineHeight: 1.7,
    color: "#1e293b"
  },

  voiceActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    marginTop: "14px"
  },

  voiceButton: {
    border: "1px solid #93c5fd",
    borderRadius: "9px",
    padding: "9.5px 15px",
    background: "#ffffff",
    color: "#1d4ed8",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "13px",
    boxShadow: "0 3px 0 #93c5fd"
  },

  stopVoiceButton: {
    border: "1px solid #fca5a5",
    borderRadius: "9px",
    padding: "9.5px 14px",
    background: "#fef2f2",
    color: "#b91c1c",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "13px",
    boxShadow: "0 3px 0 #fca5a5"
  },

  studentCard3D: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    padding: "16px 18px",
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "15px",
    boxShadow: "0 10px 24px rgba(15, 23, 42, 0.06), 0 4px 0 #e2e8f0"
  },

  studentIcon3D: {
    width: "44px",
    height: "44px",
    borderRadius: "12px",
    background: "#f1f5f9",
    display: "grid",
    placeItems: "center",
    fontSize: "24px",
    flexShrink: 0
  },

  metaLabel: {
    display: "block",
    fontSize: "11.5px",
    color: "#64748b",
    marginBottom: "2px"
  },

  metaValue: {
    fontSize: "15px",
    color: "#0f172a",
    fontWeight: 700
  },

  idBox: {
    textAlign: "right"
  },

  section3D: {
    padding: "22px",
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    background: "#ffffff",
    boxShadow: "0 12px 26px rgba(15, 23, 42, 0.06), 0 4px 0 #e2e8f0"
  },

  sectionHeaderRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "10px"
  },

  sectionTitle: {
    margin: 0,
    fontSize: "17px",
    fontWeight: 800,
    color: "#0f172a"
  },

  verifiedPill: {
    fontSize: "12px",
    fontWeight: 800,
    padding: "5px 12px",
    borderRadius: "999px",
    background: "#dcfce7",
    color: "#15803d"
  },

  validityPill: {
    fontSize: "12px",
    fontWeight: 800,
    padding: "5px 12px",
    borderRadius: "999px",
    fontVariantNumeric: "tabular-nums"
  },

  description: {
    margin: "8px 0 16px",
    fontSize: "14px",
    color: "#475569",
    lineHeight: 1.65
  },

  label: {
    display: "block",
    fontSize: "13.5px",
    fontWeight: 700,
    color: "#1e293b",
    marginBottom: "8px"
  },

  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px 14px",
    border: "1px solid #cbd5e1",
    borderRadius: "10px",
    fontSize: "15px",
    color: "#0f172a"
  },

  sendButton3D: {
    width: "100%",
    padding: "13.5px 16px",
    border: "none",
    borderRadius: "11px",
    background: "linear-gradient(180deg, #2563eb 0%, #1e40af 100%)",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "14.5px",
    cursor: "pointer",
    boxShadow: "0 4px 0 #172554, 0 8px 18px rgba(30, 64, 175, 0.25)"
  },

  otpSection: {
    marginTop: "22px",
    paddingTop: "20px",
    borderTop: "1px solid #e2e8f0"
  },

  emailNotice: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    padding: "13px 14px",
    borderRadius: "11px",
    marginBottom: "18px",
    fontSize: "13.5px",
    color: "#1e3a8a"
  },

  emailNoticeSub: {
    margin: "3px 0 0",
    fontSize: "13px",
    color: "#1e40af"
  },

  otpInput: {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px",
    border: "1.5px solid #93c5fd",
    borderRadius: "11px",
    fontSize: "26px",
    letterSpacing: "12px",
    textAlign: "center",
    fontWeight: 800,
    color: "#0f172a",
    fontVariantNumeric: "tabular-nums"
  },

  otpMetaRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
    marginTop: "8px",
    marginBottom: "8px"
  },

  otpHint: {
    fontSize: "12.5px",
    color: "#64748b"
  },

  otpTimerText: {
    fontSize: "12.5px",
    fontWeight: 800,
    fontVariantNumeric: "tabular-nums"
  },

  verifyButton3D: {
    width: "100%",
    padding: "13.5px 16px",
    border: "none",
    borderRadius: "11px",
    background: "linear-gradient(180deg, #16a34a 0%, #15803d 100%)",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "14.5px",
    cursor: "pointer",
    marginTop: "8px",
    boxShadow: "0 4px 0 #14532d, 0 8px 18px rgba(21, 128, 61, 0.25)"
  },

  checkRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    padding: "14px 0",
    borderBottom: "1px solid #e2e8f0"
  },

  checkTitle: {
    display: "block",
    fontSize: "14px",
    color: "#0f172a"
  },

  checkSub: {
    display: "block",
    fontSize: "12.5px",
    color: "#64748b",
    marginTop: "2px"
  },

  status: {
    fontSize: "12px",
    fontWeight: 700,
    padding: "7px 12px",
    borderRadius: "20px",
    whiteSpace: "nowrap"
  },

  cameraButton3D: {
    marginTop: "14px",
    padding: "10.5px 16px",
    border: "1px solid #cbd5e1",
    borderRadius: "9px",
    background: "#f8fafc",
    color: "#0f172a",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: "13.5px",
    boxShadow: "0 3px 0 #cbd5e1"
  },

  cameraHint: {
    margin: "10px 0 0",
    color: "#64748b",
    fontSize: "12.5px",
    lineHeight: 1.55
  },

  verifiedBox: {
    marginTop: "10px",
    padding: "14px 16px",
    background: "#dcfce7",
    border: "1px solid #86efac",
    color: "#166534",
    borderRadius: "11px",
    fontWeight: 700,
    fontSize: "14px",
    lineHeight: 1.5
  },

  errorBox: {
    marginTop: "16px",
    padding: "12px 14px",
    borderRadius: "10px",
    background: "#fef2f2",
    border: "1px solid #fecaca",
    color: "#b91c1c",
    fontSize: "13.5px",
    lineHeight: 1.5,
    fontWeight: 600
  },

  continueButton3D: {
    width: "100%",
    marginTop: "16px",
    padding: "15px 18px",
    background: "linear-gradient(180deg, #2563eb 0%, #1e40af 100%)",
    color: "#ffffff",
    border: "none",
    borderRadius: "11px",
    fontSize: "15px",
    fontWeight: 800,
    cursor: "pointer",
    boxShadow: "0 5px 0 #172554, 0 12px 24px rgba(30, 64, 175, 0.3)"
  },

  footer: {
    textAlign: "center",
    fontSize: "12px",
    lineHeight: 1.7,
    color: "#64748b",
    padding: "14px 24px 20px",
    borderTop: "1px solid #e2e8f0",
    margin: 0,
    background: "#f8fafc"
  },

  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 9999,
    background: "rgba(15, 23, 42, 0.65)",
    backdropFilter: "blur(4px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "18px"
  },

  popup: {
    position: "relative",
    background: "#ffffff",
    width: "100%",
    maxWidth: "410px",
    borderRadius: "18px",
    padding: "28px 24px 24px",
    textAlign: "center",
    boxShadow: "0 24px 60px rgba(0, 0, 0, 0.25), 0 5px 0 #cbd5e1"
  },

  popupClose: {
    position: "absolute",
    top: "12px",
    right: "14px",
    width: "32px",
    height: "32px",
    borderRadius: "8px",
    border: "none",
    background: "#f1f5f9",
    color: "#475569",
    fontSize: "20px",
    lineHeight: 1,
    cursor: "pointer"
  },

  popupIcon: {
    width: "56px",
    height: "56px",
    borderRadius: "50%",
    margin: "0 auto",
    display: "grid",
    placeItems: "center",
    fontSize: "28px",
    fontWeight: 800
  },

  popupTitle: {
    fontSize: "20px",
    fontWeight: 800,
    margin: "16px 0 10px",
    color: "#0f172a"
  },

  popupText: {
    fontSize: "14px",
    color: "#475569",
    lineHeight: 1.65,
    margin: "0 0 22px"
  },

  popupButton: {
    width: "100%",
    padding: "13px 16px",
    border: "none",
    borderRadius: "10px",
    background: "linear-gradient(180deg, #2563eb 0%, #1e40af 100%)",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "14.5px",
    cursor: "pointer",
    boxShadow: "0 4px 0 #172554"
  }
};