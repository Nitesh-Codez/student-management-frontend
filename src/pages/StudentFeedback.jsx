import React, { useEffect, useState } from "react";
import api from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  FaCheckCircle,
  FaStar,
  FaPaperPlane,
  FaChevronLeft,
  FaChevronRight,
  FaClipboardList,
  FaRegSmile,
  FaCommentDots,
  FaUserTie,
  FaArrowLeft,
  FaGraduationCap,
  FaInfoCircle,
  FaExclamationTriangle,
  FaChartLine,
  FaBookOpen
} from "react-icons/fa";

/* =========================================================
   20-QUESTION BANK (5 COMMON + 15 SUBJECT-RELATED)
   - Uses previous month name (monthName) & subjectName
   - Covers study explanation, teaching speed & experience
   - Randomly picks 10 questions per feedback session
========================================================= */
const createQuestionBank = (subjectName, monthName) => {
  const commonQuestions = [
    {
      id: "c1",
      category: "Common",
      question: `In ${monthName}, was your attendance marked regularly and accurately during ${subjectName} classes based on your actual classroom experience?`,
    },
    {
      id: "c2",
      category: "Common",
      question: `During ${monthName}, how well was classroom discipline and focused study environment maintained in ${subjectName} lectures?`,
    },
    {
      id: "c3",
      category: "Common",
      question: `In ${monthName}, did the teacher start and end ${subjectName} classes on time so your regular study schedule stayed on track?`,
    },
    {
      id: "c4",
      category: "Common",
      question: `Throughout ${monthName}, how approachable and helpful was the teacher when you raised doubts or questions in ${subjectName}?`,
    },
    {
      id: "c5",
      category: "Common",
      question: `Looking at your ${monthName} experience, how consistent was the teacher's overall commitment in ${subjectName} classes?`,
    },
  ];

  const subjectQuestions = [
    {
      id: "s1",
      category: "Study Explanation",
      question: `In ${monthName}, how clearly did the teacher give the study explanation of ${subjectName} topics so you could understand them easily?`,
    },
    {
      id: "s2",
      category: "Teaching Speed",
      question: `During ${monthName}, was the speed of teaching in ${subjectName} well-paced—neither rushed through hard parts nor too slow?`,
    },
    {
      id: "s3",
      category: "Study Explanation",
      question: `In ${monthName}, when a ${subjectName} concept felt difficult during study explanation, did the teacher break it down into simpler steps?`,
    },
    {
      id: "s4",
      category: "Teaching Speed",
      question: `In ${monthName}, did the speed of syllabus coverage in ${subjectName} match your pace of understanding and taking notes?`,
    },
    {
      id: "s5",
      category: "Study Explanation",
      question: `Throughout ${monthName}, how well did the study explanation of ${subjectName} connect concepts with clear examples?`,
    },
    {
      id: "s6",
      category: "Teaching Speed",
      question: `During ${monthName}, did the teacher adjust the speed of ${subjectName} explanation when topics needed extra attention?`,
    },
    {
      id: "s7",
      category: "Study Explanation",
      question: `In ${monthName}, how clear and structured was the study explanation of key rules, definitions, or methods in ${subjectName}?`,
    },
    {
      id: "s8",
      category: "Teaching Speed",
      question: `In ${monthName}, how well balanced was the speed of ${subjectName} classes between teaching new topics and revising earlier ones?`,
    },
    {
      id: "s9",
      category: "Study Explanation",
      question: `During ${monthName}, after the study explanation of a ${subjectName} topic, could you solve basic practice questions with confidence?`,
    },
    {
      id: "s10",
      category: "Teaching Speed",
      question: `In ${monthName}, did the speed of teaching in ${subjectName} leave enough room for clearing doubts before moving ahead?`,
    },
    {
      id: "s11",
      category: "Study Explanation",
      question: `Throughout ${monthName}, how useful were the study explanations and notes shared for revising ${subjectName}?`,
    },
    {
      id: "s12",
      category: "Teaching Speed",
      question: `In ${monthName}, how comfortable was the speed of ${subjectName} sessions while working through examples and exercises?`,
    },
    {
      id: "s13",
      category: "Study Explanation",
      question: `During ${monthName}, did the study explanation of ${subjectName} point out common mistakes to avoid in tests or exams?`,
    },
    {
      id: "s14",
      category: "Teaching Speed",
      question: `In ${monthName}, how steady and natural was the speed of ${subjectName} teaching across the month without sudden jumps?`,
    },
    {
      id: "s15",
      category: "Study Explanation",
      question: `Overall in ${monthName}, how effective was the study explanation and teaching speed together in ${subjectName}?`,
    },
  ];

  return [...commonQuestions, ...subjectQuestions];
};

const pickRandomTenQuestions = (subjectName, monthName) => {
  const bank = createQuestionBank(subjectName, monthName);
  const shuffled = [...bank];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled.slice(0, 10);
};

