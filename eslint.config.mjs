import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "docs/reference/**", "node_modules/**", "e2e/**", "playwright-report/**", "test-results/**", ".screens/**", "next-env.d.ts"] },
]

export default eslintConfig
