import React, { useEffect, useState, useCallback } from "react";
import api from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  FaStar,
  FaRegStar,
  FaSearch,
  FaMicrophone,
  FaChartLine,
  FaAward,
  FaUserTie,
  FaBook,
  FaCalendarAlt,
  FaGraduationCap,
  FaChartPie,
  FaPrint
} from "react-icons/fa";

const API_URL =
  "https://student-management-system-4-hose.onrender.com/api/feedback/admin/all";

/* ================= HELPERS ================= */

const monthNames = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const getMonthLabel = (m, y) => {
  const idx = Number(m) - 1;
  const name = monthNames[idx] || `Month ${m}`;
  return y ? `${name} ${y}` : name;
};

const parsePercentage = (val) => {
  const num = Number(val);
  if (isNaN(num)) return 0;
  return Math.min(Math.max(num, 0), 100);
};

const getRemarks = (percentage) => {
  if (percentage >= 95) {
    return { text: "Excellence Teaching Skills", color: "#15803d", bg: "#dcfce7" };
  }
  if (percentage >= 80) {
    return { text: "Highly Interactive", color: "#166534", bg: "#f0fdf4" };
  }
  if (percentage >= 60) {
    return { text: "Satisfactory Performance", color: "#1d4ed8", bg: "#eff6ff" };
  }
  if (percentage >= 40) {
    return { text: "Needs Improvement", color: "#b45309", bg: "#fef3c7" };
  }
  return { text: "Critical Support Required", color: "#b91c1c", bg: "#fee2e2" };
};

