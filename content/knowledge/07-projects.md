---
title: "Detailed Projects & Achievements"
type: projects
embed: true
---

## Projects

### 1. Study Buddy – Voice-Based AI Study Assistant
- **Tech:** Next.js, Supabase, Gemini, Web Speech API
- **Goal:** Turn AI into a real study companion for students

### 2. ReconAI – Payment Reconciliation Engine (Razorpay Buildathon)
- **Tech:** Python, FastAPI, PostgreSQL/Supabase, LangGraph, Next.js
- **Pipeline:** 5-stage reconciliation of orders against bank settlements – deterministic matching first, LLM fallback only for ambiguous cases
- **Result:** 100% precision and recall on hidden ground truth
- **Fix:** Squashed a race condition causing duplicate settlement claims with a two-pass batch pipeline + DB-level claim locking

### 3. FloatChat – Natural Language Analytics over Ocean Data
- **Tech:** Python, FastAPI, PostgreSQL/PostGIS, LangChain, ChromaDB, Groq, Streamlit, Plotly
- **Achievement:** Cleared internal round, Smart India Hackathon
- **Function:** Text-to-SQL system for querying ARGO oceanographic float data in plain English
- **Router:** Simple questions → SQL generation; complex spatial ones → MCP tool orchestration
- **Impact:** 95% query success

### 4. Smart Inventory – Agentic Inventory Management
- **Tech:** PostgreSQL, Tesseract.js, Gemini Vision, Vercel Cron, AES-256-GCM
- **Model:** Ledger-based inventory with PostgreSQL triggers and atomic transactions
- **Feature:** OCR bill scanning (Tesseract.js + Gemini Vision) + 3 background agents (reorder, shrinkage, demand forecasting) via Vercel Cron with human approval
- **Security:** User API keys secured with AES-256-GCM encryption (BYOK)
- **Status:** Deployed to production on Vercel
