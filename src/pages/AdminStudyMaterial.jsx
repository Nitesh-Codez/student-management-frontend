import React, { useEffect, useMemo, useState } from "react";
import api from "../services/api";

const serifFont = `'Georgia', 'Times New Roman', serif`;

const SUBJECT_LIST = [
  "Hindi",
  "English",
  "Maths",
  "Science",
  "S.S.T",
  "History",
  "Geography",
  "Civics",
  "Chemistry",
  "Biology",
  "Physics",
  "Computer",
];

const SUBJECT_ICONS = {
  maths: "📐",
  mathematics: "📐",
  science: "🔬",
  chemistry: "⚗️",
  biology: "🧬",
  physics: "⚛️",
  english: "📖",
  hindi: "🪶",
  history: "🏛️",
  geography: "🌍",
  civics: "⚖️",
  computer: "💻",
  "s.s.t": "🌎",
};

const STOP_WORDS = new Set([
  "chapter",
  "ch",
  "part",
  "notes",
  "note",
  "pdf",
  "video",
  "lecture",
  "lec",
  "topic",
  "unit",
  "and",
  "the",
  "of",
  "in",
  "on",
  "for",
  "correct",
  "new",
  "final",
  "updated",
]);

const normalizeSubject = (raw) => {
  if (!raw) return "General";
  const cleaned = String(raw).trim();
  const match = SUBJECT_LIST.find(
    (s) => s.toLowerCase() === cleaned.toLowerCase()
  );
  if (match) return match;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

const getCanonicalChapterSignature = (rawTitle) => {
  if (!rawTitle) return "untitled";
  const tokens = String(rawTitle)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => t && !STOP_WORDS.has(t));

  const uniqueSorted = [...new Set(tokens)].sort();
  return uniqueSorted.join("_") || String(rawTitle).trim().toLowerCase();
};

const getChapterGroupKey = (item) => {
  const cls = String(item.class_name || "").trim().toLowerCase();
  const sub = normalizeSubject(item.subject).toLowerCase();
  const sig = getCanonicalChapterSignature(item.title);
  return `${cls}__${sub}__${sig}`;
};

const getSubjectIcon = (sub) => {
  const key = normalizeSubject(sub).toLowerCase();
  return SUBJECT_ICONS[key] || "📘";
};

const isVideoItem = (item) =>
  item?.type === "video" ||
  item?.material_type === "video" ||
  Boolean(item?.video_url || item?.youtube_url);

