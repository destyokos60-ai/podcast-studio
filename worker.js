const aiRequestBuckets = new Map();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/highlights") {
      if (request.method !== "POST") {
        return Response.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
      }
      if (!env.AI) {
        return Response.json({ error: "Workers AI is not connected yet." }, { status: 503 });
      }
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const now = Date.now();
      const bucket = aiRequestBuckets.get(ip) || { count: 0, start: now };
      if (now - bucket.start > 10 * 60 * 1000) {
        bucket.count = 0;
        bucket.start = now;
      }
      bucket.count++;
      aiRequestBuckets.set(ip, bucket);
      if (bucket.count > 5) {
        return Response.json({ error: "AI highlight limit reached for now. Please try again in 10 minutes." }, { status: 429 });
      }
      try {
        const body = await request.json();
        const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
        if (!transcript || transcript.length > 12000) {
          return Response.json({ error: "Transcript must contain 1–12,000 characters." }, { status: 400 });
        }
        const tokens = transcript.split(/\s+/).filter(Boolean);
        const chunkSize = Math.ceil(tokens.length / 3);
        const sections = [0, 1, 2].map(i => tokens.slice(i * chunkSize, (i + 1) * chunkSize).join(" ")).filter(Boolean);
        const analyzeSection = async (section, index) => {
          const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
            messages: [
              {
                role: "system",
                content: "You are an expert short-form podcast caption editor. Select 4–7 meaningful spoken words from THIS section only, spread naturally across the section. Choose exact words appearing in the text: key concepts, specific subjects, strong claims, surprising facts, numbers, emotional language, and memorable phrases. Ignore filler, articles, pronouns, and ordinary connecting words. Return ONLY a JSON object with a words array of strings. Do not include markdown or explanation."
              },
              { role: "user", content: "Section " + (index + 1) + " of the clip:\n" + section }
            ],
            max_tokens: 180,
            temperature: 0.2,
            chat_template_kwargs: { enable_thinking: false },
            response_format: {
              type: "json_schema",
              json_schema: {
                type: "object",
                properties: {
                  words: { type: "array", items: { type: "string" } }
                },
                required: ["words"]
              }
            }
          });
          const payload = result?.response ?? result?.choices?.[0]?.message?.content ?? result;
          let parsed = payload;
          if (typeof payload === "string") {
            const match = payload.match(/\{[\s\S]*\}/);
            if (!match) throw new Error("AI response was not valid JSON. Please try again.");
            parsed = JSON.parse(match[0]);
          }
          const wordList = Array.isArray(parsed) ? parsed : parsed?.words;
          if (!Array.isArray(wordList)) throw new Error("AI response did not contain a word list. Please try again.");
          return wordList
            .filter(word => typeof word === "string")
            .map(word => word.toLowerCase().replace(/[^a-z0-9']/g, ""))
            .filter(Boolean)
            .slice(0, 8);
        };
        const sectionWords = await Promise.all(sections.map((section, index) => analyzeSection(section, index)));
        const words = [...new Set(sectionWords.flat())].slice(0, 24);
        return Response.json({ words });
      } catch (error) {
        return Response.json({ error: error?.message || "AI highlight analysis failed." }, { status: 502 });
      }
    }

    if (!url.pathname.startsWith("/hf/")) {
      return env.ASSETS.fetch(request);
    }

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, If-None-Match, If-Modified-Since, Content-Type",
      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { ...corsHeaders, "Allow": "GET, HEAD, OPTIONS" }
      });
    }

    const modelPath = url.pathname.slice(4);
    const allowedPrefix = "Xenova/whisper-tiny.en/resolve/main/";
    const segments = modelPath.split("/");
    if (
      !modelPath.startsWith(allowedPrefix) ||
      segments.some(part => !part || part === "." || part === "..") ||
      !/^[A-Za-z0-9._/-]+$/.test(modelPath)
    ) {
      return new Response("Model file not allowed", {
        status: 404,
        headers: corsHeaders
      });
    }

    const upstreamUrl = new URL(modelPath + url.search, "https://huggingface.co/");
    const headers = new Headers();
    for (const name of ["Range", "If-None-Match", "If-Modified-Since"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    try {
      const upstream = await fetch(upstreamUrl.toString(), {
        method: request.method,
        headers,
        redirect: "follow"
      });
      const responseHeaders = new Headers(upstream.headers);
      for (const [name, value] of Object.entries(corsHeaders)) {
        responseHeaders.set(name, value);
      }
      responseHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders
      });
    } catch (error) {
      return new Response("Model proxy request failed: " + (error?.message || "upstream error"), {
        status: 502,
        headers: corsHeaders
      });
    }
  }
};
