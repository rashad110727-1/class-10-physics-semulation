(() => {
  const STORAGE_KEY = "udbhob_doubt_queue_v2";
  const MAX_QUEUE_ITEMS = 15;
  const MAX_FILE_BYTES = 4 * 1024 * 1024;

  const TEACHERS = {
    "Md. Hussain Kabir": {
      role: "Chief Academic Mentor",
      scold: "আগে একক আর সূত্রটা খাতায় দেখ, না বুঝে আন্দাজে প্রশ্ন করিস না!"
    },
    "Khair Uzzaman": {
      role: "Physics Panel",
      scold: "গ্রাফ আর সাইন কনভেনশন ঠিক না করলে পরীক্ষায় নম্বর কাটা যাবে, মন দে!"
    },
    "Saif Hossain Rifat": {
      role: "Physics Panel",
      scold: "বেসিক ক্লিয়ার না করে শর্টকাট খুঁজবি না—আগে কনসেপ্টটা মাথায় ঢোকা।"
    }
  };

  function escapeHtml(str = "") {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pickRandomScenario(teacher) {
    const r = Math.random();
    if (r < 0.25) {
      return {
        delayMs: 2500 + Math.floor(Math.random() * 1500),
        statusText: `${teacher} এখন অনলাইনে আছেন, লিখছেন...`
      };
    }
    if (r < 0.60) {
      return {
        delayMs: 9000 + Math.floor(Math.random() * 5000),
        statusText: `প্রশ্নটি ${teacher} দেখেছেন, সমাধান তৈরি করছেন...`
      };
    }
    const waitMsgs = [
      `${teacher} এখন অনলাইনে নেই, টিচারকে কল দেওয়া হচ্ছে—অপেক্ষা করো...`,
      `${teacher} এখন ক্লাসে আছেন, বের হয়েই সমাধান দেবেন—একটু অপেক্ষা করো...`,
      `${teacher}-এর ফোনে মেসেজ পাঠানো হয়েছে, একটু পরেই উত্তর আসবে...`
    ];
    return {
      delayMs: 35000 + Math.floor(Math.random() * 75000),
      statusText: waitMsgs[Math.floor(Math.random() * waitMsgs.length)]
    };
  }

  const fab = document.getElementById("udbhobDoubtFab");
  const modal = document.getElementById("udbhobDoubtModal");
  const closeBtn = document.getElementById("closeDoubtModal");
  const sendBtn = document.getElementById("sendDoubtBtn");
  const permBtn = document.getElementById("notifyPermBtn");
  const input = document.getElementById("doubtInput");
  const select = document.getElementById("teacherSelect");
  const thread = document.getElementById("doubtThread");
  const fileInput = document.getElementById("doubtFileInput");
  const filePreview = document.getElementById("doubtFilePreview");

  if (!fab || !modal || !sendBtn || !thread) return;

  let pendingFile = null;
  let isTicking = false;
  const inFlightIds = new Set();

  const loadQueue = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const saveQueue = (queue) => {
    const trimmed = queue.slice(0, MAX_QUEUE_ITEMS);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Storage full হলে পুরোনো আইটেমের base64 খালি করে আবার চেষ্টা
      const lighter = trimmed.map((item, idx) =>
        idx === 0 ? item : { ...item, fileBase64: "" }
      );
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(lighter));
      } catch {
        // Ignore quota errors in restricted browsers
      }
    }
  };

  const openModal = () => {
    modal.style.display = "block";
    renderThread();
  };

  fab.onclick = () => {
    modal.style.display === "none" ? (modal.style.display = "block", renderThread()) : (modal.style.display = "none");
  };
  if (closeBtn) closeBtn.onclick = () => (modal.style.display = "none");

  if (permBtn) {
    permBtn.onclick = async () => {
      if (!("Notification" in window)) return alert("এই ব্রাউজারে Notification সাপোর্ট নেই।");
      const res = await Notification.requestPermission();
      alert(res === "granted" ? "Popup নোটিফিকেশন চালু হয়েছে।" : "Permission দেওয়া হয়নি।");
    };
  }

  if (fileInput) {
    fileInput.onchange = () => {
      const file = fileInput.files?.[0];
      if (!file) {
        pendingFile = null;
        if (filePreview) filePreview.textContent = "";
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        alert("ফাইল ৪ MB-এর ছোট হতে হবে।");
        fileInput.value = "";
        pendingFile = null;
        if (filePreview) filePreview.textContent = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        pendingFile = {
          name: file.name,
          mime: file.type || "application/octet-stream",
          base64
        };
        if (filePreview) filePreview.textContent = `সংযুক্ত: ${file.name}`;
      };
      reader.readAsDataURL(file);
    };
  }

  async function generateTeacherReply(item) {
    const meta = TEACHERS[item.teacher] || TEACHERS["Md. Hussain Kabir"];
    const isImage = item.fileMime?.startsWith("image/") && item.fileBase64;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          persona: `${item.teacher} (${meta.role}, UDBHOB coaching teacher in Bangladesh)`,
          prompt: item.question || "এই ছবিতে থাকা প্রশ্নটি ধাপে ধাপে সমাধান করে দাও।",
          imageBase64: isImage ? item.fileBase64 : undefined,
          imageMime: isImage ? item.fileMime : undefined
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.reply) return data.reply;
      }
    } catch (_) {}

    return `নেটওয়ার্কের কারণে এখন উত্তর লোড হয়নি—একটু পরে আবার পাঠাও।\n\n— ${meta.scold}`;
  }

  function showBrowserPopup(item) {
    if ("Notification" in window && Notification.permission === "granted") {
      const n = new Notification(`UDBHOB • ${item.teacher}`, {
        body: "তোমার প্রশ্নের সমাধান এসেছে। ক্লিক করে দেখো।",
        tag: item.id
      });
      n.onclick = () => {
        window.focus();
        openModal();
      };
    }
  }

  sendBtn.onclick = () => {
    const question = (input?.value || "").trim();
    if (!question && !pendingFile) return;

    const teacher = select?.value || "Md. Hussain Kabir";
    const now = Date.now();
    const scenario = pickRandomScenario(teacher);
    const queue = loadQueue();

    queue.unshift({
      id: "q_" + now + "_" + Math.random().toString(36).slice(2, 6),
      teacher,
      question: question || `[ফাইল পাঠানো হয়েছে: ${pendingFile.name}]`,
      fileName: pendingFile?.name || "",
      fileMime: pendingFile?.mime || "",
      fileBase64: pendingFile?.base64 || "",
      statusText: scenario.statusText,
      createdAt: now,
      deliverAt: now + scenario.delayMs,
      status: "pending",
      reply: "",
      notified: false
    });

    saveQueue(queue);
    if (input) input.value = "";
    if (fileInput) fileInput.value = "";
    if (filePreview) filePreview.textContent = "";
    pendingFile = null;
    renderThread();
  };

  async function tickQueue() {
    if (isTicking) return;
    isTicking = true;

    try {
      const queue = loadQueue();
      const now = Date.now();
      let changed = false;

      const dueItems = queue.filter(
        (item) => item.status === "pending" && now >= item.deliverAt && !inFlightIds.has(item.id)
      );

      if (dueItems.length) {
        for (const item of dueItems) {
          inFlightIds.add(item.id);
          item.status = "solving";
          changed = true;
        }
        saveQueue(queue);
        if (modal.style.display === "block") renderThread();

        await Promise.all(
          dueItems.map(async (item) => {
            try {
              const reply = await generateTeacherReply(item);
              const latest = loadQueue();
              const target = latest.find((x) => x.id === item.id);
              if (target) {
                target.reply = reply;
                target.status = "answered";
                target.fileBase64 = "";
                if (!target.notified) {
                  target.notified = true;
                  showBrowserPopup(target);
                }
                saveQueue(latest);
              }
            } finally {
              inFlightIds.delete(item.id);
            }
          })
        );
        changed = true;
      }

      if (changed && modal.style.display === "block") {
        renderThread();
      }
    } finally {
      isTicking = false;
    }
  }

  function renderThread() {
    const queue = loadQueue();
    const now = Date.now();
    if (!queue.length) {
      thread.innerHTML = `<div style="font-size:12px;color:#94a3b8;">এখনো কোনো প্রশ্ন করা হয়নি।</div>`;
      return;
    }

    thread.innerHTML = queue
      .map((item) => {
        const remSec = Math.max(0, Math.ceil((item.deliverAt - now) / 1000));
        const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
        const ss = String(remSec % 60).padStart(2, "0");
        const fileBadge = item.fileName
          ? `<div style="margin-top:4px;font-size:11px;color:#38bdf8;">📎 ${escapeHtml(item.fileName)}</div>`
          : "";

        let statusHtml;
        if (item.status === "answered") {
          statusHtml = `<div style="margin-top:8px;padding:10px;border-radius:10px;background:#0f291e;border:1px solid #16a34a;white-space:pre-line;font-size:13px;"><b>${escapeHtml(item.teacher)}:</b>\n${escapeHtml(item.reply)}</div>`;
        } else if (item.status === "solving") {
          statusHtml = `<div style="margin-top:6px;font-size:12px;color:#facc15;">${escapeHtml(item.teacher)} সমাধান লিখছেন...</div>`;
        } else {
          statusHtml = `<div style="margin-top:6px;font-size:12px;color:#38bdf8;">${escapeHtml(item.statusText)} (${mm}:${ss})</div>`;
        }

        return `<div style="padding:10px;border-radius:12px;background:#0b1120;border:1px solid #2a3c5c;">
          <div style="font-size:12px;color:#94a3b8;">আপনি → ${escapeHtml(item.teacher)}</div>
          <div style="font-size:13px;margin-top:2px;">${escapeHtml(item.question)}</div>
          ${fileBadge}
          ${statusHtml}
        </div>`;
      })
      .join("");
  }

  setInterval(tickQueue, 1000);
  tickQueue();
})();