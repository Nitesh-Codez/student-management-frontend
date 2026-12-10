import React, { useState, useEffect, useMemo } from "react";
import api from "../../services/api";
import {
  FaGraduationCap,
  FaCalendarCheck,
  FaChartBar,
  FaTasks,
  FaMicrophoneAlt,
  FaChevronRight,
  FaFilter,
  FaClock,
  FaUserCircle,
  FaCheckCircle,
  FaAward,
  FaBookOpen,
  FaShieldAlt,
  FaSmile,
  FaStar,
  FaDownload,
  FaExternalLinkAlt,
  FaCalendarAlt,
  FaTimes
} from "react-icons/fa";

const EXAM_THEMES = {
  "PRE-FINAL": {
    headerBg: "linear-gradient(100deg, #0f172a 0%, #1e3a8a 58%, #0f766e 100%)",
    primary: "#1e3a8a",
    pillBg: "#e0e7ff",
    pillText: "#1e3a8a"
  },
  FINAL: {
    headerBg: "linear-gradient(100deg, #064e3b 0%, #047857 58%, #0f172a 100%)",
    primary: "#047857",
    pillBg: "#d1fae5",
    pillText: "#064e3b"
  },
  "REAPPEAR 1": {
    headerBg: "linear-gradient(100deg, #1e293b 0%, #92400e 60%, #b45309 100%)",
    primary: "#b45309",
    pillBg: "#fef3c7",
    pillText: "#78350f"
  },
  "REAPPEAR 2": {
    headerBg: "linear-gradient(100deg, #1e293b 0%, #881337 60%, #0f766e 100%)",
    primary: "#9f1239",
    pillBg: "#ffe4e6",
    pillText: "#881337"
  }
};

const RIBBON_PALETTE = [
  "#1e3a8a",
  "#047857",
  "#0f766e",
  "#334155",
  "#b45309",
  "#4338ca"
];

