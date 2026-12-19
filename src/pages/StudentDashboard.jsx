import React, { useState, useEffect, useCallback, useRef } from "react";
import { Routes, Route, Link, useNavigate, useLocation } from "react-router-dom";
import {
  FaClipboardCheck, FaMoneyBillWave, FaChartLine,
  FaComments, FaUserGraduate, FaHome, FaUserAlt,
  FaBars, FaTimes, FaExclamationTriangle,
  FaSignOutAlt, FaBell, FaIdCard, FaGraduationCap, 
  FaChevronRight, FaTasks, FaQuoteLeft, FaStar, FaCalendarAlt,
  FaCheckCircle, FaBookOpen
} from "react-icons/fa";
import { motion, AnimatePresence } from "framer-motion";
import api from "../services/api";

// Sub-Components
import StudentAttendance from "./StudentAttendance";
import StudentFees from "./StudentFees";
import StudentsMarks from "./StudentsMarks";
import StudentProfile from "./StudentProfile";
import StudentStudyMaterial from "./StudentStudyMaterial";
import StudentPage from "./StudentPage";
import StudentFeedback from "./StudentFeedback";
import StudentPerformanceTree from "./StudentPerformanceTree";
import ApplyCorrection from "./ApplyCorrection";
/*============Record previous classes=============*/
import StudentResult from "./Results_details/StudentResult";
import ViewResults from "./Results_details/ViewResults";
import StudentQuizDashboard from "./StudentQuizDashboard";
import AttemptQuizPage from "./AttemptQuizPage";
import QuizReview from './QuizReview';
import RegisterationStudent from "./RegisterationStudent";
import StudentDropApply from "./StudentDropApply";
import StudentsMeetings from "./Meetings/StudentsMeetings";
import VivaVerificationPage from "./VivaVerificationPage";
import AiInterview from "./AiInterview";
import AIInterviewer from "./AIInterviewer";


// Examination Components
import ExamForm from "./Examination/ExamForm";
import GenerateAdmitCard from "./Examination/GenerateAdmitCard";
import ExaminationResult from "./Examination/ExaminationResult";
import StudentInternal from "./Examination/StudentsInternal";

const theme = {
  gradients: {
    primary: "linear-gradient(135deg, #b6b7ff 0%, #8a28e5 100%)",
    success: "linear-gradient(135deg, #10b981 0%, #3b82f6 100%)",
    warning: "linear-gradient(135deg, #85c700 0%, #c15f1ed3 100%)",
    info: "linear-gradient(135deg, #0ea5e9 0%, #2dd4bf 100%)",
    purple: "linear-gradient(135deg, #f4cdd8 0%, #d946ef 100%)",
    dark: "linear-gradient(135deg, #11b611 0%, #0f172a 100%)",
    danger: "linear-gradient(135deg, #b5fe6d 0%, #ff416c 100%)",
  }
};

const quotes = [
  "Success is not final, failure is not fatal.",
  "Believe you can and you're halfway there.",
  "The beautiful thing about learning is that no one can take it away from you.",
  "Every expert was once a beginner.",
  "Push yourself, because no one else is going to do it for you.",
];

const studyImages = [
  "https://images.unsplash.com/photo-1523580846011-d3a5bc25702b",
  "https://mekreview.com/wp-content/uploads/2019/05/teenage-students-in-high-school-hall-talking-PB585ER-1.jpg",
  "https://images.unsplash.com/photo-1503676260728-1c00da094a0b",
  "https://images.unsplash.com/photo-1509062522246-3755977927d7",
];


