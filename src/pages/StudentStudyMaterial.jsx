import React, { useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  FaFolder,
  FaFolderOpen,
  FaFilePdf,
  FaDownload,
  FaTimes,
  FaSearch,
  FaArrowRight,
  FaArrowLeft,
  FaBookOpen,
  FaLayerGroup,
  FaClock,
} from "react-icons/fa";

/* =========================================================
   NON-BLUE WARM / EARTHY / SLATE PALETTE
========================================================= */

const PALETTE = {
  amber: "#B45309",
  amberMid: "#D97706",
  amberLight: "#FEF3C7",
  amberSoft: "#FFFBEB",
  emerald: "#047857",
  emeraldLight: "#D1FAE5",
  emeraldSoft: "#ECFDF5",
  rose: "#BE123C",
  roseLight: "#FFE4E6",
  roseSoft: "#FFF1F2",
  violet: "#6D28D9",
  violetLight: "#EDE9FE",
  violetSoft: "#F5F3FF",
  slate: "#334155",
  slateLight: "#E2E8F0",
  slateSoft: "#F8FAFC",
};

const STOP_WORDS = new Set([
  "chapter",
  "ch",
  "part",
  "notes",
  "note",
  "pdf",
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

const normalizeSubjectName = (raw) => {
  if (!raw) return "Other";
  const cleaned = String(raw).trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};

const getSubjectTheme = (subject) => {
  const key = normalizeSubjectName(subject).toLowerCase();
  if (key.includes("math")) {
    return {
      primary: PALETTE.amber,
      light: PALETTE.amberLight,
      soft: PALETTE.amberSoft,
    };
  }
  if (key.includes("sci") || key.includes("bio") || key.includes("env")) {
    return {
      primary: PALETTE.emerald,
      light: PALETTE.emeraldLight,
      soft: PALETTE.emeraldSoft,
    };
  }
  if (key.includes("chem") || key.includes("phy") || key.includes("comp")) {
    return {
      primary: PALETTE.violet,
      light: PALETTE.violetLight,
      soft: PALETTE.violetSoft,
    };
  }
  if (key.includes("hist") || key.includes("civ") || key.includes("sst")) {
    return {
      primary: PALETTE.rose,
      light: PALETTE.roseLight,
      soft: PALETTE.roseSoft,
    };
  }
  return {
    primary: PALETTE.amber,
    light: PALETTE.amberLight,
    soft: PALETTE.slateSoft,
  };
};

// Groups same chapter & spelling/word variants into one chapter card
const getChapterGroupKey = (item) => {
  const sub = normalizeSubjectName(item.subject).toLowerCase();
  const tokens = String(item.title || "untitled")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => t && !STOP_WORDS.has(t));

  const sig = [...new Set(tokens)].sort().join("_");
  return `${sub}__${sig || String(item.title || "").trim().toLowerCase()}`;
};

/* =========================================================
   COMPONENT
========================================================= */

const StudentStudyMaterial = () => {
  const studentClass =
    localStorage.getItem("studentClass")?.replace("class-", "") || "10";

  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  // "" = Root list of Subjects; "<Subject>" = Opened Subject folder showing Chapters & PDFs
  const [selectedSubject, setSelectedSubject] = useState("");

  const [viewFile, setViewFile] = useState(null);
  const [viewTitle, setViewTitle] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);

  const isPopstateRef = useRef(false);

  /* =======================================================
     BROWSER / MOBILE / LAPTOP BACK BUTTON SYNC
  ======================================================= */

  useEffect(() => {
    // Initialize base history entry
    if (!window.history.state || !window.history.state.__studyLibraryRoot) {
      window.history.replaceState(
        { __studyLibraryRoot: true, subject: "", reader: false },
        ""
      );
    }

    const handlePopState = (event) => {
      isPopstateRef.current = true;
      const state = event.state;

      if (state && state.__studyLibraryRoot) {
        if (!state.reader) {
          setViewFile(null);
          setViewTitle("");
          document.body.style.overflow = "auto";
        }
        setSelectedSubject(state.subject || "");
      } else {
        setViewFile(null);
        setViewTitle("");
        document.body.style.overflow = "auto";
        setSelectedSubject("");
      }

      setTimeout(() => {
        isPopstateRef.current = false;
      }, 0);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const openSubjectFolder = (subjectName) => {
    const cleanSub = normalizeSubjectName(subjectName);
    setSelectedSubject(cleanSub);

    if (!isPopstateRef.current) {
      window.history.pushState(
        { __studyLibraryRoot: true, subject: cleanSub, reader: false },
        ""
      );
    }
  };

  const goBackToSubjects = () => {
    if (selectedSubject) {
      setSelectedSubject("");
      if (window.history.state?.__studyLibraryRoot && window.history.state?.subject) {
        window.history.back();
      }
    }
  };

  /* =======================================================
     FETCH MATERIAL
  ======================================================= */

  useEffect(() => {
    const fetchMaterials = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/api/study-material/${studentClass}`);
        if (res.data?.success) {
          setMaterials(res.data.materials || []);
        }
      } catch (err) {
        console.error("Study material error:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchMaterials();
  }, [studentClass]);

  /* =======================================================
     SUBJECT FOLDERS (ONLY SUBJECTS WITH FILES)
  ======================================================= */

  const subjectFolders = useMemo(() => {
    const map = new Map();

    materials.forEach((item) => {
      const sub = normalizeSubjectName(item.subject);
      if (!map.has(sub)) {
        map.set(sub, []);
      }
      map.get(sub).push(item);
    });

    const q = searchTerm.toLowerCase().trim();

    return Array.from(map.entries())
      .map(([subject, items]) => {
        const chapterKeys = new Set(items.map((it) => getChapterGroupKey(it)));
        return {
          subject,
          items,
          pdfCount: items.length,
          chapterCount: chapterKeys.size,
        };
      })
      .filter((entry) => entry.pdfCount > 0)
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.subject.toLowerCase().includes(q) ||
          entry.items.some((m) => (m.title || "").toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.subject.localeCompare(b.subject));
  }, [materials, searchTerm]);

  /* =======================================================
     CHAPTERS & TOPICS INSIDE OPENED SUBJECT (OR SEARCH)
  ======================================================= */

  const chapterGroups = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    const scoped = materials.filter((item) => {
      const normSub = normalizeSubjectName(item.subject);
      const matchesSub =
        !selectedSubject ||
        normSub.toLowerCase() === selectedSubject.toLowerCase();

      const matchesSearch =
        !q ||
        (item.title || "").toLowerCase().includes(q) ||
        normSub.toLowerCase().includes(q);

      return matchesSub && matchesSearch;
    });

    const groupsMap = new Map();

    scoped.forEach((item) => {
      const key = getChapterGroupKey(item);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          key,
          title: item.title || "Untitled Chapter",
          subject: normalizeSubjectName(item.subject),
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

    return Array.from(groupsMap.values()).sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true })
    );
  }, [materials, selectedSubject, searchTerm]);

  /* =======================================================
     PDF READER & DOWNLOAD
  ======================================================= */

  const openReader = (file, title) => {
    setViewFile(file);
    setViewTitle(title);
    document.body.style.overflow = "hidden";
    if (!isPopstateRef.current) {
      window.history.pushState(
        {
          __studyLibraryRoot: true,
          subject: selectedSubject,
          reader: true,
        },
        ""
      );
    }
  };

  const closeReader = () => {
    setViewFile(null);
    setViewTitle("");
    document.body.style.overflow = "auto";
    if (window.history.state?.reader) {
      window.history.back();
    }
  };

  const downloadPDF = async (fileUrl, title, id) => {
    if (!fileUrl) return;

    try {
      setDownloadingId(id);
      const response = await fetch(fileUrl);
      if (!response.ok) {
        throw new Error("Unable to download file");
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;

      const safeName =
        (title || "study-material")
          .replace(/[<>:"/\\|?*]+/g, "")
          .trim() || "study-material";

      link.download = `${safeName}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("PDF download failed:", error);
      const link = document.createElement("a");
      link.href = fileUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingId(null);
    }
  };

  // Show chapter/topic list when a subject folder is opened OR when user types a search query
  const showingChaptersView = Boolean(selectedSubject || searchTerm.trim());

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div style={styles.page}>
      {/* PDF READER MODAL */}
      <AnimatePresence>
        {viewFile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={styles.viewerOverlay}
          >
            <div style={styles.viewerHeader}>
              <div style={styles.viewerLeft}>
                <div style={styles.viewerPdfIcon}>
                  <FaFilePdf />
                </div>
                <div>
                  <div style={styles.viewerTitle}>{viewTitle}</div>
                  <div style={styles.viewerSub}>
                    Class {studentClass} • PDF Reader
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={closeReader}
                style={styles.closeButton}
                aria-label="Close PDF Reader"
              >
                <FaTimes />
              </button>
            </div>

            <iframe
              src={viewFile}
              title="Study Material Reader"
              style={styles.iframe}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* HERO SECTION (FULL WIDTH, NO BLUE) */}
      <section style={styles.hero}>
        <div style={styles.heroGlowWarm} />

        <div style={styles.heroInner}>
          <div style={styles.libraryBadge}>
            <FaFolderOpen />
            SMART STUDENTS FOLDER LIBRARY
          </div>

          <h1 style={styles.heroTitle}>
            Your Learning{" "}
            <span style={styles.heroTitleAccent}>Folders</span>
          </h1>

          <p style={styles.heroDescription}>
            Select a subject folder to open its chapter topics and download or
            read PDFs for Class {studentClass}.
          </p>

          {/* SEARCH */}
          <div style={styles.searchBox}>
            <FaSearch style={styles.searchIcon} />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search subject or chapter topic..."
              style={styles.searchInput}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                style={styles.clearSearch}
                aria-label="Clear search"
              >
                <FaTimes />
              </button>
            )}
          </div>

          {/* STATS */}
          <div style={styles.heroStats}>
            <div style={styles.heroStat}>
              <div style={styles.statIcon}>
                <FaFolder />
              </div>
              <div style={styles.statContent}>
                <strong>{subjectFolders.length}</strong>
                <span>Subject Folders</span>
              </div>
            </div>

            <div style={styles.heroDivider} />

            <div style={styles.heroStat}>
              <div style={styles.statIcon}>
                <FaLayerGroup />
              </div>
              <div style={styles.statContent}>
                <strong>{materials.length}</strong>
                <span>Total PDFs</span>
              </div>
            </div>

            <div style={styles.heroDivider} />

            <div style={styles.heroStat}>
              <div style={styles.statIcon}>
                <FaClock />
              </div>
              <div style={styles.statContent}>
                <strong>24/7</strong>
                <span>Access</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FULL-SCREEN MAIN WORKSPACE */}
      <main style={styles.main}>
        {/* TOP PATH / BACK BAR */}
        <div style={styles.topBar}>
          <div style={styles.pathArea}>
            {showingChaptersView && (
              <button
                type="button"
                onClick={() => {
                  if (selectedSubject) {
                    goBackToSubjects();
                  } else {
                    setSearchTerm("");
                  }
                }}
                style={styles.backButton}
              >
                <FaArrowLeft />
                Back to Subjects
              </button>
            )}

            <div>
              <div style={styles.breadcrumb}>
                <span
                  style={styles.crumbClickable}
                  onClick={() => {
                    if (selectedSubject) goBackToSubjects();
                    setSearchTerm("");
                  }}
                >
                  Subjects
                </span>
                {selectedSubject && (
                  <>
                    <span>/</span>
                    <strong style={{ color: PALETTE.amber }}>
                      {selectedSubject}
                    </strong>
                  </>
                )}
              </div>

              <h2 style={styles.sectionHeading}>
                {!showingChaptersView
                  ? `Class ${studentClass} — Subject Folders`
                  : selectedSubject
                  ? `${selectedSubject} — Chapter & Topic Folders`
                  : `Search Results for "${searchTerm}"`}
              </h2>
            </div>
          </div>

          <div style={styles.countPill}>
            {!showingChaptersView
              ? `${subjectFolders.length} Folders`
              : `${chapterGroups.length} Chapters`}
          </div>
        </div>

        {/* BODY */}
        {loading ? (
          <div style={styles.loadingArea}>
            <FaBookOpen style={styles.loadingIcon} />
            <h3>Opening folders...</h3>
          </div>
        ) : !showingChaptersView ? (
          /* ================= DEFAULT ROOT VIEW: ONLY LIST OF SUBJECT FOLDERS ================= */
          subjectFolders.length === 0 ? (
            <div style={styles.emptyState}>
              <FaFolder style={styles.emptyIcon} />
              <h3>No subject folders available</h3>
              <p>No study material has been uploaded for Class {studentClass} yet.</p>
            </div>
          ) : (
            <div style={styles.subjectFolderGrid}>
              {subjectFolders.map((entry) => {
                const theme = getSubjectTheme(entry.subject);
                return (
                  <motion.button
                    key={entry.subject}
                    type="button"
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => openSubjectFolder(entry.subject)}
                    style={{
                      ...styles.subjectFolderCard,
                      background: theme.soft,
                      borderColor: `${theme.primary}38`,
                    }}
                  >
                    <div style={styles.folderCardTop}>
                      <div
                        style={{
                          ...styles.folderGlyphBox,
                          background: theme.light,
                          color: theme.primary,
                        }}
                      >
                        <FaFolder />
                      </div>
                      <span
                        style={{
                          ...styles.folderBadge,
                          background: theme.light,
                          color: theme.primary,
                        }}
                      >
                        {entry.pdfCount} {entry.pdfCount === 1 ? "PDF" : "PDFs"}
                      </span>
                    </div>

                    <div style={styles.folderName}>{entry.subject}</div>
                    <div style={styles.folderSubInfo}>
                      {entry.chapterCount}{" "}
                      {entry.chapterCount === 1 ? "Chapter" : "Chapters"}
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )
        ) : /* ================= OPENED SUBJECT: LIST OF CHAPTER FOLDERS & TOPICS ================= */
        chapterGroups.length === 0 ? (
          <div style={styles.emptyState}>
            <FaSearch style={styles.emptyIcon} />
            <h3>No chapters or topics found</h3>
            <p>Try another keyword or go back to all subjects.</p>
            <button
              type="button"
              onClick={() => {
                if (selectedSubject) goBackToSubjects();
                setSearchTerm("");
              }}
              style={styles.resetButton}
            >
              Back to Subjects
            </button>
          </div>
        ) : (
          <div style={styles.chapterGrid}>
            {chapterGroups.map((group) => {
              const theme = getSubjectTheme(group.subject);
              const isMulti = group.files.length > 1;

              return (
                <article
                  key={group.key}
                  style={{
                    ...styles.chapterCard,
                    background: theme.soft,
                    borderColor: isMulti ? `${theme.primary}66` : "#E2E8F0",
                  }}
                >
                  <div style={styles.chapterTop}>
                    <div style={styles.chapterTitleRow}>
                      <div
                        style={{
                          ...styles.chapterFolderIcon,
                          background: theme.light,
                          color: theme.primary,
                        }}
                      >
                        {isMulti ? <FaFolderOpen /> : <FaFolder />}
                      </div>
                      <div>
                        <h3 style={styles.chapterTitle}>{group.title}</h3>
                        <div style={styles.chapterMeta}>
                          <span>{group.subject}</span>
                          <span>•</span>
                          <span>Class {studentClass}</span>
                        </div>
                      </div>
                    </div>

                    {isMulti && (
                      <span
                        style={{
                          ...styles.multiChip,
                          background: theme.light,
                          color: theme.primary,
                        }}
                      >
                        {group.files.length} PDFs
                      </span>
                    )}
                  </div>

                  {/* TOPIC / PDF FILES LIST WITH READ & DOWNLOAD ALWAYS VISIBLE */}
                  <div style={styles.topicList}>
                    {group.files.map((pdfItem, idx) => {
                      const itemId = pdfItem.id || pdfItem._id || idx;
                      const isDownloading = downloadingId === itemId;

                      return (
                        <div key={itemId} style={styles.topicRow}>
                          <div style={styles.topicInfo}>
                            <FaFilePdf
                              style={{
                                color: theme.primary,
                                flexShrink: 0,
                              }}
                            />
                            <span style={styles.topicLabel}>
                              {isMulti
                                ? `Topic / Part ${idx + 1}`
                                : group.title}
                            </span>
                          </div>

                          <div style={styles.topicActions}>
                            <button
                              type="button"
                              onClick={() =>
                                openReader(
                                  pdfItem.file_path,
                                  pdfItem.title || group.title
                                )
                              }
                              style={{
                                ...styles.readBtn,
                                background: theme.primary,
                              }}
                            >
                              Read
                              <FaArrowRight />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                downloadPDF(
                                  pdfItem.file_path,
                                  pdfItem.title || group.title,
                                  itemId
                                )
                              }
                              disabled={isDownloading}
                              style={styles.downloadBtn}
                              title="Download PDF"
                            >
                              <FaDownload />
                              <span>
                                {isDownloading ? "..." : "Download"}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};

/* =========================================================
   STYLES (FULL WIDTH, NO BLUE, FOLDER-FOCUSED)
========================================================= */

const styles = {
  page: {
    minHeight: "100vh",
    width: "100%",
    background: "#F8FAFC",
    fontFamily:
      "'Inter', 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    color: "#0F172A",
    boxSizing: "border-box",
  },
  viewerOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 200,
    background: "#0F172A",
    display: "flex",
    flexDirection: "column",
  },
  viewerHeader: {
    height: "64px",
    padding: "0 24px",
    background: "#1E293B",
    color: "#FFFFFF",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottom: "1px solid rgba(255,255,255,0.12)",
  },
  viewerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    minWidth: 0,
  },
  viewerPdfIcon: {
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    background: PALETTE.amberLight,
    color: PALETTE.amber,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "16px",
    flexShrink: 0,
  },
  viewerTitle: {
    fontSize: "15px",
    fontWeight: 700,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  viewerSub: {
    fontSize: "12px",
    color: "#CBD5E1",
  },
  closeButton: {
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(255,255,255,0.08)",
    color: "#FFFFFF",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "15px",
  },
  iframe: {
    flex: 1,
    width: "100%",
    border: "none",
    background: "#FFFFFF",
  },
  hero: {
    position: "relative",
    overflow: "hidden",
    width: "100%",
    background:
      "linear-gradient(135deg, #1C1917 0%, #292524 55%, #451A03 100%)",
    color: "#FFFFFF",
  },
  heroGlowWarm: {
    position: "absolute",
    width: "460px",
    height: "460px",
    borderRadius: "50%",
    background: "rgba(217, 119, 6, 0.18)",
    filter: "blur(95px)",
    top: "-220px",
    right: "-80px",
    pointerEvents: "none",
  },
  heroInner: {
    position: "relative",
    zIndex: 2,
    width: "100%",
    padding: "48px clamp(18px, 3.5vw, 56px) 38px",
    boxSizing: "border-box",
    textAlign: "center",
  },
  libraryBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "7px 14px",
    borderRadius: "999px",
    background: "rgba(255,255,255,0.08)",
    border: "1px solid rgba(255,255,255,0.14)",
    color: "#FDE68A",
    fontSize: "11px",
    fontWeight: 800,
    letterSpacing: "1px",
  },
  heroTitle: {
    fontSize: "clamp(32px, 4.8vw, 54px)",
    lineHeight: 1.08,
    margin: "16px 0 10px",
    fontWeight: 900,
    letterSpacing: "-1.8px",
  },
  heroTitleAccent: {
    color: "#FBBF24",
  },
  heroDescription: {
    maxWidth: "720px",
    margin: "0 auto",
    color: "#E7E5E4",
    fontSize: "15px",
    lineHeight: 1.6,
  },
  searchBox: {
    position: "relative",
    width: "100%",
    maxWidth: "860px",
    margin: "24px auto 20px",
  },
  searchIcon: {
    position: "absolute",
    left: "20px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#78716C",
    fontSize: "15px",
    zIndex: 2,
  },
  searchInput: {
    width: "100%",
    height: "54px",
    boxSizing: "border-box",
    padding: "0 52px",
    borderRadius: "14px",
    border: "1px solid rgba(255,255,255,0.16)",
    outline: "none",
    background: "#FFFFFF",
    color: "#0F172A",
    fontSize: "15px",
    fontWeight: 600,
    boxShadow: "0 14px 34px rgba(0,0,0,0.22)",
  },
  clearSearch: {
    position: "absolute",
    right: "12px",
    top: "50%",
    transform: "translateY(-50%)",
    width: "34px",
    height: "34px",
    borderRadius: "9px",
    border: "none",
    background: "#F1F5F9",
    color: "#475569",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  heroStats: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "28px",
    flexWrap: "wrap",
  },
  heroStat: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    textAlign: "left",
  },
  statIcon: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    background: "rgba(255,255,255,0.08)",
    border: "1px solid rgba(255,255,255,0.12)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FBBF24",
    fontSize: "14px",
  },
  statContent: {
    display: "flex",
    flexDirection: "column",
    gap: "1px",
  },
  heroDivider: {
    height: "28px",
    width: "1px",
    background: "rgba(255,255,255,0.15)",
  },
  main: {
    width: "100%",
    padding: "28px clamp(16px, 3vw, 48px) 64px",
    boxSizing: "border-box",
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px",
    paddingBottom: "18px",
    marginBottom: "24px",
    borderBottom: "1px solid #E2E8F0",
  },
  pathArea: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    flexWrap: "wrap",
  },
  backButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "9px 15px",
    borderRadius: "10px",
    border: "1px solid #CBD5E1",
    background: "#FFFFFF",
    color: "#0F172A",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  breadcrumb: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "12px",
    color: "#64748B",
    marginBottom: "4px",
  },
  crumbClickable: {
    textDecoration: "underline",
    cursor: "pointer",
    fontWeight: 600,
  },
  sectionHeading: {
    margin: 0,
    fontSize: "23px",
    fontWeight: 800,
    letterSpacing: "-0.4px",
  },
  countPill: {
    padding: "6px 14px",
    borderRadius: "999px",
    background: PALETTE.amberLight,
    color: PALETTE.amber,
    fontSize: "12px",
    fontWeight: 800,
  },
  subjectFolderGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
    gap: "18px",
  },
  subjectFolderCard: {
    border: "1.5px solid #E2E8F0",
    borderRadius: "16px",
    padding: "20px",
    textAlign: "left",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    boxShadow: "0 6px 18px rgba(15, 23, 42, 0.04)",
  },
  folderCardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  folderGlyphBox: {
    width: "46px",
    height: "46px",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "22px",
  },
  folderBadge: {
    fontSize: "11px",
    fontWeight: 800,
    padding: "4px 10px",
    borderRadius: "999px",
  },
  folderName: {
    fontSize: "18px",
    fontWeight: 800,
    color: "#0F172A",
  },
  folderSubInfo: {
    fontSize: "13px",
    fontWeight: 600,
    color: "#64748B",
  },
  chapterGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: "18px",
  },
  chapterCard: {
    border: "1px solid #E2E8F0",
    borderRadius: "16px",
    padding: "18px",
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    boxShadow: "0 6px 20px rgba(15, 23, 42, 0.04)",
  },
  chapterTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "10px",
  },
  chapterTitleRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: "12px",
  },
  chapterFolderIcon: {
    width: "40px",
    height: "40px",
    borderRadius: "11px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "18px",
    flexShrink: 0,
  },
  chapterTitle: {
    margin: 0,
    fontSize: "16px",
    fontWeight: 800,
    lineHeight: 1.35,
  },
  chapterMeta: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "12px",
    color: "#64748B",
    fontWeight: 600,
    marginTop: "3px",
  },
  multiChip: {
    fontSize: "11px",
    fontWeight: 800,
    padding: "4px 9px",
    borderRadius: "999px",
    flexShrink: 0,
  },
  topicList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    paddingTop: "10px",
    borderTop: "1px solid #E2E8F0",
  },
  topicRow: {
    background: "#FFFFFF",
    border: "1px solid #E2E8F0",
    borderRadius: "11px",
    padding: "9px 12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "10px",
    flexWrap: "wrap",
  },
  topicInfo: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    minWidth: 0,
  },
  topicLabel: {
    fontSize: "13px",
    fontWeight: 700,
    color: "#1E293B",
  },
  topicActions: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  readBtn: {
    border: "none",
    borderRadius: "8px",
    padding: "7px 12px",
    color: "#FFFFFF",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  downloadBtn: {
    border: "1px solid #CBD5E1",
    borderRadius: "8px",
    padding: "6px 11px",
    background: "#F8FAFC",
    color: "#0F172A",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  loadingArea: {
    textAlign: "center",
    padding: "64px 20px",
    color: "#64748B",
  },
  loadingIcon: {
    fontSize: "28px",
    color: PALETTE.amber,
    marginBottom: "8px",
  },
  emptyState: {
    textAlign: "center",
    padding: "60px 20px",
    background: "#FFFFFF",
    borderRadius: "16px",
    border: "1px solid #E2E8F0",
  },
  emptyIcon: {
    fontSize: "28px",
    color: PALETTE.amber,
    marginBottom: "8px",
  },
  resetButton: {
    marginTop: "14px",
    padding: "10px 18px",
    borderRadius: "10px",
    border: "none",
    background: PALETTE.amber,
    color: "#FFFFFF",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
  },
};

export default StudentStudyMaterial;