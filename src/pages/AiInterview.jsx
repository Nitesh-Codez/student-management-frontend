import React from "react";
import StudentViva from "./StudentViva";

const extractUserId = (userObj) => {
  if (!userObj) return null;
  const raw =
    userObj.id ??
    userObj.studentId ??
    userObj.student_id ??
    userObj.userId ??
    userObj.user_id ??
    null;
  return raw !== null && raw !== undefined && String(raw).trim() !== ""
    ? raw
    : null;
};

const extractUserName = (userObj) => {
  if (!userObj) return "";
  return String(
    userObj.name ||
      userObj.fullName ||
      userObj.studentName ||
      userObj.username ||
      ""
  ).trim();
};

const extractUserClass = (userObj) => {
  if (!userObj) return "Class 10th";
  return String(
    userObj.className ||
      userObj.studentClass ||
      userObj.class ||
      userObj.grade ||
      "Class 10th"
  ).trim();
};

const getLocalUserObject = (propUser) => {
  if (propUser && typeof propUser === "object") {
    return propUser.user || propUser;
  }

  const keys = [
    "user",
    "currentUser",
    "studentUser",
    "authUser",
    "loggedInUser",
  ];

  for (const key of keys) {
    try {
      const rawLocal = localStorage.getItem(key);
      if (rawLocal) {
        const parsed = JSON.parse(rawLocal);
        if (parsed && typeof parsed === "object") return parsed.user || parsed;
      }
    } catch {
      // ignore invalid JSON
    }

    try {
      const rawSession = sessionStorage.getItem(key);
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed && typeof parsed === "object") return parsed.user || parsed;
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return null;
};

export const AiInterview = ({ user: propUser }) => {
  const userObj = getLocalUserObject(propUser);
  const userId = extractUserId(userObj);
  const studentName = extractUserName(userObj);
  const studentClass = extractUserClass(userObj);

  return (
    <div
      style={{
        width: "100%",
        minHeight: "100dvh",
        background:
          "linear-gradient(180deg, #f8fafc 0%, #eef2ff 55%, #f8fafc 100%)",
        boxSizing: "border-box",
      }}
    >
      <StudentViva
        userId={userId}
        studentName={studentName}
        studentClass={studentClass}
      />
    </div>
  );
};

export default AiInterview;