/* =========================================================
   PREVIOUS MONTH TARGET HELPER
   Resets on the 1st of every month to target the previous
   month (e.g., Dec 1 -> November).
========================================================= */
const getPreviousMonthTarget = (now = new Date()) => {
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  let monthIndex = now.getMonth() - 1;
  let year = now.getFullYear();

  if (monthIndex < 0) {
    monthIndex = 11;
    year -= 1;
  }

  return {
    monthName: months[monthIndex],
    num: monthIndex + 1,
    year,
  };
};

/* =========================================================
   SCORE FILL PALETTE (1 Red, 2 Halka Orange, 3 Blue Violet,
   4 Yellow, 5 Green) WITH POOR TO EXCELLENT LABELS
========================================================= */
const SCORE_CONFIG = {
  1: {
    label: "Poor",
    fillBg: "#DC2626",
    border: "#B91C1C",
    text: "#FFFFFF",
    badgeBg: "#FEF2F2",
    badgeText: "#DC2626",
  },
  2: {
    label: "Below Average",
    fillBg: "#FDBA74",
    border: "#FB923C",
    text: "#431407",
    badgeBg: "#FFF7ED",
    badgeText: "#C2410C",
  },
  3: {
    label: "Average",
    fillBg: "#8B5CF6",
    border: "#7C3AED",
    text: "#FFFFFF",
    badgeBg: "#F5F3FF",
    badgeText: "#6D28D9",
  },
  4: {
    label: "Good",
    fillBg: "#FACC15",
    border: "#EAB308",
    text: "#422006",
    badgeBg: "#FEFCE8",
    badgeText: "#A16207",
  },
  5: {
    label: "Excellent",
    fillBg: "#22C55E",
    border: "#16A34A",
    text: "#FFFFFF",
    badgeBg: "#F0FDF4",
    badgeText: "#15803D",
  },
};

