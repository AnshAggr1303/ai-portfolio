---
slug: smart-inventory
title: Smart Inventory
category: saas
label: SaaS
icon: package
stack: [Next.js, TypeScript, PostgreSQL, Supabase, Tesseract.js, Gemini Vision, Vercel Cron]
year: "2026"
repo: https://github.com/AnshAggr1303/smart-inventory
notes:
  - "Status: deployed to production on Vercel"
  - "Agentic inventory management"
art:
  dark: /projects/smart-inventory-dark.svg
  light: /projects/smart-inventory-light.svg
media:
  poster: /smart-inventory-main.webp
  images:
    - { src: /smart-inventory-1.webp, alt: Smart Inventory Screenshot 1 }
    - { src: /smart-inventory-2.webp, alt: Smart Inventory Screenshot 2 }
    - { src: /smart-inventory-3.webp, alt: Smart Inventory Screenshot 3 }
---
An AI-powered inventory management platform for SMBs with a ledger-based stock model enforced by PostgreSQL triggers and atomic transactions. Automates stock entry via OCR bill scanning (Tesseract.js + Gemini Vision) and runs three background agents — reorder, shrinkage, demand forecasting — via Vercel Cron with human approval. User API keys are secured with AES-256-GCM encryption (BYOK).
