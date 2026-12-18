
import React, {
  useRef,
  useState,
  useEffect,
  useMemo,
  useCallback,
} from "react";

import { AVATARS } from "@interviewflowai/talking-avatar";
import { TalkingAvatarView } from "@interviewflowai/talking-avatar/react";

const CHARACTERS = [
  {
    id: "aarav",
    name: "Prof. Aarav",
    role: "Virtual Interview Specialist",
    badge: "Male • Professional",
    avatarUrl: AVATARS.arjun,
    accent: "#38bdf8",
    bg: "#102b46",
  },
  {
    id: "ananya",
    name: "Prof. Ananya",
    role: "HR & Communication Coach",
    badge: "Female • Professional",
    avatarUrl: AVATARS.maya,
    accent: "#fb7185",
    bg: "#421c35",
  },
  {
    id: "kabir",
    name: "Dr. Kabir",
    role: "Subject Panel Examiner",
    badge: "Male • Professional",
    avatarUrl: AVATARS.omar,
    accent: "#34d399",
    bg: "#103a32",
  },
  {
    id: "meera",
    name: "Dr. Meera",
    role: "Academic Viva Evaluator",
    badge: "Female • Professional",
    avatarUrl: AVATARS.freya,
    accent: "#c084fc",
    bg: "#30204c",
  },
];

