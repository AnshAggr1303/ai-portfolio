---
slug: reconai
title: ReconAI
category: ai
label: FinTech AI
icon: receipt
stack: [Python, FastAPI, LangGraph, PostgreSQL, Supabase, Next.js, TypeScript]
year: "2026"
repo: https://github.com/AnshAggr1303/finance-controller
art:
  dark: /projects/reconai-dark.svg
  light: /projects/reconai-light.svg
media:
  poster: /reconai-main.webp
  images:
    - { src: /reconai-1.webp, alt: ReconAI Screenshot 1 }
    - { src: /reconai-2.webp, alt: ReconAI Screenshot 2 }
    - { src: /reconai-3.webp, alt: ReconAI Screenshot 3 }
---
An AI-powered payment reconciliation engine built for the Razorpay Buildathon. A 5-stage pipeline matches orders against bank settlements — deterministic rules first (fee deductions, rounding, missing IDs), LLM fallback only for ambiguous cases — reaching 100% precision and recall against hidden ground truth. Redesigned as a crash-safe, two-pass batch pipeline with database-level claim locking after diagnosing a race condition causing duplicate settlement claims.
