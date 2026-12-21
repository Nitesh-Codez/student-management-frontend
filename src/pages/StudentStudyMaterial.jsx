import React, { useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";
import { motion, AnimatePresence } from "framer-motion";
import {
  FaFolder,
  FaFolderOpen,
  FaFilePdf,
  FaVideo,
  FaPlay,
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
  "video",
  "videos",
  "lecture",
  "lectures",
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

/* =========================================================
   UP TO 5-WORD SPELLING / CHAPTER MATCHER
========================================================= */

const levenshteinDistance = (a, b) => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[a.length][b.length];
};

const getChapterWordsUpTo5 = (rawTitle) => {
  const tokens = String(rawTitle || "untitled")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
    .filter((t) => t && !STOP_WORDS.has(t));

  return tokens.slice(0, 5);
};

const isSameWordFuzzy = (a, b) => {
  if (a === b) return true;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 4) return false;
  const allowed = maxLen >= 8 ? 2 : 1;
  return levenshteinDistance(a, b) <= allowed;
};

const areChaptersMatchingUpTo5Words = (titleA, titleB) => {
  const wordsA = getChapterWordsUpTo5(titleA);
  const wordsB = getChapterWordsUpTo5(titleB);

  if (!wordsA.length || !wordsB.length) {
    return (
      String(titleA || "").trim().toLowerCase() ===
      String(titleB || "").trim().toLowerCase()
    );
  }

  const len = Math.min(wordsA.length, wordsB.length, 5);
  let matched = 0;

  for (let i = 0; i < len; i++) {
    if (isSameWordFuzzy(wordsA[i], wordsB[i])) {
      matched++;
    } else if (i === 0) {
      return false;
    }
  }

  if (len === 1) return matched === 1;
  return matched >= Math.ceil(len * 0.75);
};

const getSequenceOrder = (item) => {
  const explicit = Number(
    item?.sequence ?? item?.order ?? item?.part_no ?? item?.lecture_no
  );
  if (!Number.isNaN(explicit) && explicit > 0) return explicit;

  const text = `${item?.title || ""} ${item?.video_url || ""}`.toLowerCase();
  const match =
    text.match(/(?:part|lec|lecture|ep|episode|ch|video)[\s._-]*(\d+)/i) ||
    text.match(/\((\d+(?:\.\d+)?)\)/);
  if (match) return parseFloat(match[1]);

  return 9999;
};

const isVideoMaterial = (item) =>
  item?.mediaType === "video" ||
  item?.type === "video" ||
  item?.material_type === "video" ||
  Boolean(item?.video_url || item?.youtube_url);

