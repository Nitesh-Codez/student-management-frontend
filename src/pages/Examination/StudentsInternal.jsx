import React, { useState, useEffect, useMemo, useRef } from "react";
import api from "../../services/api";
import {
  FaBookOpen,
  FaUserCircle,
  FaAward,
  FaShieldAlt,
  FaChevronRight,
  FaTimes
} from "react-icons/fa";

const EXAM_PRIORITY = [
  "PRE-FINAL",
  "FINAL",
  "REAPPEAR 1",
  "REAPPEAR 2"
];

const INTERNAL_MAX = 30;

const parseRecordTimestamp = (row) => {
  const dateCandidates = [
    row?.updated_at,
    row?.created_at,
    row?.uploaded_at,
    row?.exam_date,
    row?.date
  ];

  for (const val of dateCandidates) {
    if (!val) continue;
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return null;
};

const detectLatestExamType = (rows, availableTypes) => {
  if (!Array.isArray(rows) || rows.length === 0 || availableTypes.length === 0) {
    return availableTypes[0] || "";
  }

  let bestType = "";
  let bestScore = -Infinity;

  rows.forEach((row, index) => {
    const normalizedType = String(row?.exam_type || "").trim().toUpperCase();
    if (!normalizedType || !availableTypes.includes(normalizedType)) return;

    const ts = parseRecordTimestamp(row);
    const priorityRank = EXAM_PRIORITY.indexOf(normalizedType);
    const rowId = Number(row?.id);

    const score =
      ts !== null
        ? ts
        : Number.isFinite(rowId)
        ? rowId
        : (priorityRank >= 0 ? priorityRank * 1000 : 0) + index;

    if (score >= bestScore) {
      bestScore = score;
      bestType = normalizedType;
    }
  });

  return bestType || availableTypes[availableTypes.length - 1];
};

const isAttendanceZero = (row) => {
  if (
    row?.attendance_marks === undefined ||
    row?.attendance_marks === null ||
    row?.attendance_marks === ""
  ) {
    return false;
  }
  return Number(row.attendance_marks) === 0;
};

const StudentInternal = () => {
  const storedUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  }, []);

  const activeStudentId = storedUser?.id || 2;

  const [records, setRecords] = useState([]);
  const [sessionLabel, setSessionLabel] = useState("2026-27");
  const [selectedExamType, setSelectedExamType] = useState("");
  const [selectedCard, setSelectedCard] = useState(null);
  const manualSelectionRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    manualSelectionRef.current = false;

    const loadMarks = async () => {
      try {
        const res = await api.get(
          `/api/new-marks/current-session-internal-marks/${activeStudentId}`
        );

        if (!isMounted) return;

        if (res?.data?.success && Array.isArray(res.data.data)) {
          const rows = res.data.data;
          setRecords(rows);
          if (res.data.session) {
            setSessionLabel(res.data.session);
          }

          const presentTypes = Array.from(
            new Set(
              rows
                .map((r) => String(r?.exam_type || "").trim().toUpperCase())
                .filter(Boolean)
            )
          );

          const latestType = detectLatestExamType(rows, presentTypes);
          if (!manualSelectionRef.current) {
            setSelectedExamType(latestType);
          }
        } else {
          setRecords([]);
          setSelectedExamType("");
        }
      } catch (err) {
        if (!isMounted) return;
        console.error("Error loading internal marks:", err);
        setRecords([]);
        setSelectedExamType("");
      }
    };

    loadMarks();

    return () => {
      isMounted = false;
    };
  }, [activeStudentId]);

  const availableExamTypes = useMemo(() => {
    const present = Array.from(
      new Set(
        records
          .map((r) => String(r?.exam_type || "").trim().toUpperCase())
          .filter(Boolean)
      )
    );

    present.sort((a, b) => {
      const idxA = EXAM_PRIORITY.indexOf(a);
      const idxB = EXAM_PRIORITY.indexOf(b);
      if (idxA === -1 && idxB === -1) return a.localeCompare(b);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });

    return present;
  }, [records]);

  const activeExamType = useMemo(() => {
    if (
      selectedExamType &&
      availableExamTypes.includes(selectedExamType.toUpperCase())
    ) {
      return selectedExamType.toUpperCase();
    }
    return detectLatestExamType(records, availableExamTypes);
  }, [selectedExamType, availableExamTypes, records]);

  const filteredRecords = useMemo(() => {
    if (!activeExamType) return [];
    return records.filter(
      (r) =>
        String(r?.exam_type || "")
          .trim()
          .toUpperCase() === activeExamType
    );
  }, [records, activeExamType]);

  const studentInfo = useMemo(() => {
    const first = filteredRecords[0] || records[0] || {};
    return {
      id: first.student_id || activeStudentId,
      name: first.student_name || storedUser?.name || "Student",
      className:
        first.class_name || storedUser?.className || storedUser?.class || "-"
    };
  }, [filteredRecords, records, activeStudentId, storedUser]);

  const getInternalObtained = (row) => {
    const sum =
      Number(row?.attendance_marks || 0) +
      Number(row?.task || 0) +
      Number(row?.behaviour || 0) +
      Number(row?.viva_marks || 0);
    return Number(sum.toFixed(2));
  };

  const overallStats = useMemo(() => {
    let totalObtained = 0;
    filteredRecords.forEach((row) => {
      totalObtained += getInternalObtained(row);
    });

    const maxPossible = filteredRecords.length * INTERNAL_MAX;
    const pct =
      maxPossible > 0 ? ((totalObtained / maxPossible) * 100).toFixed(1) : "0.0";

    return {
      totalObtained: totalObtained.toFixed(2),
      maxPossible,
      pct,
      count: filteredRecords.length
    };
  }, [filteredRecords]);

  const handleExamChange = (nextType) => {
    manualSelectionRef.current = true;
    setSelectedExamType(nextType);
  };

  return (
    <div style={styles.page}>
      <style>{`
        .subj-box {
          transition: transform 0.12s ease, border-color 0.12s ease;
        }
        .subj-box:hover {
          transform: translateY(-1px);
          border-color: #1e3a8a !important;
        }
        @media (max-width: 560px) {
          .modal-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>

      {/* Compact Top Banner */}
      <header style={styles.header}>
        <div style={styles.headerTop}>
          <div style={styles.brandGroup}>
            <span style={styles.brandName}>Internal Marks</span>
            {activeExamType && (
              <span style={styles.scopeBadge}>Exam: {activeExamType}</span>
            )}
          </div>

          <div style={styles.metaGroup}>
            <span style={styles.metaChip}>
              <FaAward color="#fcd34d" size={10} />
              <span>Session {sessionLabel}</span>
            </span>
            <span style={styles.metaChip}>
              <FaShieldAlt color="#6ee7b7" size={10} />
              <span>Internal Max: {INTERNAL_MAX}</span>
            </span>
          </div>
        </div>

        <div style={styles.headerBottom}>
          <div style={styles.studentBox}>
            <FaUserCircle size={24} color="#ffffff" />
            <div>
              <div style={styles.studentName}>{studentInfo.name}</div>
              <div style={styles.studentSub}>
                ID: {studentInfo.id} &bull; Class: {studentInfo.className}
              </div>
            </div>
          </div>

          <div style={styles.statsStrip}>
            <div style={styles.statCell}>
              <span style={styles.statNum}>
                {overallStats.totalObtained} / {overallStats.maxPossible}
              </span>
              <span style={styles.statLbl}>Internal Total</span>
            </div>
            <div style={styles.statLine} />
            <div style={styles.statCell}>
              <span style={styles.statNum}>{overallStats.pct}%</span>
              <span style={styles.statLbl}>Score %</span>
            </div>
            <div style={styles.statLine} />
            <div style={styles.statCell}>
              <span style={styles.statNum}>{overallStats.count}</span>
              <span style={styles.statLbl}>Subjects</span>
            </div>
          </div>
        </div>
      </header>

      {/* Compact Exam Type Selector */}
      {availableExamTypes.length > 0 && (
        <div style={styles.toolbar}>
          <div style={styles.pillRow}>
            {availableExamTypes.map((type) => {
              const active = activeExamType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleExamChange(type)}
                  style={{
                    ...styles.pill,
                    background: active ? "#0f172a" : "#ffffff",
                    color: active ? "#ffffff" : "#334155",
                    borderColor: active ? "#0f172a" : "#cbd5e1"
                  }}
                >
                  {type}
                </button>
              );
            })}
          </div>

          <div style={styles.selectWrap}>
            <label htmlFor="exam-type-select" style={styles.selectLabel}>
              Select Exam Type:
            </label>
            <select
              id="exam-type-select"
              value={activeExamType}
              onChange={(e) => handleExamChange(e.target.value)}
              style={styles.selectInput}
            >
              {availableExamTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Compact Subject Boxes Grid */}
      {filteredRecords.length === 0 ? (
        <div style={styles.emptyBox}>
          <FaBookOpen size={18} color="#64748b" />
          <p style={styles.emptyText}>No subject internal records found.</p>
        </div>
      ) : (
        <div style={styles.grid}>
          {filteredRecords.map((row, idx) => {
            const obtained = getInternalObtained(row);
            const debared = isAttendanceZero(row);

            return (
              <div
                key={row.id || `${row.subject}-${row.exam_type}-${idx}`}
                className="subj-box"
                style={{
                  ...styles.box,
                  background: debared ? "#fee2e2" : "#ffffff",
                  border: debared ? "1px solid #ef4444" : "1px solid #cbd5e1",
                  borderLeft: debared ? "4px solid #9c7878" : "3px solid #1e3a8a"
                }}
              >
                <div
                  style={{
                    ...styles.boxHead,
                    borderBottom: debared ? "1px solid #fca5a5" : "1px solid #e2e8f0"
                  }}
                >
                  <div
                    style={{
                      ...styles.subjectTitle,
                      color: debared ? "#3b1919" : "#0f172a"
                    }}
                  >
                    {row.subject}
                  </div>
                  <span style={styles.totalChip}>
                    {obtained}/{INTERNAL_MAX}
                  </span>
                </div>

                <div style={styles.lineList}>
                  <div
                    style={{
                      ...styles.lineItem,
                      background: debared ? "#ffffff" : "#f8fafc"
                    }}
                  >
                    <span
                      style={{
                        ...styles.lineLabel,
                        color: debared ? "#991b1b" : "#334155"
                      }}
                    >
                      Attendance  (5)
                    </span>
                    <span
                      style={{
                        ...styles.lineVal,
                        color: debared ? "#542121" : "#0f172a"
                      }}
                    >
                      {debared ? "Debared" : row.attendance_marks ?? "-"}
                    </span>
                  </div>

                  <div
                    style={{
                      ...styles.lineItem,
                      background: debared ? "#ffffff" : "#f8fafc"
                    }}
                  >
                    <span
                      style={{
                        ...styles.lineLabel,
                        color: debared ? "#991b1b" : "#334155"
                      }}
                    >
                      Assignment + Online Asssesment(10)
                    </span>
                    <span
                      style={{
                        ...styles.lineVal,
                        color: debared ? "#991b1b" : "#0f172a"
                      }}
                    >
                      {row.task ?? "-"}
                    </span>
                  </div>

                  <div
                    style={{
                      ...styles.lineItem,
                      background: debared ? "#fffcfc" : "#f8fafc"
                    }}
                  >
                    <span
                      style={{
                        ...styles.lineLabel,
                        color: debared ? "#991b1b" : "#334155"
                      }}
                    >
                      Behaviour(Assesment)  (5)
                    </span>
                    <span
                      style={{
                        ...styles.lineVal,
                        color: debared ? "#991b1b" : "#0f172a"
                      }}
                    >
                      {row.behaviour ?? "-"}
                    </span>
                  </div>

                  <div
                    style={{
                      ...styles.lineItem,
                      background: debared ? "#f8f3f3" : "#f8fafc"
                    }}
                  >
                    <span
                      style={{
                        ...styles.lineLabel,
                        color: debared ? "#991b1b" : "#334155"
                      }}
                    >
                      Viva Voice  (5)
                    </span>
                    <span
                      style={{
                        ...styles.lineVal,
                        color: debared ? "#991b1b" : "#0f172a"
                      }}
                    >
                      {row.viva_marks ?? "-"}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    ...styles.boxFoot,
                    borderTop: debared ? "1px solid #fcfcfc" : "1px solid #e2e8f0"
                  }}
                >
                  <span
                    style={{
                      ...styles.footTotal,
                      color: debared ? "#991b1b" : "#0f172a"
                    }}
                  >
                    Total Internal Marks: <strong>{obtained}</strong> / {INTERNAL_MAX}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCard({ ...row, obtained })}
                    style={styles.viewBtn}
                  >
                    <span>Details</span>
                    <FaChevronRight size={8} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Wide Detail View Modal */}
      {selectedCard && (
        <div style={styles.overlay} onClick={() => setSelectedCard(null)}>
          <div style={styles.wideModal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHead}>
              <div>
                <div style={styles.modalSmall}>
                  {selectedCard.exam_type} &bull; Session{" "}
                  {selectedCard.session || sessionLabel}
                </div>
                <div style={styles.modalTitle}>{selectedCard.subject}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                style={styles.closeBtn}
              >
                <FaTimes size={12} />
              </button>
            </div>

            <div style={styles.wideModalBody}>
              <div className="modal-grid" style={styles.twoColGrid}>
                <WideInfo
                  label="Student Name"
                  value={selectedCard.student_name || studentInfo.name}
                />
                <WideInfo
                  label="Class"
                  value={selectedCard.class_name || studentInfo.className}
                />
                <WideInfo
                  label="Attendance Marks"
                  value={
                    isAttendanceZero(selectedCard)
                      ? "Debared"
                      : selectedCard.attendance_marks ?? "-"
                  }
                />
                <WideInfo
                  label="Assignment / Task Marks"
                  value={selectedCard.task ?? "-"}
                />
                <WideInfo
                  label="Behaviour Marks"
                  value={selectedCard.behaviour ?? "-"}
                />
                <WideInfo
                  label="Viva Voce Marks"
                  value={selectedCard.viva_marks ?? "-"}
                />
              </div>

              <div style={styles.wideSummaryBar}>
                <span style={styles.wideSummaryLabel}>
                  Total Internal Marks ({selectedCard.exam_type || activeExamType})
                </span>
                <span style={styles.wideSummaryVal}>
                  {selectedCard.obtained} / {INTERNAL_MAX}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const WideInfo = ({ label, value }) => (
  <div style={styles.wideCell}>
    <span style={styles.wideCellLabel}>{label}</span>
    <span style={styles.wideCellVal}>{value}</span>
  </div>
);

const styles = {
  page: {
    padding: "10px 14px",
    maxWidth: "1360px",
    margin: "0 auto",
    background: "#ffffff",
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    color: "#0f172a",
    boxSizing: "border-box"
  },
  header: {
    background: "linear-gradient(100deg, #0f172a 0%, #1e3a8a 60%, #047857 100%)",
    borderRadius: "9px",
    padding: "9px 14px",
    color: "#ffffff",
    marginBottom: "8px"
  },
  headerTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "8px",
    paddingBottom: "6px",
    marginBottom: "6px",
    borderBottom: "1px solid rgba(255,255,255,0.16)",
    flexWrap: "wrap"
  },
  brandGroup: {
    display: "flex",
    alignItems: "center",
    gap: "7px"
  },
  brandName: {
    fontSize: "15px",
    fontWeight: "800"
  },
  scopeBadge: {
    fontSize: "10px",
    fontWeight: "700",
    background: "rgba(255,255,255,0.18)",
    padding: "2px 8px",
    borderRadius: "999px"
  },
  metaGroup: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  metaChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "10px",
    fontWeight: "600",
    background: "rgba(15,23,42,0.28)",
    padding: "2px 8px",
    borderRadius: "999px"
  },
  headerBottom: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap"
  },
  studentBox: {
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },
  studentName: {
    fontSize: "13px",
    fontWeight: "700"
  },
  studentSub: {
    fontSize: "10px",
    color: "rgba(255,255,255,0.88)"
  },
  statsStrip: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "rgba(255,255,255,0.14)",
    border: "1px solid rgba(255,255,255,0.22)",
    borderRadius: "7px",
    padding: "4px 10px"
  },
  statCell: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center"
  },
  statNum: {
    fontSize: "12px",
    fontWeight: "800"
  },
  statLbl: {
    fontSize: "9px",
    color: "rgba(255,255,255,0.85)"
  },
  statLine: {
    width: "1px",
    height: "18px",
    background: "rgba(255,255,255,0.25)"
  },
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "8px",
    marginBottom: "8px",
    flexWrap: "wrap"
  },
  pillRow: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    flexWrap: "wrap"
  },
  pill: {
    padding: "3px 10px",
    fontSize: "10px",
    fontWeight: "700",
    borderRadius: "999px",
    border: "1px solid #cbd5e1",
    cursor: "pointer"
  },
  selectWrap: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    background: "#f8fafc",
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
    padding: "3px 8px"
  },
  selectLabel: {
    fontSize: "11px",
    fontWeight: "600",
    color: "#334155"
  },
  selectInput: {
    border: "none",
    background: "transparent",
    fontSize: "11px",
    fontWeight: "700",
    color: "#0f172a",
    cursor: "pointer",
    outline: "none"
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(225px, 1fr))",
    gap: "8px"
  },
  box: {
    background: "#ffffff",
    border: "1px solid #cbd5e1",
    borderLeft: "3px solid #1e3a8a",
    borderRadius: "8px",
    padding: "8px 10px",
    display: "flex",
    flexDirection: "column",
    gap: "5px"
  },
  boxHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "6px",
    paddingBottom: "4px",
    borderBottom: "1px solid #e2e8f0"
  },
  subjectTitle: {
    fontSize: "12px",
    fontWeight: "800",
    color: "#0f172a",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis"
  },
  totalChip: {
    background: "#ecfdf5",
    color: "#047857",
    border: "1px solid #a7f3d0",
    padding: "1px 6px",
    borderRadius: "999px",
    fontSize: "10px",
    fontWeight: "800",
    whiteSpace: "nowrap"
  },
  lineList: {
    display: "flex",
    flexDirection: "column",
    gap: "3px"
  },
  lineItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "3px 7px",
    background: "#f8fafc",
    borderRadius: "4px",
    fontSize: "11px"
  },
  lineLabel: {
    color: "#334155",
    fontWeight: "500"
  },
  lineVal: {
    color: "#0f172a",
    fontWeight: "700",
    fontVariantNumeric: "tabular-nums"
  },
  boxFoot: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: "4px",
    borderTop: "1px solid #e2e8f0"
  },
  footTotal: {
    fontSize: "11px",
    color: "#0f172a"
  },
  viewBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "3px",
    padding: "2px 7px",
    borderRadius: "5px",
    border: "1px solid #cbd5e1",
    background: "#2f981d",
    color: "#fafbff",
    fontSize: "10px",
    fontWeight: "700",
    cursor: "pointer"
  },
  emptyBox: {
    padding: "22px 14px",
    textAlign: "center",
    border: "1px dashed #cbd5e1",
    borderRadius: "8px",
    color: "#64748b"
  },
  emptyText: {
    margin: "6px 0 0 0",
    fontSize: "12px"
  },
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15, 23, 42, 0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "14px",
    zIndex: 999
  },
  wideModal: {
    width: "100%",
    maxWidth: "640px",
    background: "#ffffff",
    borderRadius: "10px",
    overflow: "hidden",
    boxShadow: "0 18px 38px rgba(15, 23, 42, 0.24)"
  },
  modalHead: {
    background: "#0f172a",
    color: "#ffffff",
    padding: "10px 16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  modalSmall: {
    fontSize: "10px",
    opacity: 0.85
  },
  modalTitle: {
    fontSize: "15px",
    fontWeight: "700"
  },
  closeBtn: {
    background: "rgba(255,255,255,0.16)",
    border: "none",
    color: "#ffffff",
    width: "24px",
    height: "24px",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer"
  },
  wideModalBody: {
    padding: "12px 16px",
    display: "flex",
    flexDirection: "column",
    gap: "10px"
  },
  twoColGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px"
  },
  wideCell: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: "6px",
    fontSize: "12px"
  },
  wideCellLabel: {
    color: "#475569",
    fontWeight: "600"
  },
  wideCellVal: {
    color: "#0f172a",
    fontWeight: "700",
    fontVariantNumeric: "tabular-nums"
  },
  wideSummaryBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "9px 14px",
    background: "#ecfdf5",
    border: "1px solid #a7f3d0",
    borderRadius: "7px"
  },
  wideSummaryLabel: {
    fontSize: "12px",
    fontWeight: "700",
    color: "#065f46"
  },
  wideSummaryVal: {
    fontSize: "14px",
    fontWeight: "800",
    color: "#047857"
  }
};

export default StudentInternal;