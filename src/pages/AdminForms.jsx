import React, { useState, useEffect, useCallback } from "react";
import api from "../services/api";

const BASE_ADMIN_FORMS_PATH = "/api/admin-forms";

export const AdminForms = () => {
  // Navigation & Active View State: 'dashboard' | 'create' | 'preview' | 'responses'
  const [activeView, setActiveView] = useState("dashboard");
  const [selectedFormId, setSelectedFormId] = useState(null);

  // Global UI States
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState({ show: false, message: "", type: "success" });
  const [confirmModal, setConfirmModal] = useState({
    show: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  // Inline "Form copied" message right below Copy button
  const [copiedMsgId, setCopiedMsgId] = useState(null);

  // "Share with" menu open for a specific key (e.g. 'card-1', 'preview-1', 'responses-1')
  const [openShareMenuKey, setOpenShareMenuKey] = useState(null);

  // Share Modal State (Half-cut header template image + Link + WhatsApp)
  const [shareModal, setShareModal] = useState({
    show: false,
    formId: null,
    title: "",
    shareUrl: "",
    shareText: "",
    imageUrl: "",
    imageBlob: null,
    templateName: "Classic Form Template",
  });

  // Dashboard State
  const [forms, setForms] = useState([]);

  // Form Builder State
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [allowMultiple, setAllowMultiple] = useState(true); // true = Multiple times, false = Only once
  const [questions, setQuestions] = useState([
    {
      id: 1,
      questionText: "",
      type: "Short Answer",
      required: false,
      options: ["Option 1"],
    },
  ]);

  // Bulk Paste / Auto-Detect State
  const [showBulkBox, setShowBulkBox] = useState(false);
  const [bulkRawText, setBulkRawText] = useState("");
  const [replaceExistingQuestions, setReplaceExistingQuestions] = useState(true);

  // Form Preview & Submission State
  const [previewForm, setPreviewForm] = useState(null);
  const [respondentName, setRespondentName] = useState("");
  const [answers, setAnswers] = useState({});
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [alreadyFilled, setAlreadyFilled] = useState(false);

  // Form Responses State
  const [responsesData, setResponsesData] = useState([]);
  const [responsesFormTitle, setResponsesFormTitle] = useState("");
  const [responsesQuestions, setResponsesQuestions] = useState([]);

  // Avoid duplicate /api/api if api.defaults.baseURL already ends with /api
  const buildEndpoint = (suffix = "") => {
    const cleanSuffix = suffix.startsWith("/") ? suffix : `/${suffix}`;
    const base = String(api?.defaults?.baseURL || "").replace(/\/+$/, "");
    if (base.endsWith("/api")) {
      return `/admin-forms${cleanSuffix}`;
    }
    return `${BASE_ADMIN_FORMS_PATH}${cleanSuffix}`;
  };

  // Browser-level respondent key for "Only once" enforcement
  const getRespondentKey = () => {
    try {
      let key = localStorage.getItem("formadmin_respondent_key");
      if (!key) {
        key = `resp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem("formadmin_respondent_key", key);
      }
      return key;
    } catch {
      return "guest_browser";
    }
  };

  const hasLocalFilledFlag = (formId) => {
    try {
      return localStorage.getItem(`formadmin_filled_${formId}`) === "1";
    } catch {
      return false;
    }
  };

  const setLocalFilledFlag = (formId) => {
    try {
      localStorage.setItem(`formadmin_filled_${formId}`, "1");
    } catch {
      // ignore storage errors
    }
  };

  // Safe ID & status extractors
  const getFormId = (form) => form?.id ?? form?._id ?? form?.form_id ?? null;
  const getResponseId = (resp) => resp?.id ?? resp?._id ?? resp?.response_id ?? null;
  const isFormClosed = (form) => form?.is_active === false || form?.isActive === false;
  const isOnlyOnceForm = (form) =>
    form?.allow_multiple === false || form?.allowMultiple === false;

  // Detect public respondent mode when opened via ?formId=...
  const isPublicFormView =
    activeView === "preview" &&
    new URLSearchParams(window.location.search).get("formId") !== null;

  // Safe array parser for JSONB questions/options
  const normalizeQuestions = (rawQuestions) => {
    let list = rawQuestions;
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch {
        list = [];
      }
    }
    if (!Array.isArray(list)) return [];
    return list.map((q, idx) => {
      let opts = q?.options;
      if (typeof opts === "string") {
        try {
          opts = JSON.parse(opts);
        } catch {
          opts = [];
        }
      }
      return {
        ...q,
        id: q?.id ?? idx + 1,
        questionText: q?.questionText || q?.label || `Question ${idx + 1}`,
        type: q?.type || "Short Answer",
        required: Boolean(q?.required),
        options: Array.isArray(opts) ? opts : [],
      };
    });
  };

  // Safe object parser for JSONB answers
  const normalizeAnswersObject = (rawAnswers) => {
    if (!rawAnswers) return {};
    if (typeof rawAnswers === "string") {
      try {
        const parsed = JSON.parse(rawAnswers);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof rawAnswers === "object" && !Array.isArray(rawAnswers) ? rawAnswers : {};
  };

  // Helper: Toast Notification
  const triggerToast = useCallback((message, type = "success") => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: "", type: "success" });
    }, 3500);
  }, []);

  // Helper: Clean Markdown symbols like **, __, and trailing \
  const cleanLineText = (str = "") => {
    return String(str)
      .replace(/\\+$/g, "")
      .replace(/\*\*/g, "")
      .replace(/__/g, "")
      .replace(/^\*+\s*/, "")
      .replace(/\*+$/g, "")
      .trim();
  };

  // Helper: Shareable URL builder
 const getShareUrl = (formId) => {
    const origin = window.location.origin;
    if (!formId) return `${origin}/form-fill`;
    return `${origin}/form-fill?formId=${encodeURIComponent(formId)}`;
  };

  // ==========================================
  // HALF-CUT HEADER IMAGE GENERATOR + TEMPLATES
  // ==========================================
  const detectFormTemplate = (title = "", description = "") => {
    const text = `${title} ${description}`.toLowerCase();
    if (/\b(quiz|test|mcq|exam|viva|assessment|practice)\b/.test(text)) {
      return {
        key: "quiz",
        label: "Quiz / Test Template",
        bgStart: "#1e3a8a",
        bgEnd: "#0f766e",
        accent: "#0d9488",
        tagBg: "#ccfbf1",
        tagText: "#0f766e",
        tagLabel: "QUIZ & TEST",
      };
    }
    if (/\b(feedback|survey|review|rating|opinion|poll)\b/.test(text)) {
      return {
        key: "feedback",
        label: "Feedback / Survey Template",
        bgStart: "#9d174d",
        bgEnd: "#c2410c",
        accent: "#db2777",
        tagBg: "#fce7f3",
        tagText: "#be185d",
        tagLabel: "FEEDBACK & SURVEY",
      };
    }
    if (/\b(register|registration|apply|admission|signup|event|booking|form)\b/.test(text)) {
      return {
        key: "registration",
        label: "Registration Template",
        bgStart: "#3730a3",
        bgEnd: "#6d28d9",
        accent: "#4f46e5",
        tagBg: "#e0e7ff",
        tagText: "#3730a3",
        tagLabel: "REGISTRATION",
      };
    }
    return {
      key: "default",
      label: "Classic Form Template",
      bgStart: "#512da8",
      bgEnd: "#7e57c2",
      accent: "#673ab7",
      tagBg: "#f3e8fd",
      tagText: "#673ab7",
      tagLabel: "ONLINE FORM",
    };
  };

  const generateFormShareImageBlob = async (
    formId,
    title = "Form",
    description = "",
    qCount = 0
  ) => {
    return new Promise((resolve) => {
      try {
        const tpl = detectFormTemplate(title, description);
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 630;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ blob: null, templateName: tpl.label });
          return;
        }

        ctx.fillStyle = "#f4f2fa";
        ctx.fillRect(0, 0, 1200, 630);

        const cardX = 70;
        const cardY = 55;
        const cardW = 1060;
        const cardH = 520;

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, 24);
        ctx.fill();

        // Half-cut / cropped header banner at top
        const bannerH = 195;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, bannerH, [24, 24, 0, 0]);
        ctx.clip();

        const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + bannerH);
        grad.addColorStop(0, tpl.bgStart);
        grad.addColorStop(1, tpl.bgEnd);
        ctx.fillStyle = grad;
        ctx.fillRect(cardX, cardY, cardW, bannerH);

        // Sliced geometric shapes for half-cut banner look
        ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
        ctx.beginPath();
        ctx.arc(cardX + cardW - 35, cardY + 15, 155, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
        ctx.beginPath();
        ctx.moveTo(cardX + cardW - 270, cardY + bannerH);
        ctx.lineTo(cardX + cardW, cardY + 40);
        ctx.lineTo(cardX + cardW, cardY + bannerH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = tpl.accent;
        ctx.fillRect(cardX, cardY + bannerH - 10, cardW, 10);

        ctx.fillStyle = tpl.tagBg;
        ctx.beginPath();
        ctx.roundRect(cardX + 44, cardY + 34, 235, 36, 18);
        ctx.fill();
        ctx.fillStyle = tpl.tagText;
        ctx.font = "bold 17px Inter, Arial, sans-serif";
        ctx.fillText(tpl.tagLabel, cardX + 66, cardY + 58);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 42px Inter, Arial, sans-serif";
        ctx.fillText(String(title || "Untitled Form").slice(0, 44), cardX + 44, cardY + 122);

        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.font = "20px Inter, Arial, sans-serif";
        ctx.fillText(`Form #${formId}  •  ${tpl.label}`, cardX + 44, cardY + 162);
        ctx.restore();

        const descText =
          String(description || "").trim() ||
          "Please open the form link to submit your response.";
        ctx.fillStyle = "#3c4043";
        ctx.font = "24px Inter, Arial, sans-serif";
        ctx.fillText(descText.slice(0, 78), cardX + 44, cardY + bannerH + 68);
        if (descText.length > 78) {
          ctx.fillText(descText.slice(78, 156), cardX + 44, cardY + bannerH + 104);
        }

        ctx.fillStyle = "#f8f9fa";
        ctx.beginPath();
        ctx.roundRect(cardX + 44, cardY + bannerH + 145, 240, 46, 10);
        ctx.fill();
        ctx.fillStyle = "#202124";
        ctx.font = "600 20px Inter, Arial, sans-serif";
        ctx.fillText(
          qCount > 0 ? `${qCount} Questions` : "Interactive Form",
          cardX + 64,
          cardY + bannerH + 175
        );

        ctx.fillStyle = "#f8f9fa";
        ctx.beginPath();
        ctx.roundRect(cardX + 304, cardY + bannerH + 145, 340, 46, 10);
        ctx.fill();
        ctx.fillStyle = tpl.accent;
        ctx.font = "600 20px Inter, Arial, sans-serif";
        ctx.fillText("Tap Link to Fill Form", cardX + 324, cardY + bannerH + 175);

        ctx.strokeStyle = "#e8eaed";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cardX + 44, cardY + cardH - 64);
        ctx.lineTo(cardX + cardW - 44, cardY + cardH - 64);
        ctx.stroke();

        ctx.fillStyle = "#5f6368";
        ctx.font = "19px Inter, Arial, sans-serif";
        ctx.fillText("Direct Form Link • FormAdmin", cardX + 44, cardY + cardH - 28);

        canvas.toBlob(
          (blob) => resolve({ blob, templateName: tpl.label }),
          "image/png"
        );
      } catch {
        resolve({ blob: null, templateName: "Classic Form Template" });
      }
    });
  };

  const downloadBlobFile = (blob, filename) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const openShareComposer = async (formId, title = "Form", description = "", qCount = 0) => {
    if (!formId) {
      triggerToast("Form ID missing!", "error");
      return;
    }
    setOpenShareMenuKey(null);
    const shareUrl = getShareUrl(formId);
    const shareText = `Please fill out "${title || "Form"}":\n${shareUrl}`;
    const { blob, templateName } = await generateFormShareImageBlob(
      formId,
      title,
      description,
      qCount
    );
    const imageUrl = blob ? URL.createObjectURL(blob) : "";

    setShareModal((prev) => {
      if (prev.imageUrl) URL.revokeObjectURL(prev.imageUrl);
      return {
        show: true,
        formId,
        title: title || "Form",
        shareUrl,
        shareText,
        imageUrl,
        imageBlob: blob,
        templateName,
      };
    });
  };

  const closeShareComposer = () => {
    setShareModal((prev) => {
      if (prev.imageUrl) URL.revokeObjectURL(prev.imageUrl);
      return {
        show: false,
        formId: null,
        title: "",
        shareUrl: "",
        shareText: "",
        imageUrl: "",
        imageBlob: null,
        templateName: "Classic Form Template",
      };
    });
  };

  // Copy link + show "Form copied" right below the Copy button
  const handleCopyLinkWithInlineMsg = async (formId, msgKey) => {
    if (!formId) {
      triggerToast("Form ID missing!", "error");
      return;
    }
    setOpenShareMenuKey(null);
    const shareUrl = getShareUrl(formId);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement("input");
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
    setCopiedMsgId(msgKey);
    setTimeout(() => {
      setCopiedMsgId((curr) => (curr === msgKey ? null : curr));
    }, 2500);
  };

  const handleShareWhatsAppDirect = (shareText, imageBlob, formId) => {
    if (imageBlob) {
      downloadBlobFile(imageBlob, `form-${formId}-card.png`);
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  const handleShareImageAndLinkNative = async (
    formId,
    title = "Form",
    description = "",
    qCount = 0
  ) => {
    const shareUrl = getShareUrl(formId);
    const shareText = `Please fill out "${title || "Form"}":\n${shareUrl}`;
    const { blob } = await generateFormShareImageBlob(formId, title, description, qCount);

    if (blob && navigator.share) {
      const file = new File([blob], `form-${formId}-card.png`, { type: "image/png" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: title || "Form",
            text: shareText,
            files: [file],
            url: shareUrl,
          });
          triggerToast("Form image + link shared!");
          return;
        } catch (err) {
          if (err?.name === "AbortError") return;
        }
      }
    }
    await openShareComposer(formId, title, description, qCount);
  };

  // ==========================================
  // 1. DASHBOARD API CALLS & HANDLERS
  // ==========================================
  const fetchForms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(buildEndpoint("/all-forms"));
      const data = Array.isArray(res?.data)
        ? res.data
        : res?.data?.forms || res?.data?.data || [];
      setForms(Array.isArray(data) ? data : []);
    } catch (error) {
      triggerToast(error?.response?.data?.message || "Failed to fetch forms", "error");
      setForms([]);
    } finally {
      setLoading(false);
    }
  }, [triggerToast]);

  // GET /api/admin-forms/form/:id?respondentKey=...
  const handleOpenPreview = useCallback(
    async (formId) => {
      if (!formId) {
        triggerToast("Form ID missing!", "error");
        return;
      }
      setSelectedFormId(formId);
      setSubmittedSuccess(false);
      setAlreadyFilled(false);
      setRespondentName("");
      setAnswers({});
      setActiveView("preview");
      setLoading(true);
      try {
        const rKey = getRespondentKey();
        const res = await api.get(
          buildEndpoint(
            `/form/${encodeURIComponent(formId)}?respondentKey=${encodeURIComponent(rKey)}`
          )
        );
        const rawForm = res?.data?.form || res?.data?.data || res?.data;
        if (!rawForm || typeof rawForm !== "object") {
          throw new Error("Invalid form data received");
        }
        const onlyOnce = isOnlyOnceForm(rawForm);
        const serverFilled = Boolean(res?.data?.already_filled);
        const localFilled = onlyOnce && hasLocalFilledFlag(formId);
        setAlreadyFilled(onlyOnce && (serverFilled || localFilled));

        setPreviewForm({
          ...rawForm,
          questions: normalizeQuestions(rawForm.questions),
        });
      } catch (error) {
        triggerToast(error?.response?.data?.message || "Failed to load form", "error");
        setPreviewForm(null);
      } finally {
        setLoading(false);
      }
    },
    [triggerToast]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedFormId = params.get("formId");
    if (sharedFormId) {
      handleOpenPreview(sharedFormId);
    } else {
      fetchForms();
    }
  }, [fetchForms, handleOpenPreview]);

  // CLOSE / REOPEN FORM -> PUT /api/admin-forms/update/:id
  const handleToggleCloseForm = async (form) => {
    const fId = getFormId(form);
    if (!fId) {
      triggerToast("Form ID missing!", "error");
      return;
    }
    const nextActiveState = isFormClosed(form);
    setLoading(true);
    try {
      const res = await api.put(buildEndpoint(`/update/${encodeURIComponent(fId)}`), {
        is_active: nextActiveState,
      });
      const updatedForm = res?.data?.form || res?.data?.data;
      if (previewForm && String(getFormId(previewForm)) === String(fId)) {
        setPreviewForm((prev) => ({
          ...prev,
          is_active: updatedForm?.is_active ?? nextActiveState,
        }));
      }
      triggerToast(nextActiveState ? "Form reopened for responses!" : "Form closed!");
      await fetchForms();
    } catch (error) {
      triggerToast(error?.response?.data?.message || "Failed to update form status", "error");
      setLoading(false);
    }
  };

  // DELETE /api/admin-forms/delete/:id
  const handleDeleteFormClick = (form) => {
    const fId = getFormId(form);
    if (!fId) {
      triggerToast("Invalid Form ID!", "error");
      return;
    }
    setConfirmModal({
      show: true,
      title: "Delete Form",
      message: `Are you sure you want to delete "${form?.title || "Untitled Form"}" (ID: ${fId})? All associated responses will be deleted.`,
      onConfirm: async () => {
        setConfirmModal({ show: false, title: "", message: "", onConfirm: null });
        setLoading(true);
        try {
          await api.delete(buildEndpoint(`/delete/${encodeURIComponent(fId)}`));
          if (selectedFormId === fId) {
            setSelectedFormId(null);
            setPreviewForm(null);
          }
          triggerToast("Form deleted successfully!");
          await fetchForms();
        } catch (error) {
          triggerToast(error?.response?.data?.message || "Failed to delete form", "error");
          setLoading(false);
        }
      },
    });
  };

