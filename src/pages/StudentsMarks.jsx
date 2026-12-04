import React, { useState, useEffect, useRef, useMemo } from "react";
import api from "../services/api";
import { Line } from "react-chartjs-2";
import { motion, AnimatePresence } from "framer-motion";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const StudentMarks = () => {
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const userRef = useRef(user);
  const studentId = userRef.current?.id;

  const [marks, setMarks] = useState([]);
  const [message, setMessage] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaInput, setCaptchaInput] = useState("");
  const [isFetching, setIsFetching] = useState(false);

  // Fast step-by-step reveal counters
  const [revealedWaveCount, setRevealedWaveCount] = useState(0);
  const [revealedPointsCount, setRevealedPointsCount] = useState(0);

  const [activeSubjects, setActiveSubjects] = useState(() => {
    if (!studentId) return [];
    const savedActiveStore = JSON.parse(
      localStorage.getItem("userActiveSubjects") || "{}"
    );
    return savedActiveStore[studentId] || [];
  });

  const [showPrePopup, setShowPrePopup] = useState(false);
  const [showPostPopup, setShowPostPopup] = useState(false);
  const [performanceMsg, setPerformanceMsg] = useState("");
  const [isLowScoreAlert, setIsLowScoreAlert] = useState(false);
  const [lastUploadedSubjectDetail, setLastUploadedSubjectDetail] = useState(null);
  const [latestCheckedMarks, setLatestCheckedMarks] = useState([]);

  const generateCaptcha = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    setCaptcha(code);
  };

  const calculateAverage = (dataList) => {
    if (!dataList || dataList.length === 0) return 0;
    const validItems = dataList.filter((m) => Number(m.obtained_marks) !== 1);
    if (validItems.length === 0) return 0;
    const obt = validItems.reduce(
      (a, b) => a + Math.max(0, Number(b.obtained_marks)),
      0
    );
    const tot = validItems.reduce((a, b) => a + Number(b.total_marks || 0), 0);
    return tot ? ((obt / tot) * 100).toFixed(1) : 0;
  };

  const autoFetchAndSyncMarks = (currentLocalMarks) => {
    if (!userRef.current?.id) return;

    api
      .post(`/api/marks/check`, {
        studentId: userRef.current.id,
        studentName: userRef.current.name,
        session: userRef.current.session,
      })
      .then((res) => {
        if (
          res.data?.success &&
          Array.isArray(res.data.data) &&
          res.data.data.length > 0
        ) {
          const fetchedData = res.data.data;

          if (currentLocalMarks.length === 0) {
            setMarks(fetchedData);
            const savedMarks = JSON.parse(
              localStorage.getItem("userMarks") || "{}"
            );
            savedMarks[userRef.current.id] = fetchedData;
            localStorage.setItem("userMarks", JSON.stringify(savedMarks));
          }

          const seenStore = JSON.parse(
            localStorage.getItem("seenMarksIds") || "{}"
          );
          const studentSeenIds = seenStore[userRef.current.id] || [];
          const currentIds = currentLocalMarks.map((m) => m.id);

          const newEntries = fetchedData.filter(
            (m) => !currentIds.includes(m.id) && !studentSeenIds.includes(m.id)
          );

          if (newEntries.length > 0 && currentLocalMarks.length > 0) {
            const sortedNew = [...newEntries].sort(
              (a, b) => new Date(b.test_date) - new Date(a.test_date)
            );
            const latestOne = sortedNew[0];
            setLastUploadedSubjectDetail(latestOne);

            const obt = Number(latestOne.obtained_marks);
            const tot = Number(latestOne.total_marks || 100);
            const pct = obt > 1 && tot > 0 ? (obt / tot) * 100 : 0;
            setIsLowScoreAlert(obt === 0 || pct < 50);
            setShowPrePopup(true);
          }
        }
      })
      .catch((err) =>
        console.error("Silent recovery dashboard sync failed", err)
      );
  };

  useEffect(() => {
    generateCaptcha();

    const savedMarksData = JSON.parse(localStorage.getItem("userMarks") || "{}");
    const localMarks = savedMarksData[studentId] || [];

    const savedLatest = JSON.parse(
      localStorage.getItem("latestCheckHistory") || "{}"
    );
    const lastEntries = savedLatest[studentId] || [];

    if (localMarks.length > 0) {
      setMarks(localMarks);
    }

    setLatestCheckedMarks(lastEntries);
    autoFetchAndSyncMarks(localMarks);
  }, [studentId]);

  const acknowledgeNewMarksAsSeen = (dataList) => {
    if (!userRef.current?.id) return;
    const seenStore = JSON.parse(localStorage.getItem("seenMarksIds") || "{}");
    const studentSeenIds = seenStore[userRef.current.id] || [];

    const currentIds = dataList.map((m) => m.id);
    const updatedSeenIds = [...new Set([...studentSeenIds, ...currentIds])];

    seenStore[userRef.current.id] = updatedSeenIds;
    localStorage.setItem("seenMarksIds", JSON.stringify(seenStore));
  };

  const handleCheckMarks = () => {
    if (captchaInput.trim().toUpperCase() !== captcha.toUpperCase()) {
      setMessage("Captcha incorrect!");
      generateCaptcha();
      return;
    }

    setIsFetching(true);
    setMessage("Connecting to live database...");

    api
      .post(`/api/marks/check`, {
        studentId: userRef.current.id,
        studentName: userRef.current.name,
        session: userRef.current.session,
      })
      .then((res) => {
        if (
          res.data?.success &&
          Array.isArray(res.data.data) &&
          res.data.data.length > 0
        ) {
          const fetchedData = res.data.data;

          const oldAvg = parseFloat(calculateAverage(marks));
          const newAvg = parseFloat(calculateAverage(fetchedData));
          const diff = (newAvg - oldAvg).toFixed(1);

          const currentIds = marks.map((m) => m.id);
          const freshCheckedEntries = fetchedData.filter(
            (m) => !currentIds.includes(m.id)
          );

          const latestTarget =
            freshCheckedEntries.length > 0
              ? [...freshCheckedEntries].sort(
                  (a, b) => new Date(b.test_date) - new Date(a.test_date)
                )[0]
              : [...fetchedData].sort(
                  (a, b) => new Date(b.test_date) - new Date(a.test_date)
                )[0];

          const latestObt = Number(latestTarget?.obtained_marks ?? 0);
          const latestTot = Number(latestTarget?.total_marks || 100);
          const latestPct =
            latestObt > 1 && latestTot > 0 ? (latestObt / latestTot) * 100 : 0;

          const isLow =
            latestObt === 0 || latestPct < 50 || parseFloat(diff) < 0;
          setIsLowScoreAlert(isLow);

          setPerformanceMsg(
            parseFloat(diff) >= 0 && !isLow
              ? `Your performance improved by ${diff}%! Great job.`
              : latestObt === 0
              ? `Marked Absent / 0 score in ${
                  latestTarget?.subject || "test"
                }. Don't lose hope—bounce back stronger!`
              : `Score is ${latestPct.toFixed(1)}% in ${
                  latestTarget?.subject || "test"
                }. Every setback is a setup for a comeback!`
          );

          setLastUploadedSubjectDetail(latestTarget);
          setMarks(fetchedData);

          const savedMarks = JSON.parse(
            localStorage.getItem("userMarks") || "{}"
          );
          savedMarks[userRef.current.id] = fetchedData;
          localStorage.setItem("userMarks", JSON.stringify(savedMarks));

          acknowledgeNewMarksAsSeen(fetchedData);

          const historyStore = JSON.parse(
            localStorage.getItem("latestCheckHistory") || "{}"
          );
          let updatedTopBadges = [];
          if (freshCheckedEntries.length > 0) {
            const oldSavedBadges = historyStore[userRef.current.id] || [];
            updatedTopBadges = [
              ...freshCheckedEntries,
              ...oldSavedBadges,
            ].slice(0, 10);
          } else {
            updatedTopBadges =
              historyStore[userRef.current.id] ||
              [...fetchedData]
                .sort((a, b) => new Date(b.test_date) - new Date(a.test_date))
                .slice(0, 5);
          }

          setLatestCheckedMarks(updatedTopBadges);
          historyStore[userRef.current.id] = updatedTopBadges;
          localStorage.setItem(
            "latestCheckHistory",
            JSON.stringify(historyStore)
          );

          setMessage("Dashboard updated successfully!");
          setShowPrePopup(false);
          setShowPostPopup(true);
          setCaptchaInput("");
          generateCaptcha();
        } else {
          setMessage("No new test records found.");
        }
      })
      .catch(() => setMessage("Failed to connect to server."))
      .finally(() => {
        setIsFetching(false);
      });
  };

  const handleClosePrePopup = () => {
    setShowPrePopup(false);
    acknowledgeNewMarksAsSeen(marks);
  };

  const sorted = useMemo(
    () =>
      [...marks].sort(
        (a, b) => new Date(a.test_date) - new Date(b.test_date)
      ),
    [marks]
  );

  const subjects = [...new Set(sorted.map((m) => m.subject))];
  const colors = [
    "#D4AF37",
    "#FF7F50",
    "#87CEEB",
    "#90EE90",
    "#AD6E55",
    "#DDA0DD",
    "#007DD1",
    "#E41700",
  ];

  const visibleSubjects = activeSubjects.length > 0 ? activeSubjects : subjects;

  // AI-generated Overall Performance Wave points (NO DATES MENTIONED)
  const validOverallWaveRecords = useMemo(
    () => sorted.filter((m) => Number(m.obtained_marks) !== 1),
    [sorted]
  );

  useEffect(() => {
    if (validOverallWaveRecords.length === 0) {
      setRevealedWaveCount(0);
      return;
    }
    if (revealedWaveCount < validOverallWaveRecords.length) {
      const t = setTimeout(() => {
        setRevealedWaveCount((prev) =>
          Math.min(prev + 1, validOverallWaveRecords.length)
        );
      }, 55);
      return () => clearTimeout(t);
    }
  }, [validOverallWaveRecords.length, revealedWaveCount]);

  const topAiWaveLabels = useMemo(
    () => validOverallWaveRecords.map((_, idx) => `Step ${idx + 1}`),
    [validOverallWaveRecords]
  );

  const topAiWaveValues = useMemo(() => {
    return validOverallWaveRecords.map((item, idx) => {
      if (idx >= revealedWaveCount) return null;
      const obt = Number(item.obtained_marks);
      const tot = Number(item.total_marks || 100);
      if (obt <= 0) return 0; // Absent or 0 drops smoothly to bottom (0)
      return tot > 0 ? +((obt / tot) * 100).toFixed(1) : 0;
    });
  }, [validOverallWaveRecords, revealedWaveCount]);

  const topSingleWaveChartData = {
    labels: topAiWaveLabels,
    datasets: [
      {
        label: "AI Performance Wave",
        data: topAiWaveValues,
        borderColor: "#38BDF8",
        backgroundColor: "rgba(56, 189, 248, 0.24)",
        fill: true,
        tension: 0.48,
        spanGaps: true,
        pointRadius: 3.5,
        pointHoverRadius: 6,
        pointBackgroundColor: "#FFD700",
        pointBorderColor: "#0f172a",
        pointBorderWidth: 1.5,
      },
    ],
  };

  const topSingleWaveOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 280, easing: "easeOutCubic" },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => {
            const idx = items?.[0]?.dataIndex ?? 0;
            const rec = validOverallWaveRecords[idx];
            return rec ? `${rec.subject}` : "Performance";
          },
          label: (ctx) =>
            ctx.parsed.y === 0
              ? "Score: 0% (Absent / Zero)"
              : `Performance: ${ctx.parsed.y}%`,
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        ticks: { color: "#cbd5e1", callback: (v) => v + "%" },
        grid: { color: "rgba(255,255,255,0.10)" },
      },
      x: {
        display: false, // No dates or x-labels shown on top AI wave
        grid: { display: false },
      },
    },
  };

  const labels = [
    ...new Set(
      sorted
        .filter((m) => visibleSubjects.includes(m.subject))
        .map((m) => new Date(m.test_date).toLocaleDateString())
    ),
  ];

  // Fast & smooth step-by-step point reveal for bottom trajectory chart
  useEffect(() => {
    if (labels.length === 0) {
      setRevealedPointsCount(0);
      return;
    }
    if (revealedPointsCount < labels.length) {
      const t = setTimeout(() => {
        setRevealedPointsCount((prev) => Math.min(prev + 1, labels.length));
      }, 100);
      return () => clearTimeout(t);
    }
  }, [labels.length, revealedPointsCount]);

  const datasets = visibleSubjects.map((subject, idx) => ({
    label: subject,
    data: labels.map((date, labelIdx) => {
      if (labelIdx >= revealedPointsCount) return null;

      const mark = sorted.find(
        (m) =>
          m.subject === subject &&
          new Date(m.test_date).toLocaleDateString() === date
      );
      if (!mark) return null;

      const obt = Number(mark.obtained_marks);
      const tot = Number(mark.total_marks || 100);

      if (obt === 1) return null;
      if (obt === 0 || obt <= 0) return 0; // Absent or 0 dips smoothly to 0
      return tot > 0 ? +((obt / tot) * 100).toFixed(1) : 0;
    }),
    borderColor: colors[idx % colors.length],
    backgroundColor: `${colors[idx % colors.length]}33`,
    fill: true,
    tension: 0.4,
    spanGaps: true,
    pointRadius: 5,
    pointHoverRadius: 8,
  }));

  const chartData = { labels, datasets };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300, easing: "easeOutCubic" },
    plugins: {
      legend: {
        position: "top",
        onClick: (_, item) => {
          const subject = item.text;
          setActiveSubjects((prev) => {
            const updated = prev.includes(subject)
              ? prev.filter((s) => s !== subject)
              : [...prev, subject];

            const savedActiveStore = JSON.parse(
              localStorage.getItem("userActiveSubjects") || "{}"
            );
            savedActiveStore[studentId] = updated;
            localStorage.setItem(
              "userActiveSubjects",
              JSON.stringify(savedActiveStore)
            );

            return updated;
          });
        },
      },
      title: {
        display: true,
        text: "Overall Performance Trends (0 / Absent Dips Smoothly)",
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        max: 100,
        ticks: { callback: (value) => value + "%" },
      },
      x: { ticks: { autoSkip: false, maxRotation: 45 } },
    },
  };

  const overallPercentage = calculateAverage(marks);

  const getRemark = (p) => {
    if (p <= 0) return "";
    if (p >= 95) return "Outstanding! Truly exceptional work done.";
    if (p >= 90) return "Excellent! Keep up your efforts.";
    if (p >= 85) return "Elite Performance! You did great.";
    if (p >= 80) return "Very Good! Strong understanding shown.";
    if (p >= 70) return "Good Job! Skills improving consistently.";
    if (p >= 60) return "Consistent Progress. Keep learning steadily.";
    if (p >= 50) return "Average Performance. Can do better.";
    if (p >= 40) return "Scope for Growth. Try harder.";
    if (p >= 33) return "Barely Passing. Need more focus.";
    return "Requires Immediate Focus. Work immediately.";
  };

  const getSubjectSpecificRemark = (p, isAbsent) => {
    if (isAbsent) return "💪 Bounce Back Strong! Every test is a fresh start!";
    if (p >= 95) return "🏆 Outstanding! Masterpiece performance!";
    if (p >= 90) return "🌟 Excellent! Phenomenal execution!";
    if (p >= 85) return "🎖️ Elite Result! Keep shining!";
    if (p >= 80) return "👏 Very Good! Strong command!";
    if (p >= 70) return "👍 Good Job! Consistent progress!";
    if (p >= 60) return "💡 Decent Effort! Steady on track.";
    if (p >= 50) return "🔥 Keep Pushing! You're close to a big jump!";
    if (p >= 33) return "💪 Don't Give Up! Focus on key topics & rise!";
    return "🔥 Comeback Time! Small daily steps make big wins!";
  };

  const grouped = marks.reduce((acc, m) => {
    if (!acc[m.subject]) acc[m.subject] = [];
    acc[m.subject].push(m);
    return acc;
  }, {});

  const styles = {
    container: {
      margin: 0,
      padding: 0,
      fontFamily: "'Segoe UI', Tahoma, sans-serif",
      background: "#F5F6FA",
      minHeight: "100vh",
      width: "100%",
      boxSizing: "border-box",
      overflowX: "hidden",
    },
    popupOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      width: "100%",
      height: "100%",
      background: "rgba(0,0,0,0.85)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 10000,
      padding: "20px",
    },
    popupContent: {
      background: "#fff",
      padding: "30px",
      borderRadius: "20px",
      textAlign: "center",
      maxWidth: "420px",
      width: "100%",
      boxShadow: "0 20px 40px rgba(0,0,0,0.4)",
    },
    latestSection: {
      margin: "15px 12px",
      background: "#fff",
      padding: "15px",
      borderRadius: "15px",
      border: "1px solid #dcdde1",
      boxShadow: "0 2px 10px rgba(0,0,0,0.05)",
    },
    latestBadge: {
      padding: "10px 15px",
      borderRadius: "10px",
      background: "linear-gradient(to right, #2b5876, #4e4376)",
      color: "#fff",
      fontSize: "13px",
      fontWeight: "bold",
      whiteSpace: "nowrap",
      display: "inline-block",
      marginRight: "10px",
    },
    subjectCircleCard: {
      minWidth: "115px",
      background: "#fff",
      padding: "18px 10px",
      borderRadius: "18px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      boxShadow: "0 5px 15px rgba(0,0,0,0.06)",
      transition: "transform 0.3s",
    },
    tableWrapper: {
      background: "#fff",
      padding: "18px",
      borderRadius: "15px",
      margin: "20px 12px",
      boxShadow: "0 6px 18px rgba(0,0,0,0.05)",
      overflowX: "auto",
    },
  };

  return (
    <div style={styles.container}>
      <AnimatePresence>
        {showPrePopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={styles.popupOverlay}
          >
            <motion.div
              initial={{ scale: 0.7, y: 100 }}
              animate={{ scale: 1, y: 0 }}
              style={styles.popupContent}
            >
              <motion.div
                animate={
                  isLowScoreAlert
                    ? { scale: [1, 1.22, 1], rotate: [-6, 6, -4, 4, 0] }
                    : { y: [0, -8, 0] }
                }
                transition={{
                  repeat: Infinity,
                  duration: 1.4,
                  ease: "easeInOut",
                }}
                style={{
                  fontSize: "52px",
                  marginBottom: "10px",
                  display: "inline-block",
                }}
              >
                {isLowScoreAlert ? "💪🔥" : "🔔✨"}
              </motion.div>

              <h2
                style={{
                  color: isLowScoreAlert ? "#d97706" : "#2b5876",
                  margin: 0,
                }}
              >
                {isLowScoreAlert
                  ? "Stay Motivated! New Marks"
                  : "New Marks Uploaded! 🎉"}
              </h2>

              <p style={{ color: "#666", margin: "12px 0 10px 0" }}>
                {isLowScoreAlert
                  ? "Don't worry about low marks—every step forward counts!"
                  : "Teacher has updated scores. Latest evaluation:"}
              </p>

              {lastUploadedSubjectDetail &&
                (() => {
                  const obt = Number(lastUploadedSubjectDetail.obtained_marks);
                  const tot = Number(
                    lastUploadedSubjectDetail.total_marks || 100
                  );
                  const subPct =
                    obt > 1 && tot > 0 ? ((obt / tot) * 100).toFixed(1) : 0;
                  return (
                    <div
                      style={{
                        background: "#f1f6fa",
                        padding: "12px",
                        borderRadius: "12px",
                        marginBottom: "15px",
                        border: "1px dashed #2b5876",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "16px",
                          fontWeight: "bold",
                          color: "#2b5876",
                        }}
                      >
                        📚 {lastUploadedSubjectDetail.subject}
                      </div>
                      <div
                        style={{
                          fontSize: "18px",
                          fontWeight: "900",
                          color: "#D4AF37",
                          margin: "4px 0",
                        }}
                      >
                        {obt === 0
                          ? "Absent (0)"
                          : obt === 1
                          ? "Not given"
                          : `Marks: ${obt} / ${tot} (${subPct}%)`}
                      </div>
                      {obt !== 1 && (
                        <div
                          style={{
                            fontSize: "13px",
                            fontWeight: "bold",
                            color: "#27ae60",
                            marginTop: "6px",
                          }}
                        >
                          {getSubjectSpecificRemark(subPct, obt === 0)}
                        </div>
                      )}
                    </div>
                  );
                })()}

              <button
                onClick={handleClosePrePopup}
                style={{
                  background: "#3498DB",
                  color: "#fff",
                  border: "none",
                  padding: "14px",
                  borderRadius: "12px",
                  width: "100%",
                  fontWeight: "bold",
                  cursor: "pointer",
                  boxShadow: "0 4px 12px rgba(52, 152, 219, 0.3)",
                }}
              >
                🚀 Please Check Marks
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPostPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={styles.popupOverlay}
          >
            <motion.div
              initial={{ rotate: -5, scale: 0.9 }}
              animate={{ rotate: 0, scale: 1 }}
              style={styles.popupContent}
            >
              <motion.div
                animate={
                  isLowScoreAlert
                    ? { scale: [1, 1.25, 1], y: [0, -8, 0], rotate: [-5, 5, 0] }
                    : { scale: [1, 1.12, 1] }
                }
                transition={{
                  repeat: Infinity,
                  duration: 1.35,
                  ease: "easeInOut",
                }}
                style={{
                  fontSize: "54px",
                  marginBottom: "8px",
                  display: "inline-block",
                }}
              >
                {isLowScoreAlert ? "💪🚀" : "🎉🏆"}
              </motion.div>

              <h2
                style={{
                  color: !isLowScoreAlert ? "#2ECC71" : "#E67E22",
                  margin: 0,
                }}
              >
                {!isLowScoreAlert ? "Well Done!" : "Keep Rising! You Got This!"}
              </h2>

              <p
                style={{
                  margin: "14px 0",
                  fontSize: "15.5px",
                  lineHeight: "1.5",
                  color: "#333",
                }}
              >
                {performanceMsg}
              </p>

              {lastUploadedSubjectDetail &&
                (() => {
                  const obt = Number(lastUploadedSubjectDetail.obtained_marks);
                  const tot = Number(
                    lastUploadedSubjectDetail.total_marks || 100
                  );
                  const subPct =
                    obt > 1 && tot > 0 ? ((obt / tot) * 100).toFixed(1) : 0;
                  return (
                    <div
                      style={{
                        background: "#f8f9fa",
                        padding: "12px",
                        borderRadius: "12px",
                        marginBottom: "20px",
                        border: "1px solid #dcdde1",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "15px",
                          fontWeight: "bold",
                          color: "#2f3640",
                        }}
                      >
                        📖 Latest Subject:{" "}
                        <span style={{ color: "#2b5876" }}>
                          {lastUploadedSubjectDetail.subject}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "17px",
                          fontWeight: "900",
                          color: "#e67e22",
                          margin: "4px 0",
                        }}
                      >
                        {obt === 0
                          ? "Absent (0)"
                          : obt === 1
                          ? "Not given"
                          : `Score: ${obt} / ${tot} (${subPct}%)`}
                      </div>
                      {obt !== 1 && (
                        <div
                          style={{
                            fontSize: "12.5px",
                            fontWeight: "bold",
                            color: "#2980b9",
                            marginTop: "5px",
                          }}
                        >
                          {getSubjectSpecificRemark(subPct, obt === 0)}
                        </div>
                      )}
                    </div>
                  );
                })()}

              <button
                onClick={() => setShowPostPopup(false)}
                style={{
                  background: "#2b5876",
                  color: "#fff",
                  border: "none",
                  padding: "14px",
                  borderRadius: "12px",
                  width: "100%",
                  fontWeight: "bold",
                  cursor: "pointer",
                  boxShadow: "0 4px 12px rgba(43, 88, 118, 0.3)",
                }}
              >
                📊 Show My Report
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOP SINGLE OVERALL PERFORMANCE WAVE (NO DATES MENTIONED) */}
      {topAiWaveLabels.length > 0 && (
        <div
          style={{
            margin: "12px 12px 0 12px",
            background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
            borderRadius: "20px",
            padding: "16px",
            color: "#fff",
            boxShadow: "0 10px 24px rgba(15, 23, 42, 0.2)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "8px",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: "14px", fontWeight: "800" }}>
              🌊 Overall Performance Wave
            </span>
            <span
              style={{ fontSize: "12px", fontWeight: "700", color: "#FFD700" }}
            >
              Overall Avg: {overallPercentage}%
            </span>
          </div>
          <div style={{ width: "100%", height: "155px" }}>
            <Line data={topSingleWaveChartData} options={topSingleWaveOptions} />
          </div>
        </div>
      )}

      <div style={{ padding: "18px 15px 5px 15px" }}>
        <h2 style={{ margin: 0, color: "#2f3640" }}>Academic Insights</h2>
        <p style={{ margin: "5px 0", color: "#7f8c8d" }}>
          Student:{" "}
          <strong style={{ color: "#2b5876" }}>{userRef.current?.name}</strong>
        </p>
      </div>

      {latestCheckedMarks.length > 0 && (
        <motion.div
          initial={{ x: -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          style={styles.latestSection}
        >
          <p
            style={{
              margin: "0 0 10px 0",
              fontSize: "12px",
              fontWeight: "bold",
              color: "#2b5876",
              textTransform: "uppercase",
            }}
          >
            Last Verified Test Records:
          </p>
          <div
            style={{
              display: "flex",
              overflowX: "auto",
              paddingBottom: "5px",
              gap: "10px",
            }}
          >
            {latestCheckedMarks.map((m, i) => {
              const prevMarks = marks
                .filter((old) => old.subject === m.subject && old.id !== m.id)
                .sort((a, b) => new Date(b.test_date) - new Date(a.test_date))[0];

              const obt = Number(m.obtained_marks);
              const currentPct = obt > 1 ? (obt / m.total_marks) * 100 : 0;
              const prevPct =
                prevMarks && Number(prevMarks.obtained_marks) > 1
                  ? (prevMarks.obtained_marks / prevMarks.total_marks) * 100
                  : null;
              const formattedTestDate = new Date(
                m.test_date
              ).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
              });

              return (
                <motion.div
                  whileHover={{ y: -3 }}
                  key={i}
                  style={styles.latestBadge}
                >
                  <div style={{ fontWeight: "bold", fontSize: "13px" }}>
                    {m.subject}:{" "}
                    {obt === 0
                      ? "Absent"
                      : obt === 1
                      ? "Not given"
                      : `${obt}/${m.total_marks}`}
                    <span
                      style={{
                        fontSize: "10px",
                        marginLeft: "8px",
                        opacity: 0.8,
                        fontWeight: "normal",
                      }}
                    >
                      ({formattedTestDate})
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: "11px",
                      marginTop: "4px",
                      color: "rgba(255,255,255,0.9)",
                      fontWeight: "normal",
                    }}
                  >
                    {obt === 0
                      ? "⚠️ Marked Absent (0)"
                      : obt === 1
                      ? "⚠️ Not Given"
                      : prevPct !== null
                      ? currentPct > prevPct
                        ? "↑ Improved Score"
                        : currentPct < prevPct
                        ? "↓ Target Area"
                        : "→ Maintained Line"
                      : "🎉 Base attempt"}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* SUBJECT CIRCLE CARDS */}
      <div
        style={{
          display: "flex",
          gap: "15px",
          overflowX: "auto",
          padding: "10px 12px 20px 12px",
          scrollbarWidth: "none",
        }}
      >
        {subjects.map((sub, idx) => {
          const subData = grouped[sub];
          const subAvg = calculateAverage(subData);
          return (
            <motion.div
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: idx * 0.04 }}
              key={sub}
              style={styles.subjectCircleCard}
            >
              <div style={{ position: "relative", width: "65px", height: "65px" }}>
                <svg width="65" height="65" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="transparent"
                    stroke="#f1f2f6"
                    strokeWidth="10"
                  />
                  <motion.circle
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: subAvg / 100 }}
                    transition={{ duration: 0.65, ease: "easeOut" }}
                    cx="50"
                    cy="50"
                    r="42"
                    fill="transparent"
                    stroke={colors[idx % colors.length]}
                    strokeWidth="10"
                    strokeLinecap="round"
                    transform="rotate(-90 50 50)"
                  />
                </svg>
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                    fontSize: "13px",
                    fontWeight: "bold",
                  }}
                >
                  {Math.round(subAvg)}%
                </div>
                <div
                  style={{ position: "absolute", top: "-10px", right: "-10px" }}
                >
                  {subAvg >= 95 && <span style={{ fontSize: "20px" }}>🏆</span>}
                  {subAvg >= 85 && subAvg < 95 && (
                    <span style={{ fontSize: "20px" }}>🌟</span>
                  )}
                  {subAvg >= 70 && subAvg < 85 && (
                    <span style={{ fontSize: "20px" }}>🎖️</span>
                  )}
                </div>
              </div>
              <p
                style={{
                  fontSize: "12px",
                  marginTop: "12px",
                  fontWeight: "bold",
                  color: "#353b48",
                }}
              >
                {sub}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* MAIN OVERALL PERCENTAGE CARD */}
      <motion.div
        whileInView={{ opacity: 1, y: 0 }}
        initial={{ opacity: 0, y: 30 }}
        style={{
          margin: "0 12px 25px 12px",
          background: "linear-gradient(135deg, #2b5876 0%, #4e4376 100%)",
          borderRadius: "24px",
          padding: "40px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          color: "#fff",
          boxShadow: "0 12px 24px rgba(43, 88, 118, 0.3)",
        }}
      >
        <div style={{ position: "relative", width: "130px", height: "130px" }}>
          <svg width="130" height="130" viewBox="0 0 100 100">
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="transparent"
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="8"
            />
            <motion.circle
              initial={{ pathLength: 0 }}
              animate={{ pathLength: overallPercentage / 100 }}
              transition={{ duration: 0.7 }}
              cx="50"
              cy="50"
              r="45"
              fill="transparent"
              stroke="#FFD700"
              strokeWidth="8"
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
            />
          </svg>
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              fontSize: "26px",
              fontWeight: "900",
            }}
          >
            {overallPercentage}%
          </div>
          {overallPercentage >= 80 && (
            <div
              style={{
                position: "absolute",
                bottom: "-10px",
                right: "-5px",
                fontSize: "30px",
              }}
            >
              👑
            </div>
          )}
        </div>
        <h3 style={{ marginTop: "20px", fontSize: "20px", textAlign: "center" }}>
          {getRemark(overallPercentage)}
        </h3>
      </motion.div>

      {/* MANUAL CAPTCHA SYSTEM */}
      <div style={{ padding: "0 12px" }}>
        <div
          style={{
            background: "#fff",
            borderRadius: "18px",
            padding: "20px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
          }}
        >
          <div
            style={{
              padding: "18px",
              background: "#f8f9fa",
              borderRadius: "10px",
              textAlign: "center",
              fontWeight: "700",
              letterSpacing: "8px",
              fontSize: "20px",
              border: "2px dashed #3498DB",
              color: "#2b5876",
              marginBottom: "15px",
            }}
          >
            {captcha}
          </div>
          <div style={{ display: "flex", gap: "10px", marginBottom: "15px" }}>
            <button
              onClick={generateCaptcha}
              disabled={isFetching}
              style={{
                background: "#f1f2f6",
                color: "#2f3640",
                border: "1px solid #dcdde1",
                padding: "14px",
                borderRadius: "12px",
                flex: 1,
                fontWeight: "bold",
                cursor: isFetching ? "not-allowed" : "pointer",
              }}
            >
              ⟳ New
            </button>
            <input
              type="text"
              value={captchaInput}
              onChange={(e) => setCaptchaInput(e.target.value)}
              disabled={isFetching}
              placeholder="Type Code"
              style={{
                padding: "14px",
                borderRadius: "12px",
                flex: 2,
                border: "1px solid #dcdde1",
                fontSize: "16px",
                outline: "none",
              }}
            />
          </div>
          <button
            onClick={handleCheckMarks}
            disabled={isFetching}
            style={{
              padding: "16px",
              background: isFetching ? "#7f8c8d" : "#2ECC71",
              color: "#fff",
              borderRadius: "12px",
              border: "none",
              width: "100%",
              fontSize: "17px",
              fontWeight: "bold",
              cursor: isFetching ? "not-allowed" : "pointer",
              boxShadow: isFetching
                ? "none"
                : "0 4px 15px rgba(46, 204, 113, 0.3)",
              transition: "all 0.3s ease",
            }}
          >
            {isFetching
              ? "⏳ Processing Update..."
              : "Fetch Live Database Update"}
          </button>
        </div>
      </div>

      {message && (
        <p
          style={{
            color: message.includes("successfully") ? "#27ae60" : "#e74c3c",
            textAlign: "center",
            fontWeight: "bold",
            marginTop: "15px",
          }}
        >
          {message}
        </p>
      )}

      {marks.length > 0 && (
        <div style={{ ...styles.tableWrapper, marginTop: "30px" }}>
          <h4 style={{ margin: "0 0 15px 0", color: "#2f3640" }}>
            Performance Trajectory ({revealedPointsCount}/{labels.length} points)
          </h4>
          <div style={{ minWidth: "650px", height: "380px" }}>
            <Line data={chartData} options={chartOptions} />
          </div>
        </div>
      )}

      {/* DETAILED SUBJECT GRIDS */}
      {Object.keys(grouped).map((subject, idx) => (
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          key={subject}
          style={styles.tableWrapper}
        >
          <h3
            style={{
              borderLeft: `6px solid ${colors[idx % colors.length]}`,
              paddingLeft: "12px",
              color: "#2f3640",
              marginBottom: "18px",
            }}
          >
            {subject}
          </h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "#f9f9fb", textAlign: "left" }}>
                <th style={{ padding: "12px", fontSize: "13px", color: "#7f8c8d" }}>
                  Date
                </th>
                <th style={{ padding: "12px", fontSize: "13px", color: "#7f8c8d" }}>
                  Max
                </th>
                <th style={{ padding: "12px", fontSize: "13px", color: "#7f8c8d" }}>
                  Obt
                </th>
                <th style={{ padding: "12px", fontSize: "13px", color: "#7f8c8d" }}>
                  %
                </th>
                <th style={{ padding: "12px", fontSize: "13px", color: "#7f8c8d" }}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {grouped[subject].map((m) => {
                const obt = Number(m.obtained_marks);
                const isAbsent = obt === 0;
                const isNotGiven = obt === 1;

                const p =
                  !isAbsent && !isNotGiven
                    ? ((obt / m.total_marks) * 100).toFixed(1)
                    : 0;
                const isPass = parseFloat(p) >= 33;

                let rowBgColor = "transparent";
                if (isAbsent) rowBgColor = "#cecde4";
                else if (isNotGiven) rowBgColor = "#ffeeb6";

                return (
                  <tr
                    key={m.id}
                    style={{
                      borderBottom: "1px solid #f1f2f6",
                      backgroundColor: rowBgColor,
                    }}
                  >
                    <td style={{ padding: "12px", fontSize: "14px" }}>
                      {new Date(m.test_date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: "12px", fontSize: "14px" }}>
                      {m.total_marks}
                    </td>
                    <td
                      style={{
                        padding: "12px",
                        fontSize: "14px",
                        fontWeight:
                          isAbsent || isNotGiven ? "bold" : "normal",
                        color: isAbsent
                          ? "#c62828"
                          : isNotGiven
                          ? "#f57f17"
                          : "inherit",
                      }}
                    >
                      {isAbsent ? "Absent" : isNotGiven ? "Not given" : obt}
                    </td>
                    <td
                      style={{
                        padding: "12px",
                        fontSize: "14px",
                        fontWeight: "bold",
                        color: "#2b5876",
                      }}
                    >
                      {isAbsent || isNotGiven ? "-" : `${p}%`}
                    </td>
                    <td style={{ padding: "12px" }}>
                      <span
                        style={{
                          padding: "5px 10px",
                          borderRadius: "8px",
                          fontSize: "11px",
                          fontWeight: "900",
                          color: "#fff",
                          background: isAbsent
                            ? "#923074"
                            : isNotGiven
                            ? "#f39c12"
                            : isPass
                            ? "#2ECC71"
                            : "#E74C3C",
                        }}
                      >
                        {isAbsent
                          ? "ABSENT"
                          : isNotGiven
                          ? "NOT GIVEN"
                          : isPass
                          ? "PASS"
                          : "FAIL"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </motion.div>
      ))}
      <div style={{ height: "60px" }}></div>
    </div>
  );
};

export default StudentMarks;