const getYouTubeEmbedUrl = (rawUrl) => {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.hostname.includes("youtu.be")) {
      const id = url.pathname.replace("/", "").trim();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (url.hostname.includes("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (url.pathname.startsWith("/embed/")) return rawUrl;
    }
  } catch {
    return null;
  }
  return null;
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
  const [mediaFilter, setMediaFilter] = useState("all"); // "all" | "pdf" | "video"
  const [selectedSubject, setSelectedSubject] = useState("");

  const [viewFile, setViewFile] = useState(null);
  const [viewVideo, setViewVideo] = useState(null);
  const [viewTitle, setViewTitle] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);

  const isPopstateRef = useRef(false);

  /* =======================================================
     BROWSER / MOBILE / LAPTOP BACK BUTTON SYNC
  ======================================================= */

  useEffect(() => {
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
          setViewVideo(null);
          setViewTitle("");
          document.body.style.overflow = "auto";
        }
        setSelectedSubject(state.subject || "");
      } else {
        setViewFile(null);
        setViewVideo(null);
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
      if (
        window.history.state?.__studyLibraryRoot &&
        window.history.state?.subject
      ) {
        window.history.back();
      }
    }
  };

  /* =======================================================
     FETCH PDFs + VIDEOS BY CLASS
  ======================================================= */

  useEffect(() => {
    const fetchMaterials = async () => {
      try {
        setLoading(true);
        const encodedClass = encodeURIComponent(studentClass);

        const [pdfRes, videoRes] = await Promise.allSettled([
          api.get(`/api/study-material/${encodedClass}`),
          api.get(`/api/study-material/videos/${encodedClass}`),
        ]);

        const pdfList =
          pdfRes.status === "fulfilled" && pdfRes.value.data?.success
            ? (pdfRes.value.data.materials || []).map((item, i) => ({
                ...item,
                mediaType: isVideoMaterial(item) ? "video" : "pdf",
                _uid: `pdf-${item.id || item._id || i}`,
              }))
            : [];

        const rawVideos =
          videoRes.status === "fulfilled"
            ? videoRes.value.data?.videos ||
              videoRes.value.data?.materials ||
              []
            : [];

        const videoList = rawVideos.map((item, i) => ({
          ...item,
          mediaType: "video",
          video_url: item.video_url || item.youtube_url || item.file_path,
          _uid: `vid-${item.id || item._id || i}`,
        }));

        const seenIds = new Set(
          pdfList
            .filter((m) => m.mediaType === "video")
            .map((m) => m.id || m._id)
            .filter(Boolean)
        );

        const dedupedVideos = videoList.filter((v) => {
          const vid = v.id || v._id;
          if (!vid) return true;
          if (seenIds.has(vid)) return false;
          seenIds.add(vid);
          return true;
        });

        setMaterials([...pdfList, ...dedupedVideos]);
      } catch (err) {
        console.error("Study material error:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchMaterials();
  }, [studentClass]);

  const filteredMaterials = useMemo(() => {
    if (mediaFilter === "video") return materials.filter(isVideoMaterial);
    if (mediaFilter === "pdf") return materials.filter((m) => !isVideoMaterial(m));
    return materials;
  }, [materials, mediaFilter]);

  const videoCount = useMemo(
    () => materials.filter(isVideoMaterial).length,
    [materials]
  );

  /* =======================================================
     SUBJECT FOLDERS (ONLY SUBJECTS WITH FILES/VIDEOS)
  ======================================================= */

  const subjectFolders = useMemo(() => {
    const map = new Map();

    filteredMaterials.forEach((item) => {
      const sub = normalizeSubjectName(item.subject);
      if (!map.has(sub)) map.set(sub, []);
      map.get(sub).push(item);
    });

    const q = searchTerm.toLowerCase().trim();

    return Array.from(map.entries())
      .map(([subject, items]) => {
        const vids = items.filter(isVideoMaterial).length;
        const pdfs = items.length - vids;

        const clusters = [];
        items.forEach((it) => {
          const match = clusters.find((c) =>
            areChaptersMatchingUpTo5Words(c.title, it.title)
          );
          if (match) match.items.push(it);
          else clusters.push({ title: it.title || "Untitled", items: [it] });
        });

        return {
          subject,
          items,
          pdfCount: pdfs,
          videoCount: vids,
          totalCount: items.length,
          chapterCount: clusters.length,
        };
      })
      .filter((entry) => entry.totalCount > 0)
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.subject.toLowerCase().includes(q) ||
          entry.items.some((m) => (m.title || "").toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.subject.localeCompare(b.subject));
  }, [filteredMaterials, searchTerm]);

  /* =======================================================
     CHAPTER FOLDERS (UP TO 5-WORD MATCH) WITH SEPARATED PDFs & VIDEOS
  ======================================================= */

  const chapterGroups = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();

    const scoped = filteredMaterials.filter((item) => {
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

    const groups = [];

    scoped.forEach((item) => {
      const normSub = normalizeSubjectName(item.subject);
      const existing = groups.find(
        (g) =>
          g.subject.toLowerCase() === normSub.toLowerCase() &&
          areChaptersMatchingUpTo5Words(g.title, item.title)
      );

      if (existing) {
        if (
          (item.title || "").length > (existing.title || "").length &&
          !(item.title || "").toLowerCase().includes("correct")
        ) {
          existing.title = item.title;
        }
        if (isVideoMaterial(item)) existing.videos.push(item);
        else existing.pdfs.push(item);
      } else {
        const isVid = isVideoMaterial(item);
        groups.push({
          key: `${normSub}__${item._uid || item.id || groups.length}`,
          title: item.title || "Untitled Chapter",
          subject: normSub,
          pdfs: isVid ? [] : [item],
          videos: isVid ? [item] : [],
        });
      }
    });

    groups.forEach((g) => {
      g.videos.sort((a, b) => {
        const seqDiff = getSequenceOrder(a) - getSequenceOrder(b);
        if (seqDiff !== 0) return seqDiff;
        return String(a.title || "").localeCompare(String(b.title || ""), undefined, {
          numeric: true,
        });
      });

      g.pdfs.sort((a, b) => {
        const seqDiff = getSequenceOrder(a) - getSequenceOrder(b);
        if (seqDiff !== 0) return seqDiff;
        return String(a.title || "").localeCompare(String(b.title || ""), undefined, {
          numeric: true,
        });
      });
    });

    return groups.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true })
    );
  }, [filteredMaterials, selectedSubject, searchTerm]);

  /* =======================================================
     PDF READER, VIDEO PLAYER & DOWNLOAD
  ======================================================= */

  const pushReaderHistory = () => {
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

  const openReader = (file, title) => {
    setViewVideo(null);
    setViewFile(file);
    setViewTitle(title);
    pushReaderHistory();
  };

  const openVideoPlayer = (url, title) => {
    setViewFile(null);
    setViewVideo(url);
    setViewTitle(title);
    pushReaderHistory();
  };

  const closeReader = () => {
    setViewFile(null);
    setViewVideo(null);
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
      if (!response.ok) throw new Error("Unable to download file");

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

  const showingChaptersView = Boolean(selectedSubject || searchTerm.trim());
  const embedUrl = viewVideo ? getYouTubeEmbedUrl(viewVideo) : null;

  return (
    <div style={styles.page}>
      {/* PDF READER / VIDEO PLAYER MODAL */}
      <AnimatePresence>
        {(viewFile || viewVideo) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={styles.viewerOverlay}
          >
            <div style={styles.viewerHeader}>
              <div style={styles.viewerLeft}>
                <div style={styles.viewerPdfIcon}>
                  {viewVideo ? <FaVideo /> : <FaFilePdf />}
                </div>
                <div>
                  <div style={styles.viewerTitle}>{viewTitle}</div>
                  <div style={styles.viewerSub}>
                    Class {studentClass} •{" "}
                    {viewVideo ? "Video Lecture" : "PDF Reader"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={closeReader}
                style={styles.closeButton}
                aria-label="Close Reader"
              >
                <FaTimes />
              </button>
            </div>

            {viewVideo ? (
              embedUrl ? (
                <iframe
                  src={embedUrl}
                  title="Study Video Player"
                  style={styles.iframe}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div style={styles.videoFallbackWrap}>
                  <video
                    src={viewVideo}
                    controls
                    autoPlay
                    style={styles.videoPlayer}
                  />
                </div>
              )
            ) : (
              <iframe
                src={viewFile}
                title="Study Material Reader"
                style={styles.iframe}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* HERO SECTION */}
      <section style={styles.hero}>
        <div style={styles.heroGlowWarm} />

        <div style={styles.heroInner}>
          <div style={styles.libraryBadge}>
            <FaFolderOpen />
            SMART STUDENTS FOLDER LIBRARY
          </div>

          <h1 style={styles.heroTitle}>
            Your Learning <span style={styles.heroTitleAccent}>Folders</span>
          </h1>

          <p style={styles.heroDescription}>
            Select a subject folder to open chapter PDFs and sequenced video
            lectures for Class {studentClass}.
          </p>

          <div style={styles.searchBox}>
            <FaSearch style={styles.searchIcon} />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search subject, chapter topic, or video..."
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
                <strong>{materials.length - videoCount}</strong>
                <span>PDF Notes</span>
              </div>
            </div>

            <div style={styles.heroDivider} />

            <div style={styles.heroStat}>
              <div style={styles.statIcon}>
                <FaVideo />
              </div>
              <div style={styles.statContent}>
                <strong>{videoCount}</strong>
                <span>Video Lectures</span>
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

      {/* MAIN WORKSPACE */}
      <main style={styles.main}>
        <div style={styles.topBar}>
          <div style={styles.pathArea}>
            {showingChaptersView && (
              <button
                type="button"
                onClick={() => {
                  if (selectedSubject) goBackToSubjects();
                  else setSearchTerm("");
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
                  ? `${selectedSubject} — Chapter Folders`
                  : `Search Results for "${searchTerm}"`}
              </h2>
            </div>
          </div>

          <div style={styles.topBarRight}>
            <div style={styles.filterGroup}>
              {[
                { key: "all", label: "All" },
                { key: "pdf", label: "PDFs" },
                { key: "video", label: "Videos" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMediaFilter(tab.key)}
                  style={{
                    ...styles.filterBtn,
                    background:
                      mediaFilter === tab.key ? PALETTE.amber : "#FFFFFF",
                    color: mediaFilter === tab.key ? "#FFFFFF" : "#334155",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div style={styles.countPill}>
              {!showingChaptersView
                ? `${subjectFolders.length} Folders`
                : `${chapterGroups.length} Chapters`}
            </div>
          </div>
        </div>

        {loading ? (
          <div style={styles.loadingArea}>
            <FaBookOpen style={styles.loadingIcon} />
            <h3>Opening folders...</h3>
          </div>
        ) : !showingChaptersView ? (
          subjectFolders.length === 0 ? (
            <div style={styles.emptyState}>
              <FaFolder style={styles.emptyIcon} />
              <h3>No subject folders available</h3>
              <p>
                No study material has been uploaded for Class {studentClass} yet.
              </p>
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
                        {entry.chapterCount}{" "}
                        {entry.chapterCount === 1 ? "Chapter" : "Chapters"}
                      </span>
                    </div>

                    <div style={styles.folderName}>{entry.subject}</div>
                    <div style={styles.folderSubInfo}>
                      {entry.pdfCount} PDF • {entry.videoCount} Video
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )
        ) : chapterGroups.length === 0 ? (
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
              const totalCount = group.pdfs.length + group.videos.length;

              return (
                <article
                  key={group.key}
                  style={{
                    ...styles.chapterCard,
                    background: theme.soft,
                    borderColor: totalCount > 1 ? `${theme.primary}66` : "#E2E8F0",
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
                        {totalCount > 1 ? <FaFolderOpen /> : <FaFolder />}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 style={styles.chapterTitle}>{group.title}</h3>
                        <div style={styles.chapterMeta}>
                          <span>{group.subject}</span>
                          <span>•</span>
                          <span>Class {studentClass}</span>
                        </div>
                      </div>
                    </div>

                    <span
                      style={{
                        ...styles.multiChip,
                        background: theme.light,
                        color: theme.primary,
                      }}
                    >
                      {group.pdfs.length} PDF • {group.videos.length} Vid
                    </span>
                  </div>

                  {/* SEPARATED PDF NOTES SECTION */}
                  {group.pdfs.length > 0 && (
                    <div style={styles.sectionBlock}>
                      <div style={styles.sectionLabel}>
                        <FaFilePdf style={{ color: theme.primary }} />
                        <span>PDF Notes ({group.pdfs.length})</span>
                      </div>

                      <div style={styles.topicList}>
                        {group.pdfs.map((pdfItem, idx) => {
                          const itemId = pdfItem._uid || pdfItem.id || idx;
                          const isDownloading = downloadingId === itemId;

                          return (
                            <div key={itemId} style={styles.topicRow}>
                              <div style={styles.topicInfo}>
                                <span style={styles.seqBadge}>
                                  {idx + 1}
                                </span>
                                <span style={styles.topicLabel}>
                                  {pdfItem.title || group.title}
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
                    </div>
                  )}

                  {/* SEPARATED SEQUENCED VIDEO LECTURES SECTION */}
                  {group.videos.length > 0 && (
                    <div style={styles.sectionBlock}>
                      <div style={styles.sectionLabel}>
                        <FaVideo style={{ color: theme.primary }} />
                        <span>Video Lectures ({group.videos.length})</span>
                      </div>

                      <div style={styles.topicList}>
                        {group.videos.map((vidItem, idx) => {
                          const itemId = vidItem._uid || vidItem.id || idx;
                          const videoUrl =
                            vidItem.video_url ||
                            vidItem.youtube_url ||
                            vidItem.file_path;

                          return (
                            <div key={itemId} style={styles.topicRow}>
                              <div style={styles.topicInfo}>
                                <span
                                  style={{
                                    ...styles.seqBadge,
                                    background: theme.light,
                                    color: theme.primary,
                                  }}
                                >
                                  V{idx + 1}
                                </span>
                                <span style={styles.topicLabel}>
                                  {vidItem.title || `Lecture ${idx + 1}`}
                                </span>
                              </div>

                              <div style={styles.topicActions}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openVideoPlayer(
                                      videoUrl,
                                      vidItem.title || group.title
                                    )
                                  }
                                  style={{
                                    ...styles.readBtn,
                                    background: theme.primary,
                                  }}
                                >
                                  <FaPlay />
                                  Watch
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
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
   STYLES (MOBILE + DESKTOP SAFE)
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
    overflowX: "hidden",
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
    padding: "0 16px",
    background: "#1E293B",
    color: "#FFFFFF",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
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
    flexShrink: 0,
  },
  iframe: {
    flex: 1,
    width: "100%",
    border: "none",
    background: "#FFFFFF",
  },
  videoFallbackWrap: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
  },
  videoPlayer: {
    width: "100%",
    maxWidth: "960px",
    maxHeight: "80vh",
    borderRadius: "12px",
    background: "#000000",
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
    padding: "40px clamp(14px, 3.5vw, 56px) 34px",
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
    fontSize: "clamp(30px, 4.8vw, 54px)",
    lineHeight: 1.08,
    margin: "14px 0 10px",
    fontWeight: 900,
    letterSpacing: "-1.5px",
  },
  heroTitleAccent: {
    color: "#FBBF24",
  },
  heroDescription: {
    maxWidth: "720px",
    margin: "0 auto",
    color: "#E7E5E4",
    fontSize: "14px",
    lineHeight: 1.6,
  },
  searchBox: {
    position: "relative",
    width: "100%",
    maxWidth: "860px",
    margin: "22px auto 18px",
  },
  searchIcon: {
    position: "absolute",
    left: "18px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#78716C",
    fontSize: "15px",
    zIndex: 2,
  },
  searchInput: {
    width: "100%",
    height: "50px",
    boxSizing: "border-box",
    padding: "0 48px",
    borderRadius: "14px",
    border: "1px solid rgba(255,255,255,0.16)",
    outline: "none",
    background: "#FFFFFF",
    color: "#0F172A",
    fontSize: "14px",
    fontWeight: 600,
    boxShadow: "0 14px 34px rgba(0,0,0,0.22)",
  },
  clearSearch: {
    position: "absolute",
    right: "10px",
    top: "50%",
    transform: "translateY(-50%)",
    width: "32px",
    height: "32px",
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
    gap: "20px",
    flexWrap: "wrap",
  },
  heroStat: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    textAlign: "left",
  },
  statIcon: {
    width: "34px",
    height: "34px",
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
    height: "26px",
    width: "1px",
    background: "rgba(255,255,255,0.15)",
  },
  main: {
    width: "100%",
    padding: "22px clamp(12px, 3vw, 48px) 56px",
    boxSizing: "border-box",
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    paddingBottom: "16px",
    marginBottom: "20px",
    borderBottom: "1px solid #E2E8F0",
  },
  topBarRight: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap",
  },
  filterGroup: {
    display: "inline-flex",
    border: "1px solid #CBD5E1",
    borderRadius: "10px",
    overflow: "hidden",
    background: "#FFFFFF",
  },
  filterBtn: {
    border: "none",
    padding: "7px 12px",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
  },
  pathArea: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
  },
  backButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px 14px",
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
    marginBottom: "3px",
  },
  crumbClickable: {
    textDecoration: "underline",
    cursor: "pointer",
    fontWeight: 600,
  },
  sectionHeading: {
    margin: 0,
    fontSize: "clamp(18px, 2.4vw, 23px)",
    fontWeight: 800,
    letterSpacing: "-0.3px",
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
    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
    gap: "16px",
  },
  subjectFolderCard: {
    border: "1.5px solid #E2E8F0",
    borderRadius: "16px",
    padding: "18px",
    textAlign: "left",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    boxShadow: "0 6px 18px rgba(15, 23, 42, 0.04)",
  },
  folderCardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  folderGlyphBox: {
    width: "44px",
    height: "44px",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "20px",
  },
  folderBadge: {
    fontSize: "11px",
    fontWeight: 800,
    padding: "4px 10px",
    borderRadius: "999px",
  },
  folderName: {
    fontSize: "17px",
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
    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))",
    gap: "16px",
  },
  chapterCard: {
    border: "1px solid #E2E8F0",
    borderRadius: "16px",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    minWidth: 0,
  },
  chapterTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "10px",
    flexWrap: "wrap",
  },
  chapterTitleRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: "10px",
    minWidth: 0,
    flex: 1,
  },
  chapterFolderIcon: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "15px",
    flexShrink: 0,
  },
  chapterTitle: {
    margin: "0 0 3px",
    fontSize: "16px",
    fontWeight: 800,
    wordBreak: "break-word",
  },
  chapterMeta: {
    display: "flex",
    gap: "6px",
    fontSize: "12px",
    color: "#64748B",
    fontWeight: 600,
  },
  multiChip: {
    fontSize: "11px",
    fontWeight: 800,
    padding: "4px 10px",
    borderRadius: "999px",
    flexShrink: 0,
  },
  sectionBlock: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    paddingTop: "10px",
    borderTop: "1px solid rgba(15, 23, 42, 0.08)",
  },
  sectionLabel: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "12px",
    fontWeight: 800,
    color: "#334155",
    textTransform: "uppercase",
    letterSpacing: "0.4px",
  },
  topicList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  topicRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px",
    padding: "10px 12px",
    borderRadius: "12px",
    background: "#FFFFFF",
    border: "1px solid #E2E8F0",
    flexWrap: "wrap",
  },
  topicInfo: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    minWidth: "170px",
    flex: "1 1 170px",
  },
  seqBadge: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "24px",
    height: "24px",
    padding: "0 6px",
    borderRadius: "7px",
    background: "#F1F5F9",
    color: "#334155",
    fontSize: "11px",
    fontWeight: 800,
    flexShrink: 0,
  },
  topicLabel: {
    fontSize: "13px",
    fontWeight: 700,
    color: "#0F172A",
    lineHeight: 1.35,
    wordBreak: "break-word",
  },
  topicActions: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexShrink: 0,
  },
  readBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    border: "none",
    borderRadius: "8px",
    padding: "7px 12px",
    color: "#FFFFFF",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  downloadBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    border: "1px solid #CBD5E1",
    borderRadius: "8px",
    padding: "6px 11px",
    background: "#F8FAFC",
    color: "#0F172A",
    fontSize: "12px",
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  loadingArea: {
    padding: "64px 20px",
    textAlign: "center",
    color: "#64748B",
  },
  loadingIcon: {
    fontSize: "32px",
    marginBottom: "10px",
    color: PALETTE.amber,
  },
  emptyState: {
    padding: "64px 24px",
    textAlign: "center",
    border: "1.5px dashed #CBD5E1",
    borderRadius: "16px",
    background: "#FFFFFF",
    color: "#475569",
  },
  emptyIcon: {
    fontSize: "34px",
    color: "#94A3B8",
    marginBottom: "10px",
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