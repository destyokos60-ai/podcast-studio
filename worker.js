export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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
