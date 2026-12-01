import React, { useEffect, useState, useCallback, useMemo } from "react";
import api from "../services/api";
import {
  FaClock,
  FaCheckCircle,
  FaChevronDown,
  FaChevronUp,
  FaTimes,
  FaTrash,
  FaBookOpen,
  FaCalendarAlt,
  FaExclamationTriangle,
  FaLightbulb,
  FaRocket,
  FaFolderPlus,
  FaFolderOpen,
} from "react-icons/fa";

/**
 * API CONFIGURATION
 */
const ASSIGNMENTS_API = "/api/assignments/class";
const SUBMIT_API = "/api/assignments/student/upload";
const DELETE_API = "/api/assignments";

const parseStoredUser = () => {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const resolveSessionFromUser = (userObj) => {
  const fromUser =
    userObj?.session ||
    userObj?.academicSession ||
    userObj?.academic_session ||
    "";
  if (String(fromUser).trim()) return String(fromUser).trim();

  const fromStorage =
    localStorage.getItem("academicSession") || localStorage.getItem("session");
  if (fromStorage && String(fromStorage).trim()) {
    return String(fromStorage).trim();
  }
  return "2026-27";
};

export default function StudentPage() {
  // STATE MANAGEMENT
  const [userData, setUserData] = useState(() => parseStoredUser());
  const [tasks, setTasks] = useState([]);
  const [files, setFiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState(null);
  const [focusedTask, setFocusedTask] = useState(null);
  const [expandedPendingSubject, setExpandedPendingSubject] = useState(null);
  const [expandedCompletedSubject, setExpandedCompletedSubject] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [activeTab, setActiveTab] = useState("pending");

  // FOLDER-WISE SUBJECT ADD STATE
  const [newSubjectName, setNewSubjectName] = useState("");
  const [extraSubjects, setExtraSubjects] = useState(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("studentSubjectFolders") || "[]"
      );
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  // USER & SESSION DATA
  const activeSession = useMemo(
    () => resolveSessionFromUser(userData),
    [userData]
  );
  const studentClass = String(userData.class || "").trim();
  const studentId = userData.id || "";
  const studentStream = String(userData.stream || "").toLowerCase();
  const studentJoiningDate = userData.joining_date
    ? new Date(userData.joining_date)
    : null;

  /**
   * EFFECT: LIVE CLOCK
   */
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  /**
   * OPTIONAL API USER/SESSION SYNC
   */
  const syncUserFromApi = useCallback(async () => {
    try {
      const res = await api.get("/api/auth/me");
      const apiUser = res.data?.user || res.data?.data || res.data;
      if (
        apiUser &&
        typeof apiUser === "object" &&
        (apiUser.id || apiUser.email || apiUser.session)
      ) {
        const prev = parseStoredUser();
        const merged = {
          ...prev,
          ...apiUser,
          session:
            apiUser.session ||
            apiUser.academicSession ||
            apiUser.academic_session ||
            prev.session ||
            "2026-27",
        };
        setUserData(merged);
        localStorage.setItem("user", JSON.stringify(merged));
      }
    } catch {
      // Fallback to localStorage userData
    }
  }, []);

  useEffect(() => {
    syncUserFromApi();
  }, [syncUserFromApi]);

  /**
   * DATA FETCHING (WITH SESSION)
   */
  const fetchTasks = useCallback(async () => {
    if (!studentClass || !studentId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await api.get(
        `${ASSIGNMENTS_API}/${studentClass}/${studentId}`,
        {
          params: { session: activeSession },
        }
      );
      if (res.data?.success && Array.isArray(res.data.assignments)) {
        const list = res.data.assignments;
        const sessionMatched = list.filter((item) => {
          const itemSession = item?.session || item?.academic_session;
          return !itemSession || String(itemSession).trim() === activeSession;
        });
        setTasks(sessionMatched);
      } else {
        setTasks([]);
      }
    } catch (err) {
      console.error("Dashboard Fetch Error:", err);
      setTasks([]);
    } finally {
      setTimeout(() => setLoading(false), 400);
    }
  }, [studentClass, studentId, activeSession]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  /**
   * STRICT DEADLINE & STREAM FILTERING
   */
  const filterTask = useCallback(
    (task) => {
      if (studentJoiningDate && task.deadline) {
        const deadlineDate = new Date(task.deadline);
        if (deadlineDate < studentJoiningDate) {
          return false;
        }
      }

      if (studentClass !== "12" && studentClass !== "12th") {
        return true;
      }

      const sub = (task.subject || "").trim().toLowerCase();
      const allowedStreams = studentStream
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      if (allowedStreams.length === 0) return false;

      return allowedStreams.some(
        (item) => sub.includes(item) || item.includes(sub)
      );
    },
    [studentClass, studentStream, studentJoiningDate]
  );

  const processedTasks = useMemo(
    () => tasks.filter(filterTask),
    [tasks, filterTask]
  );

  const hasDeadlineRemaining = useCallback(
    (task) => {
      if (!task?.deadline) return true;
      const dl = new Date(task.deadline);
      if (Number.isNaN(dl.getTime())) return true;
      return dl.getTime() >= currentTime.getTime();
    },
    [currentTime]
  );

  const pendingTasks = useMemo(() => {
    const list = processedTasks.filter((t) => t.status !== "SUBMITTED");
    return [...list].sort((a, b) => {
      const aActive = hasDeadlineRemaining(a) ? 1 : 0;
      const bActive = hasDeadlineRemaining(b) ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      const aTime = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const bTime = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      return aTime - bTime;
    });
  }, [processedTasks, hasDeadlineRemaining]);

  const upcomingPendingTasks = useMemo(
    () => pendingTasks.filter((t) => hasDeadlineRemaining(t)),
    [pendingTasks, hasDeadlineRemaining]
  );

  const completedTasksList = useMemo(
    () => processedTasks.filter((t) => t.status === "SUBMITTED"),
    [processedTasks]
  );

  // UPLOADING PROGRESS & MISSED COUNT
  const totalCount = processedTasks.length;
  const submittedCount = completedTasksList.length;
  const uploadProgressPercent =
    totalCount > 0 ? Math.round((submittedCount / totalCount) * 100) : 0;

  const missedCount = useMemo(() => {
    return pendingTasks.filter((t) => {
      if (!t.deadline) return false;
      const dl = new Date(t.deadline);
      return currentTime > dl;
    }).length;
  }, [pendingTasks, currentTime]);

  // 3D STAR COUNT FROM GRADING
  const ratedTasks = useMemo(
    () => completedTasksList.filter((t) => Number(t.rating) > 0),
    [completedTasksList]
  );

  const totalEarnedStars = useMemo(
    () => ratedTasks.reduce((sum, t) => sum + Number(t.rating || 0), 0),
    [ratedTasks]
  );

  const maxPossibleStars = ratedTasks.length * 5;

  // ONLY AVAILABLE SUBJECTS (FROM TASKS + USER ADDED FOLDERS)
  const availableSubjects = useMemo(() => {
    const set = new Set();
    processedTasks.forEach((t) => {
      if (t?.subject && String(t.subject).trim()) {
        set.add(String(t.subject).trim());
      }
    });
    extraSubjects.forEach((s) => {
      if (s && String(s).trim()) {
        set.add(String(s).trim());
      }
    });
    return Array.from(set);
  }, [processedTasks, extraSubjects]);

  const subjectsWithActiveTasks = useMemo(() => {
    const activeSet = new Set();
    upcomingPendingTasks.forEach((t) => {
      const sub = (t.subject || "").trim();
      if (sub) activeSet.add(sub);
    });
    return activeSet;
  }, [upcomingPendingTasks]);

  const handleAddSubjectFolder = (e) => {
    e.preventDefault();
    const clean = newSubjectName.trim();
    if (!clean) {
      return alert("📁 Please enter a subject name to create a folder.");
    }

    const exists = availableSubjects.some(
      (s) => s.toLowerCase() === clean.toLowerCase()
    );
    if (exists) {
      setNewSubjectName("");
      if (activeTab === "pending") setExpandedPendingSubject(clean);
      else setExpandedCompletedSubject(clean);
      return;
    }

    const updated = [...extraSubjects, clean];
    setExtraSubjects(updated);
    try {
      localStorage.setItem("studentSubjectFolders", JSON.stringify(updated));
    } catch {
      // ignore storage error
    }
    setNewSubjectName("");
    if (activeTab === "pending") setExpandedPendingSubject(clean);
    else setExpandedCompletedSubject(clean);
  };

  // GROUP PENDING & COMPLETED BY AVAILABLE SUBJECTS
  const groupedPendingBySubject = useMemo(() => {
    const map = {};
    availableSubjects.forEach((sub) => {
      map[sub] = [];
    });
    pendingTasks.forEach((task) => {
      const sub = (task.subject || "").trim();
      if (!sub) return;
      if (!map[sub]) map[sub] = [];
      map[sub].push(task);
    });
    return map;
  }, [availableSubjects, pendingTasks]);

  const groupedCompletedBySubject = useMemo(() => {
    const map = {};
    availableSubjects.forEach((sub) => {
      map[sub] = [];
    });
    completedTasksList.forEach((task) => {
      const sub = (task.subject || "").trim();
      if (!sub) return;
      if (!map[sub]) map[sub] = [];
      map[sub].push(task);
    });
    return map;
  }, [availableSubjects, completedTasksList]);

  // UPLOAD ASSIGNMENT WITH SESSION
  const handleSubmit = async (task) => {
    const file = files[task.id];
    if (!file) return alert("📁 Please select a submission file first!");

    const deadline = new Date(task.deadline);
    const windowClosing = new Date(
      deadline.getTime() + 3 * 24 * 60 * 60 * 1000
    );

    if (task.deadline && currentTime > windowClosing) {
      return alert(
        "🔒 Submission Window Locked! You are more than 3 days late."
      );
    }

    setUploadingId(task.id);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("uploader_id", studentId);
    formData.append("uploader_role", "student");
    formData.append("student_id", studentId);
    formData.append("class", studentClass);
    formData.append("session", task.session || activeSession);
    formData.append("task_title", task.task_title);
    formData.append("subject", task.subject);
    if (task.deadline) formData.append("deadline", task.deadline);

    try {
      const res = await api.post(SUBMIT_API, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (res.data?.success) {
        setFiles((prev) => {
          const updated = { ...prev };
          delete updated[task.id];
          return updated;
        });
        await fetchTasks();
        setFocusedTask(null);
      }
    } catch {
      alert("❌ Upload failed. Please check file size or network connection.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleDelete = async (subId) => {
    if (
      !window.confirm(
        "🗑️ This will permanently remove your submission. Continue?"
      )
    )
      return;
    try {
      await api.delete(`${DELETE_API}/${subId}`);
      fetchTasks();
    } catch {
      alert("⚠️ Unable to delete at this moment.");
    }
  };

  const formatDateTime = (str) =>
    str
      ? new Date(str).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "-";

  const renderTaskCard = (task, isFull = false) => {
    const isSubmitted = task.status === "SUBMITTED";
    const deadline = new Date(task.deadline);
    const diffMs = deadline - currentTime;
    const isOverdue = Boolean(task.deadline) && diffMs < 0;
    const isUpcomingActive = !isSubmitted && hasDeadlineRemaining(task);
    const abs = Math.abs(diffMs);
    const d = Math.floor(abs / 86400000);
    const h = Math.floor((abs % 86400000) / 3600000);
    const m = Math.floor((abs % 3600000) / 60000);
    const s = Math.floor((abs % 60000) / 1000);
    const isExpired = isOverdue && d >= 3;
    const ratingVal = Number(task.rating || 0);

    return (
      <div
        key={task.id}
        style={
          isFull
            ? styles.fullView
            : styles.taskCard(
                isSubmitted,
                isOverdue && !isSubmitted,
                isUpcomingActive
              )
        }
        className="fade-slide-in hover-card-effect"
      >
        <div style={styles.cardHeader}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <div style={styles.subjectPill}>📁 {task.subject}</div>
            {isUpcomingActive && (
              <span style={styles.activeDeadlineTag}>🟢 Deadline Active</span>
            )}
          </div>
          <div style={styles.statusBadge(isSubmitted, isExpired)}>
            {isSubmitted ? (
              <FaCheckCircle />
            ) : isExpired ? (
              <FaExclamationTriangle />
            ) : (
              <FaClock />
            )}
            {isSubmitted
              ? "✨ COMPLETED"
              : isExpired
              ? "🔒 MISSED / LOCKED"
              : "⚡ PENDING"}
          </div>
        </div>

        <h3 style={styles.taskTitle}>{task.task_title}</h3>

        <div style={styles.infoGrid}>
          <div style={styles.infoItem}>
            <span style={styles.infoLabel}>⏳ DUE DATE</span>
            <span style={styles.infoValue}>{formatDateTime(task.deadline)}</span>
          </div>
          {!isSubmitted ? (
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>
                {isOverdue ? "🔥 OVERDUE BY" : "⏱️ TIME LEFT"}
              </span>
              <span
                style={{
                  ...styles.infoValue,
                  color: isOverdue ? "#8e44ad" : "#15803d",
                }}
              >
                {isExpired
                  ? "🔒 Missed Window"
                  : `${d}d ${h}h ${m}m ${s}s`}
              </span>
            </div>
          ) : (
            <div style={styles.infoItem}>
              <span style={styles.infoLabel}>🚀 SUBMITTED AT</span>
              <span style={styles.infoValue}>
                {formatDateTime(task.student_uploaded_at)}
              </span>
            </div>
          )}
        </div>

        <div style={styles.divider} />

        <div style={styles.actionRow}>
          {task.task_file && (
            <button
              style={styles.btnSecondary}
              onClick={() => window.open(task.task_file, "_blank")}
              className="hover-btn-scale"
            >
              <FaBookOpen /> View Question Paper
            </button>
          )}

          {isSubmitted ? (
            <div style={styles.submissionBox}>
              <button
                style={styles.btnSuccess}
                onClick={() => window.open(task.student_file, "_blank")}
                className="hover-btn-scale"
              >
                📂 View My Uploaded Solution
              </button>
              {ratingVal > 0 ? (
                <div style={styles.scoreContainer}>
                  <div style={styles.scoreText}>
                    <span className="star-3d-badge">★</span> Graded Stars:{" "}
                    {ratingVal} / 5
                  </div>
                  <div style={styles.stars}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <span
                        key={i}
                        style={{
                          color: i <= ratingVal ? "#f1c40f" : "#dcdde1",
                          textShadow:
                            i <= ratingVal
                              ? "0 2px 6px rgba(241,196,15,0.6)"
                              : "none",
                        }}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={styles.pendingReview}>
                  👀 Reviewing in progress by teacher...
                </div>
              )}
              {!ratingVal && (
                <button
                  style={styles.btnDelete}
                  onClick={() => handleDelete(task.student_submission_id)}
                  className="hover-btn-scale"
                >
                  <FaTrash /> Remove Submission &amp; Re-upload
                </button>
              )}
            </div>
          ) : (
            <div style={styles.uploadZone}>
              {isExpired ? (
                <div style={styles.lockoutMsg}>
                  🚫 Missed Window: Maximum 3-day deadline window exceeded!
                </div>
              ) : (
                <>
                  <label style={styles.fileLabel} className="hover-btn-scale">
                    <input
                      type="file"
                      style={{ display: "none" }}
                      onChange={(e) =>
                        setFiles({ ...files, [task.id]: e.target.files?.[0] })
                      }
                    />
                    <div style={styles.fileDummy}>
                      {files[task.id]
                        ? `📎 Ready: ${files[task.id].name.slice(0, 22)}`
                        : "📤 Click Here to Choose Document/PDF"}
                    </div>
                  </label>
                  <button
                    style={
                      uploadingId === task.id
                        ? styles.btnDisabled
                        : styles.btnSubmit(isOverdue)
                    }
                    disabled={uploadingId === task.id}
                    onClick={() => handleSubmit(task)}
                    className="hover-btn-scale"
                  >
                    {uploadingId === task.id
                      ? "🚀 Uploading..."
                      : isOverdue
                      ? "🔥 Submit Late"
                      : "✨ Submit"}
                  </button>
                </>
              )}
            </div>
          )}

          {!isFull && !isSubmitted && !isExpired && (
            <button
              style={styles.btnFocus}
              onClick={() => setFocusedTask(task)}
              className="hover-btn-scale"
            >
              🔍 Expand Focus Mode
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={styles.page} className="page-fade-in">
      <header style={styles.header}>
        <div style={styles.userContainer}>
          <div style={styles.avatar} className="pulse-glow">
            {userData.name?.charAt(0)}
            <div style={styles.onlineSignal} />
          </div>
          <div>
            <h2 style={styles.welcomeText}>
              🌟 Welcome back, {userData.name?.split(" ")[0]}!{" "}
              <FaRocket
                className="rocket-bounce"
                style={{
                  fontSize: "18px",
                  color: "#f1c40f",
                  display: "inline-block",
                }}
              />
            </h2>
            <p style={styles.subText}>
              🎓 Class {studentClass} • {activeSession}
              {studentStream ? ` • 📚 ${userData.stream}` : ""}
            </p>
          </div>
        </div>

        {/* TOP SUMMARY GRID: UPLOADING PROGRESS + MISSED COUNT + 3D STAR COUNT */}
        <div style={styles.topStatsGrid}>
          <div style={styles.performanceCard} className="hover-card-effect">
            <div style={styles.perfTop}>
              <span style={styles.perfLabel}>📤 UPLOADING PROGRESS</span>
              <span style={styles.perfValue}>{uploadProgressPercent}%</span>
            </div>
            <div style={styles.barBg}>
              <div
                style={{ ...styles.barFill, width: `${uploadProgressPercent}%` }}
              />
            </div>
            <div style={styles.perfStats}>
              <span>
                Uploaded: <b>{submittedCount}</b> / {totalCount}
              </span>
              <span
                style={{ color: missedCount > 0 ? "#c0392b" : "#27ae60" }}
              >
                Missed: <b>{missedCount}</b>
              </span>
            </div>
          </div>

          <div style={styles.star3DCard} className="hover-card-effect">
            <div style={styles.star3DOrb} className="star-3d-orb">
              ★
            </div>
            <div>
              <div style={styles.star3DTitle}>3D GRADED STARS</div>
              <div style={styles.star3DCount}>
                {totalEarnedStars}{" "}
                <span style={styles.star3DSub}>
                  {maxPossibleStars > 0
                    ? `/ ${maxPossibleStars} pts`
                    : "Stars"}
                </span>
              </div>
              <div style={styles.star3DMeta}>
                From {ratedTasks.length} graded{" "}
                {ratedTasks.length === 1 ? "submission" : "submissions"}
              </div>
            </div>
          </div>
        </div>
      </header>

      {focusedTask && (
        <div style={styles.modalOverlay} className="modal-backdrop-anim">
          <div style={styles.modalContent} className="modal-pop-anim">
            <button
              style={styles.btnCloseModal}
              onClick={() => setFocusedTask(null)}
              className="hover-btn-scale"
            >
              <FaTimes /> Exit Full Focus View
            </button>
            {renderTaskCard(focusedTask, true)}
          </div>
        </div>
      )}

      <main style={styles.main}>
        {loading ? (
          <div style={styles.loaderContainer}>
            <div style={styles.spinner} />
            <p
              style={{
                marginTop: "15px",
                color: "#8e44ad",
                fontSize: "14px",
                fontWeight: "600",
              }}
            >
              ✨ Syncing Available Folders...
            </p>
          </div>
        ) : (
          <>
            <div style={styles.tabs}>
              <button
                style={activeTab === "pending" ? styles.activeTab : styles.tab}
                onClick={() => setActiveTab("pending")}
                className="hover-btn-scale"
              >
                ⚡ Pending ({pendingTasks.length}) • Active (
                {upcomingPendingTasks.length})
              </button>
              <button
                style={
                  activeTab === "completed" ? styles.activeTab : styles.tab
                }
                onClick={() => setActiveTab("completed")}
                className="hover-btn-scale"
              >
                ✨ Submitted ({completedTasksList.length})
              </button>
            </div>

            {/* ADD SUBJECT FOLDER BAR */}
            <form onSubmit={handleAddSubjectFolder} style={styles.addFolderBar}>
              <div style={styles.addFolderInputWrap}>
                <FaFolderPlus style={{ color: "#8e44ad" }} />
                <input
                  type="text"
                  placeholder="Add subject folder (e.g. Physics, Computer)..."
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  style={styles.addFolderInput}
                />
              </div>
              <button
                type="submit"
                style={styles.btnAddFolder}
                className="hover-btn-scale"
              >
                + Add Subject Folder
              </button>
            </form>

            {activeTab === "pending" ? (
              <>
                {/* RECENT / DEADLINE NOT PASSED SECTION SHOWN RIGHT ON TOP & VISIBLE */}
                {upcomingPendingTasks.length > 0 && (
                  <section style={styles.recentTopSection}>
                    <div style={styles.recentTopHeader}>
                      <span style={styles.recentTopBadge}>
                        🔥 RECENT &amp; UPCOMING DEADLINES (TOP)
                      </span>
                      <span style={styles.recentTopCount}>
                        {upcomingPendingTasks.length} Active
                      </span>
                    </div>
                    {upcomingPendingTasks.map((task) => renderTaskCard(task))}
                  </section>
                )}

                {/* ONLY AVAILABLE SUBJECT FOLDERS */}
                <section style={styles.section}>
                  {availableSubjects.length > 0 ? (
                    availableSubjects.map((subject) => {
                      const subTasks = groupedPendingBySubject[subject] || [];
                      const isAutoVisible = subjectsWithActiveTasks.has(subject);
                      const isOpen =
                        expandedPendingSubject === subject || isAutoVisible;

                      return (
                        <div
                          key={subject}
                          style={styles.accordion}
                          className="hover-card-effect"
                        >
                          <div
                            style={styles.accordionHeader}
                            onClick={() =>
                              setExpandedPendingSubject(
                                expandedPendingSubject === subject
                                  ? null
                                  : subject
                              )
                            }
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                              }}
                            >
                              {isOpen ? (
                                <FaFolderOpen style={{ color: "#e67e22" }} />
                              ) : (
                                <FaCalendarAlt style={{ color: "#8e44ad" }} />
                              )}
                              <span>📁 {subject}</span>
                              <span style={styles.countBadge}>
                                {subTasks.length} Pending
                              </span>
                            </div>
                            {isOpen ? <FaChevronUp /> : <FaChevronDown />}
                          </div>
                          {isOpen && (
                            <div
                              style={styles.accordionContent}
                              className="fade-slide-in"
                            >
                              {subTasks.length > 0 ? (
                                subTasks.map((task) => renderTaskCard(task))
                              ) : (
                                <div style={styles.emptyFolderText}>
                                  <FaLightbulb
                                    className="bulb-glow"
                                    style={{
                                      fontSize: "22px",
                                      color: "#f1c40f",
                                      marginRight: "8px",
                                      verticalAlign: "middle",
                                    }}
                                  />
                                  No pending assignments in {subject}.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div style={styles.emptyState}>
                      No subject folders available yet. Add a subject folder
                      above or wait for assignments.
                    </div>
                  )}
                </section>
              </>
            ) : (
              <section style={styles.section}>
                {availableSubjects.length > 0 ? (
                  availableSubjects.map((subject) => {
                    const subTasks = groupedCompletedBySubject[subject] || [];
                    const isOpen = expandedCompletedSubject === subject;
                    return (
                      <div
                        key={subject}
                        style={styles.accordion}
                        className="hover-card-effect"
                      >
                        <div
                          style={styles.accordionHeader}
                          onClick={() =>
                            setExpandedCompletedSubject(
                              isOpen ? null : subject
                            )
                          }
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                            }}
                          >
                            {isOpen ? (
                              <FaFolderOpen style={{ color: "#27ae60" }} />
                            ) : (
                              <FaCalendarAlt style={{ color: "#8e44ad" }} />
                            )}
                            <span>📁 {subject}</span>
                            <span style={styles.countBadge}>
                              {subTasks.length} Submitted
                            </span>
                          </div>
                          {isOpen ? <FaChevronUp /> : <FaChevronDown />}
                        </div>
                        {isOpen && (
                          <div
                            style={styles.accordionContent}
                            className="fade-slide-in"
                          >
                            {subTasks.length > 0 ? (
                              subTasks.map((task) => renderTaskCard(task))
                            ) : (
                              <div style={styles.emptyFolderText}>
                                No submitted files in {subject} yet.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div style={styles.emptyState}>
                    📂 No submitted folders available yet.
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      <footer style={styles.footer}>
        ✨ SmartZone Student Portal • {activeSession} •{" "}
        {currentTime.toLocaleTimeString()} 🚀
      </footer>
    </div>
  );
}

const styles = {
  page: {
    background: "linear-gradient(135deg, #f9f5ff 0%, #fef9e7 100%)",
    minHeight: "100vh",
    width: "100%",
    color: "#2d3436",
    fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    paddingBottom: "50px",
  },
  header: {
    padding: "36px 24px",
    background: "linear-gradient(135deg, #2c1654 0%, #4a235a 100%)",
    borderBottom: "3px solid #f1c40f",
    boxShadow: "0 10px 30px rgba(142, 68, 173, 0.2)",
  },
  userContainer: {
    display: "flex",
    alignItems: "center",
    gap: "18px",
    marginBottom: "24px",
  },
  avatar: {
    width: "66px",
    height: "66px",
    background: "linear-gradient(135deg, #f1c40f, #e67e22)",
    borderRadius: "22px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "26px",
    fontWeight: "bold",
    color: "#fff",
    position: "relative",
    boxShadow: "0 10px 25px rgba(241, 196, 15, 0.4)",
  },
  onlineSignal: {
    width: "15px",
    height: "15px",
    background: "#2ecc71",
    borderRadius: "50%",
    border: "3px solid #2c1654",
    position: "absolute",
    bottom: -2,
    right: -2,
  },
  welcomeText: {
    margin: 0,
    fontSize: "24px",
    fontWeight: "800",
    color: "#ffffff",
    letterSpacing: "0.4px",
  },
  subText: {
    margin: "6px 0 0 0",
    fontSize: "14px",
    color: "#f3e5f5",
    fontWeight: "500",
  },
  topStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "18px",
  },
  performanceCard: {
    background: "linear-gradient(135deg, #ffffff 0%, #f4ecf7 100%)",
    padding: "22px",
    borderRadius: "22px",
    border: "2px solid #8e44ad",
    boxShadow: "0 12px 30px rgba(142, 68, 173, 0.15)",
    transition: "transform 0.3s ease",
  },
  perfTop: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "12px",
    alignItems: "center",
  },
  perfLabel: {
    fontSize: "12px",
    fontWeight: "800",
    color: "#8e44ad",
    letterSpacing: "0.8px",
  },
  perfValue: {
    fontSize: "22px",
    fontWeight: "800",
    color: "#6c3483",
  },
  barBg: {
    height: "13px",
    background: "#ebd2fc",
    borderRadius: "12px",
    overflow: "hidden",
    border: "1px solid #d7bde2",
  },
  barFill: {
    height: "100%",
    background: "linear-gradient(90deg, #f1c40f, #8e44ad)",
    borderRadius: "12px",
    transition: "width 0.8s ease-in-out",
  },
  perfStats: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "13px",
    color: "#512e5f",
    marginTop: "12px",
    fontWeight: "700",
  },
  star3DCard: {
    background: "linear-gradient(145deg, #fffdf5 0%, #fef3c7 100%)",
    padding: "22px",
    borderRadius: "22px",
    border: "2px solid #f59e0b",
    boxShadow: "0 12px 28px rgba(245, 158, 11, 0.22)",
    display: "flex",
    alignItems: "center",
    gap: "18px",
    transition: "transform 0.3s ease",
  },
  star3DOrb: {
    width: "64px",
    height: "64px",
    borderRadius: "20px",
    background:
      "linear-gradient(135deg, #fde047 0%, #eab308 55%, #b45309 100%)",
    color: "#451a03",
    fontSize: "34px",
    fontWeight: "900",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    boxShadow:
      "0 8px 0 #92400e, 0 14px 24px rgba(180, 83, 9, 0.35), inset 0 2px 6px rgba(255,255,255,0.8)",
  },
  star3DTitle: {
    fontSize: "11px",
    fontWeight: "800",
    color: "#92400e",
    letterSpacing: "0.8px",
  },
  star3DCount: {
    fontSize: "26px",
    fontWeight: "900",
    color: "#78350f",
    lineHeight: 1.2,
    marginTop: "2px",
  },
  star3DSub: {
    fontSize: "13px",
    fontWeight: "700",
    color: "#b45309",
  },
  star3DMeta: {
    fontSize: "12px",
    color: "#92400e",
    fontWeight: "600",
    marginTop: "4px",
  },
  main: {
    padding: "28px 24px",
    maxWidth: "980px",
    margin: "0 auto",
  },
  tabs: {
    display: "flex",
    gap: "12px",
    marginBottom: "20px",
    background: "#eaecee",
    padding: "8px",
    borderRadius: "18px",
    border: "1px solid #d5dbdb",
  },
  tab: {
    flex: 1,
    padding: "13px",
    background: "transparent",
    border: "none",
    color: "#566573",
    fontSize: "14px",
    fontWeight: "700",
    cursor: "pointer",
    borderRadius: "14px",
    transition: "all 0.2s ease",
  },
  activeTab: {
    flex: 1,
    padding: "13px",
    background: "linear-gradient(135deg, #8e44ad, #512e5f)",
    border: "none",
    color: "#ffffff",
    fontSize: "14px",
    fontWeight: "800",
    borderRadius: "14px",
    boxShadow: "0 6px 20px rgba(142, 68, 173, 0.3)",
  },
  addFolderBar: {
    display: "flex",
    gap: "10px",
    marginBottom: "24px",
    flexWrap: "wrap",
  },
  addFolderInputWrap: {
    flex: 1,
    minWidth: "220px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    background: "#ffffff",
    padding: "10px 14px",
    borderRadius: "14px",
    border: "1.5px solid #d7bde2",
  },
  addFolderInput: {
    flex: 1,
    border: "none",
    outline: "none",
    fontSize: "14px",
    color: "#2c3e50",
    background: "transparent",
  },
  btnAddFolder: {
    padding: "11px 18px",
    borderRadius: "14px",
    border: "none",
    background: "linear-gradient(135deg, #8e44ad, #6c3483)",
    color: "#ffffff",
    fontWeight: "800",
    fontSize: "13px",
    cursor: "pointer",
  },
  recentTopSection: {
    background: "#ffffff",
    borderRadius: "24px",
    padding: "20px",
    marginBottom: "24px",
    border: "2px solid #22c55e",
    boxShadow: "0 10px 26px rgba(34, 197, 94, 0.12)",
  },
  recentTopHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px",
    flexWrap: "wrap",
    gap: "8px",
  },
  recentTopBadge: {
    fontSize: "12px",
    fontWeight: "800",
    color: "#166534",
    background: "#dcfce7",
    padding: "5px 12px",
    borderRadius: "999px",
  },
  recentTopCount: {
    fontSize: "12px",
    fontWeight: "800",
    color: "#15803d",
  },
  activeDeadlineTag: {
    fontSize: "11px",
    fontWeight: "800",
    color: "#166534",
    background: "#dcfce7",
    padding: "4px 10px",
    borderRadius: "999px",
  },
  section: {
    marginBottom: "30px",
  },
  taskCard(done, late, isUpcomingActive) {
    return {
      background: "#ffffff",
      borderRadius: "22px",
      padding: "24px",
      marginTop: "14px",
      border: isUpcomingActive
        ? "2px solid #4ade80"
        : late
        ? "2px solid #8e44ad"
        : "2px solid #fcf3cf",
      boxShadow: "0 10px 26px rgba(142, 68, 173, 0.08)",
      transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
    };
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "16px",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap",
  },
  subjectPill: {
    background: "#fef9e7",
    color: "#d68910",
    padding: "7px 14px",
    borderRadius: "12px",
    fontSize: "12px",
    fontWeight: "800",
    border: "1px solid #f9e79f",
  },
  statusBadge(done, expired) {
    return {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      fontSize: "12px",
      fontWeight: "800",
      color: done ? "#27ae60" : expired ? "#c0392b" : "#d68910",
    };
  },
  taskTitle: {
    margin: "0 0 18px 0",
    fontSize: "18px",
    fontWeight: "800",
    color: "#2c3e50",
    lineHeight: "1.4",
  },
  infoGrid: {
    display: "flex",
    gap: "32px",
    marginBottom: "18px",
    flexWrap: "wrap",
  },
  infoItem: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  infoLabel: {
    fontSize: "10px",
    color: "#7f8c8d",
    fontWeight: "800",
    letterSpacing: "0.8px",
    textTransform: "uppercase",
  },
  infoValue: {
    fontSize: "14px",
    fontWeight: "700",
    color: "#2c3e50",
  },
  divider: {
    height: "1px",
    background: "#f4ecf7",
    margin: "0 0 18px 0",
  },
  actionRow: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  btnSecondary: {
    background: "#f4ecf7",
    color: "#6c3483",
    padding: "13px",
    border: "1px solid #d7bde2",
    borderRadius: "14px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "700",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
  },
  btnSubmit(late) {
    return {
      background: late
        ? "linear-gradient(135deg, #8e44ad, #512e5f)"
        : "linear-gradient(135deg, #f1c40f, #e67e22)",
      color: "#fff",
      padding: "14px",
      border: "none",
      borderRadius: "14px",
      fontWeight: "800",
      cursor: "pointer",
      fontSize: "15px",
      boxShadow: "0 8px 20px rgba(241, 196, 15, 0.3)",
    };
  },
  btnDisabled: {
    background: "#fef9e7",
    color: "#f1c40f",
    padding: "14px",
    borderRadius: "14px",
    border: "none",
    cursor: "not-allowed",
    fontWeight: "700",
  },
  btnSuccess: {
    background: "linear-gradient(135deg, #27ae60, #1e8449)",
    color: "#fff",
    padding: "14px",
    borderRadius: "14px",
    border: "none",
    fontWeight: "800",
    cursor: "pointer",
    boxShadow: "0 6px 18px rgba(39, 174, 96, 0.25)",
  },
  btnDelete: {
    background: "transparent",
    border: "1px solid #e74c3c",
    color: "#c0392b",
    padding: "11px",
    borderRadius: "12px",
    fontSize: "12px",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    fontWeight: "700",
  },
  btnFocus: {
    background: "none",
    border: "none",
    color: "#8e44ad",
    fontSize: "13px",
    fontWeight: "800",
    cursor: "pointer",
    textAlign: "center",
  },
  uploadZone: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  fileLabel: {
    cursor: "pointer",
  },
  fileDummy: {
    background: "#fef9e7",
    border: "2px dashed #f1c40f",
    padding: "16px",
    borderRadius: "14px",
    textAlign: "center",
    color: "#d68910",
    fontSize: "14px",
    fontWeight: "700",
  },
  lockoutMsg: {
    padding: "14px",
    background: "#f4ecf7",
    color: "#8e44ad",
    borderRadius: "14px",
    fontSize: "13px",
    textAlign: "center",
    border: "2px solid #d7bde2",
    fontWeight: "800",
  },
  submissionBox: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  scoreContainer: {
    background: "linear-gradient(135deg, #fef9e7, #fdf2e9)",
    padding: "16px",
    borderRadius: "16px",
    border: "2px solid #f9e79f",
    textAlign: "center",
  },
  scoreText: {
    fontSize: "15px",
    fontWeight: "800",
    color: "#b45309",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    marginBottom: "6px",
  },
  stars: {
    fontSize: "24px",
    letterSpacing: "3px",
  },
  pendingReview: {
    textAlign: "center",
    fontSize: "13px",
    color: "#d68910",
    fontStyle: "italic",
    padding: "8px",
    fontWeight: "700",
  },
  accordion: {
    background: "#ffffff",
    borderRadius: "20px",
    border: "2px solid #d7bde2",
    marginBottom: "14px",
    overflow: "hidden",
    boxShadow: "0 6px 18px rgba(142, 68, 173, 0.07)",
  },
  accordionHeader: {
    padding: "18px 22px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    cursor: "pointer",
    fontWeight: "800",
    color: "#2c3e50",
    fontSize: "15px",
  },
  countBadge: {
    background: "#f4ecf7",
    color: "#8e44ad",
    padding: "4px 12px",
    borderRadius: "10px",
    fontSize: "12px",
    marginLeft: "8px",
    border: "1px solid #d7bde2",
    fontWeight: "800",
  },
  accordionContent: {
    padding: "0 18px 18px",
  },
  emptyFolderText: {
    padding: "18px",
    textAlign: "center",
    color: "#7f8c8d",
    fontSize: "14px",
    fontWeight: "600",
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    width: "100vw",
    height: "100vh",
    background: "rgba(44, 22, 84, 0.85)",
    backdropFilter: "blur(8px)",
    zIndex: 9999,
    padding: "20px",
    display: "flex",
    flexDirection: "column",
  },
  modalContent: {
    maxWidth: "580px",
    margin: "auto",
    width: "100%",
  },
  btnCloseModal: {
    background: "#f1c40f",
    color: "#2c1654",
    border: "none",
    padding: "12px 24px",
    borderRadius: "14px",
    cursor: "pointer",
    marginBottom: "20px",
    fontWeight: "800",
    alignSelf: "center",
  },
  fullView: {
    background: "#ffffff",
    padding: "30px",
    borderRadius: "28px",
    border: "3px solid #8e44ad",
  },
  loaderContainer: {
    textAlign: "center",
    padding: "100px 0",
  },
  spinner: {
    width: "42px",
    height: "42px",
    border: "5px solid #f4ecf7",
    borderTopColor: "#8e44ad",
    borderRadius: "50%",
    margin: "0 auto",
    animation: "spin 1s linear infinite",
  },
  emptyState: {
    textAlign: "center",
    padding: "60px 0",
    color: "#8e44ad",
    fontSize: "15px",
  },
  footer: {
    textAlign: "center",
    fontSize: "12px",
    color: "#7f8c8d",
    letterSpacing: "0.4px",
    marginTop: "30px",
    fontWeight: "700",
  },
};

// GLOBAL ANIMATIONS & 3D STAR EFFECTS
if (
  typeof document !== "undefined" &&
  !document.getElementById("student-page-3d-styles")
) {
  const sheet = document.createElement("style");
  sheet.id = "student-page-3d-styles";
  sheet.innerText = `
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes fadeInSlide {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes pulseGlow {
      0% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0.6); }
      70% { box-shadow: 0 0 0 14px rgba(241, 196, 15, 0); }
      100% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0); }
    }
    @keyframes rocketFloat {
      0%, 100% { transform: translateY(0) rotate(0deg); }
      50% { transform: translateY(-5px) rotate(6deg); }
    }
    @keyframes modalPop {
      from { opacity: 0; transform: scale(0.94); }
      to { opacity: 1; transform: scale(1); }
    }
    @keyframes bulbPulse {
      0%, 100% { transform: scale(1); opacity: 0.85; }
      50% { transform: scale(1.1); opacity: 1; }
    }
    @keyframes star3DFloat {
      0%, 100% { transform: perspective(400px) rotateY(-12deg) rotateX(8deg) translateY(0px); }
      50% { transform: perspective(400px) rotateY(14deg) rotateX(-6deg) translateY(-4px); }
    }

    .star-3d-orb {
      animation: star3DFloat 3.2s ease-in-out infinite;
    }
    .star-3d-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: linear-gradient(135deg, #fde047, #d97706);
      color: #451a03;
      font-size: 14px;
      font-weight: 900;
      box-shadow: 0 3px 0 #92400e, 0 4px 10px rgba(217, 119, 6, 0.35);
    }
    .fade-slide-in {
      animation: fadeInSlide 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .page-fade-in {
      animation: fadeInSlide 0.45s ease-out forwards;
    }
    .pulse-glow {
      animation: pulseGlow 2.5s infinite;
    }
    .rocket-bounce {
      animation: rocketFloat 2s ease-in-out infinite;
    }
    .modal-pop-anim {
      animation: modalPop 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .bulb-glow {
      animation: bulbPulse 2s ease-in-out infinite;
    }
    .hover-btn-scale:hover {
      transform: translateY(-2px) scale(1.015);
      filter: brightness(1.06);
    }
    .hover-btn-scale:active {
      transform: translateY(1px) scale(0.98);
    }
    .hover-card-effect:hover {
      transform: translateY(-3px);
      box-shadow: 0 16px 36px rgba(142, 68, 173, 0.16) !important;
    }
    body { margin: 0; padding: 0; background-color: #f9f5ff; }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  `;
  document.head.appendChild(sheet);
}