/* =========================
   UI COMPONENTS (MODALS)
========================= */
const NotificationModal = ({ isOpen, onClose, notifications, navigate }) => (
  <AnimatePresence>
    {isOpen && (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={overlayStyle} onClick={onClose}>
        <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} style={notiModalContainer} onClick={(e) => e.stopPropagation()}>
          <div style={modalTopBar}>
            <span style={{ fontWeight: 'bold', fontSize: '18px' }}>Updates & Alerts</span>
            <FaTimes onClick={onClose} style={{ cursor: 'pointer' }} />
          </div>
          <div style={{ padding: '15px', maxHeight: '400px', overflowY: 'auto' }}>
            {notifications.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px', color: '#94a3b8' }}>
                <FaCheckCircle fontSize="40px" style={{ marginBottom: '10px', color: '#10b981' }} />
                <p>Everything is up to date!</p>
              </div>
            ) : (
              notifications.map((n, i) => (
                <div key={i} style={notiItemStyle} onClick={() => { navigate(n.path); onClose(); }}>
                  <div style={{ ...notiIconCircle, background: n.color }}>{n.icon}</div>
                  <div style={{ flex: 1 }}>
                    <h5 style={{ margin: 0, fontSize: '14px', color: '#1e293b' }}>{n.title}</h5>
                    <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>{n.desc}</p>
                  </div>
                  <FaChevronRight style={{ fontSize: '10px', color: '#cbd5e1' }} />
                </div>
              ))
            )}
          </div>
          <button onClick={onClose} style={modalDoneBtn}>Close</button>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

const PhotoModal = ({ isOpen, user, onClose, navigate }) => (
  <AnimatePresence>
    {isOpen && (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={overlayStyle} onClick={onClose}>
        <motion.div initial={{ scale: 0.8, y: 50 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }} style={bigRectContainer} onClick={(e) => e.stopPropagation()}>
          <div style={modalTopBar}>
              <span style={{fontWeight: 'bold'}}>Student Identity Pass</span>
              <FaTimes onClick={onClose} style={{cursor: 'pointer'}}/>
          </div>
          <div style={modalMainContent}>
            <img src={user.photo || "/default-profile.png"} style={bigRectPhoto} alt="User" />
            <div style={modalDetails}>
                <h2 style={{margin: '0 0 5px 0', color: '#1e293b'}}>{user.name}</h2>
                <div style={badgeRow}>
                   <span style={infoBadge}><FaIdCard /> ID: {user.id}</span>
                   <span style={infoBadge}><FaGraduationCap /> Class: {user.class}</span>
                </div>
                <p style={modalQuotes}>"Education is the premise of progress, in every society, in every family."</p>
                <Link 
                  to="profile" 
                  onClick={onClose} 
                  style={{
                    display: 'block',
                    textAlign: 'center',
                    margin: '0 0 10px 0',
                    color: '#5f84c4',
                    textDecoration: 'none',
                    fontWeight: '300',
                    fontSize: '15px',
                   transition: 'all 1.2s ease'
                  }}
                >
                  View Profile
                </Link>
                <button onClick={onClose} style={modalDoneBtn}>Close View</button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

const FeePopup = ({ isOpen, onClose }) => { 
  const [amount, setAmount] = React.useState(0);

  React.useEffect(() => {
    if (isOpen) {
      try {
        const studentData = JSON.parse(localStorage.getItem('student') || '{}');
        const studentClass = studentData.class || '';
        
        // Fee structure mapping based on class
        const feeStructure = {
          '10th': 1000,
          '12th': 1500,
          // Add more classes and amounts as needed
        };

        const calculatedAmount = feeStructure[studentClass] || 1000; // Default fallback amount
        setAmount(calculatedAmount);
      } catch (err) {
        setAmount(1000);
      }
    }
  }, [isOpen]);

  const handlePayNow = () => { 
    const upiUrl = `upi://pay?pa=9302122613@ybl&pn=SmartZone&am=${amount}&cu=INR&tn=MonthlyFees`; 
    if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) { 
      window.location.href = upiUrl; 
    } else { 
      alert(`Please open on mobile to pay ₹${amount} via UPI.`); 
    } 
  }; 
 
  return ( 
    <AnimatePresence> 
      {isOpen && ( 
        <div style={feeModalOverlay}> 
          <motion.div initial={{ x: 100, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -100, opacity: 0 }} style={feeRectCard}> 
            <div style={feeLeftAccent}><FaExclamationTriangle fontSize="30px" /></div> 
            <div style={feeRightContent}> 
                <h3 style={{margin: 0, color: '#1e293b'}}>Payment Reminder</h3> 
                <p style={{fontSize: '13px', color: '#64748b', margin: '8px 0'}}>Previous month fee is pending.</p> 
                <div style={feeAmountBox}> 
                    <span>Amount Due:</span> 
                    <span style={{fontSize: '18px', fontWeight: '900', color: '#ef4444'}}>₹{amount}</span> 
                </div> 
                <div style={{display: 'flex', gap: '10px', marginTop: '15px'}}> 
                    <button onClick={handlePayNow} style={feePayBtnNew}>Pay Now</button> 
                    <button onClick={onClose} style={feeLaterBtn}>Later</button> 
                </div> 
            </div> 
          </motion.div> 
        </div> 
      )} 
    </AnimatePresence> 
  ); 
};

/* =========================
   DASHBOARD HOME
========================= */
const DashboardHome = ({ navigate, isFeeUnpaid, pendingTasks, isFeedbackPending, user, hasNewMarks, todayClasses,setTodayClasses, dynamicFeeAmount  }) => {
 
  const [greeting, setGreeting] = useState("");
  const [randomQuote, setRandomQuote] = useState("");
  const [imgIndex, setImgIndex] = useState(0);
  const [showTaskAlert, setShowTaskAlert] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const scheduleRequestRef = useRef(0);
  const [headTeacher, setHeadTeacher] = useState(null);

  
  useEffect(() => {
  api
    .get(`/api/teachers/admin/teachers`)
    .then((res) => {
      if (res.data.length > 0) {
        setHeadTeacher(res.data[0]); // first teacher = head
      }
    })
    .catch((err) => console.log(err));
}, []);

  const [attendanceStats, setAttendanceStats] = useState({
present: 0,
total: 0,
percentage: 0,
today: "Not Marked",
records:[]
});
const [showSubjectAttendance, setShowSubjectAttendance] = useState(false);
const [subjectAttendance, setSubjectAttendance] = useState([]);
const [subjectLoading, setSubjectLoading] = useState(false);
const [selectedAttendanceCategory, setSelectedAttendanceCategory] = useState(null);
// Bahar click ya touch karne par popup close karne ke liye
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showSubjectAttendance) {
        // Agar popup open hai, toh use band kar do
        setShowSubjectAttendance(false);
        setSelectedAttendanceCategory(null);
      }
    };

    if (showSubjectAttendance) {
      // Thoda delay taaki turant wala click event conflict na kare
      document.addEventListener("click", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
    }

    return () => {
      document.removeEventListener("click", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [showSubjectAttendance]);
const greenSubjects = subjectAttendance.filter(
  (s) => Number(s.percentage) >= 85
);

//Yellow Subjects
const yellowSubjects = subjectAttendance.filter(
  (s) =>
    Number(s.percentage) >= 75 &&
    Number(s.percentage) < 85
);

//Red Subjects
const redSubjects = subjectAttendance.filter(
  (s) => Number(s.percentage) < 75
);

const totalSubjects = subjectAttendance.length;

const greenPercent =
  totalSubjects > 0
    ? (greenSubjects.length / totalSubjects) * 100
    : 0;

const yellowPercent =
  totalSubjects > 0
    ? (yellowSubjects.length / totalSubjects) * 100
    : 0;

const greenEnd = greenPercent * 3.6;
const yellowEnd = greenEnd + yellowPercent * 3.6;

const getPollColor = (classDate) => {
  const formatDate = (date) => {
    const d = new Date(date);

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const targetDate = formatDate(classDate);

  const records = attendanceStats.records.filter(a => {
    return formatDate(a.date) === targetDate;
  });

  console.log("Poll Date:", targetDate);
  console.log("Matching Records:", records);

  if (!records.length) return "#3b82f6"; // Blue

  const hasPresent = records.some(a => a.status === "Present");
  const hasAbsent = records.some(a => a.status === "Absent");

  if (hasPresent && hasAbsent) return "#f59e0b"; // Orange
  if (hasPresent) return "#22c55e";              // Green
  if (hasAbsent) return "#970f0f";               // Red

  return "#0e6bff";
};



const fetchAttendance = useCallback(async () => {
  if (!user?.id) return;

  try {
    setSubjectLoading(true);

    const [attendanceRes, subjectRes] = await Promise.all([
      api.get(`/api/attendance/${user.id}`),
      api.get(`/api/attendance/subject-wise/${user.id}`)
    ]);

    // =====================================================
    // NORMAL ATTENDANCE
    // =====================================================

    if (attendanceRes.data.success) {
      const data = attendanceRes.data.attendance || [];

      const today = new Date();
      const todayStr = today.toDateString();

      const todayRec = data.find(
        a => new Date(a.date).toDateString() === todayStr
      );

      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth() + 1;

      let monthData = data.filter(a => {
        const d = new Date(a.date);

        return (
          d.getFullYear() === currentYear &&
          d.getMonth() + 1 === currentMonth
        );
      });

      // Add today only if not available
      if (!todayRec) {
        monthData.push({
          date: today.toISOString(),
          status: "Not Marked",
          isToday: true
        });
      } else {
        monthData = monthData.map(rec =>
          new Date(rec.date).toDateString() === todayStr
            ? { ...rec, isToday: true }
            : rec
        );
      }

      // Valid attendance days
      const validDays = monthData.filter(
        a =>
          a.status === "Present" ||
          a.status === "Absent"
      );

      const presentDays = validDays.filter(
        a => a.status === "Present"
      );

      const percent =
        validDays.length === 0
          ? 0
          : ((presentDays.length / validDays.length) * 100).toFixed(1);

      setAttendanceStats({
        present: presentDays.length,
        total: validDays.length,
        percentage: percent,
        today: todayRec?.status || "Not Marked",
        records: data
      });
    }

    // =====================================================
    // SUBJECT ATTENDANCE
    // =====================================================

    if (subjectRes.data.success) {
      setSubjectAttendance(
        subjectRes.data.subjects || []
      );
    } else {
      setSubjectAttendance([]);
    }

  } catch (err) {

    console.log(
      "Attendance fetch error:",
      err.response?.data || err.message
    );

    setSubjectAttendance([]);

  } finally {
    setSubjectLoading(false);
  }

}, [user]);

useEffect(() => {
  fetchAttendance();
}, [fetchAttendance]);

  // 2. // Schedule Fetch karne ka main function
const fetchTodaySchedule = useCallback(async () => {
  if (!user?.class || !user?.id) return;

  const requestId = ++scheduleRequestRef.current;
  setTodayClasses([]);

  const formatDate = (date) => {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const formatTo12Hour = (time) => {
    if (!time) return null;
    if (/AM|PM/i.test(time)) return time;

    const [h, m] = time.split(":");
    let hour = Number(h);
    const ampm = hour >= 12 ? "PM" : "AM";
    hour = hour % 12 || 12;

    return `${String(hour).padStart(2, "0")}:${m} ${ampm}`;
  };

  const getSubject = (item) =>
    String(
      item.subject_name ||
      item.subjectName ||
      item.subjectCode ||
      item.subject_code ||
      item.subject ||
      ""
    ).trim();

  const getTime = (item, type) =>
    item[type] ||
    item[type === "start_time" ? "startTime" : "endTime"] ||
    item[type === "start_time" ? "start_time" : "end_time"] ||
    null;

  try {
    const selectedDateStr = formatDate(selectedDate);
    const todayStr = formatDate(new Date());
    const isPastDate = selectedDateStr < todayStr;

    // Teacher assignment: teacher photo/details ke liye
    const scheduleRes = await api.get(
      `/api/teacher-assignments/student/${user.class}/${selectedDateStr}`
    );

    const scheduledClasses = scheduleRes.data.success
      ? scheduleRes.data.assignments || []
      : [];

    let classes = [];

    // FUTURE DATE: normal scheduled classes
    if (selectedDateStr > todayStr) {
      classes = scheduledClasses.map((cls, index) => ({
        ...cls,
        id: cls.id || `scheduled-${index}`,
        subject_name: getSubject(cls),
        start_time: formatTo12Hour(
          getTime(cls, "start_time")
        ),
        end_time: formatTo12Hour(
          getTime(cls, "end_time")
        ),
        attendanceStatus: "Not Marked",
        isExam: getSubject(cls).toLowerCase().includes("exam"),
      }));
    } else {
      // TODAY / PAST: attendance records fetch karo
      const doneRes = await api.get(
        `/api/attendance/student/${user.id}/done-classes`
      );

      const doneClasses = doneRes.data.success
        ? doneRes.data.classes || []
        : [];

      const attendanceRecords = doneClasses.filter(
        (record) => formatDate(record.date) === selectedDateStr
      );

      // Past date: actual marked records hi show honge
      // Today: schedule bhi rahega, marked classes update hongi
      if (isPastDate) {
        classes = attendanceRecords.map((record, index) => {
          const subject = getSubject(record);
          const normalizedSubject = subject.toLowerCase();
          const isHoliday =
            String(record.status).toLowerCase() === "holiday" ||
            normalizedSubject === "holiday";

          // Teacher details assignment se match karo
        
const teacher = scheduledClasses.find((cls) => {
  const scheduledSubject = getSubject(cls).toLowerCase();

  return (
    scheduledSubject === normalizedSubject ||
    (
      scheduledSubject &&
      normalizedSubject.includes(scheduledSubject)
    ) ||
    (
      normalizedSubject &&
      scheduledSubject.includes(normalizedSubject)
    )
  );
});


          const displaySubject = isHoliday
            ? "Holiday"
            : subject || "Subject";

          return {
            ...(teacher || {}),
            id: record.attendanceId || `attendance-${index}`,
            attendanceId: record.attendanceId,
            studentId: record.studentId,
            subject_name: displaySubject,
            teacher_name: teacher?.teacher_name || "Teacher",
            teacher_code:
              teacher?.teacher_code ||
              teacher?.teacher_id ||
              "ID",
            profile_photo: teacher?.profile_photo || null,
            room_no: teacher?.room_no || "HOME",

           
start_time: isHoliday
  ? null
  : formatTo12Hour(
      record.startTime ||
      record.start_time ||
      getTime(teacher || {}, "start_time")
    ),

end_time: isHoliday
  ? null
  : formatTo12Hour(
      record.endTime ||
      record.end_time ||
      getTime(teacher || {}, "end_time")
    ),


            attendanceStatus: record.status,
            class_date: record.date,
            reason: record.reason || "Holiday Assigned",
            isHoliday,
            isExam: normalizedSubject.includes("exam"),
          };
        });
      } else {
        // Today: schedule ko attendance ke saath merge karo
        classes = scheduledClasses.map((cls, index) => {
          const scheduledSubject = getSubject(cls).toLowerCase();

          const attendance = attendanceRecords.find((record) => {
            const recordedSubject = getSubject(record).toLowerCase();

            return recordedSubject === scheduledSubject;
          });

          return {
            ...cls,
            id: cls.id || `scheduled-${index}`,
            subject_name: getSubject(cls),
            attendanceId: attendance?.attendanceId || null,
            attendanceStatus:
              attendance?.status || "Not Marked",
            start_time: formatTo12Hour(
              attendance
                ? getTime(attendance, "start_time")
                : getTime(cls, "start_time")
            ),
            end_time: formatTo12Hour(
              attendance
                ? getTime(attendance, "end_time")
                : getTime(cls, "end_time")
            ),
            isExam: getSubject(cls).toLowerCase().includes("exam"),
          };
        });

        // Aaj ka exam/Holiday normal schedule mein na ho,
        // toh attendance record ko alag se add karo.
        attendanceRecords.forEach((record, index) => {
          const subject = getSubject(record);
          const normalizedSubject = subject.toLowerCase();
          const isHoliday =
            String(record.status).toLowerCase() === "holiday" ||
            normalizedSubject === "holiday";

          const alreadyIncluded = classes.some(
            (cls) =>
              getSubject(cls).toLowerCase() === normalizedSubject
          );

          if (
            !alreadyIncluded &&
            (isHoliday || normalizedSubject.includes("exam"))
          ) {
            classes.push({
              id: record.attendanceId || `special-${index}`,
              attendanceId: record.attendanceId,
              subject_name: isHoliday ? "Holiday" : subject,
              attendanceStatus: record.status,
              start_time: isHoliday
                ? null
                : formatTo12Hour(getTime(record, "start_time")),
              end_time: isHoliday
                ? null
                : formatTo12Hour(getTime(record, "end_time")),
              reason: record.reason || null,
              isHoliday,
              isExam: normalizedSubject.includes("exam"),
              teacher_name: "Teacher",
              teacher_code: "ID",
              room_no: "HOME",
            });
          }
        });
      }
    }

    setTodayClasses(classes);
  } catch (err) {
    console.error(
      "Schedule error:",
      err.response?.data || err.message
    );
    setTodayClasses([]);
  }
}, [user, selectedDate]);

useEffect(() => {
  fetchTodaySchedule();
}, [fetchTodaySchedule]);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting("Good Morning");
    else if (hour < 17) setGreeting("Good Afternoon");
    else setGreeting("Good Evening");
    setRandomQuote(quotes[Math.floor(Math.random() * quotes.length)]);
    
    const interval = setInterval(() => {
      setImgIndex(prev => (prev + 1) % studyImages.length);
    }, 8000);
    return () => clearInterval(interval);
  }, []);
const getClassStatusColor = (cls) => {
  const status = String(cls.attendanceStatus || "").toLowerCase();

  if (status === "present") return "#16b24f";
  if (status === "absent") return "#d63939";
  if (status === "not marked") return "#2566ce";

  return "#3b82f6";
};
  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 12) setGreeting("Good Morning");
    else if (hour < 17) setGreeting("Good Afternoon");
    else setGreeting("Good Evening");
    setRandomQuote(quotes[Math.floor(Math.random() * quotes.length)]);
    
    const interval = setInterval(() => {
      setImgIndex(prev => (prev + 1) % studyImages.length);
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  const cards = [
    { title: "Attendance", icon: <FaClipboardCheck />, path: "attendance", grad: theme.gradients.success, sub: "Daily Records" },
    { title: "Fees", icon: <FaMoneyBillWave />, path: "fees", grad: theme.gradients.warning, showNotice: isFeeUnpaid, sub: "Finance Status" },
    { title: "Marks", icon: <FaChartLine />, path: "marks", grad: theme.gradients.info, showNotice: hasNewMarks, sub: "Performance" },
    { title: "Tasks", icon: <FaTasks />, path: "task-update", grad: theme.gradients.primary, count: pendingTasks, sub: "Assignments" },
    { title: "Study Lab", icon: <FaBookOpen />, path: "study-material", grad: theme.gradients.dark, sub: "Library" },
     
    { title: "Feedback", icon: <FaStar />, path: "feedback", grad: theme.gradients.purple, showNotice: isFeedbackPending, sub: "Monthly Review" },
  ];

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {pendingTasks > 0 && showTaskAlert && (
        <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} style={taskAlertBar}>
          <div style={{display: 'flex', alignItems: 'center', gap: '12px'}}>
            <div style={{ width: '30px', height: '30px', background: '#fef3c7', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FaTasks />
            </div>
            <span style={{fontSize: '14px', fontWeight: '600'}}>You have {pendingTasks} tasks pending!</span>
          </div>
          <button onClick={() => setShowTaskAlert(false)} style={alertActionBtn}>
            <FaTimes size={10} />
          </button>
        </motion.div>
      )}

      <div style={modernWelcomeStyle(studyImages[imgIndex])}>
        <div style={{ zIndex: 2 }}>
            <h2 style={{ margin: 0, fontSize: '28px', fontWeight: 900 }}>{greeting}, {user?.name?.split(" ")[0]}!</h2>
            <div style={quoteContainer}>
                <FaQuoteLeft style={{fontSize: '12px', color: '#5ff528', opacity: 0.8, marginBottom: '5px'}} />
                <p style={quoteTextStyle}>{randomQuote}</p>
            </div>
            <div style={statusPillRow}>
              <span style={statusPill}><FaStar color="#f59e0b" /> Pro Learner</span>
              <span style={statusPill}><FaCalendarAlt /> Class {user.class}</span>
            </div>
        </div>
      </div>
      

     <div style={cardGrid}>
  {cards.map((c, i) => (
    <motion.div
      key={i}
      whileTap={{ scale: 0.95 }}
      onClick={() => navigate(c.path)}
      style={{
        ...cardBase,
        background: c.grad,
        overflow:
          c.title === "Fees" || c.title === "Attendance"
            ? "visible"
            : "hidden"
      }}
    >
      {/* ================= FEE NOTICE ================= */}
      {c.title === "Fees" && isFeeUnpaid && (
        <div style={feeNoticeBox}>
          <div
            style={{
              fontSize: "15px",
              fontWeight: "900"
            }}
          >
            ⚠ PAYMENT NOTICE
          </div>

          <div
            style={{
              fontSize: "12px",
              marginTop: "6px"
            }}
          >
            Your monthly fee is pending.
          </div>

          <div
            style={{
              marginTop: "6px",
              fontWeight: "bold"
            }}
          >
            Amount Due : ₹{dynamicFeeAmount}
          </div>

          <div
            style={{
              fontSize: "10px",
              opacity: 0.8,
              marginTop: "4px"
            }}
          >
            Please clear dues to avoid interruption.
          </div>
        </div>
      )}

      {/* ================= MARKS NOTICE ================= */}
      {c.title === "Marks" && hasNewMarks && (
        <div style={miniNoticeBadge}>
          CHECK NOW
        </div>
      )}

      {/* ================= NEW COUNT ================= */}
      {c.count > 0 && (
        <div style={miniNoticeBadge}>
          {c.count} NEW
        </div>
      )}

      {/* ================= CARD TOP ================= */}
      <div style={cardTopRow}>
        <div style={iconCircle}>
          {c.icon}
        </div>

        <FaChevronRight style={{ opacity: 0.5 }} />
      </div>

      {/* ================= CARD BOTTOM BODY ================= */}
      <div style={cardBottomBody}>

        {/* ================= ATTENDANCE ================= */}
{/* ================= ATTENDANCE ================= */}
{c.title === "Attendance" && (() => {
  const totalSubjects = subjectAttendance.length;

  const greenSubjects = subjectAttendance.filter(
    (s) => Number(s.percentage) >= 85
  );

  const yellowSubjects = subjectAttendance.filter(
    (s) =>
      Number(s.percentage) >= 75 &&
      Number(s.percentage) < 85
  );

  const redSubjects = subjectAttendance.filter(
    (s) => Number(s.percentage) < 75
  );

  const greenPercent =
    totalSubjects > 0
      ? (greenSubjects.length / totalSubjects) * 100
      : 0;

  const yellowPercent =
    totalSubjects > 0
      ? (yellowSubjects.length / totalSubjects) * 100
      : 0;

  const greenEnd = greenPercent * 3.6;
  const yellowEnd = greenEnd + yellowPercent * 3.6;

  const getCategoryFromClick = (e) => {
    e.stopPropagation();

    if (totalSubjects === 0) return;

    const rect = e.currentTarget.getBoundingClientRect();

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const x = e.clientX - centerX;
    const y = e.clientY - centerY;

    let angle = Math.atan2(y, x) * (180 / Math.PI);

    angle += 90;

    if (angle < 0) {
      angle += 360;
    }

    if (angle < greenEnd) {
      setSelectedAttendanceCategory("green");
    } else if (angle < yellowEnd) {
      setSelectedAttendanceCategory("yellow");
    } else {
      setSelectedAttendanceCategory("red");
    }

    setShowSubjectAttendance(true);
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        marginBottom: "10px",
        position: "relative"
      }}
    >
      {/* ATTENDANCE CIRCLE */}
      <div
        onClick={getCategoryFromClick}
        style={{
          width: "125px",
          height: "125px",
          borderRadius: "50%",
          marginLeft: "8px",
          marginTop: "16px",
          background:
            totalSubjects === 0
              ? "#e5e7eb"
              : `conic-gradient(
                  #15ae4d 0deg ${greenEnd}deg,
                  #facc15 ${greenEnd}deg ${yellowEnd}deg,
                  #ef4444 ${yellowEnd}deg 360deg
                )`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: totalSubjects > 0 ? "pointer" : "default",
          flexShrink: 0,
          border: "1px solid #ffffff",
          boxShadow:
            "0 0 0 1px rgba(219, 220, 222, 0.8), 0 5px 15px rgba(0,0,0,0.15)",
          transition: "all 0.1s ease"
        }}
      >
        {/* INNER CIRCLE */}
        <div
          style={{
            width: "71px",
            height: "71px",
            borderRadius: "50%",
            background: "#ffffff",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            border: "1px solid rgb(243, 245, 248)",
            border:"1px solid black",
            boxShadow:
              "inset 0 1px 4px rgba(192, 167, 167, 0.34), 0 2px 6px rgba(152, 123, 123, 0.08)"
          }}
        >
        
          <strong
            style={{
               color: "#6a5353",

fontSize: "20px",
fontWeight: "750",
borderRadius: "2px", 
marginTop:"18.5%",
 
            }}
          >
            {attendanceStats.percentage}%
          </strong>

          <span
            style={{
              marginTop: "5px",
              fontSize: "10px",
              color: "#6b7280",
              fontWeight: "600"
            }}
          >
            {attendanceStats.present}/{attendanceStats.total}
          </span>
        </div>
      </div>

      {/* POPUP */}
    {/* POPUP */}
      {showSubjectAttendance && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            right: "-9%", // -170% ki jagah left use karein taaki circle ke right mein khule
            top: "-180px",
            width: "350px",
            background: "#fff",
            borderRadius: "5px",
            boxShadow: "0 8px 25px rgba(0,0,0,0.15)",
            border: "2px solid #e5e7eb",
            zIndex: 1000,
            overflow: "hidden"
          }}
        >
          {/* CLOSE BUTTON - Ab iska click area bada kar diya hai */}
          <button
            onClick={() => {
              setShowSubjectAttendance(false);
              setSelectedAttendanceCategory(null);
            }}
            style={{
              position: "absolute",
              right: "8px",
              top: "6px",
              width: "32px",
              height: "32px",
              border: "none",
              background: "#fff6f6",
              borderRadius: "50%",
              fontSize: "22px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#555",
              zIndex: 2
            }}
          >
            ×
          </button>

          {/* LOADING */}
          {subjectLoading ? (
            <div
              style={{
                padding: "20px",
                textAlign: "center",
                color: "#666"
              }}
            >
              Loading...
            </div>
          ) : (
            <>
              {/* RED */}
              {selectedAttendanceCategory === "red" &&
                redSubjects.length > 0 && (
                  <>
                    <div
                      style={{
                        background: "#D93829",
                        color: "#fff",
padding: "11px 14px",
fontSize: "17px",
fontWeight: "700",
borderRadius: "2px",
border:"1px solid black", 
boxShadow: "0 4px 12px rgba(21, 174, 77, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)", 
textShadow: "0 1px 2px rgba(0, 0, 0, 0.25)" 
                      }}
                    >
                      🔴 Below 75%
                    </div>

                    {redSubjects.map((subject, index) => (
                      <div
                        key={`red-${index}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "60px 1fr auto",
                          borderBottom: "1px solid #191a1d",
                          alignItems: "center",
                          gap: "10px",                         
                          padding: "16px 16px",
                          borderBottom:
                            index !== redSubjects.length - 1
                              ? "1px solid #e5e7eb"
                              : "none"
                        }}
                      >
                        <span
                          style={{
                            color: "#18191b",
                            fontSize: "13px",
                            fontWeight: "600"
                          }}
                        >
                          {subject.subjectname || `SUB ${index + 1}`}
                        </span>

                        <span
                          style={{
                            color: "#84848a",
                            fontSize: "16.2px",
                            fontWeight: "500",
                            right: "250%", 
                            textTransform: "uppercase"
                          }}
                        >
                          {subject.subjectCode || "Subject"}
                        </span>

                        <span
                          style={{
                            color: "#172963",
                            fontSize: "17px",
                            fontWeight: "700",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {subject.percentage}% ({subject.present}/
                          {subject.total})
                        </span>
                      </div>
                    ))}
                  </>
                )}

              {/* YELLOW */}
              {selectedAttendanceCategory === "yellow" &&
                yellowSubjects.length > 0 && (
                  <>
                    <div
                      style={{
                        background: "#75fc00fa",
                       color: "#121010",
padding: "11px 14px",
fontSize: "17px",
fontWeight: "700",
borderRadius: "2px", 
border:"1px solid #31d100ea",
boxShadow: "0 4px 12px rgba(74, 203, 121, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)", 
textShadow: "0 1px 2px rgba(251, 255, 255, 0.99)" 
                      }}
                    >
                      🟡 75% - Below 85%
                    </div>

                    {yellowSubjects.map((subject, index) => (
                      <div
                        key={`yellow-${index}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "60px 1fr auto",
                          alignItems: "center",
                          gap: "10px",
                           borderBottom: "1px solid #191a1d",
                          padding: "18px 18px",
                          borderBottom:
                            index !== yellowSubjects.length - 1
                              ? "1px solid #e5e7eb"
                              : "none"
                        }}
                      >
                        <span
                          style={{
                            color: "#18191b",
                            fontSize: "13px",
                            fontWeight: "600"
                          }}
                        >
                          {subject.subjectname || `SUB ${index + 1}`}
                        </span>

                        <span
                          style={{
                            color: "#7d7d84",
                            fontSize: "16.2px",
                            fontWeight: "500",
                            right: "250%",
                            
                            textTransform: "uppercase"
                          }}
                        >
                          {subject.subjectCode || "Subject"}
                        </span>

                        <span
                          style={{
                            color: "#172963",
                             fontSize: "18px",
                            fontWeight: "700",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {subject.percentage}% ({subject.present}/
                          {subject.total})
                        </span>
                      </div>
                    ))}
                  </>
                )}

              {/* GREEN */}
              {selectedAttendanceCategory === "green" &&
                greenSubjects.length > 0 && (
                  <>
                    <div
                      style={{
                        background: "#15ae4d",
color: "#fff",
padding: "11px 14px",
fontSize: "17px",
border:"1px solid #55ce0fa8",
fontWeight: "700",
borderRadius: "2px", 
boxShadow: "0 4px 12px rgba(21, 174, 77, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)", 
textShadow: "0 1px 2px rgba(0, 0, 0, 0.25)" 
                      }}
                    >
                      🟢 85% & Above
                    </div>

                    {greenSubjects.map((subject, index) => (
                      <div
                        key={`green-${index}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "60px 1fr auto",
                          alignItems: "center",
                          gap: "10px",
                           borderBottom: "1px solid #191a1d",
                          padding: "18px 18px",
                          borderBottom:
                            index !== greenSubjects.length - 1
                              ? "1px solid #e5e7eb"
                              : "none"
                        }}
                      >
                        <span
                          style={{
                            color: "#18191b",
                            fontSize: "13px",
                            fontWeight: "600"
                          }}
                        >
                          {subject.subjectname || `SUB ${index + 1}`}
                        </span>

                        <span
                          style={{
                            color: "#7e7e83",
                            fontSize: "16.2px",
                            fontWeight: "500",
                            right: "250%",
                            textTransform: "uppercase"
                          }}
                        >
                          {subject.subjectCode || "Subject"}
                        </span>

                        <span
                          style={{
                            color: "#172963",
                            fontSize: "18px",
                            fontWeight: "700",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {subject.percentage}% ({subject.present}/
                          {subject.total})
                        </span>
                      </div>
                    ))}
                  </>
                )}
            </>
          )}
        </div>
      )}
    </div>
  );
})()}
            
        {/* ================= CARD TITLE ================= */}
        <div>
          <h3 style={cardMainTitle}>
            {c.title}
          </h3>

          <p
            style={{
              margin: 0,
              fontSize: "11px",
              opacity: 0.11
            }}
          >
            {c.sub}
          </p>
        </div>
        </div>
      
    </motion.div>
  ))}
</div>

{/* Today's Schedule Section */}
<div style={{ 
    width: '100%', 
    maxWidth: '1400px', 
    margin: '20px auto', 
    backgroundColor: '#fff', 
    borderRadius: '8px', 
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    overflow: 'hidden',
    fontFamily: 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif',
    border: '1px solid #e1e8ed'
}}>
  
  {/* TOP TITLE BAR - Amizone Style */}
  <div style={{ 
      padding: '12px 15px', 
      backgroundColor: '#f5f7f9', 
      borderBottom: '1px solid #e1e8ed',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
  }}>
    <h2 style={{ margin: 0, fontSize: '18px', color: '#34495e', fontWeight: 'bold' }}>My Classes</h2>
  </div>

  {/* CONTROLS BAR */}
  <div style={{ 
      display: 'flex', 
      justifyContent: 'space-between', 
      alignItems: 'center', 
      padding: '12px 15px', 
      backgroundColor: '#e0daff',
      border: '1px solid Black'
  }}>
    <div style={{ display: 'flex', border: '1px solid #ccc', borderRadius: '4px', overflow: 'hidden' }}>
      <button 
        onClick={() => {
          const prev = new Date(selectedDate);
          prev.setDate(prev.getDate() - 1);
          setSelectedDate(prev);
        }}
        style={{ ...navBtnStyle, border: 'none', borderRight: '1px solid #ccc', borderRadius: 0, padding: '5px 12px', background: '#fff' }}
      >◀</button>
      <button 
        onClick={() => {
          const next = new Date(selectedDate);
          next.setDate(next.getDate() + 1);
          setSelectedDate(next);
        }}
        style={{ ...navBtnStyle, border: 'none', borderRight: '1px solid #ccc', borderRadius: 0, padding: '5px 12px', background: '#fff' }}
      >▶</button>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <button style={{ ...navBtnStyle, border: 'none', borderRadius: 0, padding: '5px 12px', background: '#fff' }}>📅</button>
        <input 
          type="date" 
          value={selectedDate.toISOString().split('T')[0]}
          onChange={(e) => setSelectedDate(new Date(e.target.value))}
          style={{
            position: 'absolute', top: 0, left: 0, opacity: 0, 
            width: '100%', height: '100%', cursor: 'pointer'
          }}
        />
      </div>
    </div>
    
    <div style={{ fontSize: '18px', color: '#333', fontWeight: '400', flex: 1, textAlign: 'center' }}>
      {selectedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
    </div>
    <div style={{ width: '80px', display: 'none' }}></div> 
  </div>
{/* DAY HEADER */}
<div style={{ 
    padding: '10px 15px', 
    backgroundColor: '#ffffff', 
    borderTop: '1px solid #351616',
    borderBottom: '1px solid #f1f1f1', 
    fontWeight: 'bold', 
    color: '#000',
    fontSize: '15px'
}}>
  <span>{new Date(selectedDate).toLocaleDateString('en-US', { weekday: 'long' })}</span>
  <span style={{ marginLeft: '12px', fontWeight: 'normal', color: '#413737', fontSize: '16px' }}>
    ({new Date(selectedDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })})
  </span>
</div>

  {/* Classes List with 11th/12th Stream Filtering */}
  <div style={{ width: '100%' }}>
    {(() => {
      // Local user data se class/stream detect karne ke liye
      const userObj = JSON.parse(localStorage.getItem('user') || '{}');
      const userClass = String(userObj.student_class || userObj.class || '').toLowerCase();
      const userStream = String(userObj.stream || userObj.subject_group || '').toLowerCase();
      const isSeniorClass = userClass.includes('11') || userClass.includes('12');

      const filteredClasses = todayClasses.filter(cls => {
        if (!isSeniorClass) return true; // Senior ke alawa sabke liye normal show karo

        const subName = (cls.subject_name || '').toLowerCase();
        const isChemOrMath = subName.includes('chem') || subName.includes('math');
        const isHindiOrEng = subName.includes('hindi') || subName.includes('english');

        // Agar user ka stream chemistry/maths hai toh sirf chem/math dikhegi, hindi/english mein sirf hindi/english
        if (userStream.includes('chem') || userStream.includes('math')) {
          return isChemOrMath;
        }
        if (userStream.includes('hindi') || userStream.includes('english')) {
          return isHindiOrEng;
        }
        return true;
      });

      return filteredClasses.length > 0 ? (
        filteredClasses.map((cls, idx) => (
          <div key={idx} style={{ 
              display: 'flex', 
              padding: '15px', 
              borderBottom: '1px solid #eee',
              gap: '15px',
              alignItems: 'center'
          }}>
            {/* Time Slot */}
            <div style={{ 
                minWidth: '90px', 
                color: '#033841', 
                fontWeight: '500', 
                fontSize: '14px',
                marginRight:"-5%",
                
                textAlign: 'center'
            }}>
              
{cls.isHoliday ? (
  <span style={{ color: "#dc2626", fontWeight: "bold" }}>
    HOLIDAY
  </span>
) : (
  <>
    {cls.start_time || "--"}
    <br />
    -
    <br />
    {cls.end_time || "--"}
  </>
)}

            </div>

            {/* TEACHER PHOTO */}
            <div style={{ 
                width: '55px', 
                height: '55px', 
                borderRadius: '50%', 
                backgroundColor: '#05ff44', 
                overflow: 'hidden', 
                flexShrink: 0,
                 
                border: '1px solid #e2e8f0' 
            }}>
              <img 
                src={
                  cls.profile_photo 
                  ? (cls.profile_photo.startsWith('http') 
                      ? cls.profile_photo 
                      : `https://student-management-system-4-hose.onrender.com/${cls.profile_photo}`)
                  : `https://ui-avatars.com/api/?name=${encodeURIComponent(cls.teacher_name || 'T')}&background=6366f1&color=fff`
                } 
                alt="Teacher" 
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={(e) => { 
                    e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(cls.teacher_name || 'T')}&background=random`;  
                }} 
              /> 
            </div> 
         
            {/* Class Details */} 
            <div style={{ flex: 1 }}> 
              {/* POLL RIGHT */} 
              <div
  style={{
    width: "13px",
    height: "13px",
    borderRadius: "50%",
    background: getClassStatusColor(cls),

    border: "0.7px solid rgba(0,0,0,0.25)",
    boxShadow: "0 2px 2.5px rgba(0,0,0,0.25)",

    marginLeft: "110px",
    marginTop: "30px",
    boxSizing: "border-box"
  }}
/>
              <div style={{ fontWeight: 'bold', color: '#4b0082', fontSize: '20px', textTransform: 'uppercase' }}> 
                {cls.subject_name} 
              </div> 
              <div style={{ fontSize: '14px', color: '#6300a9', fontWeight:'bold', marginTop: '2px' }}> 
                {cls.teacher_name} <span style={{color: '#74d702'}}>[{cls.teacher_code || cls.teacher_id || 'ID'}]</span> 
              </div> 
              <div style={{ fontSize: '12px', color: '#4b0082', fontWeight: '500' }}> 
                {cls.room_no || 'HOME'} 
              </div> 
            </div> 
          </div> 
        ))
      ) : ( 
        <div style={{ padding: '60px', textAlign: 'center', color: '#94a3b8' }}> 
         <p style={{ fontSize: '16px' }}>
  {selectedDate.getDay() === 0
    ? "No class for this day"
    : "Loading...."}
</p> 
        </div> 
      );
        })()}
  </div>
</div>

{headTeacher && (
  <div style={{
    width: '100vw',
    position: 'relative',
    left: '50%',
    right: '50%',
    marginLeft: '-50vw',
    marginRight: '-50vw',
    backgroundColor: '#fff',
    padding: window.innerWidth < 768 ? '30px 0' : '60px 0',
    marginTop: '40px',
    borderTop: '1px solid #e2e8f0'
  }}>
    <div style={{
      maxWidth: '1100px',
      margin: '0 auto',
      padding: '0 25px',
      overflow: 'hidden' // Float clear karne ke liye
    }}>
      
      {/* SECTION HEADER */}
      <h2 style={{ 
        color: '#2d3785', 
        fontSize: window.innerWidth < 768 ? '22px' : '28px', 
        fontWeight: '900', 
        borderBottom: '3px solid #6366f1',
        paddingBottom: '12px',
        marginBottom: '30px',
        display: 'inline-block'
      }}>
        Message from the Desk of HOC
      </h2>

      <div style={{ width: '100%' }}>
        
        {/* RIGHT SIDE PHOTO: Floating technique for text wrap */}
        <div style={{ 
          float: 'right', 
          marginLeft: window.innerWidth < 768 ? '15px' : '40px',
          marginBottom: '15px',
          textAlign: 'center',
          width: window.innerWidth < 768 ? '140px' : '350px' // Controlled size
        }}>
          <div style={{
            width: '100%',
            aspectRatio: '1/1',
            borderRadius: '50%', // Circle shape
            overflow: 'hidden',
            // Fade style border
            border: '1px  rgba(99, 102, 241, 0.05)', 
            boxShadow: '0 0 0 1px rgba(99, 102, 241, 0.1), 0 10px 30px rgba(0,0,0,0.1)', 
            backgroundColor: '#f8fafc'
          }}>
            <img
              src={headTeacher.profile_photo || `https://ui-avatars.com/api/?name=${headTeacher.name}&background=2d3785&color=fff&size=512`}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              alt="HOC Profile"
            />
          </div>
          <div style={{
            marginTop: '10px',
            fontSize: '14px',
            fontWeight: '800',
            color: '#1b7255',
            textTransform: 'uppercase',
            letterSpacing: '1px'
          }}>
            Head of Tuition
          </div>
        </div>

        {/* TEXT AREA: Will wrap around the image */}
        <div style={{ 
          color: '#334155', 
          fontSize: window.innerWidth < 768 ? '15px' : '17px', 
          lineHeight: '1.7',
          textAlign: 'justify' // Professional look
        }}>
          
          <p style={{ marginBottom: '10px', fontWeight: '800', color: '#1e293b', fontSize: '15px' }}>
             I wish you a highly productive academic year ahead, filled with immense personal growth and learning.
          </p>

          <p style={{ marginBottom: '15px' }}>
            At <strong style={{ fontWeight: '2px' }}>SMART STUDENT CLASSES</strong>, we don't just teach subjects; we build character and competence. I truly appreciate the hard work and dedication our students show every day. It is your spirit that makes us the best.
          </p>

          <p style={{ marginBottom: '15px' }}>
            Our mission is to equip every student with the right tools and mindset to become a leader. With <strong>{headTeacher.experience_years}+ years</strong> of mentorship, I am proud that <strong>90% of our students consistently score above 90%</strong>. We appreciate your trust in our "Smart-Study" methodology to reach that 95%+ goal.
          </p>

          <p style={{ marginBottom: '20px', fontStyle: 'italic', color: '#64748b', fontWeight: '500' }}>
            "Your success is our greatest appreciation. Take care, stay disciplined, and keep striving for excellence."
          </p>

          {/* SIGNATURE SECTION */}
          <div style={{ marginTop: '30px', clear: window.innerWidth < 768 ? 'none' : 'both' }}>
            <p style={{ margin: '0', fontWeight: '600', color: '#475569' }}>All the best,</p>
            <h3 style={{ 
              margin: '5px 0 2px 0', 
              fontSize: window.innerWidth < 768 ? '20px' : '24px', 
              fontWeight: '900', 
              color: '#0f172a' 
            }}>
              {headTeacher.name}
            </h3>
            <p style={{ margin: '0', color: '#393a87', fontWeight: '800', fontSize: '18px' }}>
              HOC - SMART STUDENT CLASSES
            </p>
            <p style={{ margin: '4px 0 0 0', color: '#3c4147', fontSize: '12px', fontWeight: '600' }}>
              {headTeacher.qualification}
            </p>
          </div>
        </div>

      </div>
    </div>
  </div>
)}
    </motion.div>
    
  );
};


/* =========================
   STUDENT DASHBOARD MAIN
========================= */
const StudentDashboard = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [pendingTasks, setPendingTasks] = useState(0);
// 1. Saari States ek saath
  const [isFeeUnpaid, setIsFeeUnpaid] = useState(false);
  const [isFeedbackPending] = useState(false);
  const [hasNewMarks, setHasNewMarks] = useState(false);
  const [showFeePopup, setShowFeePopup] = useState(false);
  const [dynamicFeeAmount, setDynamicFeeAmount] = useState("500");
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const [isNotiOpen, setIsNotiOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [todayClasses, setTodayClasses] = useState([]);
 const [openFolder, setOpenFolder] = useState(null);
   // Ab jab bhi date ya user badlega, ye fetch karega
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const storedUser = JSON.parse(localStorage.getItem("user"));
    if(!storedUser) { navigate("/"); return; }
    setUser(storedUser);
    

    const fetchData = async () => {
      try {
        let activeNotis = [];
       
  

       const [photoRes, taskRes] = await Promise.all([
  api.get(`/api/students/${storedUser.id}/profile-photo`),
  api.get(`/api/assignments/class/${storedUser.class}/${storedUser.id}`)
]);

if (photoRes.data.success && photoRes.data.user?.profile_photo) {
  setUser(prev => ({
    ...prev,
    photo: photoRes.data.user.profile_photo
  }));
}
if (taskRes.data.success) {
  let allAssignments = taskRes.data.assignments || [];

  // 🔍 Extract joining date from storedUser
  const rawJoiningDate = storedUser.joining_date || storedUser.admission_date || storedUser.joined_date || null;
  const joiningDate = rawJoiningDate ? new Date(rawJoiningDate) : null;

  // 🛡️ Filter assignments based on joining date & DEADLINE
  // Agar joining date hai, toh wahi task allow honge jinki deadline joining date ke baad ki hai
  if (joiningDate && !isNaN(joiningDate.getTime())) {
    allAssignments = allAssignments.filter(t => {
      // Yaha 'deadline' ya 'due_date' ko primary rakha hai. 
      // Agar deadline key backend se kuch aur aati hai (jaise 'end_date'), toh use add kar lena.
      const taskDeadlineStr = t.deadline || t.due_date || t.date || t.created_at; 
      
      if (!taskDeadlineStr) return true; // Agar deadline/date completely missing hai toh fallback pass kardo
      
      // Check: Deadline joining date ke baad (ya uske barabar) honi chahiye
      return new Date(taskDeadlineStr) >= joiningDate;
    });
  }
  
  // Stream-based filtering for 11th/12th students
  const userClass = String(storedUser.student_class || storedUser.class || '').toLowerCase();
  const userStream = String(storedUser.stream || storedUser.subject_group || '').toLowerCase();
  const isSeniorClass = userClass.includes('11') || userClass.includes('12');

  const streamFilteredAssignments = allAssignments.filter(t => {
    if (!isSeniorClass) return true; // Non-senior ke liye sabhi assignments

    const subName = (t.subject_name || t.title || t.topic || '').toLowerCase();
    const isChemOrMath = subName.includes('chem') || subName.includes('math');
    const isHindiOrEng = subName.includes('hindi') || subName.includes('english');

    if (userStream.includes('chem') || userStream.includes('math')) {
      return isChemOrMath;
    }
    if (userStream.includes('hindi') || userStream.includes('english')) {
      return isHindiOrEng;
    }
    return true;
  });

  const pending = streamFilteredAssignments.filter(t => t.status !== "SUBMITTED");
  setPendingTasks(pending.length);
  if (pending.length > 0) {
    activeNotis.push({ 
      title: "Assignments", 
      desc: `${pending.length} tasks are pending.`, 
      icon: <FaTasks />, 
      path: "task-update", 
      color: theme.gradients.primary 
    });
  }
}


//==============================================
//TASK PART DONE
//==============================================

   /* =========================
    🔥 FINAL SMART FEE LOGIC (SYNCED WITH BACKEND + JOINING DATE)
========================= */

try {
  const studentId = storedUser.id;
  
  // Retrieve session dynamically from localStorage (fallback to "2026-27" if not found)
  const currentSession = localStorage.getItem("session") || "2026-27";
  const feeRes = await api.get(`/api/fees/${studentId}`, {
    params: { session: currentSession }
  });

  // Initial State Reset
  setIsFeeUnpaid(false);
  setShowFeePopup(false);

  if (feeRes.data.success) {
    let feesData = feeRes.data.fees || feeRes.data.records || [];
    
    // 🔍 Extract joining date from storedUser or student profile object
    const rawJoiningDate = storedUser.joining_date || storedUser.admission_date || storedUser.joined_date || null;
    let joiningDate = rawJoiningDate ? new Date(rawJoiningDate) : null;

    // 🛡️ Filter fees based on joining date if present
    if (joiningDate && !isNaN(joiningDate.getTime())) {
      feesData = feesData.filter(f => {
        const recordDateStr = f.date || f.created_at || f.payment_date;
        if (!recordDateStr) return true;
        return new Date(recordDateStr) >= joiningDate;
      });
    }

    const today = new Date();
    const currentMonth = today.getMonth(); // 0-11
    const currentYear = today.getFullYear();

    let lastPaidDate = null;
    let pendingMonths = 0;

    /* =========================
        📅 FIND LAST PAID DATE
    ========================= */
    if (feesData.length > 0) {
      const paidFees = feesData
        .filter(f => (f.payment_status || f.status || "").toUpperCase() === "SUCCESS" || (f.payment_status || f.status || "").toUpperCase() === "PAID" || f.amount > 0)
        .sort((a, b) => new Date(b.payment_date || b.date || b.created_at) - new Date(a.payment_date || a.date || a.created_at));

      if (paidFees.length > 0) {
        const rawDate = paidFees[0].payment_date || paidFees[0].date || paidFees[0].created_at;
        if (rawDate) {
          lastPaidDate = new Date(rawDate);
        }
      }
    }

    /* =========================
        🔢 PENDING CALCULATION (WITH JOINING DATE SUPPORT)
    ========================= */
    if (feesData.length > 0 || joiningDate) {
      if (!lastPaidDate) {
        // Agar payment nahi mili, toh baseline joining date ya 1 month default set hoga
        let baselineDate = joiningDate && !isNaN(joiningDate.getTime()) ? new Date(joiningDate) : new Date();
        
        let temp = new Date(baselineDate);
        // Agar joining date current month/year se purani hai toh gap count hoga
        while (
          temp.getFullYear() < currentYear ||
          (temp.getFullYear() === currentYear && temp.getMonth() <= currentMonth)
        ) {
          pendingMonths++;
          temp.setMonth(temp.getMonth() + 1);
        }
        if (pendingMonths === 0) pendingMonths = 1; // Minimum 1 if current/new session
      } else {
        // Gap mahine calculate karo last paid date se
        let temp = new Date(lastPaidDate);
        temp.setMonth(temp.getMonth() + 1);

        while (
          temp.getFullYear() < currentYear ||
          (temp.getFullYear() === currentYear && temp.getMonth() <= currentMonth)
        ) {
          pendingMonths++;
          temp.setMonth(temp.getMonth() + 1);
        }
      }
    }

    /* =========================
        💵 AMOUNT CALCULATION
    ========================= */
    const monthlyFee = feesData.length > 0 && feesData[0].amount 
      ? Number(feesData[0].amount) 
      : 1000;

    const totalPendingAmount = pendingMonths * monthlyFee;

    /* =========================
        🚨 FINAL TRIGGER
    ========================= */
    if (pendingMonths > 0) {
      setShowFeePopup(true);
      setIsFeeUnpaid(true);
      setDynamicFeeAmount(totalPendingAmount);

      activeNotis.push({
        title: "Fees Pending",
        desc: `${pendingMonths} month(s) pending • ₹${totalPendingAmount}`,
        icon: <FaMoneyBillWave />,
        path: "fees",
        color: theme?.gradients?.warning || "#f59e0b"
      });
    }
  }
} catch (err) {
  console.error("Fee Error:", err);
}
//========================================
//FEE NOTICE DONE 
//===============================

        const marksRes = await api.post("/api/marks/check", { studentId: storedUser.id, studentName: storedUser.name });
        if (marksRes.data.success && marksRes.data.data.length > 0) {
          const savedMarksData = JSON.parse(localStorage.getItem("userMarks")) || {};
          const localMarks = savedMarksData[storedUser.id] || [];
          const fetchedData = marksRes.data.data;
          const newEntries = fetchedData.filter((m) => !localMarks.map(lm => lm.id).includes(m.id));
          if (newEntries.length > 0 && localMarks.length > 0) {
            setHasNewMarks(true);
            activeNotis.push({ title: "New Marks", desc: "Check latest results.", icon: <FaChartLine />, path: "marks", color: theme.gradients.info });
          }
        }
        setNotifications(activeNotis);
      } catch (err) { console.error(err); }
    };
    fetchData();
  }, [navigate]);

  if (!user) return null;

  return (
   <div style={masterWrapper}>
    <FeePopup
  isOpen={showFeePopup}
  onClose={() => setShowFeePopup(false)}
  amount={dynamicFeeAmount}
/>
  {/* --- UPDATED MAIN HEADER --- */}
  <header style={{...headerWrapper, position: 'sticky', top: 0, zIndex: 1000, background: 'rgba(255, 255, 255, 0.9)', backdropFilter: 'blur(10px)'}}>
    <div style={headerContent}>
      <div style={headerLeft}>
        <motion.div 
          whileTap={{ scale: 0.9 }}
          style={iconBtnStyle} 
          onClick={() => setSidebarOpen(true)}
        >
          <FaBars />
        </motion.div>
        <h1 style={brandLogo}>𝐒mart𝐙one</h1>
      </div>
      <div style={headerRight}>
         <div style={notiBox} onClick={() => setIsNotiOpen(true)}>
            <FaBell />
            {notifications.length > 0 && <span style={redBadgePulse}>{notifications.length}</span>}
         </div>
        <div style={profileTrigger} onClick={() => setIsPhotoOpen(true)}>
          <div style={{
  width: '55px', 
  height: '55px', 
  padding: '1.5px', 
  background: 'linear-gradient(135deg, #220047, #2575fc)', 
  borderRadius: '50%', 
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxShadow: '0 0 12px rgba(215, 171, 255, 0.4)', 
  
}}>
  <img 
    src={user.photo || "/default-profile.png"} 
    alt="user" 
    style={{
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      borderRadius: '50%',
      border: '1px solid #1a1a2e', // Sleek thin separation border
    }} 
  />
</div>
        </div>
      </div>
    </div>
  </header>
  <PhotoModal
  isOpen={isPhotoOpen}
  user={user}
  onClose={() => setIsPhotoOpen(false)}
  navigate={navigate}
/>

<NotificationModal
  isOpen={isNotiOpen}
  onClose={() => setIsNotiOpen(false)}
  notifications={notifications}
  navigate={navigate}
/>


     <AnimatePresence>
  {sidebarOpen && (
    <>
      <motion.div 
        initial={{ opacity: 0 }} 
        animate={{ opacity: 1 }} 
        exit={{ opacity: 0 }} 
        onClick={() => setSidebarOpen(false)} 
        style={sideOverlay} 
      />
      <motion.aside 
        initial={{ x: -300 }} 
        animate={{ x: 0 }} 
        exit={{ x: -300 }} 
        style={{
          ...sideDrawer,
          background: "#f8fafc", // Soft light background for high-class tabular look
          borderRight: "1px solid #e2e8f0",
          boxShadow: "20px 0 40px rgba(0,0,0,0.05)"
        }}
      >
        <div style={{ ...drawerHeader, borderBottom: "1px solid #e2e8f0", paddingBottom: "20px" }}>
          <div style={{ ...drawerLogo, background: "#6366f1", color: "#fff", boxShadow: "0 8px 16px rgba(99, 102, 241, 0.3)" }}><FaUserGraduate /></div>
          <h4 style={{ color: "#0f172a", margin: 0, fontWeight: "800", letterSpacing: "-0.5px" }}>SmartZone</h4>
          
        </div>

        <nav style={{ ...drawerNav, gap: "10px" }}>
          {[
            { to: "/student", icon: <FaHome />, label: "Dashboard", active: location.pathname === "/student" },
            { to: "profile", icon: <FaUserAlt />, label: "My Profile", active: location.pathname.includes("profile") },
            { to: "task-update", icon: <FaTasks />, label: "Assignments", active: location.pathname.includes("task-update") },
            { to: "fees", icon: <FaMoneyBillWave />, label: "Fees / Records", active: location.pathname.includes("fees") },
            { to: "feedback", icon: <FaStar />, label: "Feedback", active: location.pathname.includes("feedback") },
            { to: "register-student", icon: <FaUserGraduate />, label: "Student Registration", active: location.pathname.includes("register-student") },
            { to: "marks", icon: <FaChartLine />, label: "My Marks", active: location.pathname.includes("marks") },
            { to: "quiz-dashboard", icon: "📝", label: "Practice Quiz", active: location.pathname.includes("quiz-dashboard") },
            { to: "Check-performance", icon: <FaComments />, label: "Check performance", active: location.pathname.includes("Check-performance") },
            { to: "drop-apply", icon: <FaComments />, label: "Apply Drop", active: location.pathname.includes("drop-apply") },
            { to: "verifying-identity", icon: <FaComments />, label: "Exams Viva", active: location.pathname.includes("interview-english-practice") },
            { to: "students-meeting", icon: <FaComments />, label: "Meetings", active: location.pathname.includes("students-meeting") },
            { to: "ai-interview", icon: <FaComments />, label: "Communication Help", active: location.pathname.includes("students-meeting") },

          ].map((item) => (
            <Link 
              key={item.to}
              to={item.to} 
              onClick={() => setSidebarOpen(false)} 
              style={{
                ...drawerLinkStyle(item.active),
                color: item.active ? "#6366f1" : "#334155",
                background: item.active ? "#ffffff" : "#ffffff",
                border: item.active ? "1px solid #6366f1" : "1px solid #e2e8f0",
                boxShadow: item.active ? "0 4px 12px rgba(99, 102, 241, 0.15)" : "0 2px 4px rgba(0,0,0,0.02)",
                fontWeight: item.active ? "700" : "600",
                transition: "all 0.2s ease"
              }}
            >
              <span style={{ fontSize: "16px" }}>{item.icon}</span> {item.label}
            </Link>
          ))}

          {/* ===== SIDEBAR DROPDOWN (EXAMINATION) ===== */}
          <div
            onClick={() => setOpenFolder(prev => prev === "exam" ? null : "exam")}
            style={{
              ...drawerLinkStyle(location.pathname.includes("exam")), 
              cursor: 'pointer', 
              justifyContent: 'space-between',
              color: location.pathname.includes("exam") ? "#6366f1" : "#334155",
              background: "#ffffff",
              border: location.pathname.includes("exam") ? "1px solid #6366f1" : "1px solid #e2e8f0",
              boxShadow: location.pathname.includes("exam") ? "0 4px 12px rgba(99, 102, 241, 0.15)" : "0 2px 4px rgba(0,0,0,0.02)",
              fontWeight: location.pathname.includes("exam") ? "700" : "600"
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 12}}><FaBookOpen /> Examination</div>
            <FaChevronRight style={{transform: openFolder === "exam" ? 'rotate(90deg)' : 'none', transition: '0.3s', fontSize: '12px'}} />
          </div>

          <AnimatePresence>
            {openFolder === "exam" && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                style={{ marginLeft: 15, display: "flex", flexDirection: "column", gap: 6, overflow: 'hidden', paddingLeft: '10px', borderLeft: '2px solid #cbd5e1' }}
              >
                <Link to="exam-form" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("exam-form")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>📄 Exam Form</Link>
                <Link to="generate-admit" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("generate-admit")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>🪪 Admit Card</Link>
                <Link to="exam-result" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("exam-result")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>📊 Exam Result</Link>
                <Link to="students-internal" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("exam-result")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>📊 My Courses</Link>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ===== RESULTS DROPDOWN ===== */}
          <div
            onClick={() => setOpenFolder(prev => prev === "result" ? null : "result")}
            style={{
              ...drawerLinkStyle(location.pathname.includes("submit-results") || location.pathname.includes("view-results")), 
              cursor: 'pointer', 
              justifyContent: 'space-between',
              color: (location.pathname.includes("submit-results") || location.pathname.includes("view-results")) ? "#6366f1" : "#334155",
              background: "#ffffff",
              border: (location.pathname.includes("submit-results") || location.pathname.includes("view-results")) ? "1px solid #6366f1" : "1px solid #e2e8f0",
              boxShadow: (location.pathname.includes("submit-results") || location.pathname.includes("view-results")) ? "0 4px 12px rgba(99, 102, 241, 0.15)" : "0 2px 4px rgba(0,0,0,0.02)",
              fontWeight: (location.pathname.includes("submit-results") || location.pathname.includes("view-results")) ? "700" : "600"
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 12}}><FaClipboardCheck /> Results</div>
            <FaChevronRight style={{transform: openFolder === "result" ? 'rotate(90deg)' : 'none', transition: '0.3s', fontSize: '12px'}} />
          </div>

          <AnimatePresence>
            {openFolder === "result" && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                style={{ marginLeft: 15, display: "flex", flexDirection: "column", gap: 6, overflow: 'hidden', paddingLeft: '10px', borderLeft: '2px solid #cbd5e1' }}
              >
                <Link to="submit-results" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("submit-results")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>📄 Uploads Marks</Link>
                <Link to="view-results" onClick={() => setSidebarOpen(false)} style={{ ...subLinkStyle(location.pathname.includes("view-results")), background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px 14px" }}>📊 View Results Records</Link>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ===== LOGOUT BUTTON ===== */}
          <div 
            style={{ 
              ...logoutBtnStyle, 
              color: '#7f2323', 
              background: '#aee92e', 
              border: '1px solid #fecaca',
              borderRadius: '14px', 
              marginTop: '15px',
              boxShadow: '0 2px 4px rgba(239, 68, 68, 0.05)'
            }} 
            onClick={() => { localStorage.clear(); window.location.href = "/"; }}
          >
            <FaSignOutAlt /> Logout
          </div>
        </nav>
      </motion.aside>
    </>
  )}
</AnimatePresence>

      {/* ================= MAIN CONTENT ================= */}
      <main style={mainBody}>
        <Routes>
          <Route
 index
 element={
  <DashboardHome
    navigate={navigate}
    isFeeUnpaid={isFeeUnpaid}
    isFeedbackPending={isFeedbackPending}
    pendingTasks={pendingTasks}
    user={user}
    hasNewMarks={hasNewMarks}
    todayClasses={todayClasses}
    setTodayClasses={setTodayClasses}
    dynamicFeeAmount={dynamicFeeAmount}

  />
 }
/>

          <Route path="profile" element={<StudentProfile />} />
          <Route path="fees" element={<StudentFees user={user} />} />
          <Route path="attendance" element={<StudentAttendance user={user} />} />
          <Route path="marks" element={<StudentsMarks user={user} />} />
          <Route path="study-material" element={<StudentStudyMaterial />} />
          <Route path="task-update" element={<StudentPage studentId={user.id} />} />
          <Route path="feedback" element={<StudentFeedback studentId={user.id} />} />
          <Route path="Check-performance" element={<StudentPerformanceTree user={user} />} />
          <Route path="apply-correction" element={<ApplyCorrection />} />

          <Route path="submit-results" element={<StudentResult />} />
          <Route path="view-results" element={<ViewResults />} />
          <Route path="quiz-dashboard" element={<StudentQuizDashboard />} />
          <Route path="attempt/:id" element={<AttemptQuizPage />} />
          <Route path="review/:quizId/:studentId" element={<QuizReview />} />
            <Route path="register-student" element={<RegisterationStudent />} />
          <Route path="drop-apply" element={<StudentDropApply />} />
          <Route path="students-meeting" element={<StudentsMeetings />} />
          <Route path="verifying-identity" element={<VivaVerificationPage/>} />
          <Route path="ai-interview" element={<AIInterviewer/>} />
          
          <Route
  path="interview-english-practice"
  element={<AiInterview />}
/>

          
          {/* Internal Examination Routes */}
          {/* Internal Examination Routes */}
<Route path="exam-form" element={<ExamForm />} />

<Route
  path="generate-admit"
  element={<GenerateAdmitCard />}
/>

<Route
  path="exam-result"
  element={<ExaminationResult />}
/>

<Route
  path="students-internal"
  element={<StudentInternal />}
/>
                 
        </Routes>
      </main>

      {/* Bottom Navigation for Mobile */}
      <div style={mobileBar}>
         <div onClick={() => navigate('/student')}><FaHome /></div>
         <div onClick={() => navigate('chat')}><FaComments /></div>
         <div onClick={() => setIsPhotoOpen(true)}><FaUserAlt /></div>
         <div onClick={() => setSidebarOpen(true)}><FaBars /></div>
      </div>
    </div>
  );
};

/* =========================
   STYLES (SAME AS ORIGINAL)
========================= */
const subLinkStyle = (active) => ({ padding: "10px 15px", borderRadius: "10px", textDecoration: "none", color: active ? "#fff" : "#94a3b8", fontSize: "13px", fontWeight: 500, background: active ? "rgba(99, 102, 241, 0.2)" : "transparent" });
const modernWelcomeStyle = (img) => ({
  position: "relative",
  width: "100%",          // FULL WIDTH
  borderRadius: "8px",
  padding: "5px",
  color: "#fff",
  cursor: "pointer",
  minHeight: "240px",
  marginBottom: "25px",
  display: "flex",
  flexDirection: "row",  // icon left, text right
  alignItems: "center",
  justifyContent: "space-between",
 backgroundImage: `linear-gradient(45deg, rgba(0,0,0,0.7), rgba(0,0,0,0.3)), url(${img})`, backgroundSize: 'cover', backgroundPosition: 'center', overflow: 'hidden', boxShadow: '0 15px 35px rgba(0,0,0,0.15)' });
const masterWrapper = { minHeight: "100vh", background: "#f8fafc", fontFamily: "'Inter', sans-serif" };
const headerWrapper = { position: "fixed", top: 15, left: 0, width: "100%", zIndex: 1000, display: "flex", justifyContent: "center" };
const headerContent = {
  width: "95%",
  maxWidth: "1200px",
  background: "rgba(255, 255, 255, 0.75)", // Semi-transparent
  backdropFilter: "blur(12px)",             // Glass effect
  WebkitBackdropFilter: "blur(12px)",
  borderRadius: "16px",
  padding: "12px 24px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  border: "1px solid rgba(255, 255, 255, 0.3)",
  boxShadow: "0 8px 32px rgba(31, 38, 135, 0.07)"
};
const brandLogo = { 
  fontSize: "22px", 
  fontWeight: "800", 
  letterSpacing: "-0.5px",
  color: "#1e293b",
  display: "flex",
  alignItems: "center",
  gap: "8px"
};
const notiBox = { position: 'relative', fontSize: '22px', color: '#64748b', cursor: 'pointer', display: 'flex' };
const mainBody = { padding: "5px 20px 100px", maxWidth: "1100px", margin: "0 auto" };
const taskAlertBar = { background: '#fffbeb', border: '1px solid #fef3c7', padding: '3px 15px', borderRadius: '16px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#92400e' };
const alertActionBtn = { background: '#92400e', color: 'white', border: 'none', padding: '5px', borderRadius: '50%', cursor: 'pointer', display: 'flex' };
const quoteTextStyle = { fontSize: '14px', fontStyle: 'italic', margin: '5px 0' };
const statusPillRow = { display: 'flex', gap: '10px', marginTop: '15px' };
const statusPill = { background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(5px)', padding: '5px 12px', borderRadius: '20px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '6px' };
const cardGrid = {
  display: "flex",
  flexDirection: "column",
  gap: "15px",
};
const cardBase = {
  position: "relative",
  width: "100%",          // FULL WIDTH
  borderRadius: "8px",
  padding: "5px",
  color: "#fff",
  cursor: "pointer",
  minHeight: "170px",
  display: "flex",
  flexDirection: "row",  // icon left, text right
  alignItems: "center",
  justifyContent: "space-between",
  boxShadow: "0 2px 6px rgba(0,0,0,0.12)"
};

const cardTopRow = { display: 'flex', justifyContent: 'space-between' };
const iconCircle = { width: '45px', height: '45px', background: 'rgba(255,255,255,0.2)', borderRadius: '15px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' };
const cardMainTitle = { margin: '0', fontSize: '18px', fontWeight: '700' };
const cardBottomBody = { display: 'flex', flexDirection: 'column' };
const miniNoticeBadge = { 
  position: "absolute",
  top: "8px",
  right: "8px",
  background: "#fff",
  color: "#ef4444",
  padding: "4px 10px",
  borderRadius: "8px",
  fontSize: "10px",
  fontWeight: "800",
  zIndex: 10
};
const sideDrawer = { position: "fixed", top: 0, left: 0, bottom: 0, width: 260, background: "#0f172a", zIndex: 2001, padding: "30px 20px", overflowY: 'auto' };
const sideOverlay = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)", zIndex: 2000 };
const drawerHeader = { display: "flex", alignItems: "center", gap: 12, marginBottom: 40 };
const drawerLogo = { width: 40, height: 40, background: theme.gradients.primary, borderRadius: "12px", display: "flex", alignItems: "center", justifyContent: "center", color: 'white' };
const drawerNav = { display: "flex", flexDirection: "column", gap: 8 };
const drawerLinkStyle = (active) => ({ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderRadius: "14px", textDecoration: "none", color: active ? "white" : "#94a3b8", background: active ? "#6366f1" : "transparent", fontWeight: 600, transition: '0.2s' });
const logoutBtnStyle = { marginTop: '20px', padding: '14px 18px', color: '#721111',backgroundColor: '#8bf63e', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '12px' };
const mobileBar = { position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: '#0f172a', padding: '12px 35px', borderRadius: '40px', display: 'flex', gap: '35px', color: 'white', fontSize: '22px', zIndex: 1000, boxShadow: '0 10px 30px rgba(0,0,0,0.3)' };
const overlayStyle = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 5000, display: "flex", alignItems: "center", justifyContent: "center", padding: '20px' };
const notiModalContainer = { width: '100%', maxWidth: '380px', background: '#fff', borderRadius: '25px', overflow: 'hidden' };
const modalTopBar = { background: '#f8fafc', padding: '15px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
const notiItemStyle = { display: 'flex', alignItems: 'center', gap: '15px', padding: '15px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer' };
const notiIconCircle = { width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' };
const bigRectContainer = { width: '100%', maxWidth: '380px', background: '#fff', borderRadius: '25px', overflow: 'hidden' };
const modalMainContent = { padding: '25px', textAlign: 'center' };
const bigRectPhoto = { width: '140px', height: '140px', borderRadius: '20px', objectFit: 'cover', marginBottom: '15px', border: '3px solid #6366f1' };
const modalDetails = { textAlign: 'center' };
const badgeRow = { display: 'flex', justifyContent: 'center', gap: '8px', margin: '15px 0' };
const infoBadge = { background: '#f1f5f9', padding: '5px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', color: '#6366f1' };
const modalQuotes = { fontSize: '12px', color: '#94a3b8', fontStyle: 'italic', marginBottom: '20px' };
const modalDoneBtn = { width: '100%', padding: '15px', border: 'none', background: theme.gradients.primary, color: 'white', fontWeight: 'bold', cursor: 'pointer' };
const feeModalOverlay = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 3000 };
const feeRectCard = { display: 'flex', width: '90%', maxWidth: '400px', background: '#fff', borderRadius: '20px', overflow: 'hidden' };
const feeLeftAccent = { width: '60px', background: theme.gradients.danger, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' };
const feeRightContent = { flex: 1, padding: '20px' };
const feeAmountBox = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: '#fff1f2', borderRadius: '10px', marginTop: '10px' };
const feePayBtnNew = { flex: 1, padding: '10px', border: 'none', borderRadius: '8px', background: '#1e293b', color: '#fff', fontWeight: 'bold' };
const feeLaterBtn = { padding: '10px', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'transparent', cursor: 'pointer' };
const quoteContainer = { marginTop: '10px' };
const headerLeft = { display: "flex", alignItems: "center", gap: 12 };
const headerRight = { display: "flex", alignItems: "center", gap: 15 };
const iconBtnStyle = { cursor: "pointer", color: "#6366f1", fontSize: "20px" };
const profileTrigger = { cursor: "pointer", display: "flex" };
const feeNoticeBox = {
  position: "absolute",
  top: "6px",
  left: "6px",
  background: "#ff3b3b",
  color: "#fff",
  padding: "12px 10px",
  borderRadius: "10px",
  fontSize: "13px",
  fontWeight: "600",
  minWidth: "200px",
  minHeight: "70px",
  textAlign: "center",
  lineHeight: "1.4",
};

// Inhe apne existing styles/constants ke pass add karein
const redBadgePulse = {
  position: "absolute",
  top: "-4px",
  right: "-4px",
  background: "#ef4444",
  color: "#fff",
  fontSize: "10px",
  padding: "2px 5px",
  borderRadius: "50%",
  fontWeight: "bold",
  border: "2px solid #fff",
};



const navBtnStyle = {
    background: '#fff',
    border: '1px solid #874949',
    borderRadius: '8px',
    cursor: 'pointer',
    width: '35px',
    height: '35px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#000000',
    fontSize: '14px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
  };

export default StudentDashboard;