const AdminFeedback = () => {
  const [feedbacks, setFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initialSplash, setInitialSplash] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [viewMode, setViewMode] = useState("table"); // "table" | "analytics"

  // Filter States
  const [selectedMonthYear, setSelectedMonthYear] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");

  /* ================= FETCH ================= */

  const fetchFeedbacks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(API_URL);
      const data = res.data?.feedbacks || [];
      setFeedbacks(data);

      if (data.length > 0) {
        const sorted = [...data].sort((a, b) => {
          if (Number(b.year) !== Number(a.year)) return Number(b.year) - Number(a.year);
          return Number(b.month) - Number(a.month);
        });
        const latest = sorted[0];
        setSelectedMonthYear(`${latest.year}-${latest.month}`);
      } else {
        const now = new Date();
        setSelectedMonthYear(`${now.getFullYear()}-${now.getMonth() + 1}`);
      }
    } catch (err) {
      console.error("Database Synchronization Failed", err);
    } finally {
      setLoading(false);
      setTimeout(() => setInitialSplash(false), 1200);
    }
  }, []);

  useEffect(() => {
    fetchFeedbacks();
  }, [fetchFeedbacks]);

  /* ================= PRINT / SAVE AS PDF ================= */

  const handlePrintPdf = () => {
    window.print();
  };

  /* ================= VOICE SEARCH ================= */

  const handleVoiceSearch = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice search is not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (e) => {
      setSearchTerm(e.results[0][0].transcript);
    };
    recognition.start();
  };

  /* UNIQUE AVAILABLE MONTHS & FILTERS */
  const availableMonths = Array.from(
    new Set(
      feedbacks
        .filter((f) => f.year && f.month)
        .map((f) => `${f.year}-${f.month}`)
    )
  ).sort((a, b) => {
    const [y1, m1] = a.split("-").map(Number);
    const [y2, m2] = b.split("-").map(Number);
    if (y2 !== y1) return y2 - y1;
    return m2 - m1;
  });

  const classesList = [
    ...new Set(feedbacks.map((f) => f.class || f.className).filter(Boolean)),
  ];
  const subjectsList = [
    ...new Set(
      feedbacks.map((f) => f.subject || f.subject_name).filter(Boolean)
    ),
  ];

  /* FILTER FEEDBACKS */
  const q = searchTerm.trim().toLowerCase();
  const filteredFeedbacks = feedbacks.filter((f) => {
    const monthYearKey = `${f.year}-${f.month}`;
    const matchesMonth = selectedMonthYear
      ? monthYearKey === selectedMonthYear
      : true;

    const studentName = String(f.student_name || f.name || "").toLowerCase();
    const teacherName = String(f.teacher_name || "").toLowerCase();
    const subjectName = String(f.subject || f.subject_name || "").toLowerCase();
    const studentIdStr = String(f.student_id || "").toLowerCase();

    const matchesSearch =
      !q ||
      studentName.includes(q) ||
      teacherName.includes(q) ||
      subjectName.includes(q) ||
      studentIdStr.includes(q);

    const matchClass = selectedClass
      ? f.class === selectedClass || f.className === selectedClass
      : true;

    const matchSubject = selectedSubject
      ? f.subject === selectedSubject || f.subject_name === selectedSubject
      : true;

    return matchesMonth && matchesSearch && matchClass && matchSubject;
  });

  /* GROUP BY CLASS -> SUBJECT -> TEACHER */
  const groupedData = filteredFeedbacks.reduce((acc, f) => {
    const className = f.class || f.className || "General";
    const subjectName = f.subject || f.subject_name || "General Subject";
    const teacherKey = `${f.teacher_id || "NA"}__${f.teacher_name || "Assigned Faculty"}`;

    if (!acc[className]) acc[className] = {};
    if (!acc[className][subjectName]) acc[className][subjectName] = {};
    if (!acc[className][subjectName][teacherKey]) {
      acc[className][subjectName][teacherKey] = {
        teacherId: f.teacher_id || "N/A",
        teacherName: f.teacher_name || "Assigned Faculty",
        records: [],
      };
    }

    acc[className][subjectName][teacherKey].records.push(f);
    return acc;
  }, {});

  /* OVERALL METRICS FOR SELECTED MONTH */
  const totalSubmissions = filteredFeedbacks.length;
  const avgRating =
    totalSubmissions > 0
      ? (
          filteredFeedbacks.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
          totalSubmissions
        ).toFixed(1)
      : "0.0";

  const avgSentiment =
    totalSubmissions > 0
      ? Math.round(
          filteredFeedbacks.reduce(
            (sum, f) => sum + parsePercentage(f.percentage),
            0
          ) / totalSubmissions
        )
      : 0;

  const overallColor =
    avgSentiment >= 75 ? "#16a34a" : avgSentiment >= 50 ? "#2563eb" : "#dc2626";

  const activeCycleText = selectedMonthYear
    ? getMonthLabel(selectedMonthYear.split("-")[1], selectedMonthYear.split("-")[0])
    : "All Cycles";

  /* ================= RENDER SCREEN TABLE ================= */

  const renderFeedbackTable = (items) => (
    <div style={{ overflowX: "auto" }}>
      <table style={enterpriseTable}>
        <thead>
          <tr style={tableHeaderRow}>
            <th style={th}>Student Details</th>
            <th style={th}>Faculty & Teacher ID</th>
            <th style={th}>Rating</th>
            <th style={th}>Reported Issue</th>
            <th style={th}>Suggestion</th>
            <th style={th}>Teaching Skill Score</th>
            <th style={th}>Skill Remarks</th>
          </tr>
        </thead>
        <tbody>
          {items.map((f, idx) => {
            const percentage = parsePercentage(f.percentage);
            const remark = getRemarks(percentage);
            const isCritical = Number(f.rating) <= 2;
            const studentName = f.student_name || f.name || "Student";
            const subjectName = f.subject || f.subject_name || "N/A";
            const teacherName = f.teacher_name || "Assigned Faculty";

            return (
              <motion.tr
                key={f.id || `${f.student_id}-${f.teacher_id}-${idx}`}
                style={{ borderBottom: "1px solid #e2e8f0" }}
              >
                <td style={td}>
                  <div style={identityGroup}>
                    <div
                      style={{
                        ...avatarStyle,
                        background: isCritical ? "#fee2e2" : "#ede9fe",
                        color: isCritical ? "#dc2626" : "#5b21b6",
                      }}
                    >
                      {studentName.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div style={empName}>{studentName}</div>
                      <div style={empId}>ID: {f.student_id || "N/A"}</div>
                    </div>
                  </div>
                </td>

                <td style={td}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                    <span style={{ fontWeight: "700", color: "#1e293b", fontSize: "13px" }}>
                      <FaUserTie style={{ marginRight: "4px", color: "#1e3a8a" }} />
                      {teacherName}
                    </span>
                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                      ID: {f.teacher_id || "N/A"} • Subject: {subjectName}
                    </span>
                  </div>
                </td>

                <td style={td}>
                  <div style={ratingBox}>
                    {[...Array(5)].map((_, i) =>
                      i < Number(f.rating || 0) ? (
                        <FaStar key={i} color="#f59e0b" />
                      ) : (
                        <FaRegStar key={i} color="#94a3b8" />
                      )
                    )}
                    <span style={ratingNum}>{Number(f.rating || 0)}/5</span>
                  </div>
                </td>

                <td style={td}>{f.problem || "None"}</td>
                <td style={td}>{f.suggestion || "N/A"}</td>

                <td style={td}>
                  <div style={sentimentWrapper}>
                    <div style={barTrack}>
                      <div
                        style={{
                          ...barFill,
                          width: `${percentage}%`,
                          background:
                            percentage >= 75
                              ? "#16a34a"
                              : percentage >= 50
                              ? "#2563eb"
                              : "#dc2626",
                        }}
                      />
                    </div>
                    <span style={sentimentLabel}>{percentage}% Effectiveness</span>
                  </div>
                </td>

                <td style={td}>
                  <div
                    style={{
                      ...remarkBadge,
                      color: remark.color,
                      background: remark.bg,
                      border: `1px solid ${remark.color}`,
                    }}
                  >
                    <FaAward size={10} /> {remark.text}
                  </div>
                </td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  /* ================= JSX ================= */

  return (
    <div style={appContainer}>
      {/* PRINT STYLES FOR STRUCTURED PDF / PRINTOUT */}
      <style>{`
        .print-only-sheet {
          display: none;
        }
        @media print {
          .no-print {
            display: none !important;
          }
          .print-only-sheet {
            display: block !important;
            padding: 12px !important;
            background: #ffffff !important;
            color: #0f172a !important;
          }
          body {
            background: #ffffff !important;
          }
          .print-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 8px;
            margin-bottom: 18px;
            font-size: 11px;
          }
          .print-table th,
          .print-table td {
            border: 1px solid #cbd5e1;
            padding: 6px 8px;
            text-align: left;
            vertical-align: top;
          }
          .print-table th {
            background: #f1f5f9 !important;
            color: #0f172a !important;
            font-weight: 700;
          }
          .print-break {
            page-break-inside: avoid;
          }
        }
      `}</style>

      {/* INITIAL SPLASH OVERLAY */}
      <AnimatePresence>
        {initialSplash && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            style={splashOverlay}
            className="no-print"
          >
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.5, type: "spring" }}
              style={splashCircle}
            >
              <div style={splashInnerContent}>
                <FaChartLine size={30} color="#1e3a8a" />
                <span style={splashSmallText}>Overall Effectiveness</span>
                <h2 style={splashBigNumber}>{avgSentiment}%</h2>
                <p style={splashSubText}>Loading Admin Feedback...</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HEADER */}
      <header style={headerSection} className="no-print">
        <div style={brandGroup}>
          <div style={logoBox}>
            <FaChartLine />
          </div>
          <div>
            <h1 style={mainTitle}>Admin Teaching Skills & Feedback Dashboard</h1>
            <p style={subTitle}>
              Subject & Teacher-Wise Student Evaluation • Cycle: {activeCycleText}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handlePrintPdf}
            style={printPdfButton}
            title="Print or Save as PDF"
          >
            <FaPrint style={{ marginRight: "6px" }} />
            Print / Save PDF
          </button>

          <button
            type="button"
            onClick={() =>
              setViewMode(viewMode === "table" ? "analytics" : "table")
            }
            style={analyticsToggleButton}
          >
            <FaChartPie style={{ marginRight: "6px" }} />
            {viewMode === "table" ? "Subject & Faculty Summary" : "Detailed Table"}
          </button>
        </div>
      </header>

      {/* COMMAND BAR & FILTERS */}
      <div style={commandBarContainer} className="no-print">
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", flex: 2 }}>
          {/* MONTH SELECTOR */}
          <div style={selectWrapper}>
            <FaCalendarAlt style={{ color: "#1e3a8a" }} />
            <select
              style={selectDropdown}
              value={selectedMonthYear}
              onChange={(e) => setSelectedMonthYear(e.target.value)}
            >
              {availableMonths.length === 0 ? (
                <option value={selectedMonthYear}>Cycle: {activeCycleText}</option>
              ) : (
                availableMonths.map((ym) => {
                  const [y, m] = ym.split("-");
                  return (
                    <option key={ym} value={ym}>
                      Cycle: {getMonthLabel(m, y)}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {/* CLASS FILTER */}
          <select
            style={selectFilterDropdown}
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
          >
            <option value="">All Classes</option>
            {classesList.map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>

          {/* SUBJECT FILTER */}
          <select
            style={selectFilterDropdown}
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
          >
            <option value="">All Subjects</option>
            {subjectsList.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>

        {/* VOICE / TEXT SEARCH */}
        <div style={voiceSearchWrapper}>
          <FaSearch style={searchIcon} />
          <input
            placeholder="Search student, teacher, subject, ID..."
            style={searchField}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button
            style={{ ...micBtn, color: isListening ? "#dc2626" : "#1e3a8a" }}
            onClick={handleVoiceSearch}
            title="Voice Search"
            type="button"
          >
            <FaMicrophone />
          </button>
        </div>
      </div>

      {/* SUMMARY METRICS CARDS */}
      <div style={metricsGrid} className="no-print">
        <div style={metricCard}>
          <div style={{ ...liveCircleOuter, borderColor: overallColor }}>
            <span style={{ ...liveCircleText, color: overallColor }}>
              {avgSentiment}%
            </span>
          </div>
          <div>
            <span style={metricLabel}>Overall Feedback Score</span>
            <h3 style={metricValue}>Live Computed</h3>
          </div>
        </div>

        <div style={metricCard}>
          <div style={{ ...metricIcon, background: "#eff6ff", color: "#1e3a8a" }}>
            <FaChartLine />
          </div>
          <div>
            <span style={metricLabel}>Total Submissions</span>
            <h3 style={metricValue}>{totalSubmissions}</h3>
          </div>
        </div>

        <div style={metricCard}>
          <div style={{ ...metricIcon, background: "#fef3c7", color: "#d97706" }}>
            <FaStar />
          </div>
          <div>
            <span style={metricLabel}>Average Faculty Rating</span>
            <h3 style={metricValue}>{avgRating} / 5.0</h3>
          </div>
        </div>
      </div>

      {/* SCREEN CONTENT AREA */}
      <main style={{ padding: "24px 32px 60px" }} className="no-print">
        {loading ? (
          <div style={loaderStyle}>Loading and analyzing feedback records...</div>
        ) : Object.keys(groupedData).length === 0 ? (
          <div style={emptyState}>
            No feedback records found for {activeCycleText}.
          </div>
        ) : viewMode === "analytics" ? (
          /* ================= SUBJECT & FACULTY SUMMARY VIEW ================= */
          <div style={analyticsViewContainer}>
            <h2
              style={{
                fontSize: "18px",
                fontWeight: "800",
                color: "#0f172a",
                marginBottom: "16px",
              }}
            >
              Subject & Teacher-Wise Effectiveness ({activeCycleText})
            </h2>

            <div style={analyticsGridList}>
              {Object.entries(groupedData).map(([className, subjects]) =>
                Object.entries(subjects).map(([subjectName, teachersMap]) =>
                  Object.entries(teachersMap).map(([tKey, group]) => {
                    const items = group.records;
                    const subAvgScore = Math.round(
                      items.reduce(
                        (acc, cur) => acc + parsePercentage(cur.percentage),
                        0
                      ) / items.length
                    );
                    const scoreColor =
                      subAvgScore >= 75
                        ? "#16a34a"
                        : subAvgScore >= 50
                        ? "#2563eb"
                        : "#dc2626";

                    return (
                      <div
                        key={`${className}-${subjectName}-${tKey}`}
                        style={analyticsCardItem}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "8px",
                          }}
                        >
                          <div>
                            <span style={analyticsClassBadge}>
                              Class {className}
                            </span>
                            <h4 style={analyticsSubjectTitle}>{subjectName}</h4>
                            <p style={analyticsTeacherText}>
                              <FaUserTie
                                style={{ marginRight: "4px", color: "#1e3a8a" }}
                              />
                              {group.teacherName} (ID: {group.teacherId})
                            </p>
                          </div>
                          <div
                            style={{
                              ...analyticsScoreBadge,
                              background: scoreColor,
                            }}
                          >
                            {subAvgScore}%
                          </div>
                        </div>

                        <div style={{ marginTop: "14px" }}>
                          <div style={barTrack}>
                            <div
                              style={{
                                ...barFill,
                                width: `${subAvgScore}%`,
                                background: scoreColor,
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: "11px",
                              color: "#64748b",
                              marginTop: "4px",
                              display: "block",
                            }}
                          >
                            {items.length} Student Feedback
                            {items.length > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )
              )}
            </div>
          </div>
        ) : (
          /* ================= STRUCTURED CLASS -> SUBJECT -> TEACHER TABLE VIEW ================= */
          Object.entries(groupedData).map(([className, subjects]) => (
            <div key={className} style={classSectionContainer}>
              <div style={classHeaderBanner}>
                <FaGraduationCap style={{ fontSize: "18px", color: "#93c5fd" }} />
                <h2 style={classTitleText}>Class {className} Evaluation</h2>
              </div>

              {Object.entries(subjects).map(([subjectName, teachersMap]) => {
                const allSubjectItems = Object.values(teachersMap).flatMap(
                  (g) => g.records
                );

                return (
                  <div key={subjectName} style={subjectSubSection}>
                    <div style={subjectHeaderBar}>
                      <span style={subjectTitleText}>
                        <FaBook
                          style={{ marginRight: "6px", color: "#1e3a8a" }}
                        />
                        Subject: {subjectName}
                      </span>
                      <span style={feedbackCountBadge}>
                        {allSubjectItems.length} Feedback
                        {allSubjectItems.length > 1 ? "s" : ""}
                      </span>
                    </div>

                    {Object.entries(teachersMap).map(([tKey, group]) => {
                      const tAvg = Math.round(
                        group.records.reduce(
                          (s, r) => s + parsePercentage(r.percentage),
                          0
                        ) / group.records.length
                      );

                      return (
                        <div key={tKey} style={teacherSubBlock}>
                          <div style={teacherSubHeader}>
                            <span>
                              <FaUserTie
                                style={{ marginRight: "6px", color: "#1e3a8a" }}
                              />
                              Teacher: <strong>{group.teacherName}</strong>{" "}
                              [ID: {group.teacherId}]
                            </span>
                            <span style={teacherAvgPill}>
                              Avg Score: {tAvg}% ({group.records.length} Students)
                            </span>
                          </div>

                          {renderFeedbackTable(group.records)}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </main>

      {/* ================= STRUCTURED PRINT / PDF REPORT SHEET ================= */}
      <section className="print-only-sheet">
        <div
          style={{
            borderBottom: "2px solid #0f172a",
            paddingBottom: "8px",
            marginBottom: "14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: "18px", fontWeight: "800" }}>
              Student Feedback Report — Subject & Teacher Wise
            </h1>
            <p style={{ margin: "3px 0 0", fontSize: "11.5px", color: "#475569" }}>
              Cycle: <strong>{activeCycleText}</strong> • Total Records:{" "}
              <strong>{totalSubmissions}</strong> • Avg Score:{" "}
              <strong>{avgSentiment}%</strong> • Avg Rating:{" "}
              <strong>{avgRating}/5</strong>
            </p>
          </div>
          <div style={{ fontSize: "10.5px", color: "#64748b", textAlign: "right" }}>
            Generated: {new Date().toLocaleDateString()}
          </div>
        </div>

        {Object.keys(groupedData).length === 0 ? (
          <p style={{ fontSize: "12px" }}>No records available to print.</p>
        ) : (
          Object.entries(groupedData).map(([className, subjects]) => (
            <div key={`print-${className}`} style={{ marginBottom: "18px" }}>
              <h2
                style={{
                  margin: "0 0 8px",
                  fontSize: "14px",
                  background: "#e2e8f0",
                  padding: "5px 10px",
                  borderRadius: "4px",
                }}
              >
                Class: {className}
              </h2>

              {Object.entries(subjects).map(([subjectName, teachersMap]) => (
                <div key={`print-${className}-${subjectName}`} style={{ marginBottom: "14px" }}>
                  <h3
                    style={{
                      margin: "6px 0 4px",
                      fontSize: "12.5px",
                      color: "#1e3a8a",
                    }}
                  >
                    Subject: {subjectName}
                  </h3>

                  {Object.entries(teachersMap).map(([tKey, group]) => (
                    <div
                      key={`print-${className}-${subjectName}-${tKey}`}
                      className="print-break"
                      style={{ marginBottom: "10px" }}
                    >
                      <div
                        style={{
                          fontSize: "11.5px",
                          fontWeight: "700",
                          marginBottom: "4px",
                          color: "#0f172a",
                        }}
                      >
                        Teacher: {group.teacherName} (ID: {group.teacherId}) —{" "}
                        {group.records.length} Student(s)
                      </div>

                      <table className="print-table">
                        <thead>
                          <tr>
                            <th>S.No</th>
                            <th>Student Name</th>
                            <th>Student ID</th>
                            <th>Rating</th>
                            <th>Score %</th>
                            <th>Remarks</th>
                            <th>Suggestion</th>
                            <th>Issue</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.records.map((f, i) => {
                            const pct = parsePercentage(f.percentage);
                            const rem = getRemarks(pct);
                            return (
                              <tr key={f.id || `${f.student_id}-${i}`}>
                                <td>{i + 1}</td>
                                <td>{f.student_name || f.name || "Student"}</td>
                                <td>{f.student_id || "N/A"}</td>
                                <td>{Number(f.rating || 0)}/5</td>
                                <td>{pct}%</td>
                                <td>{rem.text}</td>
                                <td>{f.suggestion || "-"}</td>
                                <td>{f.problem || "-"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))
        )}
      </section>
    </div>
  );
};

/* ================= STYLES ================= */

const appContainer = {
  background: "#f8fafc",
  minHeight: "100vh",
  width: "100%",
  fontFamily: "'Inter', system-ui, sans-serif",
};

const headerSection = {
  padding: "20px 32px",
  background: "#0f172a",
  color: "#fff",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: "16px",
};

const brandGroup = { display: "flex", gap: "14px", alignItems: "center" };
const logoBox = {
  width: 42,
  height: 42,
  borderRadius: "10px",
  background: "#1e3a8a",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "20px",
  color: "#fff",
};
const mainTitle = { fontSize: 18, fontWeight: 800, margin: 0 };
const subTitle = { fontSize: 12, opacity: 0.78, margin: "2px 0 0" };

const printPdfButton = {
  background: "#16a34a",
  color: "#fff",
  border: "none",
  padding: "10px 15px",
  borderRadius: "8px",
  fontWeight: "700",
  fontSize: "12.5px",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
};

const analyticsToggleButton = {
  background: "#2563eb",
  color: "#fff",
  border: "none",
  padding: "10px 15px",
  borderRadius: "8px",
  fontWeight: "700",
  fontSize: "12.5px",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
};

const splashOverlay = {
  position: "fixed",
  top: 0,
  left: 0,
  width: "100vw",
  height: "100vh",
  background: "rgba(15, 23, 42, 0.85)",
  zIndex: 9999,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  backdropFilter: "blur(6px)",
};
const splashCircle = {
  width: 210,
  height: 210,
  borderRadius: "50%",
  background: "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.3)",
};
const splashInnerContent = {
  textAlign: "center",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "4px",
};
const splashSmallText = {
  fontSize: "11px",
  fontWeight: "700",
  color: "#64748b",
  textTransform: "uppercase",
};
const splashBigNumber = {
  fontSize: "34px",
  fontWeight: "900",
  color: "#0f172a",
  margin: 0,
};
const splashSubText = {
  fontSize: "10px",
  color: "#94a3b8",
  fontWeight: "600",
};

const commandBarContainer = {
  padding: "14px 32px",
  display: "flex",
  gap: "12px",
  flexWrap: "wrap",
  background: "#ffffff",
  borderBottom: "1px solid #e2e8f0",
  alignItems: "center",
};
const selectWrapper = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  background: "#eff6ff",
  padding: "0 12px",
  borderRadius: "8px",
  border: "1px solid #bfdbfe",
};
const selectDropdown = {
  padding: "9px 6px",
  borderRadius: "8px",
  border: "none",
  background: "transparent",
  fontSize: "13px",
  fontWeight: "700",
  color: "#1e3a8a",
  cursor: "pointer",
  outline: "none",
};
const selectFilterDropdown = {
  padding: "9px 12px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  background: "#f8fafc",
  fontSize: "13px",
  fontWeight: "700",
  color: "#1e293b",
  cursor: "pointer",
  outline: "none",
};

const voiceSearchWrapper = { position: "relative", flex: 1, minWidth: "250px" };
const searchIcon = { position: "absolute", top: 12, left: 14, color: "#94a3b8" };
const searchField = {
  width: "100%",
  padding: "10px 40px 10px 38px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  outline: "none",
  fontSize: "13px",
  boxSizing: "border-box",
  background: "#fff",
};
const micBtn = {
  position: "absolute",
  right: 10,
  top: 8,
  background: "none",
  border: "none",
  cursor: "pointer",
  fontSize: "16px",
};

const metricsGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
  gap: "16px",
  padding: "20px 32px 0",
};
const metricCard = {
  background: "#fff",
  padding: "18px 20px",
  borderRadius: "12px",
  border: "1px solid #e2e8f0",
  display: "flex",
  alignItems: "center",
  gap: "16px",
  boxShadow: "0 2px 4px rgba(0,0,0,0.02)",
};
const metricIcon = {
  width: 50,
  height: 50,
  borderRadius: "50%",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "18px",
  flexShrink: 0,
};

const liveCircleOuter = {
  width: 50,
  height: 50,
  borderRadius: "50%",
  border: "4px solid",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  background: "#f8fafc",
};
const liveCircleText = { fontSize: "12px", fontWeight: "800" };

const metricLabel = {
  display: "block",
  fontSize: "11px",
  fontWeight: "700",
  color: "#64748b",
  textTransform: "uppercase",
};
const metricValue = {
  margin: "2px 0 0",
  fontSize: "18px",
  fontWeight: "800",
  color: "#0f172a",
};

const classSectionContainer = {
  marginBottom: "30px",
  background: "#fff",
  borderRadius: "14px",
  border: "1px solid #cbd5e1",
  overflow: "hidden",
  boxShadow: "0 4px 12px rgba(15,23,42,0.03)",
};
const classHeaderBanner = {
  background: "#1e293b",
  color: "#fff",
  padding: "13px 20px",
  display: "flex",
  alignItems: "center",
  gap: "10px",
};
const classTitleText = { margin: 0, fontSize: "15.5px", fontWeight: "800" };

const subjectSubSection = { borderTop: "1px solid #e2e8f0" };
const subjectHeaderBar = {
  padding: "11px 20px",
  background: "#eff6ff",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  borderBottom: "1px solid #dbeafe",
};
const subjectTitleText = {
  fontSize: "13.5px",
  fontWeight: "800",
  color: "#1e3a8a",
  display: "flex",
  alignItems: "center",
};
const feedbackCountBadge = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#dbeafe",
  color: "#1e3a8a",
  padding: "3px 9px",
  borderRadius: "12px",
};

const teacherSubBlock = {
  borderBottom: "1px solid #e2e8f0",
};
const teacherSubHeader = {
  padding: "9px 20px",
  background: "#f8fafc",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "10px",
  flexWrap: "wrap",
  fontSize: "12.5px",
  color: "#334155",
  borderBottom: "1px solid #e2e8f0",
};
const teacherAvgPill = {
  fontSize: "11px",
  fontWeight: "700",
  background: "#f0fdf4",
  color: "#15803d",
  border: "1px solid #bbf7d0",
  padding: "2px 9px",
  borderRadius: "999px",
};

const enterpriseTable = {
  width: "100%",
  borderCollapse: "collapse",
  background: "#fff",
};
const tableHeaderRow = { background: "#f1f5f9", color: "#334155" };
const th = {
  padding: "11px 16px",
  fontSize: "10.5px",
  fontWeight: "800",
  textAlign: "left",
  letterSpacing: "0.4px",
  textTransform: "uppercase",
};
const td = {
  padding: "12px 16px",
  borderBottom: "1px solid #e2e8f0",
  fontSize: "12.5px",
  color: "#334155",
  verticalAlign: "middle",
};

const identityGroup = { display: "flex", gap: "10px", alignItems: "center" };
const avatarStyle = {
  width: 32,
  height: 32,
  borderRadius: "8px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: "800",
  fontSize: "12.5px",
  flexShrink: 0,
};
const empName = { fontWeight: "700", color: "#0f172a" };
const empId = { fontSize: "11px", color: "#64748b" };

const ratingBox = { display: "flex", gap: "3px", alignItems: "center" };
const ratingNum = {
  fontWeight: "700",
  marginLeft: "6px",
  fontSize: "12px",
  color: "#1e293b",
};

const sentimentWrapper = { width: "125px" };
const barTrack = {
  height: "6px",
  background: "#e2e8f0",
  borderRadius: "4px",
  overflow: "hidden",
  marginBottom: "4px",
};
const barFill = {
  height: "100%",
  borderRadius: "4px",
  transition: "width 0.5s ease",
};
const sentimentLabel = { fontSize: "10px", fontWeight: "700", color: "#475569" };

const remarkBadge = {
  padding: "4px 9px",
  borderRadius: "20px",
  fontSize: "10.5px",
  fontWeight: "700",
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  whiteSpace: "nowrap",
};

const analyticsViewContainer = {
  background: "#fff",
  padding: "24px",
  borderRadius: "14px",
  border: "1px solid #cbd5e1",
};
const analyticsGridList = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
  gap: "16px",
};
const analyticsCardItem = {
  background: "#f8fafc",
  border: "1px solid #e2e8f0",
  padding: "16px",
  borderRadius: "12px",
};
const analyticsClassBadge = {
  fontSize: "10px",
  fontWeight: "800",
  background: "#eff6ff",
  color: "#1e3a8a",
  padding: "2px 8px",
  borderRadius: "6px",
  textTransform: "uppercase",
};
const analyticsSubjectTitle = {
  margin: "8px 0 4px",
  fontSize: "15px",
  fontWeight: "800",
  color: "#0f172a",
};
const analyticsTeacherText = {
  fontSize: "12px",
  color: "#64748b",
  margin: 0,
  fontWeight: "600",
};
const analyticsScoreBadge = {
  color: "#fff",
  padding: "6px 10px",
  borderRadius: "8px",
  fontWeight: "800",
  fontSize: "13px",
};

const loaderStyle = {
  textAlign: "center",
  padding: "60px",
  color: "#64748b",
  fontWeight: "600",
  fontSize: "14px",
};
const emptyState = {
  padding: "50px",
  textAlign: "center",
  color: "#64748b",
  fontStyle: "italic",
  fontSize: "14px",
  background: "#fff",
  borderRadius: "12px",
  border: "1px solid #e2e8f0",
};

export default AdminFeedback;