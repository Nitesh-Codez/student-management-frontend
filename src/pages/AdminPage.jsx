import React, { useEffect, useState, useCallback } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import api from "../services/api";

const DEFAULT_SUBJECTS = [
  "Math",
  "English",
  "Hindi",
  "SST",
  "Science",
  "Chemistry",
];

const DEFAULT_SESSIONS = ["2025-26", "2026-27", "2027-28"];

const parseUserObject = () => {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const getSessionFromUser = () => {
  const userObj = parseUserObject();
  if (userObj?.session && String(userObj.session).trim()) {
    return String(userObj.session).trim();
  }
  const fallback =
    localStorage.getItem("academicSession") || localStorage.getItem("session");
  if (fallback && String(fallback).trim()) {
    return String(fallback).trim();
  }
  return "2026-27";
};

const getAvailableSessionsList = (activeSession) => {
  const userObj = parseUserObject();

  try {
    const saved = JSON.parse(
      localStorage.getItem("academicSessionsList") || "null"
    );
    if (Array.isArray(saved)) {
      const customOnly = new Set();
      saved.forEach((s) => {
        if (s && String(s).trim()) customOnly.add(String(s).trim());
      });
      if (userObj?.session && String(userObj.session).trim()) {
        customOnly.add(String(userObj.session).trim());
      }
      if (activeSession && String(activeSession).trim()) {
        customOnly.add(String(activeSession).trim());
      }
      return Array.from(customOnly);
    }
  } catch {
    // ignore storage parse error
  }

  const set = new Set(DEFAULT_SESSIONS);
  if (userObj?.session && String(userObj.session).trim()) {
    set.add(String(userObj.session).trim());
  }
  if (activeSession && String(activeSession).trim()) {
    set.add(String(activeSession).trim());
  }
  return Array.from(set);
};

const saveSessionsListToStorage = (list) => {
  try {
    localStorage.setItem("academicSessionsList", JSON.stringify(list));
  } catch {
    // ignore storage error
  }
};

const syncSessionToUserObject = (sessionValue) => {
  try {
    const userObj = parseUserObject();
    const updatedUser = { ...userObj, session: sessionValue };
    localStorage.setItem("user", JSON.stringify(updatedUser));
    localStorage.setItem("academicSession", sessionValue);
    localStorage.setItem("session", sessionValue);
  } catch {
    // ignore storage error
  }
};

export default function AdminPage() {
  const initialSession = getSessionFromUser();

  const [sessionList, setSessionList] = useState(() =>
    getAvailableSessionsList(initialSession)
  );
  const [academicSession, setAcademicSession] = useState(initialSession);
  const [newSessionInput, setNewSessionInput] = useState("");

  const [file, setFile] = useState(null);
  const [uploadClass, setUploadClass] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [deadline, setDeadline] = useState("");

  const [viewClass, setViewClass] = useState("");
  const [classTasks, setClassTasks] = useState([]);
  const [taskSubmissions, setTaskSubmissions] = useState({});
  const [expandedTaskKey, setExpandedTaskKey] = useState(null);
  const [classes, setClasses] = useState([]);
  const [subjectsByClass, setSubjectsByClass] = useState({});
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingClassData, setIsLoadingClassData] = useState(false);

  // PDF Date Filter state
  const [filterDate, setFilterDate] = useState("");

  // Assignment Edit state
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editClass, setEditClass] = useState("");
  const [editDeadline, setEditDeadline] = useState("");
  const [editSession, setEditSession] = useState(initialSession);
  const [editFile, setEditFile] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // Profile photo states
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);

  useEffect(() => {
    syncSessionToUserObject(academicSession);
    saveSessionsListToStorage(sessionList);
  }, []);

  const handleSelectSession = (nextSession) => {
    const clean = String(nextSession || "").trim();
    if (!clean) return;
    setAcademicSession(clean);
    setEditSession(clean);
    syncSessionToUserObject(clean);
  };

  const handleAddSession = (e) => {
    e.preventDefault();
    const clean = newSessionInput.trim();
    if (!clean) {
      return alert("Please enter a session name (e.g. 2028-29).");
    }

    setSessionList((prev) => {
      const updated = prev.includes(clean) ? prev : [...prev, clean];
      saveSessionsListToStorage(updated);
      return updated;
    });

    handleSelectSession(clean);
    setNewSessionInput("");
  };

  const handleDeleteSelectedSession = () => {
    if (!academicSession) return;

    if (sessionList.length <= 1) {
      return alert("At least one session must remain in the list.");
    }

    const ok = window.confirm(
      `Are you sure you want to delete session "${academicSession}"?`
    );
    if (!ok) return;

    const remaining = sessionList.filter((s) => s !== academicSession);
    const nextActive = remaining[0] || "2026-27";

    setSessionList(remaining);
    saveSessionsListToStorage(remaining);

    setAcademicSession(nextActive);
    setEditSession(nextActive);
    syncSessionToUserObject(nextActive);
  };

  useEffect(() => {
    api
      .get("/api/new-marks/classes")
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.classes)) {
          setClasses(res.data.classes);
          const map = {};
          res.data.classes.forEach((c) => {
            map[c.class] = DEFAULT_SUBJECTS;
          });
          setSubjectsByClass(map);
        }
      })
      .catch((err) => console.error("Error fetching classes:", err));

    api
      .get("/api/students")
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.students)) {
          setStudents(res.data.students);
        }
      })
      .catch((err) => console.error("Error fetching students:", err));
  }, []);

  const loadClassAssignmentsAndSubmissions = useCallback(
    async (targetClass) => {
      if (!targetClass) {
        setClassTasks([]);
        setTaskSubmissions({});
        setExpandedTaskKey(null);
        setFilterDate("");
        return;
      }

      setIsLoadingClassData(true);
      try {
        const taskRes = await api.get(
          `/api/assignments/admin/tasks/${encodeURIComponent(targetClass)}`,
          { params: { session: academicSession } }
        );
        const tasksList =
          taskRes.data?.success && Array.isArray(taskRes.data.tasks)
            ? taskRes.data.tasks
            : [];
        setClassTasks(tasksList);

        const subsMap = {};
        await Promise.all(
          tasksList.map(async (task) => {
            const title = task.task_title || task.title || "Untitled Task";
            try {
              const subRes = await api.get(
                `/api/assignments/admin/submissions/${encodeURIComponent(
                  title
                )}?class=${encodeURIComponent(
                  targetClass
                )}&session=${encodeURIComponent(academicSession)}`
              );
              subsMap[title] =
                subRes.data?.success && Array.isArray(subRes.data.submissions)
                  ? subRes.data.submissions
                  : [];
            } catch {
              subsMap[title] = [];
            }
          })
        );
        setTaskSubmissions(subsMap);
      } catch (err) {
        console.error("Error loading class assignments:", err);
        setClassTasks([]);
        setTaskSubmissions({});
      } finally {
        setIsLoadingClassData(false);
      }
    },
    [academicSession]
  );

  useEffect(() => {
    loadClassAssignmentsAndSubmissions(viewClass);
  }, [viewClass, loadClassAssignmentsAndSubmissions]);

  const resolveAssignmentId = (taskObj) => {
    return taskObj?.id ?? taskObj?.assignment_id ?? taskObj?.task_id ?? null;
  };

  const toggleSeeSubmissions = (taskKey) => {
    setExpandedTaskKey((prev) => (prev === taskKey ? null : taskKey));
  };

  // ================= UPLOAD NEW ASSIGNMENT =================
  const handleSubmit = async () => {
    if (!file || !uploadClass || !taskTitle.trim() || !subject || !deadline) {
      return alert("All fields and reference file are required!");
    }

    setIsUploading(true);
    const storedUser = parseUserObject();

    const formData = new FormData();
    formData.append("file", file);
    if (storedUser?.id) formData.append("uploader_id", storedUser.id);
    formData.append("uploader_role", "admin");
    formData.append("session", academicSession);
    formData.append("task_title", taskTitle.trim());
    formData.append("subject", subject);
    formData.append("class", uploadClass);
    formData.append("deadline", new Date(deadline).toISOString());

    try {
      const res = await api.post("/api/assignments/admin/upload", formData);
      if (res.data?.success) {
        alert(`Assignment Published for Session ${academicSession}!`);
        const targetAfterUpload = viewClass || uploadClass;
        setFile(null);
        setTaskTitle("");
        setSubject("");
        setUploadClass("");
        setDeadline("");
        if (viewClass) {
          await loadClassAssignmentsAndSubmissions(viewClass);
        } else if (targetAfterUpload) {
          setViewClass(targetAfterUpload);
        }
      } else {
        alert(res.data?.message || "Upload Failed");
      }
    } catch (err) {
      console.error("Upload error:", err.response?.data || err);
      alert(
        err.response?.data?.message ||
          "Server error while publishing assignment."
      );
    } finally {
      setIsUploading(false);
    }
  };

  // ================= EDIT ASSIGNMENT =================
  const startEditingAssignment = (taskObj, taskTitleKey) => {
    const subs = taskSubmissions[taskTitleKey] || [];
    const assignmentId = resolveAssignmentId(taskObj);
    const rawDeadline = taskObj?.deadline || subs[0]?.deadline || "";
    const formattedLocal = rawDeadline
      ? new Date(rawDeadline).toISOString().slice(0, 16)
      : "";

    setEditingAssignment({
      id: assignmentId,
      originalTitle: taskTitleKey,
    });
    setEditTitle(taskObj?.task_title || taskTitleKey);
    setEditSubject(taskObj?.subject || subs[0]?.subject || "");
    setEditClass(taskObj?.class || viewClass);
    setEditSession(taskObj?.session || academicSession);
    setEditDeadline(formattedLocal);
    setEditFile(null);
  };

  const handleEditSubmit = async () => {
    if (!editingAssignment) return;
    if (!editingAssignment.id) {
      return alert(
        "Assignment ID missing. Check /api/assignments/admin/tasks response for id/assignment_id."
      );
    }
    if (!editTitle.trim() || !editSubject || !editClass || !editDeadline) {
      return alert("Title, subject, class, and deadline are required!");
    }

    setIsEditing(true);
    const formData = new FormData();
    formData.append("task_title", editTitle.trim());
    formData.append("subject", editSubject);
    formData.append("class", editClass);
    formData.append("session", editSession || academicSession);
    formData.append("deadline", new Date(editDeadline).toISOString());

    if (editFile) {
      formData.append("file", editFile);
    }

    try {
      const res = await api.put(
        `/api/assignments/admin/assignment/${editingAssignment.id}`,
        formData
      );
      if (res.data?.success !== false) {
        alert("Assignment updated successfully!");
        setEditingAssignment(null);
        setEditFile(null);
        await loadClassAssignmentsAndSubmissions(viewClass);
      } else {
        alert(res.data?.message || "Update failed");
      }
    } catch (err) {
      console.error("Edit assignment error:", err.response?.data || err);
      alert(
        err.response?.data?.message ||
          "Server error during assignment update"
      );
    } finally {
      setIsEditing(false);
    }
  };

  // ================= DELETE ASSIGNMENT =================
  const handleDeleteAssignment = async (taskObj, taskTitleKey) => {
    const assignmentId = resolveAssignmentId(taskObj);

    if (!assignmentId) {
      return alert("Assignment ID not found for deletion.");
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete "${taskTitleKey}"?`
    );
    if (!confirmed) return;

    setDeletingId(assignmentId);
    try {
      const res = await api.delete(`/api/assignments/${assignmentId}`);
      if (res.data?.success !== false) {
        alert("Assignment deleted successfully!");
        if (editingAssignment?.id === assignmentId) {
          setEditingAssignment(null);
        }
        if (expandedTaskKey === taskTitleKey) {
          setExpandedTaskKey(null);
        }
        await loadClassAssignmentsAndSubmissions(viewClass);
      } else {
        alert(res.data?.message || "Delete failed");
      }
    } catch (err) {
      console.error("Delete assignment error:", err.response?.data || err);
      alert(err.response?.data?.message || "Failed to delete assignment.");
    } finally {
      setDeletingId(null);
    }
  };

  // ================= DELETE SINGLE SUBMISSION =================
  const handleDeleteSubmission = async (submissionId) => {
    if (
      !window.confirm(
        "Are you sure you want to remove this submission record?"
      )
    )
      return;
    try {
      const res = await api.delete(`/api/assignments/${submissionId}`);
      if (res.data?.success !== false) {
        alert("Submission record removed successfully");
        await loadClassAssignmentsAndSubmissions(viewClass);
      } else {
        alert(res.data?.message || "Operation failed");
      }
    } catch (err) {
      console.error("Delete submission error:", err);
      alert("Operation failed");
    }
  };

  // ================= HANDLE RATING (YELLOW STAR FILL) =================
  const handleRating = async (submissionId, value) => {
    try {
      const res = await api.put(`/api/assignments/rating/${submissionId}`, {
        rating: value,
      });
      if (res.data?.success) {
        setTaskSubmissions((prev) => {
          const next = { ...prev };
          for (const taskKey of Object.keys(next)) {
            next[taskKey] = next[taskKey].map((s) =>
              s.id === submissionId
                ? { ...s, rating: value, grading_status: "GRADED" }
                : s
            );
          }
          return next;
        });
      }
    } catch (err) {
      console.error("Rating error:", err);
    }
  };

  // ================= HANDLE PROFILE PHOTO =================
  const handlePhotoUpload = async () => {
    if (!selectedStudent || !photoFile)
      return alert("Select a student and photo file!");
    setIsPhotoUploading(true);
    const formData = new FormData();
    formData.append("photo", photoFile);

    try {
      const res = await api.post(
        `/api/students/${selectedStudent}/profile-photo`,
        formData
      );
      if (res.data?.success) {
        alert("Profile photograph updated!");
        const studentIdNum = parseInt(selectedStudent, 10);
        setStudents((prev) =>
          prev.map((s) =>
            s.id === studentIdNum
              ? { ...s, profile_photo: res.data.profile_photo }
              : s
          )
        );
        setPhotoFile(null);
      } else {
        alert("Upload failed");
      }
    } catch {
      alert("Server error");
    } finally {
      setIsPhotoUploading(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "N/A";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return "N/A";
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const sanitizeText = (text) => {
    if (!text) return "";
    return String(text)
      .replace(/[^\x00-\x7F]/g, "")
      .replace(/[^\w\s.,()-]/gi, "")
      .trim();
  };

  const mergedTasks = (() => {
    const map = new Map();
    classTasks.forEach((t) => {
      const title = t.task_title || t.title || "Untitled Task";
      map.set(title, {
        taskObj: t,
        title,
        subs: taskSubmissions[title] || [],
      });
    });
    Object.entries(taskSubmissions).forEach(([title, subs]) => {
      if (!map.has(title)) {
        map.set(title, {
          taskObj: subs[0] || { task_title: title },
          title,
          subs,
        });
      }
    });
    return Array.from(map.values());
  })();

  // ================= EXPORT PDF REPORT =================
  const exportAllPDF = () => {
    const doc = new jsPDF();
    const primaryColor = [30, 41, 59];

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(...primaryColor);
    doc.text(
      `Academic Submission Report - Class ${viewClass} (${academicSession})`,
      14,
      20
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Session: ${academicSession} | Filter: ${
        filterDate
          ? `From ${new Date(filterDate).toLocaleString("en-IN")} onwards`
          : "All Assigned Tasks"
      }`,
      14,
      27
    );
    doc.text(`Generated On: ${new Date().toLocaleString("en-IN")}`, 14, 33);

    let startY = 42;

    const filteredEntries = mergedTasks.filter(({ subs }) => {
      if (!filterDate) return true;
      const filterTime = new Date(filterDate).getTime();
      const hasMatchingSub = subs.some(
        (s) => new Date(s.uploaded_at).getTime() >= filterTime
      );
      const hasMatchingDeadline = subs.some(
        (s) => s.deadline && new Date(s.deadline).getTime() >= filterTime
      );
      return hasMatchingSub || hasMatchingDeadline || subs.length === 0;
    });

    if (filteredEntries.length === 0) {
      alert("No assignments match the selected date filter.");
      return;
    }

    filteredEntries.forEach(({ title: task, subs }, index) => {
      const validSubs = subs.filter((s) => {
        if (!filterDate) return true;
        const filterTime = new Date(filterDate).getTime();
        return (
          new Date(s.uploaded_at).getTime() >= filterTime ||
          (s.deadline && new Date(s.deadline).getTime() >= filterTime)
        );
      });

      const cleanTaskTitle = sanitizeText(task) || task;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(30, 41, 59);
      doc.text(`Assignment: ${cleanTaskTitle}`, 14, startY);

      const tableColumn = [
        "Student Name",
        "Submission Timestamp",
        "Deadline",
        "Status",
        "Evaluation Rating",
      ];
      const tableRows = [];

      if (validSubs.length === 0) {
        tableRows.push([
          "No Submissions in this timeframe",
          "-",
          "-",
          "Pending",
          "-",
        ]);
      } else {
        validSubs.forEach((s) => {
          const isLate =
            s.deadline && new Date(s.uploaded_at) > new Date(s.deadline);
          const status = isLate ? "Late Submission" : "On Time";
          const rating = s.rating
            ? `${s.rating} / 5 Stars`
            : "Pending Evaluation";

          tableRows.push([
            sanitizeText(s.student_name) || s.student_name,
            formatDate(s.uploaded_at),
            formatDate(s.deadline),
            status,
            rating,
          ]);
        });
      }

      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: startY + 4,
        theme: "grid",
        headStyles: {
          fillColor: primaryColor,
          fontStyle: "bold",
          textColor: [255, 255, 255],
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        styles: {
          fontSize: 9,
          cellPadding: 5,
          textColor: [30, 41, 59],
        },
      });

      startY = doc.lastAutoTable.finalY + 12;

      if (startY > 270 && index < filteredEntries.length - 1) {
        doc.addPage();
        startY = 20;
      }
    });

    doc.save(`Class_${viewClass}_${academicSession}_Assignments_Report.pdf`);
  };

  return (
    <div style={ui.pageWrapper}>
      <style>{`
        @media (max-width: 960px) {
          .admin-main-grid {
            grid-template-columns: 1fr !important;
            padding: 14px !important;
            gap: 16px !important;
          }
          .admin-header {
            padding: 16px !important;
          }
          .admin-header-inner {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 12px !important;
          }
          .admin-session-bar {
            flex-direction: column !important;
            align-items: stretch !important;
          }
          .admin-flex-between {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 10px !important;
          }
          .admin-report-toolbar {
            flex-direction: column !important;
            align-items: stretch !important;
          }
          .admin-folder-top {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 10px !important;
          }
          .admin-edit-row {
            flex-direction: column !important;
          }
        }
      `}</style>

      {/* Top Academic Header */}
      <div style={ui.header} className="admin-header">
        <div style={ui.headerInner} className="admin-header-inner">
          <div>
            <h1 style={ui.title}>
              Academic{" "}
              <span style={{ fontWeight: "400", color: "#475569" }}>
                Workspace
              </span>
            </h1>
            <p style={ui.subtitle}>
              Assignment Folders, Student Submissions &amp; Star Grading •
              Session: <strong>{academicSession}</strong>
            </p>
          </div>
          <div style={ui.badge}>Faculty Access</div>
        </div>

        {/* AVAILABLE SESSIONS DROPDOWN + ADD + DELETE SESSION */}
        <div style={ui.sessionBar} className="admin-session-bar">
          <div style={ui.sessionSelectGroup}>
            <label htmlFor="sessionDropdown" style={ui.sessionLabel}>
              Available Sessions:
            </label>
            <select
              id="sessionDropdown"
              value={academicSession}
              onChange={(e) => handleSelectSession(e.target.value)}
              style={ui.sessionSelect}
            >
              {sessionList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDeleteSelectedSession}
              style={ui.btnDeleteSession}
              title="Delete selected session"
            >
              Delete Session
            </button>
          </div>

          <form onSubmit={handleAddSession} style={ui.addSessionForm}>
            <input
              type="text"
              placeholder="New session (e.g. 2028-29)"
              value={newSessionInput}
              onChange={(e) => setNewSessionInput(e.target.value)}
              style={ui.sessionInput}
            />
            <button type="submit" style={ui.btnAddSession}>
              + Add Session
            </button>
          </form>
        </div>
      </div>

      <div style={ui.mainGrid} className="admin-main-grid">
        {/* Left Column: Management Panels */}
        <div style={ui.leftColumn}>
          {/* Publish Assignment Card */}
          <div style={ui.card}>
            <div style={ui.cardHeader}>
              <h2 style={ui.cardTitle}>Upload Assignment</h2>
            </div>
            <div style={ui.formGroup}>
              <div>
                <label style={ui.label}>Assignment Title</label>
                <input
                  style={ui.input}
                  placeholder="e.g. Weekly Problem Set 3"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={ui.label}>Class</label>
                  <select
                    style={ui.input}
                    value={uploadClass}
                    onChange={(e) => {
                      setUploadClass(e.target.value);
                      setSubject("");
                    }}
                  >
                    <option value="">Select Class</option>
                    {classes.map((c) => (
                      <option key={c.class} value={c.class}>
                        {c.class}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label style={ui.label}>Subject</label>
                  <select
                    style={ui.input}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    disabled={!uploadClass}
                  >
                    <option value="">Select Subject</option>
                    {(subjectsByClass[uploadClass] || DEFAULT_SUBJECTS).map(
                      (s, i) => (
                        <option key={i} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label style={ui.label}>Submission Deadline</label>
                <input
                  type="datetime-local"
                  style={ui.input}
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>

              <div>
                <label style={ui.label}>Reference Material / Document</label>
                <input
                  type="file"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  style={ui.fileInput}
                />
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                style={ui.btnPrimary}
                disabled={isUploading}
              >
                {isUploading
                  ? "Uploading...."
                  : `Upload`}
              </button>
            </div>
          </div>

          {/* Student Profile Photograph Card */}
          <div style={ui.card}>
            <div style={ui.cardHeader}>
              <h2 style={ui.cardTitle}>Student Profile Photograph</h2>
            </div>
            <div style={ui.formGroup}>
              <div>
                <label style={ui.label}>Select Student</label>
                <select
                  style={ui.input}
                  value={selectedStudent}
                  onChange={(e) => setSelectedStudent(e.target.value)}
                >
                  <option value="">Select Student</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.class})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={ui.label}>Photograph File</label>
                <input
                  type="file"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                  style={ui.fileInput}
                />
              </div>

              <button
                type="button"
                onClick={handlePhotoUpload}
                style={ui.btnSecondary}
                disabled={isPhotoUploading}
              >
                {isPhotoUploading ? "Updating..." : "Update Photograph"}
              </button>

              {selectedStudent && (
                <div style={{ marginTop: 12, textAlign: "center" }}>
                  {students.find(
                    (s) => s.id === parseInt(selectedStudent, 10)
                  )?.profile_photo ? (
                    <img
                      src={
                        students.find(
                          (s) => s.id === parseInt(selectedStudent, 10)
                        ).profile_photo
                      }
                      alt="Student Profile"
                      style={{
                        width: 76,
                        height: 76,
                        borderRadius: "50%",
                        objectFit: "cover",
                        border: "2px solid #334155",
                        margin: "0 auto",
                      }}
                    />
                  ) : (
                    <p
                      style={{
                        color: "#94A3B8",
                        fontSize: 13,
                        fontStyle: "italic",
                      }}
                    >
                      No photograph on file
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Assignment Folders & Submissions Table */}
        <div style={ui.rightColumn}>
          <div style={ui.card}>
            <div style={ui.flexBetween} className="admin-flex-between">
              <div>
                <h2 style={ui.cardTitle}>Assignment Folders &amp; Submissions</h2>
                <p
                  style={{
                    fontSize: 12,
                    color: "#64748B",
                    margin: "2px 0 0 0",
                  }}
                >
                  Session: <strong>{academicSession}</strong> • Open any
                  assignment folder to view submissions and grade stars.
                </p>
              </div>
              <select
                style={ui.miniSelect}
                value={viewClass}
                onChange={(e) => setViewClass(e.target.value)}
              >
                <option value="">-- Select Class Section --</option>
                {classes.map((c) => (
                  <option key={c.class} value={c.class}>
                    {c.class}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtered PDF Report Toolbar */}
            {viewClass && (
              <div style={ui.reportToolbar} className="admin-report-toolbar">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    flex: 1,
                  }}
                >
                  <label
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#475569",
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Filter Date:
                  </label>
                  <input
                    type="datetime-local"
                    style={{ ...ui.input, padding: "6px 10px", fontSize: 13 }}
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                  />
                  {filterDate && (
                    <button
                      type="button"
                      onClick={() => setFilterDate("")}
                      style={ui.btnClearFilter}
                      title="Reset Filter"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={exportAllPDF}
                  style={ui.btnExportReport}
                >
                  Download Filtered PDF
                </button>
              </div>
            )}

            {/* Edit Assignment Panel */}
            {editingAssignment && (
              <div style={ui.editBox}>
                <h4
                  style={{
                    margin: "0 0 12px 0",
                    color: "#0F172A",
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  Edit Assignment: {editingAssignment.originalTitle}
                </h4>
                <div
                  style={{ display: "flex", gap: 12, marginBottom: 10 }}
                  className="admin-edit-row"
                >
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>Assignment Title</label>
                    <input
                      type="text"
                      style={ui.input}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>Class</label>
                    <select
                      style={ui.input}
                      value={editClass}
                      onChange={(e) => setEditClass(e.target.value)}
                    >
                      <option value="">Select Class</option>
                      {classes.map((c) => (
                        <option key={c.class} value={c.class}>
                          {c.class}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>Subject</label>
                    <select
                      style={ui.input}
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                    >
                      <option value="">Select Subject</option>
                      {(
                        subjectsByClass[editClass] ||
                        subjectsByClass[viewClass] ||
                        DEFAULT_SUBJECTS
                      ).map((s, i) => (
                        <option key={i} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>Session</label>
                    <select
                      style={ui.input}
                      value={editSession}
                      onChange={(e) => setEditSession(e.target.value)}
                    >
                      {sessionList.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div
                  style={{ display: "flex", gap: 12, marginBottom: 12 }}
                  className="admin-edit-row"
                >
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>Deadline</label>
                    <input
                      type="datetime-local"
                      style={ui.input}
                      value={editDeadline}
                      onChange={(e) => setEditDeadline(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={ui.label}>New PDF / File (Optional)</label>
                    <input
                      type="file"
                      onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                      style={ui.fileInput}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleEditSubmit}
                    style={ui.btnPrimary}
                    disabled={isEditing}
                  >
                    {isEditing ? "Saving..." : "Save Changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAssignment(null);
                      setEditFile(null);
                    }}
                    style={ui.btnDangerOutline}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div style={ui.scrollArea}>
              {!viewClass ? (
                <div style={ui.emptyState}>
                  <div
                    style={{ fontWeight: 700, color: "#334155", fontSize: 15 }}
                  >
                    No Class Section Selected
                  </div>
                  <div style={{ fontSize: 13, color: "#64748B", marginTop: 4 }}>
                    Select a class above to browse assignment folders.
                  </div>
                </div>
              ) : isLoadingClassData ? (
                <div style={ui.emptyState}>
                  Loading assignment folders...
                </div>
              ) : mergedTasks.length === 0 ? (
                <div style={ui.emptyState}>
                  No assignments published yet for {viewClass} ({academicSession}
                  ).
                </div>
              ) : (
                mergedTasks.map(({ taskObj, title: task, subs }) => {
                  const assignmentId = resolveAssignmentId(taskObj);
                  const isOpen = expandedTaskKey === task;

                  return (
                    <div key={task} style={ui.folderCard}>
                      {/* ASSIGNMENT FOLDER HEADER */}
                      <div style={ui.folderTopRow} className="admin-folder-top">
                        <div style={ui.folderLeft}>
                          <span style={ui.folderGlyph}>
                            {isOpen ? "📂" : "📁"}
                          </span>
                          <div>
                            <div style={ui.folderTitleRow}>
                              <span style={ui.taskTitleText}>{task}</span>
                              {taskObj?.subject && (
                                <span style={ui.subMetaBadge}>
                                  {taskObj.subject}
                                </span>
                              )}
                              <span style={ui.sessionMetaBadge}>
                                {taskObj?.session || academicSession}
                              </span>
                              <span style={ui.countBadge}>
                                {subs.length}{" "}
                                {subs.length === 1
                                  ? "Submission"
                                  : "Submissions"}
                              </span>
                            </div>
                            {taskObj?.deadline && (
                              <div style={ui.deadlineText}>
                                Due: {formatDate(taskObj.deadline)}
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={ui.folderActions}>
                          <button
                            type="button"
                            onClick={() => toggleSeeSubmissions(task)}
                            style={{
                              ...ui.btnSeeSubmission,
                              background: isOpen ? "#1E293B" : "#F1F5F9",
                              color: isOpen ? "#FFFFFF" : "#0F172A",
                            }}
                          >
                            {isOpen ? "Hide Submissions" : "See Submission"}
                          </button>

                          {taskObj?.file_path && (
                            <a
                              href={taskObj.file_path}
                              target="_blank"
                              rel="noreferrer"
                              style={ui.viewLink}
                            >
                              Assignment File
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => startEditingAssignment(taskObj, task)}
                            style={ui.btnActionSub}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteAssignment(taskObj, task)}
                            disabled={deletingId === assignmentId}
                            style={ui.btnDeleteAssignment}
                          >
                            {deletingId === assignmentId ? "..." : "Delete"}
                          </button>
                        </div>
                      </div>

                      {/* EXPANDED SUBMISSIONS TABLE WHEN "SEE SUBMISSION" IS CLICKED */}
                      {isOpen && (
                        <div style={ui.submissionsDrawer}>
                          {subs.length === 0 ? (
                            <div style={ui.noSubs}>
                              No student submissions received yet for this
                              assignment.
                            </div>
                          ) : (
                            <div style={ui.tableWrap}>
                              <table style={ui.table}>
                                <thead>
                                  <tr>
                                    <th style={ui.th}>#</th>
                                    <th style={ui.th}>Student Name</th>
                                    <th style={ui.th}>Submitted</th>
                                    <th style={ui.th}>Status</th>
                                    <th style={ui.th}>Grade Stars</th>
                                    <th style={ui.th}>File &amp; Action</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {subs.map((s, idx) => {
                                    const isLate =
                                      s.deadline &&
                                      new Date(s.uploaded_at) >
                                        new Date(s.deadline);

                                    return (
                                      <tr
                                        key={s.id}
                                        style={{
                                          background:
                                            idx % 2 === 0
                                              ? "#FFFFFF"
                                              : "#F8FAFC",
                                        }}
                                      >
                                        <td style={ui.td}>{idx + 1}</td>
                                        <td
                                          style={{
                                            ...ui.td,
                                            fontWeight: 700,
                                          }}
                                        >
                                          {s.student_name}
                                        </td>
                                        <td style={ui.td}>
                                          {formatDate(s.uploaded_at)}
                                        </td>
                                        <td style={ui.td}>
                                          {isLate ? (
                                            <span style={ui.latePill}>Late</span>
                                          ) : (
                                            <span style={ui.onTimePill}>
                                              On Time
                                            </span>
                                          )}
                                        </td>
                                        <td style={ui.td}>
                                          <div style={ui.ratingRow}>
                                            {[1, 2, 3, 4, 5].map((star) => {
                                              const isFilled =
                                                (s.rating || 0) >= star;
                                              return (
                                                <button
                                                  key={star}
                                                  type="button"
                                                  onClick={() =>
                                                    handleRating(s.id, star)
                                                  }
                                                  style={{
                                                    ...ui.starBtn,
                                                    background: isFilled
                                                      ? "#FACC15"
                                                      : "#F1F5F9",
                                                    color: isFilled
                                                      ? "#422006"
                                                      : "#64748B",
                                                    borderColor: isFilled
                                                      ? "#EAB308"
                                                      : "#CBD5E1",
                                                  }}
                                                  title={`Rate ${star} out of 5`}
                                                >
                                                  ★
                                                </button>
                                              );
                                            })}
                                            <span style={ui.ratingValueText}>
                                              {s.rating ? `${s.rating}/5` : "0/5"}
                                            </span>
                                          </div>
                                        </td>
                                        <td style={ui.td}>
                                          <div
                                            style={{
                                              display: "flex",
                                              alignItems: "center",
                                              gap: 6,
                                              flexWrap: "wrap",
                                            }}
                                          >
                                            {s.file_path && (
                                              <a
                                                href={s.file_path}
                                                target="_blank"
                                                rel="noreferrer"
                                                style={ui.viewLink}
                                              >
                                                View
                                              </a>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleDeleteSubmission(s.id)
                                              }
                                              style={ui.btnRemoveSub}
                                            >
                                              Remove
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ui = {
  pageWrapper: {
    minHeight: "100vh",
    background: "#F8FAFC",
    color: "#0F172A",
    fontFamily:
      "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  header: {
    background: "#FFFFFF",
    borderBottom: "1px solid #E2E8F0",
    padding: "20px 32px",
  },
  headerInner: {
    maxWidth: 1280,
    margin: "0 auto",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    margin: 0,
    fontSize: 24,
    fontWeight: 700,
    color: "#0F172A",
    letterSpacing: "-0.02em",
  },
  subtitle: {
    margin: "4px 0 0 0",
    fontSize: 13,
    color: "#64748B",
  },
  badge: {
    background: "#F1F5F9",
    color: "#334155",
    border: "1px solid #CBD5E1",
    padding: "6px 14px",
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 600,
  },
  sessionBar: {
    maxWidth: 1280,
    margin: "14px auto 0",
    paddingTop: 14,
    borderTop: "1px solid #F1F5F9",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  sessionSelectGroup: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  sessionLabel: {
    fontSize: 12,
    fontWeight: 700,
    color: "#334155",
    textTransform: "uppercase",
  },
  sessionSelect: {
    padding: "7px 12px",
    borderRadius: 8,
    border: "1px solid #CBD5E1",
    background: "#F8FAFC",
    fontSize: 13,
    fontWeight: 700,
    color: "#0F172A",
  },
  btnDeleteSession: {
    padding: "7px 12px",
    borderRadius: 8,
    border: "1px solid #FECACA",
    background: "#FEF2F2",
    color: "#DC2626",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  addSessionForm: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  sessionInput: {
    padding: "7px 12px",
    borderRadius: 8,
    border: "1px solid #3569a8",
    fontSize: 13,
    color: "#0F172A",
    minWidth: 180,
  },
  btnAddSession: {
    padding: "7px 14px",
    borderRadius: 8,
    border: "none",
    background: "#0e3a80",
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  mainGrid: {
    maxWidth: 1280,
    margin: "0 auto",
    padding: "28px 32px",
    display: "grid",
    gridTemplateColumns: "380px 1fr",
    gap: 24,
    alignItems: "start",
  },
  leftColumn: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  rightColumn: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  card: {
    background: "#FFFFFF",
    borderRadius: 12,
    border: "1px solid #E2E8F0",
    padding: 22,
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
  },
  cardHeader: {
    marginBottom: 16,
    paddingBottom: 12,
    borderBottom: "1px solid #F1F5F9",
  },
  cardTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 700,
    color: "#0F172A",
  },
  formGroup: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  label: {
    display: "block",
    fontSize: 11,
    fontWeight: 700,
    color: "#475569",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    marginBottom: 6,
  },
  input: {
    width: "100%",
    padding: "9px 12px",
    borderRadius: 8,
    border: "1px solid #CBD5E1",
    fontSize: 14,
    color: "#0F172A",
    background: "#FFFFFF",
    boxSizing: "border-box",
  },
  fileInput: {
    width: "100%",
    padding: "7px",
    borderRadius: 8,
    border: "1px dashed #CBD5E1",
    fontSize: 13,
    background: "#F8FAFC",
    boxSizing: "border-box",
  },
  btnPrimary: {
    width: "40%",
    padding: "10px 16px",
    borderRadius: 8,
    border: "none",
    background: "#0a3984",
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnSecondary: {
    width: "100%",
    padding: "10px 16px",
    borderRadius: 8,
    border: "none",
    background: "#407d17",
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  flexBetween: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  miniSelect: {
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid #CBD5E1",
    fontSize: 13,
    fontWeight: 600,
    color: "#0F172A",
    background: "#F8FAFC",
  },
  reportToolbar: {
    marginTop: 16,
    padding: "12px 14px",
    background: "#F8FAFC",
    borderRadius: 8,
    border: "1px solid #E2E8F0",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  btnClearFilter: {
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid #CBD5E1",
    background: "#FFFFFF",
    color: "#475569",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnExportReport: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "none",
    background: "#3e8716",
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  editBox: {
    marginTop: 16,
    padding: 16,
    borderRadius: 10,
    background: "#F8FAFC",
    border: "1px solid #CBD5E1",
  },
  btnDangerOutline: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "1px solid #CBD5E1",
    background: "#FFFFFF",
    color: "#334155",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  scrollArea: {
    marginTop: 18,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  emptyState: {
    padding: "36px 20px",
    textAlign: "center",
    borderRadius: 10,
    border: "1px dashed #CBD5E1",
    background: "#F8FAFC",
  },
  folderCard: {
    border: "1px solid #E2E8F0",
    borderRadius: 10,
    padding: 14,
    background: "#FFFFFF",
  },
  folderTopRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  folderLeft: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
  },
  folderGlyph: {
    fontSize: 24,
    lineHeight: 1.2,
  },
  folderTitleRow: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  taskTitleText: {
    fontSize: 15,
    fontWeight: 700,
    color: "#0F172A",
  },
  subMetaBadge: {
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#F1F5F9",
    color: "#334155",
  },
  sessionMetaBadge: {
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#E2E8F0",
    color: "#0F172A",
  },
  countBadge: {
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#F8FAFC",
    color: "#475569",
    border: "1px solid #CBD5E1",
  },
  deadlineText: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 4,
  },
  folderActions: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    flexWrap: "wrap",
  },
  btnSeeSubmission: {
    padding: "6px 12px",
    borderRadius: 7,
    border: "1px solid #CBD5E1",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  },
  viewLink: {
    fontSize: 12,
    fontWeight: 600,
    color: "#334155",
    textDecoration: "none",
    padding: "5px 10px",
    borderRadius: 7,
    background: "#F8FAFC",
    border: "1px solid #CBD5E1",
  },
  btnActionSub: {
    padding: "5px 10px",
    borderRadius: 7,
    border: "1px solid #CBD5E1",
    background: "#FFFFFF",
    color: "#0F172A",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnDeleteAssignment: {
    padding: "5px 10px",
    borderRadius: 7,
    border: "1px solid #FECACA",
    background: "#FEF2F2",
    color: "#DC2626",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  },
  submissionsDrawer: {
    marginTop: 14,
    paddingTop: 14,
    borderTop: "1px solid #E2E8F0",
  },
  noSubs: {
    fontSize: 13,
    color: "#64748B",
    fontStyle: "italic",
    padding: "6px 0",
  },
  tableWrap: {
    width: "100%",
    overflowX: "auto",
    borderRadius: 8,
    border: "1px solid #E2E8F0",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
    textAlign: "left",
  },
  th: {
    background: "#F1F5F9",
    color: "#1E293B",
    fontWeight: 700,
    fontSize: 12,
    padding: "10px 12px",
    borderBottom: "1px solid #CBD5E1",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "10px 12px",
    borderBottom: "1px solid #E2E8F0",
    color: "#0F172A",
    verticalAlign: "middle",
  },
  onTimePill: {
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#ECFDF5",
    color: "#047857",
  },
  latePill: {
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
    background: "#FEF2F2",
    color: "#B91C1C",
  },
  btnRemoveSub: {
    padding: "4px 9px",
    borderRadius: 6,
    border: "1px solid #FECACA",
    background: "#FEF2F2",
    color: "#DC2626",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
  },
  ratingRow: {
    display: "flex",
    alignItems: "center",
    gap: 4,
    flexWrap: "wrap",
  },
  starBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    border: "1px solid",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 0,
  },
  ratingValueText: {
    fontSize: 12,
    fontWeight: 700,
    color: "#334155",
    marginLeft: 4,
  },
};