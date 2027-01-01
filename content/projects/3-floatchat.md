---
slug: floatchat
title: FloatChat
category: data
label: Data Analytics
icon: waves
stack: [Python, FastAPI, PostgreSQL, PostGIS, LangChain, ChromaDB, Groq, Streamlit, Plotly]
year: "2026"
repo: https://github.com/AnshAggr1303/FloatChat
notes:
  - "Router: complex spatial queries are handled by MCP tool orchestration"
art:
  dark: /projects/floatchat-dark.svg
  light: /projects/floatchat-light.svg
media:
  poster: /floatchat-main.webp
  images:
    - { src: /floatchat-1.webp, alt: FloatChat Screenshot 1 }
    - { src: /floatchat-2.webp, alt: FloatChat Screenshot 2 }
    - { src: /floatchat-3.webp, alt: FloatChat Screenshot 3 }
---
A natural-language analytics tool over ARGO oceanographic float data, built for Smart India Hackathon (cleared the internal round). A router sends simple questions to text-to-SQL generation and complex spatial queries to tool orchestration, reaching 95% query success. Geospatial data is stored in PostgreSQL/PostGIS with interactive Plotly/Streamlit dashboards for exploring results.