export default function StudentFeedback({ studentId: propStudentId }) {
  /* READ USER, CLASS & SESSION FROM LOCALSTORAGE */
  let localUser = null;
  try {
    const rawUser = localStorage.getItem("user");
    if (rawUser) localUser = JSON.parse(rawUser);
  } catch (e) {
    console.error("Error parsing user from localStorage", e);
  }

  const studentId = propStudentId || localUser?.id || localUser?.student_id;
  const studentName = localUser?.name || localUser?.fullName || "Student";
  const studentClass =
    localUser?.studentClass ||
    localUser?.className ||
    localUser?.class_name ||
    localStorage.getItem("studentClass") ||
    localStorage.getItem("className") ||
    "10th";

  const currentSession =
    localUser?.session ||
    localStorage.getItem("session") ||
    "2026-2027";

  const studentStream =
    localUser?.stream ||
    localStorage.getItem("stream") ||
    "";

  /* STATES */
  const [subjectsList, setSubjectsList] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [activeQuestions, setActiveQuestions] = useState([]);

  const [currentStep, setCurrentStep] = useState(0);
  const [scores, setScores] = useState(Array(10).fill(null));
  const [suggestion, setSuggestion] = useState("");
  const [problem, setProblem] = useState("");
  const [rating, setRating] = useState(0);

  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [targetDate, setTargetDate] = useState(() => getPreviousMonthTarget(new Date()));

  /* FETCH CLASS SUBJECTS & SUBMITTED STATUS FOR PREVIOUS MONTH */
  useEffect(() => {
    const fetchData = async () => {
      const prevMonthTarget = getPreviousMonthTarget(new Date());
      setTargetDate(prevMonthTarget);

      try {
        setLoading(true);
        setErrorMessage("");
        setSelectedSubject(null);
        setActiveQuestions([]);
        setSubmitted(false);

        const [listRes, feedbackRes] = await Promise.all([
          api.get(`/api/feedback/class-sub-teacher/${studentClass}`),
          api.get(
            `/api/feedback/student/${studentId}?month=${prevMonthTarget.num}&year=${prevMonthTarget.year}`
          ),
        ]);

        const completedKeys = new Set(
          feedbackRes.data?.feedbacks?.map(
            (f) => `${f.subject || f.subject_name}_${f.teacher_id}`
          ) || []
        );

        let rawTeachers = listRes.data?.teachers || listRes.data || [];

        /* STREAM FILTERING FOR 12TH CLASS */
        const is12th = String(studentClass).toLowerCase().includes("12");
        if (is12th && studentStream) {
          const streamSubjects = studentStream
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);

          rawTeachers = rawTeachers.filter((item) => {
            const subjName = (
              item.subjectName ||
              item.subject_name ||
              item.subject ||
              ""
            )
              .trim()
              .toLowerCase();

            const isEnglishComm =
              subjName.includes("communication") ||
              subjName === "english communication";

            const matchesStream = streamSubjects.some(
              (s) => subjName === s || (s.length > 2 && subjName.includes(s))
            );

            return isEnglishComm || matchesStream;
          });
        }

        const mappedTeachers = rawTeachers.map((item, idx) => {
          const teacherId = item.teacherId ?? item.teacher_id ?? item.id;
          const teacherName = item.teacherName || item.name || "Assigned Faculty";
          const subjectName =
            item.subjectName || item.subject_name || item.subject;
          const key = `${subjectName}_${teacherId}`;

          return {
            ...item,
            teacherId,
            teacherName,
            subjectName,
            uniqueId: `${teacherId}_${subjectName}_${idx}`,
            isCompleted: completedKeys.has(key),
          };
        });

        setSubjectsList(mappedTeachers);
      } catch (error) {
        console.error("Error fetching class feedback subjects:", error);
        setErrorMessage("Failed to load feedback details. Please check connection.");
      } finally {
        setLoading(false);
      }
    };

    if (studentClass && studentId) {
      fetchData();
    } else {
      setLoading(false);
    }
  }, [studentClass, studentId, studentStream]);

  /* START FORM WITH RANDOM 10 OUT OF 20 QUESTIONS */
  const handleStartFeedback = (subjectItem) => {
    const randomTen = pickRandomTenQuestions(
      subjectItem.subjectName,
      targetDate.monthName
    );
    setSelectedSubject(subjectItem);
    setActiveQuestions(randomTen);
    setCurrentStep(0);
    setScores(Array(10).fill(null));
    setSuggestion("");
    setProblem("");
    setRating(0);
    setSubmitted(false);
    setErrorMessage("");
  };

  /* SELECT 1-5 SCORE */
  const handleScoreSelect = (scoreValue) => {
    const updated = [...scores];
    updated[currentStep] = scoreValue;
    setScores(updated);

    setTimeout(() => {
      if (currentStep < 9) {
        setCurrentStep((prev) => prev + 1);
      } else {
        setCurrentStep(10);
      }
    }, 220);
  };

  /* LIVE PERCENTAGE PREVIEW */
  const answeredCount = scores.filter((s) => s !== null).length;
  const currentPoints = scores.reduce((sum, s) => sum + (s !== null ? s : 0), 0);
  const livePercentage =
    answeredCount > 0
      ? Number(((currentPoints / (answeredCount * 5)) * 100).toFixed(1))
      : 0;

  /* SUBMIT FEEDBACK */
  const handleSubmit = async () => {
    const unansweredIndex = scores.findIndex((s) => s === null);
    if (unansweredIndex !== -1) {
      setErrorMessage(`Please select a score for Question ${unansweredIndex + 1} before submitting.`);
      setCurrentStep(unansweredIndex);
      return;
    }

    if (rating === 0 || !selectedSubject) {
      setErrorMessage("Please select an overall star rating before submitting.");
      return;
    }

    const totalPoints = scores.reduce((sum, s) => sum + s, 0);
    const percentage = Number(((totalPoints / 50) * 100).toFixed(2));

    try {
      setSubmitting(true);
      setErrorMessage("");

      await api.post("/api/feedback/student/submit", {
        student_id: String(studentId),
        teacher_id: String(selectedSubject.teacherId),
        subject: String(selectedSubject.subjectName),
        month: Number(targetDate.num),
        year: Number(targetDate.year),
        percentage: Number(percentage),
        suggestion: suggestion || "",
        problem: problem || "",
        rating: Number(rating),
      });

      setSubjectsList((prev) =>
        prev.map((item) =>
          item.subjectName === selectedSubject.subjectName &&
          item.teacherId === selectedSubject.teacherId
            ? { ...item, isCompleted: true }
            : item
        )
      );

      setSubmitted(true);
    } catch (error) {
      console.error("Feedback submission error:", error);
      const serverMsg = error.response?.data?.error || error.response?.data?.message;
      setErrorMessage(serverMsg || "Unable to submit feedback. Please check server connection.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={loadingPage}>
        <div style={loadingCard}>
          <div style={loadingSpinner} />
          <h3 style={{ margin: "14px 0 6px", fontSize: "15px", color: "#0F172A" }}>
            Loading Feedback Portal...
          </h3>
          <p style={{ margin: 0, fontSize: "12px", color: "#64748B" }}>
            Preparing {targetDate.monthName} {targetDate.year} feedback for Class {studentClass}
          </p>
        </div>
      </div>
    );
  }

  const progress = currentStep < 10 ? (answeredCount / 10) * 100 : 100;

  return (
    <div style={appContainer}>
      {/* HEADER */}
      <header style={headerSection}>
        <div style={brandGroup}>
          <div style={logoBox}>
            <FaGraduationCap />
          </div>
          <div>
            <h1 style={mainTitle}>Monthly Academic Feedback</h1>
            <p style={subTitle}>
              {studentName} • Class {studentClass} • Session {currentSession}
            </p>
          </div>
        </div>

        <div style={monthPill}>
          <span style={monthLabel}>Previous Month</span>
          <strong style={monthValue}>
            {targetDate.monthName} {targetDate.year}
          </strong>
        </div>
      </header>

      {/* ERROR BANNER */}
      {errorMessage && (
        <div style={errorBanner}>
          <FaExclamationTriangle style={{ fontSize: "15px", color: "#DC2626", flexShrink: 0 }} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <main style={contentWrapper}>
        <div style={centerPanel}>
          {!selectedSubject ? (
            /* SUBJECT LIST VIEW */
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={noticeBanner}>
                <FaInfoCircle style={{ fontSize: "16px", color: "#1E3A8A", flexShrink: 0 }} />
                <span>
                  Based on {targetDate.monthName} experience, answer honestly and provide suitable feedback.
                </span>
              </div>

              {subjectsList.length === 0 ? (
                <div style={emptyCard}>
                  No assigned subjects or teachers found for Class {studentClass}.
                </div>
              ) : (
                subjectsList.map((item) => (
                  <div key={item.uniqueId} style={subjectRowCard}>
                    <div style={cardAccentStrip} />

                    <div style={cardContent}>
                      <div style={avatarBox}>
                        {item.teacherPhoto || item.photo ? (
                          <img
                            src={item.teacherPhoto || item.photo}
                            alt={item.teacherName}
                            style={teacherPhotoImg}
                          />
                        ) : (
                          <FaUserTie style={{ fontSize: "22px", color: "#64748B" }} />
                        )}
                      </div>

                      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={subjectTag}>
                            <FaBookOpen style={{ fontSize: "9px", marginRight: "4px" }} />
                            {item.subjectName}
                          </span>
                          <span style={monthChip}>{targetDate.monthName}</span>
                        </div>

                        <h3 style={teacherNameText}>{item.subjectName}</h3>

                        <span style={facultySubText}>
                          Faculty: <strong>{item.teacherName}</strong> [ID: {item.teacherId}]
                        </span>

                        <div style={{ marginTop: "8px" }}>
                          {item.isCompleted ? (
                            <div style={doneBadge}>
                              <FaCheckCircle style={{ fontSize: "14px" }} />
                              <span>Completed for {targetDate.monthName}</span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartFeedback(item)}
                              style={giveFeedbackBtn}
                            >
                              <FaCommentDots style={{ fontSize: "11.5px" }} />
                              <span>Give Feedback</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            /* QUESTION FORM SLIDER */
            <div>
              <button
                type="button"
                onClick={() => setSelectedSubject(null)}
                style={backToListBtn}
              >
                <FaArrowLeft /> Back to Subject List
              </button>

              <div style={activeSubjectHeader}>
                {selectedSubject.teacherPhoto || selectedSubject.photo ? (
                  <img
                    src={selectedSubject.teacherPhoto || selectedSubject.photo}
                    alt={selectedSubject.teacherName}
                    style={activeTeacherAvatar}
                  />
                ) : (
                  <div style={activeTeacherPlaceholder}>
                    <FaUserTie style={{ color: "#475569" }} />
                  </div>
                )}
                <div>
                  <span style={activeSubTag}>
                    {selectedSubject.subjectName} • {targetDate.monthName} {targetDate.year}
                  </span>
                  <h3 style={activeSubTeacher}>
                    {selectedSubject.teacherName} [ID: {selectedSubject.teacherId}]
                  </h3>
                </div>
              </div>

              <AnimatePresence mode="wait">
                {submitted ? (
                  /* SUCCESS VIEW */
                  <motion.div
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={successCard}
                  >
                    <div style={successIcon}>
                      <FaCheckCircle />
                    </div>
                    <h2 style={successTitle}>Feedback Recorded</h2>
                    <p style={successText}>
                      Your <strong>{targetDate.monthName} {targetDate.year}</strong> feedback for{" "}
                      <strong>{selectedSubject.subjectName}</strong> ({selectedSubject.teacherName}) has been saved.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSelectedSubject(null)}
                      style={compactPrimaryBtn}
                    >
                      Return to Subjects
                    </button>
                  </motion.div>
                ) : currentStep < 10 ? (
                  /* VERTICAL RIGHT-INDENTED SCORE FILL STEPPER */
                  <motion.div
                    key={currentStep}
                    initial={{ opacity: 0, x: 18 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -18 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div style={questionTop}>
                      <div>
                        <span style={smallLabel}>
                          QUESTION • {activeQuestions[currentStep]?.category?.toUpperCase()}
                        </span>
                        <strong style={questionNumber}>
                          {currentStep + 1}{" "}
                          <span style={{ fontSize: "13px", color: "#94A3B8" }}>/ 10</span>
                        </strong>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span style={answeredText}>{answeredCount}/10 answered</span>
                        {answeredCount > 0 && (
                          <span style={liveScoreBadge(livePercentage)}>
                            <FaChartLine style={{ fontSize: "10px" }} /> {livePercentage}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={progressTrack}>
                      <motion.div
                        animate={{ width: `${progress}%` }}
                        transition={{ duration: 0.25 }}
                        style={progressFill(livePercentage)}
                      />
                    </div>

                    <div style={questionCard}>
                      <div style={questionCardTopRow}>
                        <div style={questionIcon}>
                          <FaRegSmile />
                        </div>
                        <span style={monthContextPill}>
                          {targetDate.monthName} Experience
                        </span>
                      </div>

                      <h2 style={boldQuestionText}>
                        {activeQuestions[currentStep]?.question}
                      </h2>

                      <p style={scaleHintText}>
                        Based on {targetDate.monthName} experience, answer honestly and provide suitable feedback.
                      </p>

                      {/* VERTICAL STACK, SLIGHTLY SHIFTED RIGHT */}
                      <div style={verticalScoreStack}>
                        {[1, 2, 3, 4, 5].map((num, idx) => {
                          const isFilled = scores[currentStep] === num;
                          const cfg = SCORE_CONFIG[num];
                          return (
                            <motion.button
                              key={num}
                              type="button"
                              whileHover={{ x: 4 }}
                              whileTap={{ scale: 0.99 }}
                              onClick={() => handleScoreSelect(num)}
                              style={verticalScoreBtn(isFilled, cfg, idx)}
                            >
                              <span style={scoreCircle(isFilled, cfg)}>{num}</span>
                              <span style={{ flex: 1, fontWeight: "700", fontSize: "13.5px" }}>
                                {cfg.label}
                              </span>
                              {isFilled && (
                                <FaCheckCircle
                                  style={{
                                    fontSize: "15px",
                                    color: cfg.text,
                                  }}
                                />
                              )}
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  /* FINAL STEP */
                  <motion.div
                    initial={{ opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={finalBox}
                  >
                    <div style={finalHeader}>
                      <div style={finalIcon}>
                        <FaClipboardList />
                      </div>
                      <div>
                        <h2 style={finalTitle}>Final Remarks ({targetDate.monthName})</h2>
                        <p style={finalSubTitle}>
                          Based on {targetDate.monthName} experience, answer honestly and provide suitable feedback.
                        </p>
                      </div>
                    </div>

                    <div style={fieldGroup}>
                      <label style={labelStyle}>SUGGESTIONS FOR IMPROVEMENT</label>
                      <textarea
                        value={suggestion}
                        onChange={(e) => setSuggestion(e.target.value)}
                        placeholder={`Suggestions for ${selectedSubject.subjectName} explanation, speed, or study support in ${targetDate.monthName}...`}
                        style={inputStyle}
                      />
                    </div>

                    <div style={fieldGroup}>
                      <label style={labelStyle}>PROBLEMS / DIFFICULTIES FACED (IF ANY)</label>
                      <textarea
                        value={problem}
                        onChange={(e) => setProblem(e.target.value)}
                        placeholder={`Any difficulty faced in ${selectedSubject.subjectName} during ${targetDate.monthName}...`}
                        style={inputStyle}
                      />
                    </div>

                    <div style={ratingSection}>
                      <h3 style={ratingTitle}>Overall Star Rating</h3>
                      <p style={ratingSub}>
                        Select 1 to 5 stars for {selectedSubject.subjectName} in {targetDate.monthName}
                      </p>
                      <div style={starsContainer}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <motion.button
                            key={star}
                            type="button"
                            whileHover={{ scale: 1.15 }}
                            whileTap={{ scale: 0.9 }}
                            onClick={() => setRating(star)}
                            style={starButton}
                          >
                            <FaStar
                              style={{ color: star <= rating ? "#F59E0B" : "#CBD5E1" }}
                            />
                          </motion.button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={rating === 0 || submitting || answeredCount < 10}
                      style={{
                        ...compactPrimaryBtn,
                        width: "100%",
                        justifyContent: "center",
                        marginTop: "14px",
                        opacity:
                          rating === 0 || submitting || answeredCount < 10 ? 0.5 : 1,
                        cursor:
                          rating === 0 || submitting || answeredCount < 10
                            ? "not-allowed"
                            : "pointer",
                      }}
                    >
                      <FaPaperPlane style={{ fontSize: "12px" }} />
                      <span>{submitting ? "Submitting..." : "Submit Feedback"}</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </main>

      {/* BOTTOM NAVIGATION */}
      {!submitted && selectedSubject && currentStep < 10 && (
        <footer style={bottomNav}>
          <button
            type="button"
            onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            disabled={currentStep === 0}
            style={{ ...navBtn, opacity: currentStep === 0 ? 0.4 : 1 }}
          >
            <FaChevronLeft /> Previous
          </button>

          <div style={dotsContainer}>
            {activeQuestions.map((q, index) => (
              <div
                key={q.id || index}
                style={dotStyle(scores[index] !== null, currentStep === index)}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCurrentStep(Math.min(10, currentStep + 1))}
            disabled={scores[currentStep] === null}
            style={{
              ...navBtn,
              opacity: scores[currentStep] === null ? 0.4 : 1,
            }}
          >
            Next <FaChevronRight />
          </button>
        </footer>
      )}
    </div>
  );
}

/* =========================================================
   BRIGHT CLEAN STYLING OBJECTS
========================================================= */
const appContainer = {
  minHeight: "100vh",
  width: "100%",
  background: "#F8FAFC",
  fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
  color: "#0F172A",
  display: "flex",
  flexDirection: "column",
};

const loadingPage = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#F8FAFC",
  padding: "20px",
};

const loadingCard = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: "16px",
  padding: "28px 36px",
  textAlign: "center",
  boxShadow: "0 4px 18px rgba(15, 23, 42, 0.04)",
};

const loadingSpinner = {
  width: "32px",
  height: "32px",
  border: "3px solid #E2E8F0",
  borderTop: "3px solid #1E3A8A",
  borderRadius: "50%",
  margin: "0 auto",
};

const headerSection = {
  width: "100%",
  background: "#FFFFFF",
  borderBottom: "1px solid #E2E8F0",
  padding: "14px 24px",
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "12px",
  flexWrap: "wrap",
  boxShadow: "0 1px 4px rgba(15, 23, 42, 0.03)",
};

const brandGroup = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
};

const logoBox = {
  width: "40px",
  height: "40px",
  borderRadius: "12px",
  background: "linear-gradient(135deg, #1E3A8A, #172554)",
  color: "#FFFFFF",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "18px",
  boxShadow: "0 4px 12px rgba(30, 58, 138, 0.22)",
};

const mainTitle = {
  margin: 0,
  fontSize: "17px",
  fontWeight: "800",
  color: "#0F172A",
  letterSpacing: "-0.3px",
};

const subTitle = {
  margin: "2px 0 0",
  fontSize: "12px",
  color: "#64748B",
  fontWeight: "500",
};

const monthPill = {
  background: "#EFF6FF",
  border: "1px solid #BFDBFE",
  padding: "6px 14px",
  borderRadius: "10px",
  textAlign: "right",
};

const monthLabel = {
  display: "block",
  fontSize: "9px",
  color: "#1E3A8A",
  fontWeight: "800",
  textTransform: "uppercase",
  letterSpacing: "0.5px",
};

const monthValue = {
  display: "block",
  color: "#0F172A",
  fontSize: "13px",
  fontWeight: "800",
};

const contentWrapper = {
  flex: 1,
  width: "100%",
  padding: "24px 16px 100px",
  boxSizing: "border-box",
};

const centerPanel = {
  width: "100%",
  maxWidth: "740px",
  margin: "0 auto",
};

const noticeBanner = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#FFFFFF",
  border: "1px solid #DBEAFE",
  borderLeft: "4px solid #1E3A8A",
  padding: "13px 16px",
  borderRadius: "12px",
  fontSize: "12.5px",
  fontWeight: "600",
  color: "#1E293B",
  boxShadow: "0 2px 8px rgba(15, 23, 42, 0.02)",
};

const emptyCard = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: "14px",
  textAlign: "center",
  padding: "40px 20px",
  color: "#64748B",
  fontSize: "13px",
};

const errorBanner = {
  margin: "14px auto 0",
  maxWidth: "740px",
  width: "calc(100% - 32px)",
  display: "flex",
  alignItems: "center",
  gap: "10px",
  background: "#FEF2F2",
  border: "1px solid #FECACA",
  padding: "10px 14px",
  borderRadius: "10px",
  color: "#991B1B",
  fontSize: "12px",
  fontWeight: "600",
};

const subjectRowCard = {
  background: "#FFFFFF",
  borderRadius: "14px",
  border: "1px solid #E2E8F0",
  display: "flex",
  overflow: "hidden",
  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)",
};

const cardAccentStrip = {
  width: "5px",
  background: "linear-gradient(180deg, #1E3A8A, #16A34A)",
};

const cardContent = {
  flex: 1,
  padding: "16px 18px",
  display: "flex",
  alignItems: "flex-start",
  gap: "16px",
};

const avatarBox = {
  width: "50px",
  height: "50px",
  borderRadius: "50%",
  overflow: "hidden",
  background: "#F1F5F9",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "1.5px solid #E2E8F0",
  flexShrink: 0,
};

const teacherPhotoImg = {
  width: "100%",
  height: "100%",
  objectFit: "cover",
};

const subjectTag = {
  display: "inline-flex",
  alignItems: "center",
  background: "#EFF6FF",
  color: "#1E3A8A",
  border: "1px solid #BFDBFE",
  fontSize: "11px",
  fontWeight: "800",
  padding: "2px 8px",
  borderRadius: "999px",
};

const monthChip = {
  display: "inline-block",
  background: "#F0FDF4",
  color: "#15803D",
  border: "1px solid #BBF7D0",
  fontSize: "11px",
  fontWeight: "700",
  padding: "2px 8px",
  borderRadius: "999px",
};

const teacherNameText = {
  margin: "2px 0 0",
  fontSize: "16px",
  fontWeight: "800",
  color: "#0F172A",
};

const facultySubText = {
  display: "block",
  marginTop: "2px",
  fontSize: "12px",
  color: "#64748B",
  fontWeight: "500",
};

const giveFeedbackBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "#1E3A8A",
  color: "#FFFFFF",
  border: "none",
  padding: "6px 12px",
  borderRadius: "7px",
  fontSize: "12px",
  fontWeight: "700",
  cursor: "pointer",
  boxShadow: "0 2px 6px rgba(30, 58, 138, 0.22)",
};

const doneBadge = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "#ECFDF5",
  color: "#047857",
  border: "1px solid #A7F3D0",
  padding: "6px 12px",
  borderRadius: "8px",
  fontSize: "12px",
  fontWeight: "800",
};

const backToListBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "none",
  border: "none",
  color: "#1E3A8A",
  fontSize: "12.5px",
  fontWeight: "700",
  cursor: "pointer",
  marginBottom: "14px",
  padding: 0,
};

const activeSubjectHeader = {
  background: "#FFFFFF",
  padding: "12px 16px",
  borderRadius: "12px",
  border: "1px solid #E2E8F0",
  marginBottom: "16px",
  display: "flex",
  alignItems: "center",
  gap: "12px",
};

const activeTeacherAvatar = {
  width: "42px",
  height: "42px",
  borderRadius: "50%",
  objectFit: "cover",
  border: "1.5px solid #E2E8F0",
};

const activeTeacherPlaceholder = {
  width: "42px",
  height: "42px",
  borderRadius: "50%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#F1F5F9",
  border: "1.5px solid #E2E8F0",
};

const activeSubTag = {
  fontSize: "10.5px",
  color: "#1E3A8A",
  fontWeight: "800",
  textTransform: "uppercase",
};

const activeSubTeacher = {
  margin: "2px 0 0",
  fontSize: "15px",
  fontWeight: "800",
  color: "#0F172A",
};

const questionTop = {
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "space-between",
  marginBottom: "8px",
  gap: "8px",
  flexWrap: "wrap",
};

const smallLabel = {
  display: "block",
  fontSize: "10px",
  color: "#64748B",
  fontWeight: "800",
  letterSpacing: "0.5px",
};

const questionNumber = {
  display: "block",
  marginTop: "2px",
  fontSize: "18px",
  color: "#0F172A",
  fontWeight: "900",
};

const answeredText = {
  fontSize: "12px",
  color: "#64748B",
  fontWeight: "600",
};

const liveScoreBadge = (pct) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: "4px",
  background: pct >= 75 ? "#ECFDF5" : pct >= 50 ? "#FEF3C7" : "#FEF2F2",
  color: pct >= 75 ? "#047857" : pct >= 50 ? "#B45309" : "#DC2626",
  padding: "3px 8px",
  borderRadius: "6px",
  fontSize: "11px",
  fontWeight: "800",
  border: `1px solid ${pct >= 75 ? "#A7F3D0" : pct >= 50 ? "#FDE68A" : "#FECACA"}`,
});

const progressTrack = {
  width: "100%",
  height: "7px",
  background: "#E2E8F0",
  borderRadius: "999px",
  overflow: "hidden",
  marginBottom: "18px",
};

const progressFill = (pct) => ({
  height: "100%",
  background:
    pct >= 75
      ? "linear-gradient(90deg, #16A34A, #22C55E)"
      : pct >= 50
      ? "linear-gradient(90deg, #EAB308, #FACC15)"
      : "linear-gradient(90deg, #1E3A8A, #8B5CF6)",
  borderRadius: "999px",
  transition: "width 0.25s ease, background 0.25s ease",
});

const questionCard = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: "16px",
  padding: "24px",
  boxShadow: "0 4px 18px rgba(15, 23, 42, 0.03)",
};

const questionCardTopRow = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "10px",
  marginBottom: "14px",
};

const questionIcon = {
  width: "38px",
  height: "38px",
  borderRadius: "10px",
  background: "#EFF6FF",
  color: "#1E3A8A",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "17px",
};

const monthContextPill = {
  background: "#F0FDF4",
  color: "#15803D",
  border: "1px solid #BBF7D0",
  padding: "4px 10px",
  borderRadius: "999px",
  fontSize: "11px",
  fontWeight: "700",
};

const boldQuestionText = {
  margin: 0,
  color: "#0F172A",
  fontSize: "16.5px",
  lineHeight: "1.55",
  fontWeight: "800",
};

const scaleHintText = {
  margin: "12px 0 18px",
  color: "#475569",
  fontSize: "12.5px",
  fontWeight: "600",
};

const verticalScoreStack = {
  display: "flex",
  flexDirection: "column",
  gap: "10px",
};

const verticalScoreBtn = (isFilled, cfg, idx) => ({
  width: "calc(100% - 14px)",
  marginLeft: `${14 + idx * 3}px`,
  padding: "11px 14px",
  boxSizing: "border-box",
  borderRadius: "12px",
  border: isFilled ? `2px solid ${cfg.border}` : "1px solid #E2E8F0",
  background: isFilled ? cfg.fillBg : "#FFFFFF",
  color: isFilled ? cfg.text : "#0F172A",
  display: "flex",
  alignItems: "center",
  gap: "12px",
  textAlign: "left",
  cursor: "pointer",
  boxShadow: isFilled ? "0 4px 12px rgba(15, 23, 42, 0.08)" : "0 1px 3px rgba(15, 23, 42, 0.02)",
  transition: "all 0.18s ease",
});

const scoreCircle = (isFilled, cfg) => ({
  width: "26px",
  height: "26px",
  borderRadius: "50%",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "12.5px",
  fontWeight: "900",
  flexShrink: 0,
  background: isFilled ? "rgba(255, 255, 255, 0.25)" : cfg.badgeBg,
  color: isFilled ? cfg.text : cfg.badgeText,
  border: isFilled ? "1px solid rgba(255,255,255,0.45)" : `1px solid ${cfg.border}`,
});

const finalBox = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: "16px",
  padding: "24px",
  boxShadow: "0 4px 18px rgba(15, 23, 42, 0.03)",
};

const finalHeader = {
  display: "flex",
  alignItems: "center",
  gap: "12px",
  marginBottom: "18px",
};

const finalIcon = {
  width: "38px",
  height: "38px",
  borderRadius: "10px",
  background: "#EFF6FF",
  color: "#1E3A8A",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "16px",
};

const finalTitle = {
  margin: 0,
  fontSize: "17px",
  fontWeight: "800",
  color: "#0F172A",
};

const finalSubTitle = {
  margin: "2px 0 0",
  fontSize: "12px",
  color: "#64748B",
};

const fieldGroup = {
  marginBottom: "14px",
};

const labelStyle = {
  display: "block",
  fontSize: "10px",
  fontWeight: "800",
  color: "#475569",
  letterSpacing: "0.5px",
  marginBottom: "6px",
};

const inputStyle = {
  width: "100%",
  minHeight: "76px",
  padding: "10px 12px",
  borderRadius: "10px",
  border: "1px solid #CBD5E1",
  fontSize: "13px",
  fontFamily: "inherit",
  color: "#0F172A",
  background: "#FFFFFF",
  boxSizing: "border-box",
  resize: "vertical",
};

const ratingSection = {
  marginTop: "16px",
  paddingTop: "14px",
  borderTop: "1px solid #E2E8F0",
  textAlign: "center",
};

const ratingTitle = {
  margin: 0,
  fontSize: "14px",
  fontWeight: "800",
  color: "#0F172A",
};

const ratingSub = {
  margin: "4px 0 12px",
  fontSize: "12px",
  color: "#64748B",
};

const starsContainer = {
  display: "flex",
  justifyContent: "center",
  gap: "10px",
};

const starButton = {
  background: "none",
  border: "none",
  fontSize: "26px",
  cursor: "pointer",
  padding: "4px",
};

const compactPrimaryBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "8px",
  background: "#1E3A8A",
  color: "#FFFFFF",
  border: "none",
  padding: "10px 18px",
  borderRadius: "10px",
  fontSize: "13px",
  fontWeight: "700",
  cursor: "pointer",
  marginTop: "14px",
};

const successCard = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: "16px",
  padding: "30px 22px",
  textAlign: "center",
  boxShadow: "0 4px 18px rgba(15, 23, 42, 0.03)",
};

const successIcon = {
  fontSize: "42px",
  color: "#16A34A",
  marginBottom: "10px",
};

const successTitle = {
  margin: "0 0 8px",
  fontSize: "20px",
  fontWeight: "800",
  color: "#0F172A",
};

const successText = {
  margin: "0 auto",
  maxWidth: "520px",
  fontSize: "13px",
  color: "#475569",
  lineHeight: "1.6",
};

const bottomNav = {
  position: "fixed",
  bottom: 0,
  left: 0,
  right: 0,
  background: "#FFFFFF",
  borderTop: "1px solid #E2E8F0",
  padding: "10px 20px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  zIndex: 20,
};

const navBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "6px",
  background: "#F1F5F9",
  color: "#0F172A",
  border: "1px solid #CBD5E1",
  padding: "8px 12px",
  borderRadius: "8px",
  fontSize: "12px",
  fontWeight: "700",
  cursor: "pointer",
};

const dotsContainer = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
};

const dotStyle = (answered, isCurrent) => ({
  width: isCurrent ? "16px" : "8px",
  height: "8px",
  borderRadius: "999px",
  background: isCurrent ? "#1E3A8A" : answered ? "#16A34A" : "#CBD5E1",
  transition: "all 0.2s ease",
});