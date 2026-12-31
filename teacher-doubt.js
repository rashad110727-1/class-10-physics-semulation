(() => {
  const STORAGE_KEY = "udbhob_doubt_queue_v2";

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

  // র‍্যান্ডম ডিলে ও ন্যাচারাল স্ট্যাটাস
  function pickRandomScenario(teacher) {
    const r = Math.random();
    if (r < 0.25) {
      return {
        delayMs: 2500 + Math.floor(Math.random() * 1500), // ২.৫–৪ সেকেন্ড (প্রায় সাথে সাথে)
        statusText: `${teacher} এখন অনলাইনে আছেন, লিখছেন...`
      };
    }
    if (r < 0.60) {
      return {
        delayMs: 9000 + Math.floor(Math.random() * 5000), // ৯–১৪ সেকেন্ড
        statusText: `প্রশ্নটি ${teacher} দেখেছেন, সমাধান তৈরি করছেন...`
      };
    }
    const waitMsgs = [
      `${teacher} এখন অনলাইনে নেই, টিচারকে কল দেওয়া হচ্ছে—অপেক্ষা করো...`,
      `${teacher} এখন ক্লাসে আছেন, বের হয়েই সমাধান দেবেন—একটু অপেক্ষা করো...`,
      `${teacher}-এর ফোনে মেসেজ পাঠানো হয়েছে, একটু পরেই উত্তর আসবে...`
    ];
    return {
      delayMs: 35000 + Math.floor(Math.random() * 75000), // ৩৫–১১০ সেকেন্ড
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

  let pendingFile = null; // { name, mime, base64 }

  const loadQueue = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  const saveQueue = (q) => localStorage.setItem(STORAGE_KEY, JSON.stringify(q));

  fab.onclick = () => {
    modal.style.display = modal.style.display === "none" ? "block" : "none";
    renderThread();
  };
  closeBtn.onclick = () => (modal.style.display = "none");

  permBtn.onclick = async () => {
    if (!("Notification" in window)) return alert("এই ব্রাউজারে Notification সাপোর্ট নেই।");
    const res = await Notification.requestPermission();
    alert(res === "granted" ? "Popup নোটিফিকেশন চালু হয়েছে।" : "Permission দেওয়া হয়নি।");
  };

  fileInput.onchange = () => {
    const file = fileInput.files?.[0];
    if (!file) {
      pendingFile = null;
      filePreview.textContent = "";
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert("ফাইল ৪ MB-এর ছোট হতে হবে।");
      fileInput.value = "";
      pendingFile = null;
      filePreview.textContent = "";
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
      filePreview.textContent = `সংযুক্ত: ${file.name}`;
    };
    reader.readAsDataURL(file);
  };

  async function generateTeacherReply(item) {
    const meta = TEACHERS[item.teacher] || TEACHERS["Md. Hussain Kabir"];
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          persona: `${item.teacher} (${meta.role}, UDBHOB coaching teacher in Bangladesh)`,
          prompt: item.question || "এই ছবিতে থাকা প্রশ্নটি ধাপে ধাপে সমাধান করে দাও।",
          imageBase64: item.fileMime?.startsWith("image/") ? item.fileBase64 : undefined,
          imageMime: item.fileMime?.startsWith("image/") ? item.fileMime : undefined
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.reply) return data.reply;
      }
    } catch (_) {}

    return `নেটওয়ার্কের কারণে এখন উত্তর লোড হয়নি—একটু পরে আবার পাঠাও।\n\n— ${meta.scold}`;
  }

  function showBrowserPopup(item) {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(`UDBHOB • ${item.teacher}`, {
        body: "তোমার প্রশ্নের সমাধান এসেছে। ক্লিক করে দেখো।",
        tag: item.id
      });
    }
  }

  sendBtn.onclick = () => {
    const question = input.value.trim();
    if (!question && !pendingFile) return;

    const teacher = select.value;
    const now = Date.now();
    const scenario = pickRandomScenario(teacher);
    const queue = loadQueue();

    queue.unshift({
      id: "q_" + now,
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

    // localStorage ভরতে না দিতে শেষের ছবিগুলোর base64 হালকা রাখা হয়
    saveQueue(queue.slice(0, 15));
    input.value = "";
    fileInput.value = "";
    filePreview.textContent = "";
    pendingFile = null;
    renderThread();
  };

  async function tickQueue() {
    const queue = loadQueue();
    const now = Date.now();
    let changed = false;

    for (const item of queue) {
      if (item.status === "pending" && now >= item.deliverAt) {
        item.status = "solving";
        changed = true;
        item.reply = await generateTeacherReply(item);
        item.status = "answered";
        item.fileBase64 = ""; // উত্তর হয়ে গেলে মেমোরি খালি করা
        if (!item.notified) {
          item.notified = true;
          showBrowserPopup(item);
        }
      }
    }

    if (changed) {
      saveQueue(queue);
      renderThread();
    } else if (modal.style.display === "block") {
      renderThread();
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
          ? `<div style="margin-top:4px;font-size:11px;color:#38bdf8;">📎 ${item.fileName}</div>`
          : "";

        const statusHtml =
          item.status === "answered"
            ? `<div style="margin-top:8px;padding:10px;border-radius:10px;background:#0f291e;border:1px solid #16a34a;white-space:pre-line;font-size:13px;"><b>${item.teacher}:</b>\n${item.reply}</div>`
            : `<div style="margin-top:6px;font-size:12px;color:#38bdf8;">${item.statusText} (${mm}:${ss})</div>`;

        return `<div style="padding:10px;border-radius:12px;background:#0b1120;border:1px solid #2a3c5c;">
          <div style="font-size:12px;color:#94a3b8;">আপনি → ${item.teacher}</div>
          <div style="font-size:13px;margin-top:2px;">${item.question}</div>
          ${fileBadge}
          ${statusHtml}
        </div>`;
      })
      .join("");
  }

  setInterval(tickQueue, 1000);
  tickQueue();
})();
