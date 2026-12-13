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
      name: u.name ?? u.fullName ?? u.studentName ?? "",
    };
  }

  const keys = [
    "user",
    "currentUser",
    "studentUser",
    "authUser",
    "loggedInUser",
  ];

  for (const key of keys) {
    try {
      const raw =
        localStorage.getItem(key) || sessionStorage.getItem(key);

      if (!raw) continue;

      const parsed = JSON.parse(raw);
      const obj = parsed?.user || parsed;
      const id =
        obj?.id ?? obj?.studentId ?? obj?.student_id ?? obj?.userId;

      if (id) {
        return {
          id,
          name: obj?.name ?? obj?.fullName ?? obj?.studentName ?? "",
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

const RESPONSIVE_STYLES = `
  .vvp-shell {
    width: 100%;
    min-height: 100dvh;
    box-sizing: border-box;
    padding: 20px;
    background: linear-gradient(145deg, #eef2ff 0%, #f8fafc 48%, #e0e7ff 100%);
    color: #0f172a;
    font-family: Inter, Segoe UI, system-ui, -apple-system, sans-serif;
    overflow-x: hidden;
  }
  .vvp-container {
    width: 100%;
    max-width: 1180px;
    margin: 0 auto;
    box-sizing: border-box;
    background: rgba(255, 255, 255, 0.94);
    border: 1px solid #e2e8f0;
    border-radius: 22px;
    padding: 22px;
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08);
  }
  .vvp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    padding-bottom: 16px;
    border-bottom: 1px solid #e2e8f0;
  }
  .vvp-progress {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 16px 0 20px;
    padding: 12px 16px;
    border-radius: 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }
  .vvp-step {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    color: #64748b;
  }
  .vvp-step-active {
    color: #1d4ed8;
    font-weight: 700;
  }
  .vvp-step-done {
    color: #15803d;
    font-weight: 700;
  }
  .vvp-step-line {
    flex: 1;
    height: 2px;
    min-width: 18px;
    background: #cbd5e1;
  }
  .vvp-grid {
    display: grid;
    grid-template-columns: minmax(290px, 420px) minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }
  .vvp-col {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .vvp-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 18px;
    box-sizing: border-box;
    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
  }
  .vvp-student-card {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 16px;
    box-sizing: border-box;
  }
  .vvp-check-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid #f1f5f9;
  }
  @media (max-width: 860px) {
    .vvp-shell {
      padding: 0;
      min-height: 100dvh;
      background: #f8fafc;
    }
    .vvp-container {
      min-height: 100dvh;
      border-radius: 0;
      border: none;
      padding: 14px 12px 28px;
      box-shadow: none;
      background: #f8fafc;
    }
    .vvp-grid {
      grid-template-columns: 1fr;
      gap: 14px;
    }
    .vvp-progress {
      padding: 10px 12px;
      gap: 6px;
    }
    .vvp-step small {
      font-size: 11px;
    }
    .vvp-card,
    .vvp-student-card {
      padding: 14px;
      border-radius: 14px;
    }
  }
`;

export default function VivaVerificationPage({ user, onVerified }) {
  const navigate = useNavigate();
  const otpInputRef = useRef(null);
  const hasSpokenInitialRef = useRef(false);

  const stored = useMemo(() => resolveStudentData(user), [user]);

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

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );

  const [cameraStatus, setCameraStatus] = useState("not-checked");
  const [cameraLoading, setCameraLoading] = useState(false);
  const [botSpeaking, setBotSpeaking] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);

  useEffect(() => {
    if (stored.id && !studentId) {
      setStudentId(stored.id);
    }
  }, [stored.id, studentId]);

  const studentLabel = stored.name?.trim() || "Student";

  const botMessage = useMemo(() => {
    if (isVerified) {
      return (
        `Hello ${studentLabel}. Welcome back to Smart Students Classes. ` +
        `Your identity verification is already complete. ` +
        `Please check that your internet connection and camera are ready, and click Continue to AI Interview whenever you are set.`
      );
    }

    if (otpSent) {
      return (
        `Hello ${studentLabel}. I have sent a six-digit verification code to ${
          maskedEmail || "your registered email address"
        }. ` +
        `The code stays valid for five minutes. Please enter it below to verify your identity.`
      );
    }

    return (
      `Hello ${studentLabel}. Welcome to Smart Students Classes. ` +
      `I am SmartBot, your examination assistant. ` +
      `Before we begin your AI Interview, please verify your identity using a six-digit code sent to your registered email, and check your internet and camera readiness.`
    );
  }, [isVerified, otpSent, maskedEmail, studentLabel]);

  const pickPreferredVoice = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return null;
    }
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
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const handleVoicesChanged = () => setVoiceReady(true);
    if (window.speechSynthesis.getVoices().length > 0) {
      setVoiceReady(true);
    }
    window.speechSynthesis.addEventListener("voiceschanged", handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener(
        "voiceschanged",
        handleVoicesChanged
      );
    };
  }, []);

  const stopBot = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setBotSpeaking(false);
  }, []);

  const speakBot = useCallback(
    (message = botMessage) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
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
          setErrorMsg(
            "Unable to play SmartBot voice. Please click Hear SmartBot again."
          );
        }
      };

      window.speechSynthesis.speak(utterance);
    },
    [botMessage, pickPreferredVoice, voiceReady]
  );

  useEffect(() => {
    if (hasSpokenInitialRef.current) return;
    hasSpokenInitialRef.current = true;

    const timer = setTimeout(() => {
      speakBot(botMessage);
    }, 550);

    return () => clearTimeout(timer);
  }, [botMessage, speakBot]);

  useEffect(() => {
    return () => {
      stopBot();
    };
  }, [stopBot]);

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

  useEffect(() => {
    if (resendTimer <= 0 || isVerified) return;

    const timer = setTimeout(() => {
      setResendTimer((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [resendTimer, isVerified]);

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
        audio: false,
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
      const res = await api.post("/api/interview/email-verification", {
        studentId: cleanId,
        action: "send",
      });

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
        message: `A 6-digit verification code has been sent to ${recipientEmail}. Enter it within ${formatSecondsToClock(
          validitySec
        )} (5 minutes).`,
        actionLabel: "Enter Verification Code",
        onAction: () => {
          setPopup(null);
          setTimeout(() => {
            otpInputRef.current?.focus() ||
              document.getElementById("viva-otp-input")?.focus();
          }, 120);
        },
      });

      speakBot(
        `I have sent the six-digit verification code to ${recipientEmail}. Please enter it within five minutes.`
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
      const res = await api.post("/api/interview/email-verification", {
        studentId: cleanId,
        otp: cleanOtp,
        action: "verify",
      });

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
      sessionStorage.setItem("viva_verified_student_id", cleanId);
      if (maskedEmail) {
        sessionStorage.setItem("viva_verified_email", maskedEmail);
      }

      onVerified?.({
        studentId: cleanId,
        email: maskedEmail,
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
          navigate("/student/interview-english-practice", { replace: true });
        },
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

  return (
    <div className="vvp-shell">
      <style>{RESPONSIVE_STYLES}</style>

      {popup && (
        <div
          style={styles.overlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="viva-popup-title"
          onClick={() => setPopup(null)}
        >
          <div style={styles.popup} onClick={(e) => e.stopPropagation()}>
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
                color: popup.type === "success" ? "#15803d" : "#dc2626",
              }}
            >
              {popup.type === "success" ? "✓" : "!"}
            </div>

            <h2 id="viva-popup-title" style={styles.popupTitle}>
              {popup.title}
            </h2>

            <p style={styles.popupText}>{popup.message}</p>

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

      <div className="vvp-container">
        <div className="vvp-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={styles.logoBadge}>SS</div>
            <div style={{ minWidth: 0 }}>
              <h2 style={styles.brand}>
                Smart Students Classes • AI Viva Portal
              </h2>
              <p style={styles.brandSub}>
                Identity Verification & Readiness Check
              </p>
            </div>
          </div>

          <div
            style={{
              ...styles.topBadge,
              background: isVerified ? "#dcfce7" : "#dbeafe",
              color: isVerified ? "#15803d" : "#1d4ed8",
            }}
          >
            {isVerified ? "✓ Verified" : "Step 1 of 3"}
          </div>
        </div>

        <div className="vvp-progress">
          <div
            className={`vvp-step ${
              isVerified ? "vvp-step-done" : "vvp-step-active"
            }`}
          >
            <span style={styles.stepCircle}>{isVerified ? "✓" : "1"}</span>
            <small>Identity Check</small>
          </div>

          <div
            className="vvp-step-line"
            style={{ background: isVerified ? "#16a34a" : "#cbd5e1" }}
          />

          <div className={`vvp-step ${isVerified ? "vvp-step-active" : ""}`}>
            <span style={styles.stepCircle}>2</span>
            <small>AI Interview</small>
          </div>

          <div className="vvp-step-line" />

          <div className="vvp-step">
            <span style={styles.stepCircle}>3</span>
            <small>Completion</small>
          </div>
        </div>

        <div className="vvp-grid">
          <div className="vvp-col">
            <div className="vvp-card">
              <div style={styles.botTop}>
                <div style={styles.botAvatar}>🤖</div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={styles.botName}>SmartBot</h3>
                  <p style={styles.botStatus}>
                    <span
                      style={{
                        ...styles.onlineDot,
                        background: botSpeaking ? "#2563eb" : "#16a34a",
                      }}
                    />
                    {botSpeaking
                      ? "Speaking..."
                      : isVerified
                      ? "Verified • Ready"
                      : "Examination Assistant"}
                  </p>
                </div>

                <span style={styles.botTag}>VOICE AI</span>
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

            <div className="vvp-student-card">
              <div style={styles.studentIcon}>👨‍🎓</div>

              <div style={{ flex: 1, minWidth: 120 }}>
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

          <div className="vvp-col">
            <div className="vvp-card">
              {isVerified ? (
                <div>
                  <div style={styles.sectionHeaderRow}>
                    <h3 style={styles.sectionTitle}>✅ Identity Verified</h3>
                    <span style={styles.verifiedPill}>Verified</span>
                  </div>

                  <p style={styles.description}>
                    Your identity verification is already complete. You can move
                    directly to your AI Interview.
                  </p>

                  <div style={styles.verifiedBox}>
                    ✓ Identity verified. Ready to start AI Interview.
                  </div>

                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={handleContinueToInterview}
                    style={{
                      ...styles.primaryButton,
                      background: "#059669",
                      opacity: isOnline ? 1 : 0.6,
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
                            : "#1d4ed8",
                        }}
                      >
                        {isOtpExpired
                          ? "Code Expired"
                          : `Valid ${formatSecondsToClock(otpExpiryTimer)}`}
                      </span>
                    )}
                  </div>

                  <p style={styles.description}>
                    Send a 6-digit verification code to your registered email. It
                    stays valid for <strong>5 minutes</strong>.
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
                        ...styles.primaryButton,
                        opacity: sending || resendTimer > 0 ? 0.65 : 1,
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
                          <strong>Check inbox or spam folder</strong>
                          <p style={styles.emailNoticeSub}>
                            Code sent to{" "}
                            <strong>
                              {maskedEmail || "your registered email"}
                            </strong>
                            .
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
                            borderColor: isOtpExpired ? "#fca5a5" : "#93c5fd",
                          }}
                          required
                        />

                        <div style={styles.otpMetaRow}>
                          <span style={styles.otpHint}>6 digits only</span>
                          <span
                            style={{
                              ...styles.otpTimerText,
                              color: isOtpExpired
                                ? "#dc2626"
                                : otpExpiryTimer <= 60
                                ? "#d97706"
                                : "#1e40af",
                            }}
                          >
                            {isOtpExpired
                              ? "Expired (00:00)"
                              : `Expires in ${formatSecondsToClock(
                                  otpExpiryTimer
                                )}`}
                          </span>
                        </div>

                        <button
                          type="submit"
                          disabled={
                            verifying || otp.length !== 6 || isOtpExpired
                          }
                          style={{
                            ...styles.primaryButton,
                            background: "#059669",
                            opacity:
                              verifying || otp.length !== 6 || isOtpExpired
                                ? 0.6
                                : 1,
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

            <div className="vvp-card">
              <h3 style={styles.sectionTitle}>🖥️ Readiness Check</h3>

              <p style={styles.description}>
                Confirm internet connectivity and camera access before starting.
              </p>

              <div className="vvp-check-row">
                <div>
                  <strong style={styles.checkTitle}>🌐 Internet</strong>
                  <small style={styles.checkSub}>Network status</small>
                </div>

                <span
                  style={{
                    ...styles.statusBadge,
                    background: isOnline ? "#dcfce7" : "#fee2e2",
                    color: isOnline ? "#15803d" : "#dc2626",
                  }}
                >
                  {isOnline ? "Online ✓" : "Offline"}
                </span>
              </div>

              <div className="vvp-check-row" style={{ borderBottom: "none" }}>
                <div>
                  <strong style={styles.checkTitle}>📷 Camera</strong>
                  <small style={styles.checkSub}>Camera permission check</small>
                </div>

                <span
                  style={{
                    ...styles.statusBadge,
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
                        : "#475569",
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
                style={styles.secondaryButton}
              >
                {cameraLoading ? "Checking Camera..." : "Test Camera"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    background: "linear-gradient(135deg, #2563eb, #4f46e5)",
    color: "#ffffff",
    fontWeight: 800,
    fontSize: 16,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  brand: {
    margin: 0,
    fontSize: 18,
    fontWeight: 800,
    color: "#0f172a",
  },
  brandSub: {
    margin: "2px 0 0",
    fontSize: 12.5,
    color: "#64748b",
  },
  topBadge: {
    padding: "6px 12px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: "50%",
    background: "#e2e8f0",
    color: "#0f172a",
    fontSize: 12,
    fontWeight: 700,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  botTop: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  botAvatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    background: "#eff6ff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 22,
    flexShrink: 0,
  },
  botName: {
    margin: 0,
    fontSize: 16,
    fontWeight: 800,
    color: "#0f172a",
  },
  botStatus: {
    margin: "2px 0 0",
    fontSize: 12,
    color: "#475569",
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    display: "inline-block",
  },
  botTag: {
    padding: "4px 9px",
    borderRadius: 8,
    background: "#f1f5f9",
    color: "#334155",
    fontSize: 11,
    fontWeight: 700,
  },
  botMessage: {
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  botGreeting: {
    margin: "0 0 6px",
    fontSize: 13.5,
    color: "#0f172a",
  },
  botBodyText: {
    margin: 0,
    fontSize: 13,
    lineHeight: 1.55,
    color: "#334155",
  },
  voiceActions: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  voiceButton: {
    padding: "9px 14px",
    borderRadius: 10,
    border: "1px solid #bfdbfe",
    background: "#eff6ff",
    color: "#1d4ed8",
    fontWeight: 700,
    fontSize: 12.5,
    cursor: "pointer",
  },
  stopVoiceButton: {
    padding: "9px 14px",
    borderRadius: 10,
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#dc2626",
    fontWeight: 700,
    fontSize: 12.5,
    cursor: "pointer",
  },
  studentIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    background: "#f1f5f9",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
    flexShrink: 0,
  },
  idBox: {
    padding: "6px 10px",
    borderRadius: 10,
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    textAlign: "right",
  },
  metaLabel: {
    display: "block",
    fontSize: 11,
    color: "#64748b",
  },
  metaValue: {
    fontSize: 13.5,
    fontWeight: 700,
    color: "#0f172a",
  },
  sectionHeaderRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 6,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 800,
    color: "#0f172a",
  },
  verifiedPill: {
    padding: "4px 10px",
    borderRadius: 999,
    background: "#dcfce7",
    color: "#15803d",
    fontSize: 11.5,
    fontWeight: 700,
  },
  validityPill: {
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: 700,
  },
  description: {
    margin: "0 0 14px",
    fontSize: 13,
    lineHeight: 1.5,
    color: "#475569",
  },
  verifiedBox: {
    padding: "12px 14px",
    borderRadius: 12,
    background: "#ecfdf5",
    border: "1px solid #a7f3d0",
    color: "#065f46",
    fontSize: 13,
    fontWeight: 600,
    marginBottom: 14,
  },
  label: {
    display: "block",
    fontSize: 12.5,
    fontWeight: 700,
    color: "#334155",
    marginBottom: 6,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 12px",
    borderRadius: 10,
    border: "1px solid #cbd5e1",
    fontSize: 14,
    color: "#0f172a",
    background: "#ffffff",
  },
  primaryButton: {
    width: "100%",
    padding: "11px 16px",
    borderRadius: 10,
    border: "none",
    background: "#2563eb",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: 13.5,
    cursor: "pointer",
  },
  secondaryButton: {
    width: "100%",
    marginTop: 12,
    padding: "10px 14px",
    borderRadius: 10,
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    color: "#0f172a",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  },
  otpSection: {
    marginTop: 16,
    paddingTop: 16,
    borderTop: "1px solid #e2e8f0",
  },
  emailNotice: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    marginBottom: 14,
    fontSize: 13,
    color: "#1e3a8a",
  },
  emailNoticeSub: {
    margin: "3px 0 0",
    fontSize: 12,
    color: "#1e40af",
  },
  otpInput: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    borderRadius: 10,
    border: "1.5px solid #93c5fd",
    fontSize: 20,
    fontWeight: 800,
    letterSpacing: "0.35em",
    textAlign: "center",
    color: "#0f172a",
  },
  otpMetaRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    margin: "8px 0 12px",
    fontSize: 12,
  },
  otpHint: {
    color: "#64748b",
  },
  otpTimerText: {
    fontWeight: 700,
  },
  errorBox: {
    marginTop: 12,
    padding: "10px 12px",
    borderRadius: 10,
    background: "#fef2f2",
    border: "1px solid #fecaca",
    color: "#b91c1c",
    fontSize: 12.5,
    fontWeight: 600,
  },
  checkTitle: {
    display: "block",
    fontSize: 13.5,
    color: "#0f172a",
  },
  checkSub: {
    display: "block",
    fontSize: 11.5,
    color: "#64748b",
  },
  statusBadge: {
    padding: "5px 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    flexShrink: 0,
  },
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 9999,
  },
  popup: {
    position: "relative",
    width: "100%",
    maxWidth: 400,
    background: "#ffffff",
    borderRadius: 18,
    padding: 22,
    textAlign: "center",
    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)",
    boxSizing: "border-box",
  },
  popupClose: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: "50%",
    border: "none",
    background: "#f1f5f9",
    color: "#334155",
    fontSize: 18,
    cursor: "pointer",
  },
  popupIcon: {
    width: 44,
    height: 44,
    borderRadius: "50%",
    margin: "0 auto 12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
    fontWeight: 800,
  },
  popupTitle: {
    margin: "0 0 8px",
    fontSize: 18,
    fontWeight: 800,
    color: "#0f172a",
  },
  popupText: {
    margin: "0 0 18px",
    fontSize: 13.5,
    lineHeight: 1.5,
    color: "#475569",
  },
  popupButton: {
    width: "100%",
    padding: "11px 16px",
    borderRadius: 10,
    border: "none",
    background: "#2563eb",
    color: "#ffffff",
    fontWeight: 700,
    fontSize: 13.5,
    cursor: "pointer",
  },
};