const StudentInternal = () => {
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const [subjects, setSubjects] = useState([]);
  const [marksData, setMarksData] = useState([]);
  const [loading, setLoading] = useState(true);

  const [examType, setExamType] = useState("PRE-FINAL");
  const [selectedSubjectModal, setSelectedSubjectModal] = useState(null);

  // ==================================================
  // Academic Documents
  // ==================================================
  const [examDocuments, setExamDocuments] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);

  const activeTheme = EXAM_THEMES[examType] || EXAM_THEMES["PRE-FINAL"];

  // ==================================================
  // Fetch Student Marks (Same API)
  // ==================================================
  const fetchStudentMarks = async () => {
    if (!user.id) return;

    try {
      const res = await api.get(
        `/api/new-marks/current-session-internal-marks/${user.id}`
      );

      if (res.data && res.data.success) {
        setMarksData(res.data.data || []);
      }
    } catch (error) {
      console.error("Error fetching internal marks:", error);
    }
  };

  // ==================================================
  // Fetch Exam Syllabus / Timetable (Same API)
  // ==================================================
  const fetchExamDocuments = async () => {
    const userData = JSON.parse(localStorage.getItem("user") || "{}");

    const studentClass =
      userData.class || userData.className || userData.class_name;

    if (!studentClass) {
      console.error("Student class not found in localStorage");
      setExamDocuments([]);
      return;
    }

    try {
      setDocumentsLoading(true);

      const res = await api.get("/api/exams-details/documents", {
        params: {
          class_name: studentClass,
          exam_type: examType
        }
      });

      if (res.data?.success) {
        setExamDocuments(res.data.data || res.data.documents || []);
      } else {
        setExamDocuments([]);
      }
    } catch (error) {
      console.error("Error fetching exam documents:", error);
      setExamDocuments([]);
    } finally {
      setDocumentsLoading(false);
    }
  };

  // ==================================================
  // Fetch Subjects + Marks + Documents (Same API)
  // ==================================================
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);

      await fetchStudentMarks();
      await fetchExamDocuments();

      try {
        const res = await api.get(`/api/students/my-exam-details`, {
          params: {
            student_id: user.id,
            exam_type: examType
          }
        });

        const serverSubjects =
          res.data?.subjects || res.data?.data?.subjects;

        if (
          serverSubjects &&
          Array.isArray(serverSubjects) &&
          serverSubjects.length > 0
        ) {
          setSubjects(serverSubjects);
        } else {
          setSubjects([]);
        }
      } catch (error) {
        console.error("Error fetching exam details:", error);
        setSubjects([]);
      } finally {
        setLoading(false);
      }
    };

    if (user.id) {
      fetchData();
    }
  }, [examType]);

  // ==================================================
  // Helper: Subject Marks
  // ==================================================
  const getMarksForSubject = (subjectName) => {
    return marksData.find(
      (m) =>
        m.subject &&
        m.subject.toLowerCase() === subjectName.toLowerCase() &&
        m.exam_type &&
        m.exam_type.toUpperCase() === examType.toUpperCase()
    );
  };

  // ==================================================
  // Summary Metrics
  // ==================================================
  const summaryStats = useMemo(() => {
    let totalScored = 0;
    let evaluatedCount = 0;

    subjects.forEach((subj) => {
      const m = getMarksForSubject(subj);
      const hasTotal =
        m?.total_marks !== undefined &&
        m?.total_marks !== null &&
        m?.total_marks !== "";

      if (hasTotal) {
        evaluatedCount += 1;
        totalScored +=
          Number(m.task || 0) +
          Number(m.viva_marks || 0) +
          Number(m.behaviour || 0) +
          Number(m.attendance_marks || 0);
      }
    });

    const maxMarks = subjects.length * 25;
    const percentage =
      maxMarks > 0 ? ((totalScored / maxMarks) * 100).toFixed(1) : "0.0";

    return {
      totalScored: totalScored.toFixed(1),
      maxMarks,
      percentage,
      evaluatedCount,
      totalSubjects: subjects.length
    };
  }, [subjects, marksData, examType]);

  // ==================================================
  // Find Syllabus & Timetable
  // ==================================================
  const syllabusDocument = examDocuments.find(
    (doc) => String(doc.document_type || "").toUpperCase() === "SYLLABUS"
  );

  const timetableDocument = examDocuments.find(
    (doc) => String(doc.document_type || "").toUpperCase() === "TIMETABLE"
  );

  // ==================================================
  // Document Viewer
  // ==================================================
  const openDocument = (document) => {
    if (!document?.file_path) {
      alert("Document file is not available.");
      return;
    }

    window.open(document.file_path, "_blank", "noopener,noreferrer");
  };

  // ==================================================
  // Compact Document Strip Item
  // ==================================================
  const DocumentStripItem = ({ title, document, icon, description, accent }) => {
    const fileUrl = document?.file_path;

    return (
      <div
        style={{
          ...styles.docStripItem,
          borderLeft: `4px solid ${accent}`
        }}
      >
        <div style={styles.docStripLeft}>
          <div
            style={{
              ...styles.docIconWrap,
              background: `${accent}14`,
              color: accent
            }}
          >
            {icon}
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={styles.docTitle}>{title}</div>
            <div style={styles.docDesc}>{document?.title || description}</div>
            {document?.uploaded_at && (
              <div style={styles.docDate}>
                <FaCalendarAlt size={10} />
                <span>
                  Uploaded on{" "}
                  {new Date(document.uploaded_at).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </div>

        <div style={styles.docActions}>
          {fileUrl ? (
            <>
              <button
                style={{ ...styles.viewDocBtn, background: accent }}
                onClick={() => openDocument(document)}
              >
                <FaExternalLinkAlt size={10} />
                <span>Open Document</span>
              </button>

              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  ...styles.downloadDocBtn,
                  color: accent,
                  borderColor: `${accent}44`
                }}
                title="Download File"
              >
                <FaDownload size={11} />
              </a>
            </>
          ) : (
            <span style={styles.notAvailableTag}>Not Uploaded</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={styles.pageContainer}>
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .subject-ribbon {
          transition: transform 0.16s ease, box-shadow 0.16s ease;
        }
        .subject-ribbon:hover {
          transform: translateX(4px);
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.07) !important;
        }
        @media (max-width: 860px) {
          .subject-ribbon {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 12px !important;
          }
          .ribbon-scores-wrap {
            width: 100% !important;
            justify-content: flex-start !important;
          }
        }
      `}</style>

      {/* ==================================================
          TOP HEADER BANNER WITH ACTIVE EXAM DISPLAY
      ================================================== */}
      <header
        style={{
          ...styles.topHeaderBanner,
          background: activeTheme.headerBg
        }}
      >
        <div style={styles.brandTitleRow}>
          <div style={styles.brandGroup}>
            <div style={styles.brandLogoIcon}>
              <FaStar color="#ffffff" size={13} />
            </div>
            <h1 style={styles.brandName}>SmartZone</h1>

            <span style={styles.activeExamHeaderBadge}>
              Active Examination: {examType}
            </span>
          </div>

          <div style={styles.headerBadgesRight}>
            <div style={styles.sessionBadge}>
              <FaAward color="#fcd34d" size={13} />
              <span>Session: 2026-27</span>
            </div>

            <div style={styles.portalSecurityBadge}>
              <FaShieldAlt color="#6ee7b7" size={12} />
              <span>Verified Academic Record</span>
            </div>
          </div>
        </div>

        <div style={styles.bannerContent}>
          <div style={styles.bannerLeft}>
            <div style={styles.avatarBox}>
              <FaUserCircle size={36} color="#ffffff" />
            </div>

            <div>
              <h2 style={styles.welcomeText}>
                {user.name || "Student"} — {examType} Internal Assessment
              </h2>
              <p style={styles.rollText}>
                Student ID: {user.id || "-"} &bull; Class:{" "}
                {user.className || user.class || "-"}
              </p>
            </div>
          </div>

          {/* Inline Aggregate Summary */}
          <div style={styles.headerMetricsStrip}>
            <div style={styles.metricCell}>
              <span style={styles.metricValue}>
                {summaryStats.totalScored} / {summaryStats.maxMarks}
              </span>
              <span style={styles.metricLabel}>Total Marks</span>
            </div>

            <div style={styles.metricDivider} />

            <div style={styles.metricCell}>
              <span style={styles.metricValue}>{summaryStats.percentage}%</span>
              <span style={styles.metricLabel}>Aggregate Percentage</span>
            </div>

            <div style={styles.metricDivider} />

            <div style={styles.metricCell}>
              <span style={styles.metricValue}>
                {summaryStats.evaluatedCount} / {summaryStats.totalSubjects}
              </span>
              <span style={styles.metricLabel}>Subjects Evaluated</span>
            </div>
          </div>
        </div>
      </header>

      {/* ==================================================
          EXAMINATION FILTER BAR (QUICK PILLS + DROPDOWN)
      ================================================== */}
      <div style={styles.filterToolbar}>
        <div style={styles.examPillsRow}>
          {["PRE-FINAL", "FINAL", "REAPPEAR 1", "REAPPEAR 2"].map((type) => {
            const isSelected = examType === type;
            const itemTheme = EXAM_THEMES[type] || activeTheme;
            return (
              <button
                key={type}
                onClick={() => setExamType(type)}
                style={{
                  ...styles.examPillBtn,
                  background: isSelected ? itemTheme.primary : "#ffffff",
                  color: isSelected ? "#ffffff" : "#1e293b",
                  borderColor: isSelected ? itemTheme.primary : "#cbd5e1"
                }}
              >
                {type}
              </button>
            );
          })}
        </div>

        <div style={styles.examSelectorBox}>
          <FaFilter color={activeTheme.primary} size={12} />
          <span style={styles.selectorLabel}>Examination Period:</span>
          <select
            value={examType}
            onChange={(e) => setExamType(e.target.value)}
            style={{ ...styles.dropdown, color: activeTheme.primary }}
          >
            <option value="PRE-FINAL">PRE-FINAL</option>
            <option value="FINAL">FINAL</option>
            <option value="REAPPEAR 1">REAPPEAR 1</option>
            <option value="REAPPEAR 2">REAPPEAR 2</option>
          </select>
        </div>
      </div>

      {/* ==================================================
          SYLLABUS, TIMETABLE & SCHEDULE NOTICE STRIP
      ================================================== */}
      <div style={styles.documentsSection}>
        <div style={styles.documentsHeader}>
          <div style={styles.documentsTitleGroup}>
            <FaBookOpen size={15} color={activeTheme.primary} />
            <h3 style={styles.documentsMainTitle}>
              {examType} — Syllabus & Examination Timetable
            </h3>
          </div>

          <div style={styles.statusPill}>
            <FaCheckCircle color="#047857" size={12} />
            <span>Schedules Synchronized</span>
          </div>
        </div>

        {documentsLoading ? (
          <div style={styles.documentLoading}>
            Retrieving {examType} syllabus and examination timetable...
          </div>
        ) : (
          <div style={styles.documentsRow}>
            <DocumentStripItem
              title="Examination Syllabus"
              document={syllabusDocument}
              icon={<FaBookOpen size={16} />}
              description={`Official syllabus document for ${examType}`}
              accent="#1e3a8a"
            />

            <DocumentStripItem
              title="Examination Timetable"
              document={timetableDocument}
              icon={<FaClock size={16} />}
              description={`Schedule and examination dates for ${examType}`}
              accent="#047857"
            />
          </div>
        )}
      </div>

      {/* ==================================================
          SUBJECT RIBBONS (COMPACT HORIZONTAL ROWS, NO BIG BOXES)
      ================================================== */}
      {loading ? (
        <div style={styles.loaderContainer}>
          <div
            style={{
              ...styles.spinner,
              borderTopColor: activeTheme.primary
            }}
          />
          <p style={styles.loaderText}>
            Loading {examType} internal assessment records...
          </p>
        </div>
      ) : subjects.length === 0 ? (
        <div style={styles.noDataContainer}>
          <FaBookOpen size={28} color="#64748b" />
          <h3 style={styles.noDataTitle}>No Assessment Records Available</h3>
          <p style={styles.noDataText}>
            No subjects are mapped for the <strong>{examType}</strong>{" "}
            examination period under your profile.
          </p>
        </div>
      ) : (
        <div style={styles.ribbonList}>
          {subjects.map((subject, index) => {
            const m = getMarksForSubject(subject);
            const rowAccent = RIBBON_PALETTE[index % RIBBON_PALETTE.length];

            const calculatedInternalTotal =
              m?.total_marks !== undefined &&
              m?.total_marks !== null &&
              m?.total_marks !== ""
                ? (
                    Number(m.task || 0) +
                    Number(m.viva_marks || 0) +
                    Number(m.behaviour || 0) +
                    Number(m.attendance_marks || 0)
                  ).toFixed(2)
                : null;

            return (
              <div
                key={index}
                className="subject-ribbon"
                style={{
                  ...styles.subjectRibbon,
                  borderLeft: `5px solid ${rowAccent}`
                }}
              >
                {/* Left: Subject Name */}
                <div style={styles.ribbonSubjectInfo}>
                  <div
                    style={{
                      ...styles.subjectIconCircle,
                      background: `${rowAccent}14`,
                      color: rowAccent
                    }}
                  >
                    <FaGraduationCap size={15} />
                  </div>

                  <div>
                    <h3 style={styles.subName}>{subject.toUpperCase()}</h3>
                    <span style={styles.subPhaseCaption}>
                      Examination: {examType}
                    </span>
                  </div>
                </div>

                {/* Right: Full Label Score Pills + Total + Breakdown Button */}
                <div
                  className="ribbon-scores-wrap"
                  style={styles.ribbonScoresWrap}
                >
                  <ScoreBadge
                    icon={<FaCalendarCheck size={11} />}
                    label="Attendance"
                    value={
                      m?.attendance_marks !== undefined &&
                      m?.attendance_marks !== null
                        ? `${m.attendance_marks} / 5`
                        : null
                    }
                    accent="#17a325"
                    bg="#ecfdf5"
                  />

                  <ScoreBadge
                    icon={<FaTasks size={11} />}
                    label="Task Score"
                    value={
                      m?.task !== undefined && m?.task !== null
                        ? `${m.task}`
                        : null
                    }
                    accent="#3a6339"
                    bg="#eff6ff"
                  />

                  <ScoreBadge
                    icon={<FaSmile size={11} />}
                    label="Behaviour"
                    value={
                      m?.behaviour !== undefined && m?.behaviour !== null
                        ? `${m.behaviour}`
                        : null
                    }
                    accent="#0f766e"
                    bg="#f0fdfa"
                  />

                  <ScoreBadge
                    icon={<FaMicrophoneAlt size={11} />}
                    label="Viva Voce"
                    value={
                      m?.viva_marks !== undefined && m?.viva_marks !== null
                        ? `${m.viva_marks}`
                        : null
                    }
                    accent="#2b2386"
                    bg="#eef2ff"
                  />

                  <div
                    style={{
                      ...styles.overallTotalPill,
                      background:
                        calculatedInternalTotal !== null
                          ? rowAccent
                          : "#edd884",
                      color:
                        calculatedInternalTotal !== null
                          ? "#fefffe"
                          : "#b45309",
                      border:
                        calculatedInternalTotal !== null
                          ? `1px solid ${rowAccent}`
                          : "1px solid #fde68a"
                    }}
                  >
                    <FaChartBar size={11} />
                    <span>
                      {calculatedInternalTotal !== null
                        ? `Overall Total: ${calculatedInternalTotal} / 25`
                        : "Evaluation Pending"}
                    </span>
                  </div>

                  <button
                    style={{
                      ...styles.viewBtn,
                      color: rowAccent,
                      borderColor: `${rowAccent}44`,
                      background: `${rowAccent}0d`
                    }}
                    onClick={() =>
                      setSelectedSubjectModal({
                        subject: subject.toUpperCase(),
                        marks: m,
                        total: calculatedInternalTotal,
                        accent: rowAccent
                      })
                    }
                  >
                    <span>Details</span>
                    <FaChevronRight size={9} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================================================
          SUBJECT BREAKDOWN MODAL
      ================================================== */}
      {selectedSubjectModal && (
        <div
          style={styles.modalOverlay}
          onClick={() => setSelectedSubjectModal(null)}
        >
          <div style={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                ...styles.modalHeader,
                background: selectedSubjectModal.accent
              }}
            >
              <div>
                <span style={styles.modalExamTag}>{examType}</span>
                <h3 style={styles.modalTitle}>
                  {selectedSubjectModal.subject}
                </h3>
              </div>

              <button
                style={styles.modalCloseBtn}
                onClick={() => setSelectedSubjectModal(null)}
              >
                <FaTimes size={13} />
              </button>
            </div>

            <div style={styles.modalBody}>
              <ModalRow
                label="Attendance"
                value={
                  selectedSubjectModal.marks?.attendance_marks !== undefined &&
                  selectedSubjectModal.marks?.attendance_marks !== null
                    ? `${selectedSubjectModal.marks.attendance_marks} / 5`
                    : "Pending"
                }
              />
              <ModalRow
                label="Task Score"
                value={
                  selectedSubjectModal.marks?.task !== undefined &&
                  selectedSubjectModal.marks?.task !== null
                    ? `${selectedSubjectModal.marks.task}`
                    : "Pending"
                }
              />
              <ModalRow
                label="Behaviour"
                value={
                  selectedSubjectModal.marks?.behaviour !== undefined &&
                  selectedSubjectModal.marks?.behaviour !== null
                    ? `${selectedSubjectModal.marks.behaviour}`
                    : "Pending"
                }
              />
              <ModalRow
                label="Viva Voce"
                value={
                  selectedSubjectModal.marks?.viva_marks !== undefined &&
                  selectedSubjectModal.marks?.viva_marks !== null
                    ? `${selectedSubjectModal.marks.viva_marks}`
                    : "Pending"
                }
              />
              <ModalRow
                label="Overall Total"
                value={
                  selectedSubjectModal.total !== null
                    ? `${selectedSubjectModal.total} / 25`
                    : "Pending"
                }
                isTotal
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================================================
          FOOTER
      ================================================== */}
      <div style={styles.footerNote}>
        <p>
          Smart Student Management System &copy; 2026 &bull; All Rights Reserved
        </p>
      </div>
    </div>
  );
};

// ==================================================
// REUSABLE SCORE BADGE (FULL LABELS)
// ==================================================
const ScoreBadge = ({ icon, label, value, accent, bg }) => {
  const hasVal = value !== null && value !== undefined;

  return (
    <div
      style={{
        ...styles.scoreBadge,
        background: hasVal ? bg : "#fffbeb",
        borderColor: hasVal ? `${accent}33` : "#fde68a"
      }}
    >
      <span style={{ color: hasVal ? accent : "#b45309", display: "flex" }}>
        {icon}
      </span>
      <span style={styles.scoreBadgeLabel}>{label}:</span>
      <span
        style={{
          ...styles.scoreBadgeValue,
          color: hasVal ? accent : "#b45309"
        }}
      >
        {hasVal ? value : "Pending"}
      </span>
    </div>
  );
};

const ModalRow = ({ label, value, isTotal }) => (
  <div
    style={{
      ...styles.modalRow,
      background: isTotal ? "#f1f5f9" : "#f8fafc",
      fontWeight: isTotal ? "800" : "600"
    }}
  >
    <span style={{ color: "#334155" }}>{label}</span>
    <span style={{ color: "#0f172a" }}>{value}</span>
  </div>
);

// ==================================================
// STYLES (WHITE CANVAS, DARK BLUE & EMERALD ACCENTS)
// ==================================================
const styles = {
  pageContainer: {
    padding: "22px 28px",
    background: "#ffffff",
    minHeight: "100vh",
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    boxSizing: "border-box",
    color: "#0f172a"
  },

  topHeaderBanner: {
    borderRadius: "14px",
    padding: "18px 22px",
    color: "#ffffff",
    marginBottom: "16px",
    boxShadow: "0 8px 22px rgba(15, 23, 42, 0.14)"
  },

  brandTitleRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "10px",
    marginBottom: "14px",
    borderBottom: "1px solid rgba(255, 255, 255, 0.16)",
    paddingBottom: "11px"
  },

  brandGroup: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap"
  },

  brandLogoIcon: {
    background: "rgba(255, 255, 255, 0.16)",
    padding: "6px",
    borderRadius: "8px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },

  brandName: {
    margin: 0,
    fontSize: "20px",
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: "-0.02em"
  },

  activeExamHeaderBadge: {
    background: "rgba(255, 255, 255, 0.18)",
    border: "1px solid rgba(255, 255, 255, 0.32)",
    color: "#ffffff",
    padding: "4px 12px",
    borderRadius: "999px",
    fontSize: "11px",
    fontWeight: "800",
    letterSpacing: "0.3px"
  },

  headerBadgesRight: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap"
  },

  sessionBadge: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(15, 23, 42, 0.28)",
    padding: "4px 10px",
    borderRadius: "16px",
    fontSize: "11px",
    fontWeight: "700",
    color: "#fef3c7"
  },

  portalSecurityBadge: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    background: "rgba(6, 78, 59, 0.45)",
    border: "1px solid rgba(110, 231, 183, 0.3)",
    padding: "4px 10px",
    borderRadius: "16px",
    fontSize: "11px",
    fontWeight: "700",
    color: "#d1fae5"
  },

  bannerContent: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px"
  },

  bannerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },

  avatarBox: {
    width: "44px",
    height: "44px",
    borderRadius: "50%",
    background: "rgba(255, 255, 255, 0.15)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid rgba(255, 255, 255, 0.3)"
  },

  welcomeText: {
    margin: "0 0 3px 0",
    fontSize: "17px",
    fontWeight: "800",
    color: "#ffffff"
  },

  rollText: {
    margin: 0,
    fontSize: "12px",
    color: "rgba(255, 255, 255, 0.88)",
    fontWeight: "500"
  },

  headerMetricsStrip: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    background: "rgba(255, 255, 255, 0.13)",
    border: "1px solid rgba(255, 255, 255, 0.24)",
    borderRadius: "12px",
    padding: "8px 16px"
  },

  metricCell: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center"
  },

  metricValue: {
    fontSize: "14px",
    fontWeight: "800",
    color: "#ffffff"
  },

  metricLabel: {
    fontSize: "10px",
    color: "rgba(255, 255, 255, 0.85)",
    marginTop: "2px"
  },

  metricDivider: {
    width: "1px",
    height: "24px",
    background: "rgba(255, 255, 255, 0.25)"
  },

  filterToolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "14px",
    flexWrap: "wrap",
    gap: "12px",
    padding: "6px 2px"
  },

  examPillsRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap"
  },

  examPillBtn: {
    padding: "6px 14px",
    borderRadius: "999px",
    border: "1px solid #cbd5e1",
    fontSize: "11px",
    fontWeight: "800",
    cursor: "pointer"
  },

  examSelectorBox: {
    display: "flex",
    alignItems: "center",
    background: "#f8fafc",
    padding: "6px 12px",
    borderRadius: "999px",
    border: "1px solid #cbd5e1",
    gap: "8px"
  },

  selectorLabel: {
    fontWeight: "600",
    fontSize: "12px",
    color: "#334155"
  },

  dropdown: {
    border: "none",
    background: "transparent",
    fontWeight: "800",
    cursor: "pointer",
    outline: "none",
    fontSize: "12px"
  },

  documentsSection: {
    background: "#f8fafc",
    borderRadius: "12px",
    padding: "14px 18px",
    marginBottom: "16px",
    border: "1px solid #e2e8f0"
  },

  documentsHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
    flexWrap: "wrap",
    gap: "8px"
  },

  documentsTitleGroup: {
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },

  documentsMainTitle: {
    margin: 0,
    fontSize: "14px",
    color: "#0f172a",
    fontWeight: "800"
  },

  statusPill: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    background: "#ecfdf5",
    padding: "4px 10px",
    borderRadius: "999px",
    border: "1px solid #a7f3d0",
    fontSize: "11px",
    fontWeight: "700",
    color: "#065f46"
  },

  documentsRow: {
    display: "flex",
    gap: "12px",
    flexWrap: "wrap"
  },

  docStripItem: {
    flex: "1 1 280px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    background: "#ffffff",
    padding: "10px 14px",
    borderRadius: "10px",
    borderTop: "1px solid #e2e8f0",
    borderRight: "1px solid #e2e8f0",
    borderBottom: "1px solid #e2e8f0"
  },

  docStripLeft: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    minWidth: 0
  },

  docIconWrap: {
    width: "34px",
    height: "34px",
    minWidth: "34px",
    borderRadius: "8px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },

  docTitle: {
    fontSize: "13px",
    fontWeight: "800",
    color: "#0f172a"
  },

  docDesc: {
    fontSize: "11px",
    color: "#64748b",
    marginTop: "2px"
  },

  docDate: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "10px",
    color: "#94a3b8",
    marginTop: "2px"
  },

  docActions: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },

  viewDocBtn: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    border: "none",
    color: "#ffffff",
    padding: "6px 10px",
    borderRadius: "6px",
    fontSize: "11px",
    fontWeight: "700",
    cursor: "pointer"
  },

  downloadDocBtn: {
    width: "28px",
    height: "28px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#ffffff",
    border: "1px solid",
    borderRadius: "6px",
    textDecoration: "none"
  },

  notAvailableTag: {
    fontSize: "11px",
    color: "#92400e",
    background: "#fffbeb",
    border: "1px solid #fde68a",
    padding: "4px 9px",
    borderRadius: "6px",
    fontWeight: "700"
  },

  documentLoading: {
    padding: "12px",
    color: "#64748b",
    fontSize: "12px",
    fontWeight: "600"
  },

  loaderContainer: {
    height: "30vh",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: "12px"
  },

  spinner: {
    width: "34px",
    height: "34px",
    border: "3px solid #e2e8f0",
    borderRadius: "50%",
    animation: "spin 0.8s linear infinite"
  },

  loaderText: {
    fontSize: "13px",
    fontWeight: "600",
    color: "#475569"
  },

  noDataContainer: {
    background: "#f8fafc",
    padding: "32px 20px",
    borderRadius: "12px",
    textAlign: "center",
    border: "1px dashed #cbd5e1"
  },

  noDataTitle: {
    color: "#0f172a",
    margin: "10px 0 6px 0",
    fontSize: "15px",
    fontWeight: "800"
  },

  noDataText: {
    color: "#64748b",
    fontSize: "12px",
    margin: 0
  },

  ribbonList: {
    display: "flex",
    flexDirection: "column",
    gap: "10px"
  },

  subjectRibbon: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "13px 16px",
    borderRadius: "10px",
    background: "#ffffff",
    borderTop: "1px solid #e2e8f0",
    borderRight: "1px solid #e2e8f0",
    borderBottom: "1px solid #e2e8f0",
    boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)"
  },

  ribbonSubjectInfo: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },

  subjectIconCircle: {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },

  subName: {
    margin: 0,
    fontSize: "14px",
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: "0.2px"
  },

  subPhaseCaption: {
    fontSize: "11px",
    color: "#64748b",
    fontWeight: "500"
  },

  ribbonScoresWrap: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap"
  },

  scoreBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    padding: "5px 10px",
    borderRadius: "999px",
    border: "1px solid"
  },

  scoreBadgeLabel: {
    fontSize: "11px",
    fontWeight: "600",
    color: "#475569"
  },

  scoreBadgeValue: {
    fontSize: "12px",
    fontWeight: "800"
  },

  overallTotalPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: "800"
  },

  viewBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    padding: "6px 11px",
    borderRadius: "999px",
    border: "1px solid",
    fontSize: "11px",
    fontWeight: "800",
    cursor: "pointer"
  },

  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "16px"
  },

  modalBox: {
    width: "100%",
    maxWidth: "380px",
    background: "#ffffff",
    borderRadius: "14px",
    overflow: "hidden",
    boxShadow: "0 18px 32px rgba(15, 23, 42, 0.24)"
  },

  modalHeader: {
    padding: "14px 18px",
    color: "#ffffff",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },

  modalExamTag: {
    fontSize: "10px",
    fontWeight: "800",
    background: "rgba(255, 255, 255, 0.22)",
    padding: "2px 8px",
    borderRadius: "999px"
  },

  modalTitle: {
    margin: "5px 0 0 0",
    fontSize: "16px",
    fontWeight: "800"
  },

  modalCloseBtn: {
    background: "rgba(255, 255, 255, 0.22)",
    border: "none",
    color: "#ffffff",
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer"
  },

  modalBody: {
    padding: "14px 18px",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },

  modalRow: {
    display: "flex",
    justifyContent: "space-between",
    padding: "9px 12px",
    borderRadius: "8px",
    fontSize: "13px"
  },

  footerNote: {
    textAlign: "center",
    marginTop: "28px",
    color: "#64748b",
    fontSize: "11px",
    fontWeight: "500",
    borderTop: "1px solid #e2e8f0",
    paddingTop: "14px"
  }
};

export default StudentInternal;