const ChapterGroupCard = ({
  group,
  getDownloadUrl,
  onOpenClass,
  onOpenSubject,
  onOpenEdit,
  onOpenGroupRename,
  onDelete,
  deletingId,
}) => {
  const hasMultiple = group.files.length > 1;

  return (
    <div style={styles.chapterCard}>
      <div>
        <div style={styles.chapterCardHeader}>
          <div style={styles.chapterTitleWrap}>
            <span style={styles.chapterIcon}>
              {getSubjectIcon(group.subject)}
            </span>
            <div>
              <h3 style={styles.chapterTitle}>{group.title}</h3>
              <div style={styles.metaBadges}>
                <button
                  type="button"
                  onClick={onOpenClass}
                  style={styles.miniFolderTag}
                >
                  Class {group.class_name}
                </button>
                <button
                  type="button"
                  onClick={onOpenSubject}
                  style={styles.miniSubjectTag}
                >
                  {group.subject}
                </button>
                {hasMultiple && (
                  <span style={styles.multiTag}>
                    {group.files.length} items grouped
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasMultiple && (
            <button
              type="button"
              onClick={() => onOpenGroupRename(group)}
              style={styles.renameAllBtn}
            >
              Rename All
            </button>
          )}
        </div>
      </div>

      <div style={styles.pdfStack}>
        {group.files.map((item, idx) => {
          const id = item._id || item.id || idx;
          const video = isVideoItem(item);
          const videoLink = item.video_url || item.youtube_url || item.file_path;

          return (
            <div key={id} style={styles.pdfRow}>
              <div style={styles.pdfRowInfo}>
                <span style={styles.pdfDocIcon}>{video ? "🎥" : "📄"}</span>
                <div style={styles.pdfTitleCol}>
                  <span style={styles.pdfPartLabel}>
                    {item.title || `Item ${idx + 1}`}
                  </span>
                  <span style={styles.originalVariantText}>
                    {video ? "Video Lecture" : "PDF Material"}
                  </span>
                </div>
              </div>

              <div style={styles.actionGroup}>
                {video ? (
                  videoLink && (
                    <a
                      href={videoLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={styles.btnView}
                    >
                      Watch
                    </a>
                  )
                ) : (
                  <>
                    {item.file_path && (
                      <a
                        href={item.file_path}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={styles.btnView}
                      >
                        View
                      </a>
                    )}
                    {getDownloadUrl(item) && (
                      <a
                        href={getDownloadUrl(item)}
                        download
                        style={styles.btnDownload}
                      >
                        Download
                      </a>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onOpenEdit(item)}
                  style={styles.btnEdit}
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={deletingId === (item._id || item.id)}
                  onClick={() => onDelete(item)}
                  style={styles.btnDelete}
                >
                  {deletingId === (item._id || item.id) ? "..." : "Delete"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const AdminStudyMaterial = () => {
  const [classes, setClasses] = useState([]);
  const [allMaterials, setAllMaterials] = useState([]);

  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSubjectFolder, setSelectedSubjectFolder] = useState("");
  const [filterSubject, setFilterSubject] = useState("All");
  const [typeFilter, setTypeFilter] = useState("all"); // "all" | "pdf" | "video"
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("grid");

  const [uploadMode, setUploadMode] = useState("pdf"); // "pdf" | "video"
  const [uploadClass, setUploadClass] = useState("");
  const [uploadSubject, setUploadSubject] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState("");

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [message, setMessage] = useState({ type: "", text: "" });

  const [editingItem, setEditingItem] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editClass, setEditClass] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editVideoUrl, setEditVideoUrl] = useState("");
  const [editFile, setEditFile] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [renamingGroup, setRenamingGroup] = useState(null);
  const [groupNewTitle, setGroupNewTitle] = useState("");
  const [savingGroupRename, setSavingGroupRename] = useState(false);

  useEffect(() => {
    initLibrary();
  }, []);

  const initLibrary = async () => {
    setLoading(true);
    try {
      let sortedClasses = [];
      try {
        const res = await api.get("/api/students");
        if (res.data?.success && Array.isArray(res.data.students)) {
          const unique = [
            ...new Set(res.data.students.map((s) => s.class).filter(Boolean)),
          ];
          sortedClasses = unique.sort((a, b) =>
            String(a).localeCompare(String(b), undefined, { numeric: true })
          );
        }
      } catch (err) {
        console.error("Students/classes fetch error:", err);
      }

      setClasses(sortedClasses);
      await fetchAllMaterials(sortedClasses);
    } finally {
      setLoading(false);
    }
  };

  const fetchMaterialsForClass = async (cls) => {
    try {
      const res = await api.get(
        `/api/study-material/${encodeURIComponent(cls)}`
      );
      if (res.data?.success && Array.isArray(res.data.materials)) {
        return res.data.materials;
      }
      return [];
    } catch {
      return [];
    }
  };

  const fetchAllMaterials = async (classList = classes) => {
    setLoading(true);
    try {
      const lists = await Promise.all(
        classList.map((cls) => fetchMaterialsForClass(cls))
      );
      const combined = lists.flat();
      setAllMaterials(combined);

      const extraClasses = [
        ...new Set(combined.map((m) => m.class_name).filter(Boolean)),
      ];
      if (extraClasses.length > 0) {
        setClasses((prev) => {
          const merged = [...new Set([...prev, ...extraClasses])];
          return merged.sort((a, b) =>
            String(a).localeCompare(String(b), undefined, { numeric: true })
          );
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOpenClassFolder = (cls) => {
    setSelectedClass(cls);
    setSelectedSubjectFolder("");
    setFilterSubject("All");
    if (cls) setUploadClass(cls);
  };

  const handleOpenSubjectFolder = (sub) => {
    setSelectedSubjectFolder(sub);
    setFilterSubject(sub);
    if (sub) setUploadSubject(sub);
  };

  const handleBackStep = () => {
    if (selectedSubjectFolder) {
      setSelectedSubjectFolder("");
      setFilterSubject("All");
    } else if (selectedClass) {
      setSelectedClass("");
      setSelectedSubjectFolder("");
      setFilterSubject("All");
    }
  };

  const handleResetAll = () => {
    setSelectedClass("");
    setSelectedSubjectFolder("");
    setFilterSubject("All");
    setTypeFilter("all");
    setSearch("");
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    const targetClass = uploadClass || selectedClass;
    const targetSubject = normalizeSubject(
      uploadSubject || selectedSubjectFolder
    );

    if (!targetClass || !targetSubject || !title.trim()) {
      setMessage({
        type: "error",
        text: "Please select Class, Subject, and Title.",
      });
      return;
    }

    if (uploadMode === "pdf" && !file) {
      setMessage({ type: "error", text: "Please choose a PDF file." });
      return;
    }

    if (uploadMode === "video" && !videoUrl.trim()) {
      setMessage({ type: "error", text: "Please enter a Video URL." });
      return;
    }

    try {
      setUploading(true);
      setMessage({ type: "", text: "" });

      if (uploadMode === "video") {
        const res = await api.post("/api/study-material/video", {
          title: title.trim(),
          class_name: targetClass,
          subject: targetSubject,
          video_url: videoUrl.trim(),
        });

        if (res.data?.success !== false) {
          setMessage({
            type: "success",
            text:
              res.data?.message ||
              `Video "${title.trim()}" added to Class ${targetClass} / ${targetSubject}.`,
          });
          setTitle("");
          setVideoUrl("");
        }
      } else {
        const formData = new FormData();
        formData.append("title", title.trim());
        formData.append("class_name", targetClass);
        formData.append("subject", targetSubject);
        formData.append("file", file);

        const res = await api.post("/api/study-material/upload", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        if (res.data?.success !== false) {
          setMessage({
            type: "success",
            text: `Uploaded "${title.trim()}" into Class ${targetClass} / ${targetSubject}.`,
          });
          setTitle("");
          setFile(null);
          const fileEl = document.getElementById("pdfUploadInput");
          if (fileEl) fileEl.value = "";
        }
      }

      await fetchAllMaterials(classes);
      setSelectedClass(targetClass);
      setSelectedSubjectFolder(targetSubject);
      setFilterSubject(targetSubject);
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Operation failed. Please try again.",
      });
    } finally {
      setUploading(false);
    }
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditTitle(item.title || "");
    setEditClass(item.class_name || "");
    setEditSubject(normalizeSubject(item.subject));
    setEditVideoUrl(item.video_url || item.youtube_url || "");
    setEditFile(null);
  };

  const closeEditModal = () => {
    setEditingItem(null);
    setEditTitle("");
    setEditClass("");
    setEditSubject("");
    setEditVideoUrl("");
    setEditFile(null);
  };

  const handleUpdateMaterial = async (e) => {
    e.preventDefault();
    if (!editingItem) return;

    const id = editingItem._id || editingItem.id;
    if (!id) {
      setMessage({ type: "error", text: "Material ID not found." });
      return;
    }

    try {
      setSavingEdit(true);
      setMessage({ type: "", text: "" });

      let res;
      if (isVideoItem(editingItem)) {
        res = await api.put(`/api/study-material/${id}`, {
          title: editTitle.trim(),
          class_name: editClass,
          subject: normalizeSubject(editSubject),
          video_url: editVideoUrl.trim(),
        });
      } else {
        const formData = new FormData();
        formData.append("title", editTitle.trim());
        formData.append("class_name", editClass);
        formData.append("subject", normalizeSubject(editSubject));
        if (editFile) formData.append("file", editFile);
        res = await api.put(`/api/study-material/${id}`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      if (res.data?.success !== false) {
        setMessage({ type: "success", text: "Material updated successfully." });
        closeEditModal();
        await fetchAllMaterials(classes);
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Failed to update material.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const openGroupRenameModal = (group) => {
    setRenamingGroup(group);
    setGroupNewTitle(group.title || "");
  };

  const closeGroupRenameModal = () => {
    setRenamingGroup(null);
    setGroupNewTitle("");
  };

  const handleSaveGroupRename = async (e) => {
    e.preventDefault();
    if (!renamingGroup || !groupNewTitle.trim()) return;

    try {
      setSavingGroupRename(true);
      setMessage({ type: "", text: "" });

      await Promise.all(
        renamingGroup.files.map((item) => {
          const id = item._id || item.id;
          return api.put(`/api/study-material/${id}`, {
            title: groupNewTitle.trim(),
            class_name: item.class_name,
            subject: normalizeSubject(item.subject),
          });
        })
      );

      setMessage({
        type: "success",
        text: `Updated ${renamingGroup.files.length} items to "${groupNewTitle.trim()}".`,
      });
      closeGroupRenameModal();
      await fetchAllMaterials(classes);
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Could not update all items.",
      });
    } finally {
      setSavingGroupRename(false);
    }
  };

  const handleDeleteMaterial = async (item) => {
    const id = item._id || item.id;
    if (!id) return;

    const ok = window.confirm(
      `Delete "${item.title}" from Class ${item.class_name} (${normalizeSubject(
        item.subject
      )})?`
    );
    if (!ok) return;

    try {
      setDeletingId(id);
      setMessage({ type: "", text: "" });
      const res = await api.delete(`/api/study-material/${id}`);
      if (res.data?.success !== false) {
        setMessage({ type: "success", text: `Deleted "${item.title}".` });
        await fetchAllMaterials(classes);
      }
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Failed to delete material.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const getDownloadUrl = (item) => {
    if (item.storage_type === "cloudinary" && item.file_path) {
      return `${item.file_path}?fl_attachment=true`;
    }
    return item.file_path;
  };

  const classScopedMaterials = useMemo(() => {
    const base = !selectedClass
      ? allMaterials
      : allMaterials.filter(
          (m) => String(m.class_name) === String(selectedClass)
        );
    if (typeFilter === "video") return base.filter(isVideoItem);
    if (typeFilter === "pdf") return base.filter((m) => !isVideoItem(m));
    return base;
  }, [allMaterials, selectedClass, typeFilter]);

  const availableSubjectFolders = useMemo(() => {
    const map = new Map();
    classScopedMaterials.forEach((item) => {
      const normSub = normalizeSubject(item.subject);
      if (!map.has(normSub)) map.set(normSub, []);
      map.get(normSub).push(item);
    });

    const q = search.toLowerCase().trim();
    return Array.from(map.entries())
      .map(([subjectName, items]) => {
        const chapterMap = new Map();
        items.forEach((it) => {
          const cKey = getChapterGroupKey(it);
          chapterMap.set(cKey, (chapterMap.get(cKey) || 0) + 1);
        });
        return {
          subject: subjectName,
          items,
          fileCount: items.length,
          multiFileChapterCount: Array.from(chapterMap.values()).filter(
            (c) => c > 1
          ).length,
        };
      })
      .filter((entry) => entry.fileCount > 0)
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.subject.toLowerCase().includes(q) ||
          entry.items.some(
            (m) =>
              m.title?.toLowerCase().includes(q) ||
              String(m.class_name || "").toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) => a.subject.localeCompare(b.subject));
  }, [classScopedMaterials, search]);

  const groupedChapterEntries = useMemo(() => {
    const q = search.toLowerCase().trim();
    const activeSub = selectedSubjectFolder || filterSubject;

    const matching = classScopedMaterials.filter((item) => {
      const normSub = normalizeSubject(item.subject);
      const matchesSub =
        !activeSub ||
        activeSub === "All" ||
        normSub.toLowerCase() === activeSub.toLowerCase();
      const matchesSearch =
        !q ||
        item.title?.toLowerCase().includes(q) ||
        normSub.toLowerCase().includes(q) ||
        String(item.class_name || "").toLowerCase().includes(q);
      return matchesSub && matchesSearch;
    });

    const groupsMap = new Map();
    matching.forEach((item) => {
      const key = getChapterGroupKey(item);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          key,
          title: item.title || "Untitled Chapter",
          class_name: item.class_name,
          subject: normalizeSubject(item.subject),
          files: [],
        });
      }
      const group = groupsMap.get(key);
      if (
        (item.title || "").length > (group.title || "").length &&
        !(item.title || "").toLowerCase().includes("correct")
      ) {
        group.title = item.title;
      }
      group.files.push(item);
    });

    return Array.from(groupsMap.values()).sort((a, b) => {
      const subCmp = a.subject.localeCompare(b.subject);
      if (subCmp !== 0) return subCmp;
      return a.title.localeCompare(b.title, undefined, { numeric: true });
    });
  }, [classScopedMaterials, selectedSubjectFolder, filterSubject, search]);

  const explorerStage = useMemo(() => {
    if (selectedSubjectFolder || filterSubject !== "All" || search.trim()) {
      return "files";
    }
    if (selectedClass) return "subjects";
    return "classes";
  }, [selectedClass, selectedSubjectFolder, filterSubject, search]);

  return (
    <div style={styles.page}>
      <header style={styles.topHeader}>
        <div style={styles.brandLeft}>
          <div style={styles.brandIcon}>📂</div>
          <div>
            <div style={styles.brandTitle}>Smart Student Library</div>
            <div style={styles.brandSub}>
              Class Folders → Active Subject Folders → Chapter PDFs & Videos
            </div>
          </div>
        </div>
        <div style={styles.adminPill}>Administrator</div>
      </header>

      <section style={styles.classSelectorStrip}>
        <div style={styles.selectorInner}>
          <div style={styles.selectorLabelGroup}>
            <span style={styles.selectorLabel}>SELECT CLASS FOLDER:</span>
            <span style={styles.selectorHint}>
              Open a class to view its subject folders
            </span>
          </div>

          <div style={styles.selectorControls}>
            <select
              aria-label="Select Class"
              value={selectedClass}
              onChange={(e) => handleOpenClassFolder(e.target.value)}
              style={styles.classDropdown}
            >
              <option value="">All Classes (Root Folders)</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  Class {cls}
                </option>
              ))}
            </select>

            <div style={styles.classQuickPills}>
              <button
                type="button"
                onClick={() => handleOpenClassFolder("")}
                style={{
                  ...styles.quickClassBtn,
                  background: !selectedClass ? "#1e1b4b" : "#ffffff",
                  color: !selectedClass ? "#ffffff" : "#111827",
                }}
              >
                All Classes
              </button>
              {classes.map((cls) => {
                const active = String(selectedClass) === String(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleOpenClassFolder(cls)}
                    style={{
                      ...styles.quickClassBtn,
                      background: active ? "#1d4ed8" : "#ffffff",
                      color: active ? "#ffffff" : "#111827",
                    }}
                  >
                    Class {cls}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {message.text && (
        <div style={styles.messageWrap}>
          <div
            style={{
              ...styles.messageBox,
              background: message.type === "success" ? "#ecfdf5" : "#fef2f2",
              color: message.type === "success" ? "#065f46" : "#991b1b",
              borderColor: message.type === "success" ? "#6ee7b7" : "#fca5a5",
            }}
          >
            <span>{message.text}</span>
            <button
              type="button"
              onClick={() => setMessage({ type: "", text: "" })}
              style={styles.closeBtn}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <main style={styles.workspace}>
        <aside style={styles.uploadPanel}>
          <div style={styles.panelHead}>
            <h2 style={styles.panelHeading}>Upload New Material</h2>
            <p style={styles.panelDesc}>
              Upload PDFs or add video lectures into a chapter group.
            </p>
          </div>

          <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
            <button
              type="button"
              onClick={() => setUploadMode("pdf")}
              style={{
                ...styles.quickClassBtn,
                flex: 1,
                background: uploadMode === "pdf" ? "#1d4ed8" : "#ffffff",
                color: uploadMode === "pdf" ? "#ffffff" : "#111827",
              }}
            >
              📄 PDF
            </button>
            <button
              type="button"
              onClick={() => setUploadMode("video")}
              style={{
                ...styles.quickClassBtn,
                flex: 1,
                background: uploadMode === "video" ? "#1d4ed8" : "#ffffff",
                color: uploadMode === "video" ? "#ffffff" : "#111827",
              }}
            >
              🎥 Video
            </button>
          </div>

          <form onSubmit={handleUpload} style={styles.form}>
            <div style={styles.field}>
              <label style={styles.label}>CLASS</label>
              <select
                value={uploadClass}
                onChange={(e) => setUploadClass(e.target.value)}
                style={styles.input}
                required
              >
                <option value="">-- Select Class --</option>
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    Class {cls}
                  </option>
                ))}
              </select>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>SUBJECT</label>
              <select
                value={uploadSubject}
                onChange={(e) => setUploadSubject(e.target.value)}
                style={styles.input}
                required
              >
                <option value="">-- Select Subject --</option>
                {SUBJECT_LIST.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>

            <div style={styles.field}>
              <label style={styles.label}>CHAPTER / FILE TITLE</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. d and f Block Elements"
                style={styles.input}
                required
              />
            </div>

            {uploadMode === "pdf" ? (
              <div style={styles.field}>
                <label style={styles.label}>PDF DOCUMENT</label>
                <label htmlFor="pdfUploadInput" style={styles.filePicker}>
                  <span>📄</span>
                  <div style={styles.filePickerText}>
                    <strong>{file ? file.name : "Choose PDF File"}</strong>
                    <small>
                      {file
                        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                        : "PDF format only"}
                    </small>
                  </div>
                </label>
                <input
                  id="pdfUploadInput"
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  style={{ display: "none" }}
                />
              </div>
            ) : (
              <div style={styles.field}>
                <label style={styles.label}>VIDEO URL</label>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  style={styles.input}
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              style={{ ...styles.submitBtn, opacity: uploading ? 0.7 : 1 }}
            >
              {uploading
                ? "Saving..."
                : uploadMode === "video"
                ? "Add Video"
                : "Upload to Folder"}
            </button>
          </form>
        </aside>

        <section style={styles.explorerPanel}>
          <div style={styles.explorerHeader}>
            <div style={styles.navLeft}>
              {(selectedClass || selectedSubjectFolder) && (
                <button
                  type="button"
                  onClick={handleBackStep}
                  style={styles.backBtn}
                >
                  ← Back
                </button>
              )}

              <div>
                <div style={styles.breadcrumb}>
                  <span style={styles.crumbLink} onClick={handleResetAll}>
                    Classes
                  </span>
                  {selectedClass && (
                    <>
                      <span>/</span>
                      <span
                        style={styles.crumbLink}
                        onClick={() => handleOpenClassFolder(selectedClass)}
                      >
                        Class {selectedClass}
                      </span>
                    </>
                  )}
                  {selectedSubjectFolder && (
                    <>
                      <span>/</span>
                      <strong>{selectedSubjectFolder}</strong>
                    </>
                  )}
                </div>

                <h2 style={styles.explorerTitle}>
                  {explorerStage === "classes" && "Class Folders"}
                  {explorerStage === "subjects" &&
                    `Class ${selectedClass} — Subject Folders`}
                  {explorerStage === "files" &&
                    `${
                      selectedClass ? `Class ${selectedClass}` : "All Classes"
                    } / ${
                      selectedSubjectFolder || filterSubject || "Search Results"
                    }`}
                </h2>
              </div>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <div style={styles.viewSwitch}>
                {[
                  { key: "all", label: "All" },
                  { key: "pdf", label: "PDFs" },
                  { key: "video", label: "Videos" },
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTypeFilter(t.key)}
                    style={{
                      ...styles.switchBtn,
                      background: typeFilter === t.key ? "#1d4ed8" : "#ffffff",
                      color: typeFilter === t.key ? "#ffffff" : "#111827",
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div style={styles.viewSwitch}>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  style={{
                    ...styles.switchBtn,
                    background: viewMode === "grid" ? "#1e1b4b" : "#ffffff",
                    color: viewMode === "grid" ? "#ffffff" : "#111827",
                  }}
                >
                  Grid View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  style={{
                    ...styles.switchBtn,
                    background: viewMode === "list" ? "#1e1b4b" : "#ffffff",
                    color: viewMode === "list" ? "#ffffff" : "#111827",
                  }}
                >
                  List View
                </button>
              </div>
            </div>
          </div>

          <div style={styles.searchRow}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chapter, subject, or class..."
              style={styles.searchInput}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                style={styles.closeBtn}
              >
                ×
              </button>
            )}
          </div>

          {availableSubjectFolders.length > 0 && (
            <div style={styles.subjectFilterBar}>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubjectFolder("");
                  setFilterSubject("All");
                }}
                style={{
                  ...styles.subjectChip,
                  background:
                    !selectedSubjectFolder && filterSubject === "All"
                      ? "#1e1b4b"
                      : "#f8fafc",
                  color:
                    !selectedSubjectFolder && filterSubject === "All"
                      ? "#ffffff"
                      : "#111827",
                }}
              >
                All <span style={styles.chipCount}>{classScopedMaterials.length}</span>
              </button>

              {availableSubjectFolders.map((entry) => {
                const isSelected =
                  selectedSubjectFolder === entry.subject ||
                  (!selectedSubjectFolder && filterSubject === entry.subject);

                return (
                  <button
                    key={entry.subject}
                    type="button"
                    onClick={() => handleOpenSubjectFolder(entry.subject)}
                    style={{
                      ...styles.subjectChip,
                      background: isSelected ? "#1d4ed8" : "#f8fafc",
                      color: isSelected ? "#ffffff" : "#111827",
                    }}
                  >
                    <span>{getSubjectIcon(entry.subject)}</span>
                    <span>{entry.subject}</span>
                    <span style={styles.chipCount}>{entry.fileCount}</span>
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div style={styles.emptyState}>Loading library folders...</div>
          ) : explorerStage === "classes" ? (
            classes.length === 0 ? (
              <div style={styles.emptyState}>
                No class folders found. Upload material or add classes.
              </div>
            ) : (
              <div style={styles.folderGrid}>
                {classes.map((cls) => {
                  const clsItems = allMaterials.filter(
                    (m) => String(m.class_name) === String(cls)
                  );
                  const uniqueSubs = new Set(
                    clsItems.map((m) => normalizeSubject(m.subject))
                  ).size;

                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleOpenClassFolder(cls)}
                      style={styles.folderCard}
                    >
                      <div style={styles.folderIconBig}>📁</div>
                      <div style={styles.folderCardTitle}>Class {cls}</div>
                      <div style={styles.folderCardMeta}>
                        {uniqueSubs} {uniqueSubs === 1 ? "Subject" : "Subjects"} •{" "}
                        {clsItems.length} {clsItems.length === 1 ? "Item" : "Items"}
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : explorerStage === "subjects" ? (
            availableSubjectFolders.length === 0 ? (
              <div style={styles.emptyState}>
                No subject folders with materials in Class {selectedClass} yet.
              </div>
            ) : (
              <div style={styles.folderGrid}>
                {availableSubjectFolders.map((entry) => (
                  <button
                    key={entry.subject}
                    type="button"
                    onClick={() => handleOpenSubjectFolder(entry.subject)}
                    style={styles.folderCard}
                  >
                    <div style={styles.folderIconBig}>📂</div>
                    <div style={styles.folderCardTitle}>
                      {getSubjectIcon(entry.subject)} {entry.subject}
                    </div>
                    <div style={styles.folderCardMeta}>
                      {entry.fileCount} {entry.fileCount === 1 ? "item" : "items"}
                      {entry.multiFileChapterCount > 0 &&
                        ` • ${entry.multiFileChapterCount} grouped chapter(s)`}
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : groupedChapterEntries.length === 0 ? (
            <div style={styles.emptyState}>
              No materials found in this selection.
            </div>
          ) : (
            <div
              style={{
                ...styles.filesContainer,
                gridTemplateColumns:
                  viewMode === "grid"
                    ? "repeat(auto-fill, minmax(310px, 1fr))"
                    : "1fr",
              }}
            >
              {groupedChapterEntries.map((group) => (
                <ChapterGroupCard
                  key={group.key}
                  group={group}
                  getDownloadUrl={getDownloadUrl}
                  onOpenClass={() => handleOpenClassFolder(group.class_name)}
                  onOpenSubject={() => handleOpenSubjectFolder(group.subject)}
                  onOpenEdit={openEditModal}
                  onOpenGroupRename={openGroupRenameModal}
                  onDelete={handleDeleteMaterial}
                  deletingId={deletingId}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {editingItem && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalBox}>
            <div style={styles.modalTop}>
              <h3 style={styles.modalHeading}>Edit Study Material</h3>
              <button
                type="button"
                onClick={closeEditModal}
                style={styles.closeBtn}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleUpdateMaterial} style={styles.form}>
              <div style={styles.field}>
                <label style={styles.label}>TITLE</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  style={styles.input}
                  required
                />
              </div>

              <div style={styles.row2}>
                <div style={styles.field}>
                  <label style={styles.label}>CLASS</label>
                  <select
                    value={editClass}
                    onChange={(e) => setEditClass(e.target.value)}
                    style={styles.input}
                    required
                  >
                    {classes.map((cls) => (
                      <option key={cls} value={cls}>
                        Class {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={styles.field}>
                  <label style={styles.label}>SUBJECT</label>
                  <select
                    value={editSubject}
                    onChange={(e) => setEditSubject(e.target.value)}
                    style={styles.input}
                    required
                  >
                    {SUBJECT_LIST.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isVideoItem(editingItem) ? (
                <div style={styles.field}>
                  <label style={styles.label}>VIDEO URL</label>
                  <input
                    type="url"
                    value={editVideoUrl}
                    onChange={(e) => setEditVideoUrl(e.target.value)}
                    style={styles.input}
                    required
                  />
                </div>
              ) : (
                <div style={styles.field}>
                  <label style={styles.label}>REPLACE PDF (OPTIONAL)</label>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                    style={styles.fileInput}
                  />
                </div>
              )}

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={closeEditModal}
                  style={styles.cancelBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  style={styles.submitBtn}
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renamingGroup && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalBox}>
            <div style={styles.modalTop}>
              <h3 style={styles.modalHeading}>Rename Grouped Chapter</h3>
              <button
                type="button"
                onClick={closeGroupRenameModal}
                style={styles.closeBtn}
              >
                ×
              </button>
            </div>
            <p style={styles.panelDesc}>
              This updates {renamingGroup.files.length} items in this group.
            </p>
            <form onSubmit={handleSaveGroupRename} style={styles.form}>
              <div style={styles.field}>
                <label style={styles.label}>NEW CHAPTER TITLE</label>
                <input
                  type="text"
                  value={groupNewTitle}
                  onChange={(e) => setGroupNewTitle(e.target.value)}
                  style={styles.input}
                  required
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={closeGroupRenameModal}
                  style={styles.cancelBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGroupRename}
                  style={styles.submitBtn}
                >
                  {savingGroupRename ? "Updating..." : "Update All"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f6f7fa",
    fontFamily: serifFont,
    color: "#111827",
    paddingBottom: "48px",
  },
  topHeader: {
    background: "#ffffff",
    borderBottom: "1px solid #d1d5db",
    padding: "14px 28px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    position: "sticky",
    top: 0,
    zIndex: 20,
  },
  brandLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  brandIcon: {
    fontSize: "24px",
  },
  brandTitle: {
    fontSize: "20px",
    fontWeight: 700,
    fontFamily: serifFont,
  },
  brandSub: {
    fontSize: "13px",
    color: "#4b5563",
    fontStyle: "italic",
  },
  adminPill: {
    border: "1px solid #111827",
    padding: "5px 14px",
    borderRadius: "4px",
    fontSize: "13px",
    fontWeight: 700,
  },
  classSelectorStrip: {
    background: "#eef2ff",
    borderBottom: "1px solid #c7d2fe",
    padding: "14px 28px",
  },
  selectorInner: {
    maxWidth: "1280px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  selectorLabelGroup: {
    display: "flex",
    alignItems: "baseline",
    gap: "12px",
    flexWrap: "wrap",
  },
  selectorLabel: {
    fontSize: "14px",
    fontWeight: 700,
    letterSpacing: "0.4px",
    color: "#1e1b4b",
  },
  selectorHint: {
    fontSize: "13px",
    color: "#4b5563",
    fontStyle: "italic",
  },
  selectorControls: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
  },
  classDropdown: {
    height: "38px",
    padding: "0 12px",
    borderRadius: "6px",
    border: "1px solid #6b7280",
    background: "#ffffff",
    fontFamily: serifFont,
    fontSize: "15px",
    fontWeight: 700,
    color: "#111827",
    minWidth: "200px",
  },
  classQuickPills: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  quickClassBtn: {
    border: "1px solid #9ca3af",
    borderRadius: "6px",
    padding: "6px 14px",
    fontFamily: serifFont,
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  },
  messageWrap: {
    maxWidth: "1280px",
    margin: "16px auto 0",
    padding: "0 20px",
  },
  messageBox: {
    padding: "10px 16px",
    borderRadius: "6px",
    border: "1px solid",
    fontSize: "15px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  closeBtn: {
    border: "none",
    background: "transparent",
    fontSize: "20px",
    fontFamily: serifFont,
    cursor: "pointer",
  },
  workspace: {
    maxWidth: "1280px",
    margin: "20px auto 0",
    padding: "0 20px",
    display: "grid",
    gridTemplateColumns: "320px minmax(0, 1fr)",
    gap: "20px",
    alignItems: "start",
  },
  uploadPanel: {
    background: "#ffffff",
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    padding: "20px",
  },
  explorerPanel: {
    background: "#ffffff",
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    padding: "22px",
    minWidth: 0,
  },
  panelHead: {
    borderBottom: "1px solid #e5e7eb",
    paddingBottom: "10px",
    marginBottom: "14px",
  },
  panelHeading: {
    margin: 0,
    fontSize: "19px",
    fontWeight: 700,
  },
  panelDesc: {
    margin: "4px 0 0",
    fontSize: "13px",
    color: "#4b5563",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "5px",
  },
  label: {
    fontSize: "13px",
    fontWeight: 700,
  },
  input: {
    height: "38px",
    padding: "0 10px",
    borderRadius: "6px",
    border: "1px solid #9ca3af",
    background: "#ffffff",
    fontFamily: serifFont,
    fontSize: "15px",
    color: "#111827",
    width: "100%",
    boxSizing: "border-box",
  },
  filePicker: {
    border: "1px dashed #6b7280",
    borderRadius: "6px",
    padding: "10px",
    background: "#f9fafb",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    cursor: "pointer",
  },
  filePickerText: {
    display: "flex",
    flexDirection: "column",
    fontSize: "14px",
  },
  submitBtn: {
    height: "38px",
    padding: "0 16px",
    border: "1px solid #1d4ed8",
    borderRadius: "6px",
    background: "#1d4ed8",
    color: "#ffffff",
    fontFamily: serifFont,
    fontSize: "15px",
    fontWeight: 700,
    cursor: "pointer",
  },
  cancelBtn: {
    height: "38px",
    padding: "0 16px",
    border: "1px solid #9ca3af",
    borderRadius: "6px",
    background: "#ffffff",
    color: "#111827",
    fontFamily: serifFont,
    fontSize: "15px",
    cursor: "pointer",
  },
  explorerHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "14px",
  },
  navLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  backBtn: {
    border: "1px solid #6b7280",
    background: "#f9fafb",
    borderRadius: "6px",
    padding: "6px 12px",
    fontFamily: serifFont,
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  },
  breadcrumb: {
    fontSize: "13px",
    color: "#4b5563",
    display: "flex",
    gap: "6px",
    alignItems: "center",
    marginBottom: "4px",
  },
  crumbLink: {
    textDecoration: "underline",
    cursor: "pointer",
  },
  explorerTitle: {
    margin: 0,
    fontSize: "22px",
    fontWeight: 700,
  },
  viewSwitch: {
    display: "flex",
    border: "1px solid #9ca3af",
    borderRadius: "6px",
    overflow: "hidden",
  },
  switchBtn: {
    border: "none",
    padding: "6px 12px",
    fontFamily: serifFont,
    fontSize: "14px",
    fontWeight: 700,
    cursor: "pointer",
  },
  searchRow: {
    display: "flex",
    alignItems: "center",
    border: "1px solid #9ca3af",
    borderRadius: "6px",
    padding: "0 10px",
    height: "38px",
    marginBottom: "12px",
    background: "#ffffff",
  },
  searchInput: {
    flex: 1,
    border: "none",
    outline: "none",
    fontFamily: serifFont,
    fontSize: "15px",
    background: "transparent",
  },
  subjectFilterBar: {
    display: "flex",
    flexWrap: "wrap",
    gap: "7px",
    paddingBottom: "14px",
    marginBottom: "16px",
    borderBottom: "1px solid #e5e7eb",
  },
  subjectChip: {
    border: "1px solid #cbd5e1",
    borderRadius: "6px",
    padding: "5px 10px",
    fontFamily: serifFont,
    fontSize: "14px",
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    cursor: "pointer",
  },
  chipCount: {
    fontSize: "12px",
    fontWeight: 700,
  },
  folderGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))",
    gap: "14px",
  },
  folderCard: {
    border: "1px solid #9ca3af",
    borderRadius: "8px",
    background: "#fffbeb",
    padding: "16px",
    textAlign: "left",
    fontFamily: serifFont,
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  },
  folderIconBig: {
    fontSize: "28px",
  },
  folderCardTitle: {
    fontSize: "17px",
    fontWeight: 700,
    color: "#111827",
  },
  folderCardMeta: {
    fontSize: "13px",
    color: "#4b5563",
  },
  filesContainer: {
    display: "grid",
    gap: "14px",
  },
  chapterCard: {
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: "12px",
    background: "#ffffff",
  },
  chapterCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "8px",
  },
  chapterTitleWrap: {
    display: "flex",
    alignItems: "flex-start",
    gap: "10px",
  },
  chapterIcon: {
    fontSize: "22px",
    lineHeight: 1.2,
  },
  chapterTitle: {
    margin: "0 0 6px",
    fontSize: "16px",
    fontWeight: 700,
    lineHeight: 1.3,
  },
  metaBadges: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px",
    alignItems: "center",
  },
  miniFolderTag: {
    border: "1px solid #cbd5e1",
    background: "#f8fafc",
    borderRadius: "4px",
    padding: "2px 8px",
    fontFamily: serifFont,
    fontSize: "12px",
    cursor: "pointer",
  },
  miniSubjectTag: {
    border: "1px solid #bfdbfe",
    background: "#eff6ff",
    color: "#1e40af",
    borderRadius: "4px",
    padding: "2px 8px",
    fontFamily: serifFont,
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
  },
  multiTag: {
    background: "#dbeafe",
    color: "#1e3a8a",
    border: "1px solid #93c5fd",
    borderRadius: "4px",
    padding: "2px 8px",
    fontSize: "12px",
    fontWeight: 700,
  },
  renameAllBtn: {
    border: "1px solid #6366f1",
    background: "#eef2ff",
    color: "#3730a3",
    borderRadius: "4px",
    padding: "2px 8px",
    fontFamily: serifFont,
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
  },
  pdfStack: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    paddingTop: "8px",
    borderTop: "1px solid #e5e7eb",
  },
  pdfRow: {
    border: "1px solid #e5e7eb",
    borderRadius: "6px",
    padding: "8px 10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    flexWrap: "wrap",
  },
  pdfRowInfo: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    minWidth: 0,
  },
  pdfDocIcon: {
    fontSize: "15px",
  },
  pdfTitleCol: {
    display: "flex",
    flexDirection: "column",
  },
  pdfPartLabel: {
    fontSize: "14px",
    fontWeight: 700,
    color: "#1f2937",
  },
  originalVariantText: {
    fontSize: "12px",
    color: "#4b5563",
    fontStyle: "italic",
  },
  actionGroup: {
    display: "flex",
    gap: "5px",
    flexWrap: "wrap",
  },
  btnView: {
    textDecoration: "none",
    border: "1px solid #2563eb",
    background: "#eff6ff",
    color: "#1d4ed8",
    borderRadius: "5px",
    padding: "4px 9px",
    fontSize: "13px",
    fontWeight: 700,
  },
  btnDownload: {
    textDecoration: "none",
    border: "1px solid #059669",
    background: "#ecfdf5",
    color: "#047857",
    borderRadius: "5px",
    padding: "4px 9px",
    fontSize: "13px",
    fontWeight: 700,
  },
  btnEdit: {
    border: "1px solid #d97706",
    background: "#fffbeb",
    color: "#b45309",
    borderRadius: "5px",
    padding: "4px 9px",
    fontFamily: serifFont,
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  btnDelete: {
    border: "1px solid #dc2626",
    background: "#fef2f2",
    color: "#b91c1c",
    borderRadius: "5px",
    padding: "4px 9px",
    fontFamily: serifFont,
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  emptyState: {
    padding: "40px 20px",
    textAlign: "center",
    border: "1px dashed #9ca3af",
    borderRadius: "8px",
    fontSize: "16px",
    color: "#4b5563",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
    zIndex: 50,
  },
  modalBox: {
    width: "100%",
    maxWidth: "460px",
    background: "#ffffff",
    border: "1px solid #9ca3af",
    borderRadius: "8px",
    padding: "20px",
  },
  modalTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
    paddingBottom: "8px",
    borderBottom: "1px solid #e5e7eb",
  },
  modalHeading: {
    margin: 0,
    fontSize: "19px",
    fontWeight: 700,
  },
  row2: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
  },
  fileInput: {
    fontFamily: serifFont,
    fontSize: "14px",
  },
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    marginTop: "6px",
  },
};

export default AdminStudyMaterial;