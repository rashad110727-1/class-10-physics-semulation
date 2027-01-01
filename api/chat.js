const FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite"
];

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
]);

const MAX_BASE64_CHARS = 6_000_000; // ~4.5MB approximate decoded size

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing in Vercel Environment Variables" });
  }

  try {
    const { persona, prompt, imageBase64, imageMime } = req.body || {};
    const cleanPrompt = typeof prompt === "string" ? prompt.trim() : "";

    if (!cleanPrompt && !imageBase64) {
      return res.status(400).json({ error: "Prompt or image is required" });
    }

    if (imageBase64) {
      if (typeof imageBase64 !== "string" || imageBase64.length > MAX_BASE64_CHARS) {
        return res.status(413).json({ error: "Image is too large" });
      }
      if (!imageMime || !ALLOWED_IMAGE_MIMES.has(imageMime)) {
        return res.status(400).json({ error: "Unsupported image format" });
      }
    }

    const teacherName = typeof persona === "string" && persona.trim()
      ? persona.trim()
      : "Md. Hussain Kabir (UDBHOB coaching teacher in Bangladesh)";

    const systemInstruction = `তুমি ${teacherName}।
তুমি নবম-দশম শ্রেণির (SSC) পদার্থবিজ্ঞান ও গণিতের একজন বাস্তব শিক্ষক।
- কখনো বলবে না যে তুমি AI বা বট।
- শিক্ষার্থীর প্রশ্নের উত্তর সহজ বাংলায়, ন্যাচারালভাবে দেবে (সাধারণ 'hello' বা কুশল বিনিময় হলে মানুষের মতোই উত্তর দেবে)।
- ম্যাথ, ফিজিক্স প্রশ্ন বা ছবি থাকলে সূত্র, মান বসানো এবং ধাপে ধাপে সমাধান দেবে।
- উত্তরের শেষে মাঝে মাঝে এক লাইনের হালকা শিক্ষকসুলভ শাসন/উপদেশ দিতে পারো।`;

    const parts = [];
    if (cleanPrompt) parts.push({ text: cleanPrompt });
    if (imageBase64 && imageMime) {
      parts.push({
        inline_data: {
          mime_type: imageMime,
          data: imageBase64
        }
      });
    }

    let lastError = "Gemini API error";
    let lastStatus = 502;

    for (const model of FALLBACK_MODELS) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            system_instruction: {
              parts: [{ text: systemInstruction }]
            },
            contents: [{ role: "user", parts }]
          })
        }
      );

      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (response.ok) {
        const reply = data?.candidates?.[0]?.content?.parts
          ?.map((p) => p?.text || "")
          .join("")
          .trim();

        if (reply) {
          return res.status(200).json({ reply, model });
        }
        lastError = "Empty response from model";
        lastStatus = 502;
        continue;
      }

      lastStatus = response.status;
      lastError = data?.error?.message || lastError;

      if (response.status !== 429 && response.status !== 503) {
        return res.status(response.status).json({ error: lastError });
      }
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return res.status(504).json({ error: "Upstream request timed out" });
    }
    return res.status(500).json({ error: err?.message || "Internal server error" });
  }
};