export default function AIInterviewer({
  audioSource = "",
  defaultCharacterId = "aarav",
  onCharacterChange,
}) {
  const avatar = useRef(null);

  const [selectedCharacterId, setSelectedCharacterId] =
    useState(defaultCharacterId);

  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");

  const activeCharacter = useMemo(
    () =>
      CHARACTERS.find(
        (c) => c.id === selectedCharacterId
      ) || CHARACTERS[0],
    [selectedCharacterId]
  );

  // Play audio with actual SDK lip synchronization.
  const speakAudio = useCallback(
    async (source) => {
      const target = source ?? audioSource;

      if (!target) return;

      if (
        !avatar.current ||
        typeof avatar.current.speak !== "function"
      ) {
        setError("Avatar is still loading. Please try again.");
        return;
      }

      setError("");
      setSpeaking(true);

      try {
        await avatar.current.speak(target);
      } catch (err) {
        console.error("Avatar audio error:", err);
        setError("Unable to play audio. Please try again.");
      } finally {
        setSpeaking(false);
      }
    },
    [audioSource]
  );

  // Character selection
  const handleSelectCharacter = (character) => {
    avatar.current?.stopSpeaking?.();

    setSpeaking(false);
    setError("");

    setSelectedCharacterId(character.id);

    onCharacterChange?.(character);
  };

  // Play when new audio arrives.
  useEffect(() => {
    if (audioSource) {
      speakAudio(audioSource);
    }
  }, [audioSource, speakAudio]);

  // Cleanup
  useEffect(() => {
    return () => {
      avatar.current?.stopSpeaking?.();
    };
  }, []);

  return (
    <div style={styles.page}>
      <div style={styles.glowOne} />
      <div style={styles.glowTwo} />

      {/* Header */}
      <header style={styles.header}>
        <div style={styles.brand}>
          <div style={styles.logo}>AI</div>

          <div>
            <div style={styles.brandName}>
              INTERVIEW<span>AI</span>
            </div>

            <div style={styles.brandSub}>
              INTELLIGENT INTERVIEW PLATFORM
            </div>
          </div>
        </div>

        <div style={styles.liveBadge}>
          <span style={styles.liveDot} />
          SYSTEM ONLINE
        </div>
      </header>

      <main style={styles.main}>
        {/* Heading */}
        <div style={styles.heading}>
          <div style={styles.eyebrow}>
            YOUR PERSONAL AI RECRUITER
          </div>

          <h1 style={styles.title}>
            Meet Your <span>AI Interviewer</span>
          </h1>

          <p style={styles.subtitle}>
            A smarter way to practice, communicate and prepare
            for your next opportunity.
          </p>
        </div>

        {/* Character selection */}
        <div style={styles.characterBar}>
          {CHARACTERS.map((char) => {
            const active =
              char.id === activeCharacter.id;

            return (
              <button
                key={char.id}
                type="button"
                onClick={() => handleSelectCharacter(char)}
                style={{
                  ...styles.characterBtn,
                  borderColor: active
                    ? char.accent
                    : "rgba(112,160,220,0.22)",
                  background: active
                    ? "rgba(30,58,138,0.34)"
                    : "rgba(12,23,42,0.85)",
                }}
              >
                <div
                  style={{
                    ...styles.thumbBox,
                    background: char.bg,
                    borderColor: char.accent,
                  }}
                >
                  <TalkingAvatarView
                    avatarUrl={char.avatarUrl}
                    modelUrl="/sdk/viseme-model.bin"
                    style={styles.thumbnailAvatar}
                  />
                </div>

                <div style={styles.characterMeta}>
                  <div style={styles.characterName}>
                    {char.name}
                  </div>

                  <div style={styles.characterBadge}>
                    {char.badge}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Main 3D Avatar */}
        <section style={styles.avatarCard}>
          <div style={styles.cardTop}>
            <div>
              <div style={styles.interviewerName}>
                {activeCharacter.name}
              </div>

              <div style={styles.interviewerRole}>
                {activeCharacter.role}
              </div>
            </div>

            <div style={styles.status}>
              <span
                style={{
                  ...styles.statusDot,
                  background: speaking
                    ? "#22c55e"
                    : activeCharacter.accent,
                }}
              />

              {speaking ? "SPEAKING" : "READY"}
            </div>
          </div>

          {/* Actual 3D Human Avatar */}
          <div
            style={{
              ...styles.avatarArea,
              background: activeCharacter.bg,
            }}
          >
            <div style={styles.avatarFrame}>
              <TalkingAvatarView
                key={activeCharacter.id}
                ref={avatar}
                avatarUrl={activeCharacter.avatarUrl}
                modelUrl="/sdk/viseme-model.bin"
                onError={(err) => {
                  console.error("Avatar SDK:", err);
                  setError("Unable to load 3D avatar.");
                }}
                style={styles.mainAvatar}
              />
            </div>

            <div style={styles.avatarLabel}>
              <span style={styles.onlineDot} />
              AI PRESENCE ACTIVE
            </div>
          </div>

          {/* Audio visualizer */}
          <div style={styles.speechSection}>
            <div style={styles.wave}>
              {Array.from({ length: 25 }).map((_, i) => (
                <span
                  key={i}
                  style={{
                    ...styles.waveBar,
                    background: activeCharacter.accent,
                    height: speaking
                      ? `${12 + Math.abs(
                          Math.sin(i * 0.8 + Date.now() / 200)
                        ) * 28}px`
                      : "5px",
                    opacity: speaking ? 1 : 0.45,
                  }}
                />
              ))}
            </div>

            <div style={styles.speechText}>
              {speaking
                ? `${activeCharacter.name} is speaking...`
                : "Ready to communicate with you"}
            </div>
          </div>

          {error && (
            <div style={styles.error}>
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={!audioSource}
            onClick={() => speakAudio(audioSource)}
            style={styles.playButton}
          >
            {speaking ? "Speaking..." : "▶ Play Interviewer Voice"}
          </button>
        </section>

        {/* Features */}
        <div style={styles.features}>
          <div style={styles.feature}>
            ✦ Real 3D Human Avatars
          </div>

          <div style={styles.feature}>
            ◉ AI Voice Interaction
          </div>

          <div style={styles.feature}>
            ✧ Real Audio Lip Sync
          </div>
        </div>
      </main>

      <footer style={styles.footer}>
        <span>POWERED BY SMARTZONE AI</span>
        <span>© 2026 SMART STUDENTS CLASSES</span>
      </footer>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    width: "100%",
    background: "#080e1c",
    color: "#fff",
    fontFamily: "Inter, Arial, sans-serif",
    display: "flex",
    flexDirection: "column",
    position: "relative",
    overflow: "hidden",
  },

  glowOne: {
    position: "absolute",
    width: 450,
    height: 450,
    borderRadius: "50%",
    background: "rgba(37,99,235,0.13)",
    filter: "blur(100px)",
    top: "15%",
    left: "-180px",
    pointerEvents: "none",
  },

  glowTwo: {
    position: "absolute",
    width: 450,
    height: 450,
    borderRadius: "50%",
    background: "rgba(6,182,212,0.10)",
    filter: "blur(110px)",
    bottom: "-150px",
    right: "-150px",
    pointerEvents: "none",
  },

  header: {
    minHeight: 75,
    padding: "0 6%",
    borderBottom: "1px solid rgba(255,255,255,0.08)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    position: "relative",
    zIndex: 2,
  },

  brand: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },

  logo: {
    width: 39,
    height: 39,
    borderRadius: 12,
    background: "linear-gradient(135deg,#2563eb,#06b6d4)",
    display: "grid",
    placeItems: "center",
    fontWeight: 800,
  },

  brandName: {
    fontWeight: 800,
    fontSize: 16,
    letterSpacing: 1,
  },

  brandSub: {
    fontSize: 9,
    color: "#8293aa",
    letterSpacing: 1.4,
    marginTop: 4,
  },

  liveBadge: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 10,
    color: "#9eb0c7",
  },

  liveDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
    background: "#22c55e",
  },

  main: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    padding: "40px 20px 30px",
    position: "relative",
    zIndex: 1,
  },

  heading: {
    textAlign: "center",
    marginBottom: 22,
  },

  eyebrow: {
    color: "#38bdf8",
    fontSize: 10,
    letterSpacing: 3,
    fontWeight: 700,
    marginBottom: 13,
  },

  title: {
    fontSize: "clamp(26px,4vw,42px)",
    fontWeight: 800,
    margin: 0,
  },

  subtitle: {
    color: "#8fa0b8",
    fontSize: 13,
    marginTop: 12,
  },

  characterBar: {
    width: "100%",
    maxWidth: 680,
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
    gap: 10,
    marginBottom: 16,
  },

  characterBtn: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "7px 10px",
    borderRadius: 14,
    border: "1px solid rgba(112,160,220,0.22)",
    color: "#fff",
    cursor: "pointer",
    textAlign: "left",
    minWidth: 0,
  },

  thumbBox: {
    width: 48,
    height: 52,
    flexShrink: 0,
    borderRadius: 8,
    overflow: "hidden",
    border: "1px solid",
  },

  thumbnailAvatar: {
    width: "100%",
    height: "100%",
    background: "transparent",
  },

  characterMeta: {
    minWidth: 0,
  },

  characterName: {
    fontSize: 12,
    fontWeight: 700,
  },

  characterBadge: {
    fontSize: 10,
    color: "#8498b4",
    marginTop: 3,
  },

  avatarCard: {
    width: "100%",
    maxWidth: 680,
    background: "linear-gradient(145deg,#172740,#0c172a)",
    border: "1px solid rgba(112,160,220,0.18)",
    borderRadius: 22,
    padding: "20px 25px",
    boxShadow: "0 25px 80px rgba(0,0,0,0.3)",
  },

  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },

  interviewerName: {
    fontWeight: 700,
    fontSize: 15,
  },

  interviewerRole: {
    color: "#8498b4",
    fontSize: 11,
    marginTop: 5,
  },

  status: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    fontSize: 10,
    letterSpacing: 1,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
  },

  avatarArea: {
    height: 380,
    position: "relative",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 12,
    borderRadius: 16,
    overflow: "hidden",
  },

  avatarFrame: {
    width: "100%",
    maxWidth: 420,
    height: "100%",
    overflow: "hidden",
  },

  mainAvatar: {
    width: "100%",
    height: "100%",
    background: "transparent",
  },

  avatarLabel: {
    position: "absolute",
    bottom: 12,
    display: "flex",
    alignItems: "center",
    gap: 7,
    fontSize: 9,
    color: "#cbd5e1",
    letterSpacing: 2,
    pointerEvents: "none",
  },

  onlineDot: {
    width: 6,
    height: 6,
    background: "#22c55e",
    borderRadius: "50%",
  },

  speechSection: {
    borderTop: "1px solid rgba(255,255,255,0.08)",
    paddingTop: 18,
    marginTop: 18,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },

  wave: {
    display: "flex",
    height: 35,
    alignItems: "center",
    gap: 4,
  },

  waveBar: {
    width: 3,
    borderRadius: 5,
    transition: "height 0.12s ease",
  },

  speechText: {
    fontSize: 11,
    color: "#91a6c1",
    marginTop: 8,
  },

  playButton: {
    display: "block",
    margin: "18px auto 0",
    padding: "12px 22px",
    borderRadius: 10,
    border: "none",
    background: "linear-gradient(135deg,#2563eb,#0891b2)",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  },

  error: {
    textAlign: "center",
    color: "#fca5a5",
    fontSize: 12,
    marginTop: 12,
  },

  features: {
    display: "flex",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 30,
    marginTop: 25,
  },

  feature: {
    color: "#8da2bc",
    fontSize: 11,
  },

  footer: {
    minHeight: 48,
    padding: "10px 6%",
    borderTop: "1px solid rgba(255,255,255,0.07)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    color: "#647891",
    fontSize: 9,
    letterSpacing: 1,
  },
};