// ==========================================
  // 2. SMART BULK TEXT PARSER (UNLIMITED + INLINE OPTIONS + AUTO TYPE)
  // ==========================================
  const parseBulkQuestionsText = (rawText) => {
    const safeInput = String(rawText ?? "");
    if (!safeInput.trim()) {
      return { parsed: [], detectedTitle: "" };
    }

    // Split inline options like "E) Foo F) Bar G) Baz" onto separate lines
    const expandedLines = [];
    for (const rawLine of safeInput.split(/\r?\n/)) {
      const cleaned = cleanLineText(rawLine);
      if (!cleaned) continue;

      const inlineMatches = [
        ...cleaned.matchAll(/(?:^|\s)([a-zA-Z])\s*[\)\.\:\-]\s+/g),
      ];
      if (inlineMatches.length >= 2) {
        let lastIdx = 0;
        for (let i = 0; i < inlineMatches.length; i++) {
          const m = inlineMatches[i];
          const markerStart = m.index + (m[0].startsWith(" ") ? 1 : 0);
          if (i === 0 && markerStart > 0) {
            const prefixText = cleanLineText(cleaned.slice(0, markerStart));
            if (prefixText) expandedLines.push(prefixText);
          }
          const nextMarkerStart =
            i + 1 < inlineMatches.length
              ? inlineMatches[i + 1].index +
                (inlineMatches[i + 1][0].startsWith(" ") ? 1 : 0)
              : cleaned.length;
          const optChunk = cleanLineText(cleaned.slice(markerStart, nextMarkerStart));
          if (optChunk) expandedLines.push(optChunk);
          lastIdx = nextMarkerStart;
        }
        if (lastIdx < cleaned.length) {
          const tail = cleanLineText(cleaned.slice(lastIdx));
          if (tail) expandedLines.push(tail);
        }
      } else {
        expandedLines.push(cleaned);
      }
    }

    const parsed = [];
    let currentQ = null;
    let detectedTitle = "";
    let qCounter = 1;

    const optionRegex = /^(?:[a-zA-Z]\s*[\)\.\:\-]|[\•\*]\s*)/;
    const questionStartRegex =
      /^(?:Q\s*\d+\s*[\)\.\:\-]?|\d+\s*[\)\.\:]|Question\s*\d+\s*[\:\-\.]?)\s*/i;
    const answerKeyLineRegex =
      /^(?:answer\s*key|correct\s*answer|answer|ans|explanation)\s*:/i;

    const commitCurrentQuestion = () => {
      if (!currentQ) return;
      const cleanText = cleanLineText(currentQ.questionText);
      if (!cleanText) return;

      const cleanOptions = currentQ.options
        .map((o) => cleanLineText(o))
        .filter((o) => o && !answerKeyLineRegex.test(o));

      let detectedType = "Short Answer";
      if (cleanOptions.length >= 2) {
        detectedType = "Multiple Choice";
      } else if (
        cleanText.length > 110 ||
        /\b(explain|describe|discuss|write a note|elaborate|paragraph)\b/i.test(cleanText)
      ) {
        detectedType = "Paragraph";
      }

      parsed.push({
        id: qCounter++,
        questionText: cleanText,
        type: detectedType,
        required: false,
        options: cleanOptions.length > 0 ? cleanOptions : ["Option 1"],
      });
    };

    for (const line of expandedLines) {
      if (answerKeyLineRegex.test(line)) {
        continue;
      }

      const isHeadingLine =
        !currentQ &&
        !questionStartRegex.test(line) &&
        !optionRegex.test(line) &&
        !line.endsWith("?") &&
        line.length <= 70 &&
        (/\bmcq\b|\bquiz\b|\btest\b|\bquestions?\b/i.test(line) || /[-–—]/.test(line));

      if (isHeadingLine) {
        if (!detectedTitle) detectedTitle = line;
        continue;
      }

      const isNumberedQuestion = questionStartRegex.test(line);
      const isOptionLine =
        Boolean(currentQ) && !isNumberedQuestion && optionRegex.test(line);

      if (isOptionLine) {
        const optText = cleanLineText(line.replace(optionRegex, ""));
        if (optText) {
          currentQ.options.push(optText);
        }
        continue;
      }

      if (isNumberedQuestion) {
        commitCurrentQuestion();
        currentQ = {
          questionText: cleanLineText(line.replace(questionStartRegex, "")),
          options: [],
        };
        continue;
      }

      if (!currentQ) {
        currentQ = { questionText: line, options: [] };
      } else if (currentQ.options.length > 0) {
        commitCurrentQuestion();
        currentQ = { questionText: line, options: [] };
      } else if (currentQ.questionText.endsWith("?") || line.endsWith("?")) {
        commitCurrentQuestion();
        currentQ = { questionText: line, options: [] };
      } else {
        currentQ.questionText = `${currentQ.questionText} ${line}`;
      }
    }

    commitCurrentQuestion();
    return { parsed, detectedTitle };
  };

  const handleApplyBulkQuestions = () => {
    const safeText = String(bulkRawText ?? "");
    if (!safeText.trim()) {
      triggerToast("Please paste questions or MCQs first.", "error");
      return;
    }

    const { parsed: parsedList, detectedTitle } = parseBulkQuestionsText(safeText);
    if (parsedList.length === 0) {
      triggerToast("Could not detect any valid questions from the pasted text.", "error");
      return;
    }

    if (!formTitle.trim() && detectedTitle) {
      setFormTitle(detectedTitle);
    }

    setQuestions((prev) => {
      if (replaceExistingQuestions) {
        return parsedList;
      }
      const hasOnlyEmptyDefault =
        prev.length === 1 &&
        !prev[0].questionText.trim() &&
        prev[0].options.length === 1 &&
        prev[0].options[0] === "Option 1";
      if (hasOnlyEmptyDefault) return parsedList;

      const maxId = prev.reduce((m, item) => Math.max(m, Number(item.id) || 0), 0);
      const offsetList = parsedList.map((item, idx) => ({
        ...item,
        id: maxId + idx + 1,
      }));
      return [...prev, ...offsetList];
    });

    const mcqCount = parsedList.filter((q) => q.type === "Multiple Choice").length;
    const textCount = parsedList.length - mcqCount;
    triggerToast(
      `Added ${parsedList.length} questions (${mcqCount} MCQ, ${textCount} Text)!`
    );
    setShowBulkBox(false);
  };
  // ==========================================
  // 3. CREATE FORM HANDLERS
  // ==========================================
  const handleOpenCreate = () => {
    setFormTitle("");
    setFormDescription("");
    setAllowMultiple(true);
    setBulkRawText("");
    setShowBulkBox(false);
    setQuestions([
      {
        id: 1,
        questionText: "",
        type: "Short Answer",
        required: false,
        options: ["Option 1"],
      },
    ]);
    setActiveView("create");
  };

  const addQuestion = () => {
    setQuestions((prev) => {
      const nextId =
        prev.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
      return [
        ...prev,
        {
          id: nextId,
          questionText: "",
          type: "Short Answer",
          required: false,
          options: ["Option 1"],
        },
      ];
    });
  };

  const removeQuestion = (id) => {
    if (questions.length === 1) {
      triggerToast("A form must have at least one question.", "error");
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const updateQuestion = (id, field, value) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const updated = { ...q, [field]: value };
        if (
          field === "type" &&
          ["Multiple Choice", "Checkboxes", "Dropdown"].includes(value) &&
          (!updated.options || updated.options.length === 0)
        ) {
          updated.options = ["Option 1"];
        }
        return updated;
      })
    );
  };

  const addOption = (qId) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === qId
          ? { ...q, options: [...q.options, `Option ${q.options.length + 1}`] }
          : q
      )
    );
  };

  const updateOption = (qId, optIdx, value) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const newOpts = [...q.options];
        newOpts[optIdx] = value;
        return { ...q, options: newOpts };
      })
    );
  };

  const removeOption = (qId, optIdx) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        if (q.options.length <= 1) return q;
        return { ...q, options: q.options.filter((_, idx) => idx !== optIdx) };
      })
    );
  };

  // POST /api/admin-forms/create
  const handleSaveForm = async (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (!formTitle.trim()) {
      triggerToast("Please enter a form title.", "error");
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      if (!questions[i].questionText.trim()) {
        triggerToast(`Question ${i + 1} cannot be empty.`, "error");
        return;
      }
    }

    const formattedQuestions = questions.map((q, idx) => ({
      id: q.id ?? idx + 1,
      questionText: q.questionText.trim(),
      label: q.questionText.trim(),
      type: q.type,
      required: Boolean(q.required),
      options: ["Multiple Choice", "Checkboxes", "Dropdown"].includes(q.type)
        ? q.options.filter((o) => String(o).trim() !== "")
        : [],
    }));

    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim(),
      allow_multiple: Boolean(allowMultiple),
      questions: formattedQuestions,
    };

    setLoading(true);
    try {
      const res = await api.post(buildEndpoint("/create"), payload);
      const createdId = getFormId(res?.data?.form || res?.data?.data || res?.data);
      triggerToast(
        createdId ? `Form created successfully (ID: ${createdId})` : "Form created successfully!"
      );
      setActiveView("dashboard");
      await fetchForms();
    } catch (error) {
      triggerToast(error?.response?.data?.message || "Failed to save form", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleAnswerChange = (qId, value, isCheckbox = false) => {
    if (!isCheckbox) {
      setAnswers((prev) => ({ ...prev, [qId]: value }));
    } else {
      setAnswers((prev) => {
        const currentArr = Array.isArray(prev[qId]) ? prev[qId] : [];
        if (currentArr.includes(value)) {
          return { ...prev, [qId]: currentArr.filter((item) => item !== value) };
        }
        return { ...prev, [qId]: [...currentArr, value] };
      });
    }
  };

  // POST /api/admin-forms/form/:id/submit
 const handleSubmitResponse = async (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (!previewForm) return;
    if (isFormClosed(previewForm)) {
      triggerToast("This form is closed for new responses.", "error");
      return;
    }
    const fId = selectedFormId || getFormId(previewForm);
    if (!fId) {
      triggerToast("Form ID missing!", "error");
      return;
    }

    if (isOnlyOnceForm(previewForm) && (alreadyFilled || hasLocalFilledFlag(fId))) {
      setAlreadyFilled(true);
      triggerToast("Already filled — multiple submissions are not allowed.", "error");
      return;
    }

    const cleanName = String(respondentName || "").trim();
    if (!cleanName) {
      triggerToast("Please enter your name before submitting the form.", "error");
      return;
    }

    const formQuestions = normalizeQuestions(previewForm.questions);
    const answersObject = {};

    for (let i = 0; i < formQuestions.length; i++) {
      const q = formQuestions[i];
      const qId = String(q.id ?? i + 1);
      const val = answers[qId];

      if (q.required) {
        if (
          val === undefined ||
          val === null ||
          String(val).trim() === "" ||
          (Array.isArray(val) && val.length === 0)
        ) {
          triggerToast(
            `Please answer required question: "${q.questionText || q.label}"`,
            "error"
          );
          return;
        }
      }

      if (val !== undefined) {
        answersObject[qId] = val;
      }
    }

   const payload = {
      respondent_name: cleanName,
      respondent_key: getRespondentKey(),
      answers: answersObject,
    };
    setLoading(true);
    try {
      const res = await api.post(
        buildEndpoint(`/form/${encodeURIComponent(fId)}/submit`),
        payload
      );
      const respId = getResponseId(res?.data?.response || res?.data);
      if (isOnlyOnceForm(previewForm)) {
        setLocalFilledFlag(fId);
        setAlreadyFilled(true);
      }
      setSubmittedSuccess(true);
      triggerToast(
        respId ? `Response submitted (ID: ${respId})` : "Response submitted successfully!"
      );
    } catch (error) {
      if (error?.response?.status === 409 || error?.response?.data?.already_filled) {
        setLocalFilledFlag(fId);
        setAlreadyFilled(true);
        triggerToast("Already filled!", "error");
      } else {
        triggerToast(error?.response?.data?.message || "Failed to submit response", "error");
      }
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // 5. FORM RESPONSES & COLOURED TABULAR PDF
  // ==========================================
  const handleOpenResponses = async (form) => {
    const fId = typeof form === "object" ? getFormId(form) : form;
    if (!fId) {
      triggerToast("Form ID missing!", "error");
      return;
    }
    setSelectedFormId(fId);
    setResponsesFormTitle(form?.title || "Form Responses");
    const existingQs = normalizeQuestions(form?.questions);
    setResponsesQuestions(existingQs);
    setActiveView("responses");
    setLoading(true);
    try {
      const [respRes, formRes] = await Promise.all([
        api.get(buildEndpoint(`/form/${encodeURIComponent(fId)}/responses`)),
        existingQs.length === 0
          ? api.get(buildEndpoint(`/form/${encodeURIComponent(fId)}`))
          : Promise.resolve(null),
      ]);

      const list = Array.isArray(respRes?.data)
        ? respRes.data
        : respRes?.data?.responses || respRes?.data?.data || [];
      setResponsesData(Array.isArray(list) ? list : []);

      if (formRes) {
        const formObj = formRes?.data?.form || formRes?.data?.data || formRes?.data;
        setResponsesQuestions(normalizeQuestions(formObj?.questions));
        if (formObj?.title) {
          setResponsesFormTitle(formObj.title);
        }
      }
    } catch (error) {
      triggerToast(error?.response?.data?.message || "Failed to load responses", "error");
      setResponsesData([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteResponseClick = (resp) => {
    const rId = typeof resp === "object" ? getResponseId(resp) : resp;
    if (!rId) {
      triggerToast("Response ID missing!", "error");
      return;
    }
    setConfirmModal({
      show: true,
      title: "Delete Response",
      message: `Are you sure you want to delete response #${rId}? This action cannot be undone.`,
      onConfirm: async () => {
        setConfirmModal({ show: false, title: "", message: "", onConfirm: null });
        setLoading(true);
        try {
          await api.delete(buildEndpoint(`/response/${encodeURIComponent(rId)}`));
          triggerToast("Response deleted successfully!");
          setResponsesData((prev) => prev.filter((r) => getResponseId(r) !== rId));
        } catch (error) {
          triggerToast(error?.response?.data?.message || "Failed to delete response", "error");
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const getAnswerDisplay = (responseObj, question, qIndex) => {
    const qId = String(question?.id ?? qIndex + 1);
    const ansSource = normalizeAnswersObject(responseObj?.answers);
    const val = ansSource[qId] ?? ansSource[question?.id];

    if (Array.isArray(val)) return val.join(", ") || "-";
    if (val === null || val === undefined || val === "") return "-";
    return String(val);
  };

 // Generate & download ONE coloured tabular PDF containing ALL responses of the form
  const handleDownloadAllResponsesPdf = () => {
    try {
      if (!Array.isArray(responsesData) || responsesData.length === 0) {
        triggerToast("No responses available to download as PDF.", "error");
        return;
      }

      const formTitleClean = responsesFormTitle || "Untitled Form";

      const toPdfSafe = (val) =>
        String(val ?? "-")
          .replace(/[^\x20-\x7E]/g, " ")
          .replace(/\\/g, "\\\\")
          .replace(/\(/g, "\\(")
          .replace(/\)/g, "\\)");

      // Landscape letter/page layout: 792pt wide x 612pt high so all question columns fit cleanly
      const pageWidth = 792;
      const pageHeight = 612;
      const marginX = 28;
      const tableWidth = pageWidth - marginX * 2; // 736pt

      const qsList =
        Array.isArray(responsesQuestions) && responsesQuestions.length > 0
          ? responsesQuestions
          : Object.keys(normalizeAnswersObject(responsesData[0]?.answers)).map((k, i) => ({
              id: k,
              questionText: `Q${i + 1}`,
            }));

      // Fixed info columns + dynamic question columns
      const fixedCols = [
        { label: "#", width: 32 },
        { label: "Respondent", width: 120 },
        { label: "Submitted", width: 112 },
      ];
      const fixedWidthSum = fixedCols.reduce((sum, c) => sum + c.width, 0); // 264pt
      const qAreaWidth = Math.max(180, tableWidth - fixedWidthSum); // 472pt
      const qColWidth = Math.max(70, Math.floor(qAreaWidth / Math.max(qsList.length, 1)));

      const columns = [
        ...fixedCols,
        ...qsList.map((q, idx) => ({
          label: q?.questionText || q?.label || `Question ${idx + 1}`,
          width: qColWidth,
          questionObj: q,
          questionIdx: idx,
        })),
      ];

      const wrapText = (text, maxChars) => {
        const clean = String(text ?? "-").trim() || "-";
        const words = clean.split(/\s+/);
        const lines = [];
        let curr = "";
        for (const word of words) {
          if (word.length > maxChars) {
            if (curr) {
              lines.push(curr);
              curr = "";
            }
            for (let i = 0; i < word.length; i += maxChars) {
              lines.push(word.slice(i, i + maxChars));
            }
            continue;
          }
          const next = curr ? `${curr} ${word}` : word;
          if (next.length <= maxChars) {
            curr = next;
          } else {
            lines.push(curr);
            curr = word;
          }
        }
        if (curr) lines.push(curr);
        return lines.length ? lines : ["-"];
      };

      const ops = [];

      const drawRect = (x, yBottom, w, h, fillRgb, strokeRgb, lineWidth = 0.7) => {
        if (fillRgb) ops.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
        if (strokeRgb) ops.push(`${lineWidth} w ${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG`);
        ops.push(`${x} ${yBottom} ${w} ${h} re ${fillRgb && strokeRgb ? "B" : fillRgb ? "f" : "S"}`);
      };

      const drawText = (text, x, yBaseline, font = "F1", size = 9, rgb = [0.12, 0.13, 0.15]) => {
        ops.push("BT");
        ops.push(`/${font} ${size} Tf`);
        ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} rg`);
        ops.push(`${x} ${yBaseline} Td`);
        ops.push(`(${toPdfSafe(text)}) Tj`);
        ops.push("ET");
      };

      // 1. Coloured Top Banner
      const actualTableW = columns.reduce((s, c) => s + c.width, 0);
      drawRect(marginX, 536, actualTableW, 48, [0.40, 0.23, 0.72], [0.32, 0.17, 0.60], 1);
      drawText("ALL FORM RESPONSES REPORT", marginX + 14, 564, "F2", 14, [1, 1, 1]);
      drawText(
        `Form: ${formTitleClean}  •  Form ID: #${selectedFormId}  •  Total Responses: ${responsesData.length}`,
        marginX + 14,
        545,
        "F1",
        9.5,
        [0.95, 0.91, 1]
      );

      // 2. Coloured Summary Strip
      drawRect(marginX, 506, actualTableW, 24, [0.95, 0.91, 0.99], [0.78, 0.70, 0.92], 0.7);
      drawText(
        `Exported on: ${new Date().toLocaleString()}   |   Questions: ${qsList.length}   |   Submissions: ${responsesData.length}`,
        marginX + 12,
        515,
        "F2",
        8.5,
        [0.29, 0.08, 0.55]
      );

      // 3. Table Header Drawer
      const drawTableHeader = (yTop) => {
        const maxCharsHeader = Math.max(8, Math.floor((qColWidth - 10) / 5.2));
        const wrappedHeaders = columns.map((col, idx) =>
          idx < 3 ? [col.label] : wrapText(col.label, maxCharsHeader).slice(0, 2)
        );
        const maxLines = Math.max(...wrappedHeaders.map((arr) => arr.length), 1);
        const lineH = 11;
        const headerH = Math.max(26, maxLines * lineH + 10);
        const yBot = yTop - headerH;

        let xCursor = marginX;
        columns.forEach((col, cIdx) => {
          const bg =
            cIdx === 0
              ? [0.32, 0.17, 0.60]
              : cIdx < 3
              ? [0.36, 0.20, 0.66]
              : [0.40, 0.23, 0.72];
          drawRect(xCursor, yBot, col.width, headerH, bg, [0.25, 0.13, 0.48], 0.7);

          const textStartY = yTop - 13;
          wrappedHeaders[cIdx].forEach((ln, lIdx) => {
            drawText(ln, xCursor + 6, textStartY - lIdx * lineH, "F2", 8.5, [1, 1, 1]);
          });
          xCursor += col.width;
        });

        return yBot;
      };

      let cursorY = drawTableHeader(498);

      // 4. All Response Rows
      responsesData.forEach((resp, rIdx) => {
        const rId = getResponseId(resp) ?? rIdx + 1;
        const name = resp?.respondent_name || resp?.respondentName || "Anonymous";
        const subDate = resp?.submitted_at || resp?.created_at || resp?.createdAt;
        const dateStr = subDate ? new Date(subDate).toLocaleDateString() : "N/A";

        const cellTexts = columns.map((col, cIdx) => {
          if (cIdx === 0) return String(rIdx + 1);
          if (cIdx === 1) return `${name} (#${rId})`;
          if (cIdx === 2) return dateStr;
          return getAnswerDisplay(resp, col.questionObj, col.questionIdx);
        });

        const wrappedCells = cellTexts.map((txt, cIdx) => {
          const usableW = columns[cIdx].width - 10;
          const approxChars = Math.max(7, Math.floor(usableW / 5.0));
          return wrapText(txt, approxChars).slice(0, 3);
        });

        const maxLines = Math.max(...wrappedCells.map((arr) => arr.length), 1);
        const lineH = 11;
        const rowH = Math.max(24, maxLines * lineH + 9);

        if (cursorY - rowH < 36) {
          cursorY = drawTableHeader(565);
        }

        const yBot = cursorY - rowH;
        const rowBg = rIdx % 2 === 0 ? [1, 1, 1] : [0.97, 0.96, 0.99];
        const borderRgb = [0.82, 0.84, 0.88];

        let xCursor = marginX;
        columns.forEach((col, cIdx) => {
          const cellBg = cIdx === 0 ? [0.93, 0.91, 0.98] : rowBg;
          drawRect(xCursor, yBot, col.width, rowH, cellBg, borderRgb, 0.65);

          const startY = cursorY - 12;
          wrappedCells[cIdx].forEach((ln, lIdx) => {
            const fontType = cIdx === 0 || cIdx === 1 ? "F2" : "F1";
            const textColor = cIdx === 0 ? [0.40, 0.23, 0.72] : [0.12, 0.13, 0.15];
            drawText(ln, xCursor + 6, startY - lIdx * lineH, fontType, 8.5, textColor);
          });
          xCursor += col.width;
        });

        cursorY = yBot;
      });

      drawText(
        `Generated by FormAdmin • Complete Form Responses Export (${responsesData.length} records)`,
        marginX,
        18,
        "F1",
        8,
        [0.45, 0.47, 0.50]
      );

      const streamContent = ops.join("\n");
      const objects = [
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R /F2 6 0 R >> >> /Contents 5 0 R >> endobj\n`,
        "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        `5 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj\n`,
        "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
      ];

      let pdf = "%PDF-1.4\n";
      const offsets = [0];
      for (const obj of objects) {
        offsets.push(pdf.length);
        pdf += obj;
      }
      const xrefStart = pdf.length;
      pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i <= objects.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
      }
      pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

      const blob = new Blob([pdf], { type: "application/pdf" });
      downloadBlobFile(blob, `all-responses-form-${selectedFormId}.pdf`);
      triggerToast(`All ${responsesData.length} responses PDF downloaded!`);
    } catch {
      triggerToast("Failed to generate all responses PDF", "error");
    }
  };
  // ==========================================
  // INLINE STYLES
  // ==========================================
  const styles = {
    wrapper: {
      display: "flex",
      minHeight: "100vh",
      backgroundColor: "#f0ebf8",
      fontFamily: "'Inter', 'Roboto', -apple-system, BlinkMacSystemFont, sans-serif",
      color: "#202124",
    },
    sidebar: {
      width: "250px",
      backgroundColor: "#ffffff",
      borderRight: "1px solid #e0e0e0",
      display: "flex",
      flexDirection: "column",
      padding: "24px 16px",
      boxShadow: "2px 0 8px rgba(0,0,0,0.03)",
      flexShrink: 0,
    },
    brand: {
      display: "flex",
      alignItems: "center",
      gap: "12px",
      padding: "0 8px 24px 8px",
      borderBottom: "1px solid #f1f3f4",
      marginBottom: "20px",
    },
    brandIcon: {
      width: "36px",
      height: "36px",
      borderRadius: "8px",
      backgroundColor: "#673ab7",
      color: "#ffffff",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontWeight: "bold",
      fontSize: "18px",
    },
    brandTitle: {
      fontSize: "19px",
      fontWeight: "600",
      color: "#202124",
      margin: 0,
    },
    navItem: (isActive) => ({
      display: "flex",
      alignItems: "center",
      gap: "12px",
      padding: "12px 16px",
      borderRadius: "0 24px 24px 0",
      marginLeft: "-16px",
      marginBottom: "6px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: isActive ? "600" : "500",
      backgroundColor: isActive ? "#f3e8fd" : "transparent",
      color: isActive ? "#673ab7" : "#5f6368",
      border: "none",
      textAlign: "left",
      transition: "all 0.2s ease",
    }),
    main: {
      flex: 1,
      padding: "32px 40px",
      overflowY: "auto",
      maxWidth: "100%",
    },
    topHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      flexWrap: "wrap",
      gap: "16px",
      marginBottom: "28px",
    },
    pageTitle: {
      fontSize: "26px",
      fontWeight: "600",
      color: "#202124",
      margin: 0,
    },
    pageSubtitle: {
      fontSize: "14px",
      color: "#5f6368",
      margin: "4px 0 0 0",
    },
    primaryBtn: {
      backgroundColor: "#673ab7",
      color: "#ffffff",
      border: "none",
      borderRadius: "6px",
      padding: "10px 18px",
      fontSize: "13.5px",
      fontWeight: "500",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      boxShadow: "0 1px 3px rgba(103, 58, 183, 0.3)",
    },
    secondaryBtn: {
      backgroundColor: "#ffffff",
      color: "#673ab7",
      border: "1px solid #dadce0",
      borderRadius: "6px",
      padding: "8px 14px",
      fontSize: "13px",
      fontWeight: "500",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
    },
    whatsappBtn: {
      backgroundColor: "#25D366",
      color: "#ffffff",
      border: "none",
      borderRadius: "6px",
      padding: "8px 14px",
      fontSize: "13px",
      fontWeight: "500",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
    },
    dangerBtn: {
      backgroundColor: "#ffffff",
      color: "#d93025",
      border: "1px solid #fad2cf",
      borderRadius: "6px",
      padding: "8px 14px",
      fontSize: "13px",
      fontWeight: "500",
      cursor: "pointer",
    },
    grid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))",
      gap: "22px",
    },
    formCard: (closed) => ({
      backgroundColor: "#ffffff",
      borderRadius: "10px",
      border: "1px solid #dadce0",
      borderTop: `6px solid ${closed ? "#9e9e9e" : "#673ab7"}`,
      padding: "22px",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between",
      boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
    }),
    cardTitle: {
      fontSize: "18px",
      fontWeight: "600",
      color: "#202124",
      margin: "0 0 8px 0",
    },
    cardDesc: {
      fontSize: "14px",
      color: "#5f6368",
      margin: "0 0 16px 0",
      lineHeight: "1.4",
      display: "-webkit-box",
      WebkitLineClamp: 2,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
    },
    metaRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      fontSize: "12px",
      color: "#5f6368",
      backgroundColor: "#f8f9fa",
      padding: "8px 12px",
      borderRadius: "6px",
      marginBottom: "14px",
    },
    badge: {
      backgroundColor: "#f3e8fd",
      color: "#673ab7",
      fontWeight: "600",
      padding: "3px 10px",
      borderRadius: "12px",
      fontSize: "12px",
    },
    closedBadge: {
      backgroundColor: "#fce8e6",
      color: "#c5221f",
      fontWeight: "600",
      padding: "3px 10px",
      borderRadius: "12px",
      fontSize: "12px",
    },
    cardActions: {
      display: "flex",
      flexWrap: "wrap",
      gap: "8px",
      borderTop: "1px solid #f1f3f4",
      paddingTop: "14px",
      position: "relative",
    },
    builderContainer: {
      maxWidth: "960px",
      width: "100%",
      margin: "0 auto",
    },
    gFormHeaderCard: {
      backgroundColor: "#ffffff",
      borderRadius: "10px",
      border: "1px solid #dadce0",
      borderTop: "10px solid #673ab7",
      padding: "30px",
      marginBottom: "20px",
      boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
    },
    bulkCard: {
      backgroundColor: "#faf7ff",
      borderRadius: "10px",
      border: "1px solid #d1c4e9",
      padding: "22px",
      marginBottom: "20px",
      boxShadow: "0 2px 6px rgba(103, 58, 183, 0.08)",
    },
    titleInput: {
      width: "100%",
      fontSize: "28px",
      fontWeight: "500",
      border: "none",
      borderBottom: "1px solid #e0e0e0",
      padding: "8px 0",
      marginBottom: "14px",
      outline: "none",
      color: "#202124",
      boxSizing: "border-box",
    },
    descInput: {
      width: "100%",
      fontSize: "15px",
      border: "none",
      borderBottom: "1px solid #e0e0e0",
      padding: "8px 0",
      outline: "none",
      color: "#5f6368",
      boxSizing: "border-box",
    },
    questionCard: {
      backgroundColor: "#ffffff",
      borderRadius: "10px",
      border: "1px solid #dadce0",
      borderLeft: "5px solid #673ab7",
      padding: "24px",
      marginBottom: "18px",
      boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
    },
    qTopRow: {
      display: "flex",
      gap: "16px",
      flexWrap: "wrap",
      marginBottom: "16px",
    },
    inputBox: {
      flex: 1,
      minWidth: "240px",
      padding: "12px 14px",
      fontSize: "15px",
      backgroundColor: "#f8f9fa",
      border: "none",
      borderBottom: "2px solid #dadce0",
      borderRadius: "4px 4px 0 0",
      outline: "none",
      color: "#202124",
    },
    selectBox: {
      padding: "10px 14px",
      fontSize: "14px",
      border: "1px solid #dadce0",
      borderRadius: "6px",
      backgroundColor: "#ffffff",
      color: "#202124",
      outline: "none",
      minWidth: "180px",
    },
    qFooter: {
      display: "flex",
      justifyContent: "flex-end",
      alignItems: "center",
      gap: "20px",
      borderTop: "1px solid #f1f3f4",
      paddingTop: "14px",
      marginTop: "16px",
    },
    tableWrapper: {
      backgroundColor: "#ffffff",
      borderRadius: "10px",
      border: "1px solid #dadce0",
      overflowX: "auto",
      boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
      fontSize: "14px",
    },
    th: {
      backgroundColor: "#f8f9fa",
      color: "#3c4043",
      fontWeight: "600",
      padding: "14px 16px",
      borderBottom: "2px solid #e0e0e0",
      whiteSpace: "nowrap",
    },
    td: {
      padding: "14px 16px",
      borderBottom: "1px solid #f1f3f4",
      color: "#202124",
      verticalAlign: "top",
    },
    toast: {
      position: "fixed",
      bottom: "24px",
      right: "24px",
      backgroundColor: toast.type === "error" ? "#d93025" : "#323232",
      color: "#ffffff",
      padding: "14px 22px",
      borderRadius: "8px",
      boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
      fontSize: "14px",
      fontWeight: "500",
      zIndex: 1000,
    },
    modalOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0,0,0,0.45)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 999,
      padding: "16px",
    },
    modalBox: {
      backgroundColor: "#ffffff",
      borderRadius: "12px",
      padding: "24px",
      maxWidth: "420px",
      width: "100%",
      boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
    },
    loaderOverlay: {
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      padding: "48px",
      color: "#673ab7",
      fontWeight: "600",
      fontSize: "16px",
    },
    copiedSubText: {
      fontSize: "11px",
      color: "#137333",
      fontWeight: "600",
      marginTop: "3px",
    },
    shareDropdown: {
      position: "absolute",
      top: "100%",
      left: 0,
      marginTop: "6px",
      backgroundColor: "#ffffff",
      border: "1px solid #dadce0",
      borderRadius: "8px",
      boxShadow: "0 6px 18px rgba(0,0,0,0.14)",
      padding: "6px",
      zIndex: 50,
      display: "flex",
      flexDirection: "column",
      gap: "4px",
      minWidth: "185px",
    },
    dropdownItemBtn: {
      background: "none",
      border: "none",
      padding: "8px 12px",
      textAlign: "left",
      fontSize: "13px",
      color: "#202124",
      borderRadius: "6px",
      cursor: "pointer",
      fontWeight: "500",
    },
  };

  return (
    <div
      style={{
        ...styles.wrapper,
        justifyContent: isPublicFormView ? "center" : "flex-start",
      }}
    >
      {/* LEFT SIDEBAR NAVIGATION (Hidden when opened via ?formId=...) */}
      {!isPublicFormView && (
        <aside style={styles.sidebar}>
          <div style={styles.brand}>
            <div style={styles.brandIcon}>F</div>
            <div>
              <h2 style={styles.brandTitle}>FormAdmin</h2>
              <span style={{ fontSize: "11px", color: "#5f6368" }}>Management Workspace</span>
            </div>
          </div>

          <button
            style={styles.navItem(activeView === "dashboard")}
            onClick={() => {
              window.history.replaceState({}, "", window.location.pathname);
              setActiveView("dashboard");
              fetchForms();
            }}
          >
            <span>📋</span> All Forms Dashboard
          </button>

          <button style={styles.navItem(activeView === "create")} onClick={handleOpenCreate}>
            <span>➕</span> Create New Form
          </button>

          {selectedFormId && (
            <>
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: "600",
                  color: "#80868b",
                  textTransform: "uppercase",
                  margin: "20px 8px 8px 8px",
                }}
              >
                Active Form (#{selectedFormId})
              </div>
              <button
                style={styles.navItem(activeView === "preview")}
                onClick={() => handleOpenPreview(selectedFormId)}
              >
                <span>👁️</span> Form Preview
              </button>
              <button
                style={styles.navItem(activeView === "responses")}
                onClick={() =>
                  handleOpenResponses({
                    id: selectedFormId,
                    title: responsesFormTitle || previewForm?.title || "Form Responses",
                    questions: previewForm?.questions || responsesQuestions,
                  })
                }
              >
                <span>📊</span> View Responses
              </button>
            </>
          )}
        </aside>
      )}

      {/* MAIN CONTENT AREA */}
      <main
        style={{
          ...styles.main,
          width: isPublicFormView ? "100%" : "auto",
          maxWidth: isPublicFormView ? "1020px" : "100%",
        }}
      >
        {loading && <div style={styles.loaderOverlay}>Loading data from server...</div>}

        {/* ==============================================================
            VIEW 1: ADMIN FORMS DASHBOARD
        ============================================================== */}
        {!loading && activeView === "dashboard" && (
          <div>
            <div style={styles.topHeader}>
              <div>
                <h1 style={styles.pageTitle}>My Forms</h1>
                <p style={styles.pageSubtitle}>
                  Create, close/reopen, set once/multiple fill, share with template image
                </p>
              </div>
              <button style={styles.primaryBtn} onClick={handleOpenCreate}>
                <span>+</span> Create New Form
              </button>
            </div>

            {forms.length === 0 ? (
              <div
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: "12px",
                  padding: "60px 24px",
                  textAlign: "center",
                  border: "1px dashed #dadce0",
                }}
              >
                <div style={{ fontSize: "44px", marginBottom: "12px" }}>📝</div>
                <h3 style={{ margin: "0 0 8px 0", fontSize: "19px" }}>No forms created yet</h3>
                <p style={{ color: "#5f6368", marginBottom: "20px", fontSize: "14px" }}>
                  Click the button below to build your first form and start collecting responses.
                </p>
                <button style={styles.primaryBtn} onClick={handleOpenCreate}>
                  + Create Your First Form
                </button>
              </div>
            ) : (
              <div style={styles.grid}>
                {forms.map((form, idx) => {
                  const fId = getFormId(form);
                  const closed = isFormClosed(form);
                  const onlyOnce = isOnlyOnceForm(form);
                  const createdDate = form?.created_at || form?.createdAt;
                  const totalResponses =
                    form?.total_responses ??
                    form?.response_count ??
                    form?.responsesCount ??
                    (Array.isArray(form?.responses) ? form.responses.length : 0);
                  const qCount = normalizeQuestions(form?.questions).length;
                  const copyKey = `card-copy-${fId ?? idx}`;
                  const shareMenuKey = `card-share-${fId ?? idx}`;

                  return (
                    <div key={fId ?? `form_card_${idx}`} style={styles.formCard(closed)}>
                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px",
                            marginBottom: "6px",
                            flexWrap: "wrap",
                          }}
                        >
                          <h3 style={{ ...styles.cardTitle, margin: 0 }}>
                            {form?.title || "Untitled Form"}
                          </h3>
                          <div style={{ display: "flex", gap: "6px" }}>
                            <span style={styles.badge}>
                              {onlyOnce ? "Only Once" : "Multiple"}
                            </span>
                            <span style={closed ? styles.closedBadge : styles.badge}>
                              {closed ? "Closed" : "Open"}
                            </span>
                          </div>
                        </div>
                        <p style={styles.cardDesc}>
                          {form?.description || "No description provided."}
                        </p>
                      </div>

                      <div>
                        <div style={styles.metaRow}>
                          <span>
                            #{fId ?? "N/A"} •{" "}
                            {createdDate
                              ? new Date(createdDate).toLocaleDateString()
                              : "Recently created"}
                          </span>
                          <span style={styles.badge}>{totalResponses} Responses</span>
                        </div>

                        <div style={styles.cardActions}>
                          <button
                            style={styles.primaryBtn}
                            onClick={() => handleOpenResponses(form)}
                          >
                            Responses
                          </button>
                          <button
                            style={styles.secondaryBtn}
                            onClick={() => handleOpenPreview(fId)}
                          >
                            Preview
                          </button>

                          {/* Share with dropdown */}
                          <div style={{ position: "relative" }}>
                            <button
                              type="button"
                              style={styles.secondaryBtn}
                              onClick={() =>
                                setOpenShareMenuKey((prev) =>
                                  prev === shareMenuKey ? null : shareMenuKey
                                )
                              }
                            >
                              Share with ▾
                            </button>
                            {openShareMenuKey === shareMenuKey && (
                              <div style={styles.shareDropdown}>
                                <button
                                  type="button"
                                  style={styles.dropdownItemBtn}
                                  onClick={() =>
                                    openShareComposer(
                                      fId,
                                      form?.title,
                                      form?.description,
                                      qCount
                                    )
                                  }
                                >
                                  💬 WhatsApp + Template Image
                                </button>
                                <button
                                  type="button"
                                  style={styles.dropdownItemBtn}
                                  onClick={() => {
                                    setOpenShareMenuKey(null);
                                    handleShareImageAndLinkNative(
                                      fId,
                                      form?.title,
                                      form?.description,
                                      qCount
                                    );
                                  }}
                                >
                                  🖼️ Share Image + Link
                                </button>
                                <button
                                  type="button"
                                  style={styles.dropdownItemBtn}
                                  onClick={() =>
                                    handleCopyLinkWithInlineMsg(fId, copyKey)
                                  }
                                >
                                  🔗 Copy Form Link
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Copy button + inline "Form copied" message just below */}
                          <div style={{ display: "flex", flexDirection: "column" }}>
                            <button
                              type="button"
                              style={styles.secondaryBtn}
                              onClick={() => handleCopyLinkWithInlineMsg(fId, copyKey)}
                            >
                              Copy
                            </button>
                            {copiedMsgId === copyKey && (
                              <span style={styles.copiedSubText}>Form copied</span>
                            )}
                          </div>

                          <button
                            style={styles.secondaryBtn}
                            onClick={() => handleToggleCloseForm(form)}
                          >
                            {closed ? "Reopen Form" : "Close Form"}
                          </button>
                          <button
                            style={styles.dangerBtn}
                            onClick={() => handleDeleteFormClick(form)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==============================================================
            VIEW 2: CREATE FORM BUILDER + ONLY ONCE / MULTIPLE + BULK PASTE
        ============================================================== */}
        {!loading && activeView === "create" && (
          <div style={styles.builderContainer}>
            <div style={styles.topHeader}>
              <div>
                <h1 style={styles.pageTitle}>Form Builder</h1>
                <p style={styles.pageSubtitle}>
                  Configure single/multiple submission, paste MCQs, and create form
                </p>
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  style={styles.secondaryBtn}
                  onClick={() => setShowBulkBox((prev) => !prev)}
                >
                  ✨ {showBulkBox ? "Hide Smart Paste" : "Smart Paste (ChatGPT / MCQ)"}
                </button>
                <button
                  type="button"
                  style={styles.secondaryBtn}
                  onClick={() => setActiveView("dashboard")}
                >
                  Cancel
                </button>
                <button type="button" style={styles.primaryBtn} onClick={handleSaveForm}>
                  Save Form
                </button>
              </div>
            </div>

            {showBulkBox && (
              <div style={styles.bulkCard}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "8px",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: "16px", color: "#4a148c" }}>
                    ✨ Paste Questions / MCQs from ChatGPT
                  </h3>
                  <span style={styles.badge}>Auto MCQ & Short Answer Detection</span>
                </div>
                <p style={{ margin: "0 0 12px 0", fontSize: "13px", color: "#5f6368" }}>
                  Paste raw questions or MCQs below. Options like <strong>A) ...</strong>{" "}
                  automatically become <strong>Multiple Choice</strong>, and optionless lines
                  become <strong>Short Answer</strong> or <strong>Paragraph</strong>.
                </p>

                <textarea
                  rows={7}
                  value={bulkRawText}
                  onChange={(e) => setBulkRawText(e.target.value)}
                  placeholder={`Example:\nQ1. Which hook is used to manage state in React?\nA) useEffect\nB) useState\nC) useRef\nD) useMemo\n\nAnswer Key: 1-B`}
                  style={{
                    width: "100%",
                    padding: "12px",
                    borderRadius: "8px",
                    border: "1px solid #b39ddb",
                    backgroundColor: "#ffffff",
                    fontSize: "13.5px",
                    lineHeight: "1.5",
                    outline: "none",
                    boxSizing: "border-box",
                    marginBottom: "12px",
                  }}
                />

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "13px",
                      color: "#3c4043",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={replaceExistingQuestions}
                      onChange={(e) => setReplaceExistingQuestions(e.target.checked)}
                      style={{ accentColor: "#673ab7" }}
                    />
                    Replace current questions in builder
                  </label>

                  <div style={{ display: "flex", gap: "10px" }}>
                    <button
                      type="button"
                      style={styles.secondaryBtn}
                      onClick={() => setBulkRawText("")}
                    >
                      Clear Text
                    </button>
                    <button
                      type="button"
                      style={styles.primaryBtn}
                      onClick={handleApplyBulkQuestions}
                    >
                      Auto-Set Into Form
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveForm}>
              <div style={styles.gFormHeaderCard}>
                <input
                  type="text"
                  placeholder="Form Title (e.g., Student Feedback / Quiz)"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  style={styles.titleInput}
                  required
                />
                <input
                  type="text"
                  placeholder="Form description"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  style={styles.descInput}
                />

                <div
                  style={{
                    marginTop: "18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "12px",
                    paddingTop: "14px",
                    borderTop: "1px solid #f1f3f4",
                  }}
                >
                  <span style={{ fontSize: "14px", fontWeight: "500", color: "#3c4043" }}>
                    Submission Limit per User:
                  </span>
                  <select
                    value={allowMultiple ? "multiple" : "once"}
                    onChange={(e) => setAllowMultiple(e.target.value === "multiple")}
                    style={styles.selectBox}
                  >
                    <option value="multiple">Multiple times (Allowed)</option>
                    <option value="once">Only once (Block if already filled)</option>
                  </select>
                </div>
              </div>

              {questions.map((q, index) => {
                const hasOptions = ["Multiple Choice", "Checkboxes", "Dropdown"].includes(q.type);
                return (
                  <div key={q.id} style={styles.questionCard}>
                    <div style={styles.qTopRow}>
                      <input
                        type="text"
                        placeholder={`Question ${index + 1}`}
                        value={q.questionText}
                        onChange={(e) => updateQuestion(q.id, "questionText", e.target.value)}
                        style={styles.inputBox}
                        required
                      />
                      <select
                        value={q.type}
                        onChange={(e) => updateQuestion(q.id, "type", e.target.value)}
                        style={styles.selectBox}
                      >
                        <option value="Short Answer">Short Answer</option>
                        <option value="Paragraph">Paragraph</option>
                        <option value="Multiple Choice">Multiple Choice</option>
                        <option value="Checkboxes">Checkboxes</option>
                        <option value="Dropdown">Dropdown</option>
                      </select>
                    </div>

                    {!hasOptions ? (
                      <div
                        style={{
                          padding: "10px 0",
                          color: "#80868b",
                          fontSize: "13px",
                          borderBottom: "1px dotted #dadce0",
                          width: q.type === "Short Answer" ? "50%" : "85%",
                        }}
                      >
                        {q.type === "Short Answer" ? "Short answer text" : "Long answer text"}
                      </div>
                    ) : (
                      <div style={{ marginTop: "10px" }}>
                        {(q.options || []).map((opt, optIdx) => (
                          <div
                            key={optIdx}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              marginBottom: "8px",
                            }}
                          >
                            <span style={{ color: "#80868b", fontSize: "14px" }}>
                              {q.type === "Multiple Choice"
                                ? "🔘"
                                : q.type === "Checkboxes"
                                ? "☑️"
                                : `${optIdx + 1}.`}
                            </span>
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => updateOption(q.id, optIdx, e.target.value)}
                              placeholder={`Option ${optIdx + 1}`}
                              style={{
                                flex: 1,
                                padding: "7px 10px",
                                border: "none",
                                borderBottom: "1px solid #dadce0",
                                fontSize: "14px",
                                outline: "none",
                              }}
                            />
                            {(q.options || []).length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeOption(q.id, optIdx)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "#5f6368",
                                  cursor: "pointer",
                                  fontSize: "16px",
                                }}
                                title="Remove option"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addOption(q.id)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#673ab7",
                            fontSize: "13px",
                            fontWeight: "500",
                            cursor: "pointer",
                            marginTop: "6px",
                            padding: "4px 0",
                          }}
                        >
                          + Add option
                        </button>
                      </div>
                    )}

                    <div style={styles.qFooter}>
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          fontSize: "13px",
                          color: "#3c4043",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(q.required)}
                          onChange={(e) => updateQuestion(q.id, "required", e.target.checked)}
                          style={{ accentColor: "#673ab7", width: "16px", height: "16px" }}
                        />
                        Required
                      </label>

                      <button
                        type="button"
                        onClick={() => removeQuestion(q.id)}
                        style={styles.dangerBtn}
                      >
                        Remove Question
                      </button>
                    </div>
                  </div>
                );
              })}

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: "20px",
                  paddingBottom: "40px",
                }}
              >
                <button type="button" style={styles.secondaryBtn} onClick={addQuestion}>
                  + Add Question
                </button>
                <button type="submit" style={styles.primaryBtn}>
                  Save Form
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ==============================================================
            VIEW 3: FORM PREVIEW & PUBLIC SUBMISSION
        ============================================================== */}
        {!loading && activeView === "preview" && previewForm && (
          <div style={styles.builderContainer}>
            {/* Admin toolbar only shown when NOT opened via ?formId=... */}
            {!isPublicFormView && (
              <div
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #dadce0",
                  borderRadius: "8px",
                  padding: "14px 20px",
                  marginBottom: "20px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                  position: "relative",
                }}
              >
                <div style={{ fontSize: "13px", color: "#3c4043", wordBreak: "break-all" }}>
                  <strong>Public Share Link (#{selectedFormId}):</strong>{" "}
                  <span style={{ color: "#673ab7" }}>{getShareUrl(selectedFormId)}</span>
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "flex-start" }}>
                  <div style={{ position: "relative" }}>
                    <button
                      type="button"
                      style={styles.secondaryBtn}
                      onClick={() =>
                        setOpenShareMenuKey((prev) =>
                          prev === "preview-share" ? null : "preview-share"
                        )
                      }
                    >
                      Share with ▾
                    </button>
                    {openShareMenuKey === "preview-share" && (
                      <div style={styles.shareDropdown}>
                        <button
                          type="button"
                          style={styles.dropdownItemBtn}
                          onClick={() =>
                            openShareComposer(
                              selectedFormId,
                              previewForm?.title,
                              previewForm?.description,
                              normalizeQuestions(previewForm?.questions).length
                            )
                          }
                        >
                          💬 WhatsApp + Template Image
                        </button>
                        <button
                          type="button"
                          style={styles.dropdownItemBtn}
                          onClick={() => {
                            setOpenShareMenuKey(null);
                            handleShareImageAndLinkNative(
                              selectedFormId,
                              previewForm?.title,
                              previewForm?.description,
                              normalizeQuestions(previewForm?.questions).length
                            );
                          }}
                        >
                          🖼️ Share Image + Link
                        </button>
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <button
                      type="button"
                      style={styles.secondaryBtn}
                      onClick={() => handleCopyLinkWithInlineMsg(selectedFormId, "preview-copy")}
                    >
                      Copy
                    </button>
                    {copiedMsgId === "preview-copy" && (
                      <span style={styles.copiedSubText}>Form copied</span>
                    )}
                  </div>

                  <button
                    type="button"
                    style={styles.secondaryBtn}
                    onClick={() => handleToggleCloseForm(previewForm)}
                  >
                    {isFormClosed(previewForm) ? "Reopen Form" : "Close Form"}
                  </button>
                  <button
                    type="button"
                    style={styles.secondaryBtn}
                    onClick={() => setActiveView("dashboard")}
                  >
                    Back
                  </button>
                </div>
              </div>
            )}

            {isFormClosed(previewForm) ? (
              <div style={styles.gFormHeaderCard}>
                <h2 style={{ margin: "0 0 10px 0", color: "#202124" }}>
                  {previewForm?.title || "Form"}
                </h2>
                <span style={styles.closedBadge}>Form Closed</span>
                <p style={{ color: "#5f6368", marginTop: "14px", fontSize: "15px" }}>
                  This form is currently closed and no longer accepting responses.
                </p>
              </div>
            ) : alreadyFilled ? (
              <div style={styles.gFormHeaderCard}>
                <h2 style={{ margin: "0 0 10px 0", color: "#202124" }}>
                  {previewForm?.title || "Form"}
                </h2>
                <span style={styles.closedBadge}>Already Filled</span>
                <p style={{ color: "#5f6368", marginTop: "14px", fontSize: "15px" }}>
                  This form allows only one response per user, and your response is already
                  recorded.
                </p>
              </div>
            ) : submittedSuccess ? (
              <div style={styles.gFormHeaderCard}>
                <h2 style={{ margin: "0 0 10px 0", color: "#202124" }}>
                  {previewForm?.title || "Form"}
                </h2>
                <p style={{ color: "#1e8e3e", fontWeight: "500", marginBottom: "20px" }}>
                  Your response has been recorded.
                </p>
                {!isOnlyOnceForm(previewForm) && (
                  <button
                    type="button"
                    style={styles.secondaryBtn}
                    onClick={() => {
                      setAnswers({});
                      setRespondentName("");
                      setSubmittedSuccess(false);
                    }}
                  >
                    Submit another response
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitResponse}>
                <div style={styles.gFormHeaderCard}>
                  <h1 style={{ margin: "0 0 10px 0", fontSize: "28px", fontWeight: "500" }}>
                    {previewForm?.title || "Untitled Form"}
                  </h1>
                  {previewForm?.description && (
                    <p style={{ margin: "0 0 12px 0", color: "#5f6368", fontSize: "15px" }}>
                      {previewForm.description}
                    </p>
                  )}
                  <div style={{ fontSize: "12px", color: "#d93025" }}>
                    * Indicates required question
                  </div>
                </div>

                <div style={styles.questionCard}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "16px",
                      fontWeight: "500",
                      marginBottom: "12px",
                    }}
                  >
                    Your Name
                  </label>
                  <input
  type="text"
  required
  value={respondentName}
  onChange={(e) => setRespondentName(e.target.value)}
  placeholder="Enter your name (Required)"
  style={styles.inputBox}
/>
                </div>

                {normalizeQuestions(previewForm?.questions).map((q, idx) => {
                  const qId = String(q.id ?? idx + 1);
                  const qTitle = q.questionText || q.label;
                  const opts = Array.isArray(q.options) ? q.options : [];

                  return (
                    <div key={qId} style={styles.questionCard}>
                      <label
                        style={{
                          display: "block",
                          fontSize: "16px",
                          fontWeight: "500",
                          marginBottom: "14px",
                        }}
                      >
                        {qTitle} {q.required && <span style={{ color: "#d93025" }}>*</span>}
                      </label>

                      {q.type === "Short Answer" && (
                        <input
                          type="text"
                          placeholder="Your answer"
                          value={answers[qId] || ""}
                          onChange={(e) => handleAnswerChange(qId, e.target.value)}
                          style={{ ...styles.inputBox, width: "65%" }}
                          required={q.required}
                        />
                      )}

                      {q.type === "Paragraph" && (
                        <textarea
                          rows={3}
                          placeholder="Your answer"
                          value={answers[qId] || ""}
                          onChange={(e) => handleAnswerChange(qId, e.target.value)}
                          style={{ ...styles.inputBox, width: "92%", resize: "vertical" }}
                          required={q.required}
                        />
                      )}

                      {q.type === "Multiple Choice" && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {opts.map((opt, oIdx) => (
                            <label
                              key={oIdx}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                cursor: "pointer",
                                fontSize: "14px",
                              }}
                            >
                              <input
                                type="radio"
                                name={qId}
                                value={opt}
                                checked={answers[qId] === opt}
                                onChange={() => handleAnswerChange(qId, opt)}
                                style={{ accentColor: "#673ab7", width: "16px", height: "16px" }}
                                required={q.required}
                              />
                              {opt}
                            </label>
                          ))}
                        </div>
                      )}

                      {q.type === "Checkboxes" && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                          {opts.map((opt, oIdx) => {
                            const checked =
                              Array.isArray(answers[qId]) && answers[qId].includes(opt);
                            return (
                              <label
                                key={oIdx}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "10px",
                                  cursor: "pointer",
                                  fontSize: "14px",
                                }}
                              >
                                <input
                                  type="checkbox"
                                  value={opt}
                                  checked={checked}
                                  onChange={() => handleAnswerChange(qId, opt, true)}
                                  style={{ accentColor: "#673ab7", width: "16px", height: "16px" }}
                                />
                                {opt}
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {q.type === "Dropdown" && (
                        <select
                          value={answers[qId] || ""}
                          onChange={(e) => handleAnswerChange(qId, e.target.value)}
                          style={styles.selectBox}
                          required={q.required}
                        >
                          <option value="">Choose an option</option>
                          {opts.map((opt, oIdx) => (
                            <option key={oIdx} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingBottom: "40px",
                  }}
                >
                  <button type="submit" style={styles.primaryBtn}>
                    Submit
                  </button>
                  <button
                    type="button"
                    style={{
                      background: "none",
                      border: "none",
                      color: "#673ab7",
                      fontWeight: "500",
                      cursor: "pointer",
                    }}
                    onClick={() => {
                      setAnswers({});
                      setRespondentName("");
                    }}
                  >
                    Clear form
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ==============================================================
            VIEW 4: FORM RESPONSES TABLE + COLOURED PDF DOWNLOAD
        ============================================================== */}
        {!loading && activeView === "responses" && (
          <div>
            <div style={styles.topHeader}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <h1 style={styles.pageTitle}>{responsesFormTitle}</h1>
                  <span style={styles.badge}>{responsesData.length} Total Responses</span>
                </div>
                <p style={styles.pageSubtitle}>
                  Form ID: #{selectedFormId} · Whole form all responses coloured tabular PDF
                </p>
              </div>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-start" }}>
                {/* YAHAN RAKHO: Whole form ke all responses ki ek PDF */}
                <button
                  type="button"
                  style={styles.primaryBtn}
                  onClick={handleDownloadAllResponsesPdf}
                >
                  Download All PDF
                </button>
                <button
                  style={styles.whatsappBtn}
                  onClick={() =>
                    openShareComposer(
                      selectedFormId,
                      responsesFormTitle,
                      "",
                      responsesQuestions.length
                    )
                  }
                >
                  Share with WhatsApp
                </button>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <button
                    style={styles.secondaryBtn}
                    onClick={() => handleCopyLinkWithInlineMsg(selectedFormId, "resp-copy")}
                  >
                    Copy
                  </button>
                  {copiedMsgId === "resp-copy" && (
                    <span style={styles.copiedSubText}>Form copied</span>
                  )}
                </div>
                <button
                  style={styles.secondaryBtn}
                  onClick={() => handleOpenPreview(selectedFormId)}
                >
                  Open Form Preview
                </button>
                <button
                  style={styles.primaryBtn}
                  onClick={() => {
                    setActiveView("dashboard");
                    fetchForms();
                  }}
                >
                  Back to Dashboard
                </button>
              </div>
            </div>

            {responsesData.length === 0 ? (
              <div
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: "10px",
                  padding: "48px",
                  textAlign: "center",
                  border: "1px solid #dadce0",
                }}
              >
                <h3 style={{ margin: "0 0 8px 0" }}>0 responses yet</h3>
                <p style={{ color: "#5f6368", fontSize: "14px", marginBottom: "16px" }}>
                  Share the public form link to start collecting responses.
                </p>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    style={styles.whatsappBtn}
                    onClick={() =>
                      openShareComposer(
                        selectedFormId,
                        responsesFormTitle,
                        "",
                        responsesQuestions.length
                      )
                    }
                  >
                    Share with WhatsApp
                  </button>
                  <button
                    style={styles.secondaryBtn}
                    onClick={() => handleCopyLinkWithInlineMsg(selectedFormId, "empty-resp-copy")}
                  >
                    Copy
                  </button>
                </div>
              </div>
            ) : (
              <div style={styles.tableWrapper}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>ID</th>
                      <th style={styles.th}>Respondent Name</th>
                      <th style={styles.th}>Submission Date</th>
                      {responsesQuestions.map((q, idx) => (
                        <th key={q.id ?? idx} style={styles.th}>
                          {q.questionText || q.label || `Question ${idx + 1}`}
                        </th>
                      ))}
                      <th style={styles.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {responsesData.map((resp, rIdx) => {
                      const rId = getResponseId(resp);
                      const subDate = resp?.submitted_at || resp?.created_at || resp?.createdAt;
                      return (
                        <tr key={rId ?? `resp_row_${rIdx}`}>
                          <td style={styles.td}>{rId ?? rIdx + 1}</td>
                          <td style={{ ...styles.td, fontWeight: "500" }}>
                            {resp?.respondent_name || resp?.respondentName || "Anonymous"}
                          </td>
                          <td style={{ ...styles.td, whiteSpace: "nowrap", color: "#5f6368" }}>
                            {subDate ? new Date(subDate).toLocaleString() : "N/A"}
                          </td>
                          {responsesQuestions.map((q, qIdx) => (
                            <td key={q.id ?? qIdx} style={styles.td}>
                              {getAnswerDisplay(resp, q, qIdx)}
                            </td>
                          ))}
                          {/* YAHAN SIRF DELETE RAKHO (individual row PDF hata diya) */}
                          <td style={{ ...styles.td, whiteSpace: "nowrap" }}>
                            <button
                              style={styles.dangerBtn}
                              onClick={() => handleDeleteResponseClick(resp)}
                            >
                              Delete
                            </button>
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
      </main>

      {/* SHARE WITH MODAL (Half-cut Header Template Image + Link + WhatsApp) */}
      {shareModal.show && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalBox, maxWidth: "540px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", color: "#202124" }}>
                  Share with Image + Link
                </h3>
                <span style={{ fontSize: "12px", color: "#673ab7", fontWeight: "600" }}>
                  {shareModal.templateName}
                </span>
              </div>
              <button
                type="button"
                onClick={closeShareComposer}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "18px",
                  cursor: "pointer",
                  color: "#5f6368",
                }}
              >
                ✕
              </button>
            </div>

            {shareModal.imageUrl && (
              <img
                src={shareModal.imageUrl}
                alt="Form Template Preview"
                style={{
                  width: "100%",
                  borderRadius: "8px",
                  border: "1px solid #dadce0",
                  marginBottom: "12px",
                  display: "block",
                }}
              />
            )}

            <div
              style={{
                backgroundColor: "#f8f9fa",
                border: "1px solid #e0e0e0",
                borderRadius: "8px",
                padding: "10px 12px",
                fontSize: "12.5px",
                color: "#202124",
                whiteSpace: "pre-line",
                wordBreak: "break-all",
                marginBottom: "16px",
              }}
            >
              {shareModal.shareText}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "flex-end" }}>
              {shareModal.imageBlob && (
                <button
                  type="button"
                  style={styles.secondaryBtn}
                  onClick={() => {
                    downloadBlobFile(shareModal.imageBlob, `form-${shareModal.formId}-card.png`);
                    triggerToast("Template image downloaded!");
                  }}
                >
                  Download Image
                </button>
                
              )}
              <button
                type="button"
                style={styles.secondaryBtn}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shareModal.shareText);
                    triggerToast("Message + link copied!");
                  } catch {
                    triggerToast("Copy failed", "error");
                  }
                }}
              >
                Copy Link + Text
              </button>
              <button
                type="button"
                style={styles.whatsappBtn}
                onClick={() =>
                  handleShareWhatsAppDirect(
                    shareModal.shareText,
                    shareModal.imageBlob,
                    shareModal.formId
                  )
                }
              >
                Share on WhatsApp
              </button>
              <button
                type="button"
                style={styles.primaryBtn}
                onClick={() =>
                  handleShareImageAndLinkNative(shareModal.formId, shareModal.title)
                }
              >
                Share Image + Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION DIALOG MODAL */}
      {confirmModal.show && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalBox}>
            <h3 style={{ margin: "0 0 10px 0", fontSize: "18px", color: "#202124" }}>
              {confirmModal.title}
            </h3>
            <p
              style={{
                margin: "0 0 22px 0",
                fontSize: "14px",
                color: "#5f6368",
                lineHeight: "1.5",
              }}
            >
              {confirmModal.message}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                style={styles.secondaryBtn}
                onClick={() =>
                  setConfirmModal({ show: false, title: "", message: "", onConfirm: null })
                }
              >
                Cancel
              </button>
              <button
                style={{
                  ...styles.primaryBtn,
                  backgroundColor: "#d93025",
                  boxShadow: "none",
                }}
                onClick={confirmModal.onConfirm}
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast.show && <div style={styles.toast}>{toast.message}</div>}
    </div>
  );
};

export default AdminForms;