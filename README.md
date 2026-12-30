# Podcast Studio

A mobile-first starter for an automated podcast Shorts editing studio.

## Current stage
This repository contains the frontend shell only. It is **not yet a working video editor**.

Planned pipeline:
1. Private upload and project storage
2. Speech transcription and word-level timestamps
3. Hook and keyword analysis
4. Dynamic animated captions, callouts and safe speaker framing
5. 1080x1920 MP4 rendering
6. Review and export

## Non-negotiable deployment rules
- Free-limited services only; never attach paid billing or purchase credits without explicit approval.
- Public landing page; private projects and media.
- Android-friendly interface.
- Target output: vertical 9:16, 1080p, 1–3 minute clips.
- Capacity target: 2–5 clips/day, subject to verified free compute limits.

## Important
A static frontend cannot transcribe, render or export videos by itself. A secure processing backend and storage service must be added and tested before this can be called a functioning editor. Do not upload private media to this public repository.
