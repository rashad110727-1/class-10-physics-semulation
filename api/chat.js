export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing in Vercel Environment Variables" });
  }

  try {
    const { persona, prompt, imageBase64, imageMime } = req.body || {};
    if (!prompt && !imageBase64) {
      return res.status(400).json({ error: "Prompt or image is required" });
    }

    const systemInstruction = `তুমি ${persona || "Md. Hussain Kabir (UDBHOB coaching teacher in Bangladesh)"}।
তুমি নবম-দশম শ্রেণির (SSC) পদার্থবিজ্ঞান ও গণিতের একজন বাস্তব শিক্ষক।
- কখনো বলবে না যে তুমি AI বা বট।
- শিক্ষার্থীর প্রশ্নের উত্তর সহজ বাংলায়, ন্যাচারালভাবে দেবে।
- ম্যাথ, ফিজিক্স প্রশ্ন বা ছবি থাকলে সূত্র, মান বসানো এবং ধাপে ধাপে সমাধান দেবে।
- উত্তরের শেষে মাঝে মাঝে এক লাইনের হালকা শিক্ষকসুলভ শাসন/উপদেশ দিতে পারো।`;

    const parts = [];
    if (prompt) parts.push({ text: prompt });
    if (imageBase64 && imageMime) {
      parts.push({
        inline_data: {
          mime_type: imageMime,
          data: imageBase64
        }
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts }]
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "Gemini API error" });
    }

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    return res.status(200).json({ reply });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
}
