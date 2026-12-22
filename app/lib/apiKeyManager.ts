// app/lib/apiKeyManager.ts
import { GoogleGenerativeAI } from "@google/generative-ai"
import { APIKey, RateLimitConfig } from "./types"
import { GEMINI_CHAT_MODEL, GEMINI_HEALTH_CHECK_CONFIG } from "./geminiModels"

// Shape of the errors the Gemini SDK throws that we inspect
interface ApiError {
  status?: number
  message?: string
  errorDetails?: Array<{ violations?: Array<{ quotaId?: string }> }>
}

const MINUTE_MS = 60 * 1000

const KEY_VARIABLES = [1, 2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)

// False means demo mode: a fresh deploy must build and run before any key is added
export function hasApiKey(): boolean {
  return KEY_VARIABLES.some((name) => Boolean(process.env[name]))
}

// The only errors that leave this class. SDK error text can quote the API key, so it is
// never re-thrown, attached as a cause, or logged.
export class AllKeysExhaustedError extends Error {
  constructor() {
    super('All API keys exhausted')
    this.name = 'AllKeysExhaustedError'
  }
}

export class GeminiRequestError extends Error {
  constructor() {
    super('Gemini request failed')
    this.name = 'GeminiRequestError'
  }
}

export class APIKeyManager {
  private apiKeys: APIKey[] = []
  private currentKeyIndex = 0
  private rateLimitConfig: RateLimitConfig = {
    requestsPerMinute: 15, // Free tier limit
    requestsPerDay: 1500,  // Free tier limit
    cooldownTime: 60000,   // 1 minute cooldown
  }

  constructor() {
    this.initializeAPIKeys()
    this.startHealthChecks()
  }

  private initializeAPIKeys() {
    KEY_VARIABLES.forEach((keyVar, index) => {
      const key = process.env[keyVar]
      if (key) {
        this.apiKeys.push({
          id: `key_${index + 1}`,
          key,
          isHealthy: true,
          permanentlyDisabled: false,   // Fix 1: track permanently dead keys
          dailyExhausted: false,        // Fix 2: track daily quota exhaustion
          dailyExhaustedUntil: 0,       // Fix 3: reset at midnight
          lastUsed: 0,
          requestCount: 0,
          minuteWindowStart: 0,
          minuteRequestCount: 0,
          errorCount: 0,
          rateLimitResetTime: 0,
          dailyRequestCount: 0,
          lastDailyReset: Date.now()
        })
      }
    })

    if (this.apiKeys.length === 0) {
      throw new Error('No valid API keys found. Please set GEMINI_API_KEY_1 through GEMINI_API_KEY_6')
    }

    console.log(`Initialized ${this.apiKeys.length} API keys`)
  }

  // Fix 4: Detect if a 429 error is a daily quota exhaustion vs per-minute rate limit
  private isDailyQuotaExhausted(rawError: unknown): boolean {
    const error = rawError as ApiError | null
    try {
      const errorDetails = error?.errorDetails || []
      for (const detail of errorDetails) {
        if (detail?.violations) {
          for (const violation of detail.violations) {
            if (
              violation?.quotaId?.includes('PerDay') ||
              violation?.quotaId?.includes('PerDayPerProject')
            ) {
              return true
            }
          }
        }
      }
      // Also check error message string as fallback
      const msg = error?.message || ''
      if (msg.includes('PerDay') || msg.includes('per_day')) return true
    } catch {
      // ignore parse errors
    }
    return false
  }

  // Fix 5: Calculate ms until next midnight UTC for daily exhausted keys
  private msUntilMidnightUTC(): number {
    const now = new Date()
    const midnight = new Date()
    midnight.setUTCHours(24, 0, 0, 0)
    return midnight.getTime() - now.getTime()
  }

  getHealthyKey(): APIKey | null {
    const now = Date.now()

    this.apiKeys.forEach(key => {
      // Reset daily counters if 24h have passed
      if (now - key.lastDailyReset >= 24 * 60 * 60 * 1000) {
        key.dailyRequestCount = 0
        key.lastDailyReset = now
      }

      // Fix 6: Lift daily exhaustion flag after midnight reset
      if (key.dailyExhausted && key.dailyExhaustedUntil > 0 && now >= key.dailyExhaustedUntil) {
        key.dailyExhausted = false
        key.dailyExhaustedUntil = 0
        key.isHealthy = true
        key.errorCount = 0
        console.log(`Key ${key.id} daily quota reset, re-enabling`)
      }
    })

    // Rotate over the full list: indexing a filtered one skips keys whenever it shrinks
    for (let offset = 0; offset < this.apiKeys.length; offset++) {
      const index = (this.currentKeyIndex + offset) % this.apiKeys.length
      if (this.isAvailable(this.apiKeys[index], now)) {
        this.currentKeyIndex = (index + 1) % this.apiKeys.length
        return this.apiKeys[index]
      }
    }

    // Never fall back to a cooling key: calling it again only extends the rate limit
    return null
  }

  private isAvailable(key: APIKey, now: number): boolean {
    if (key.permanentlyDisabled) return false   // Fix 7: never use permanently disabled keys
    if (!key.isHealthy) return false
    if (key.dailyExhausted) return false        // Fix 8: skip daily-exhausted keys
    if (key.dailyRequestCount >= this.rateLimitConfig.requestsPerDay) return false
    if (key.rateLimitResetTime > now) return false

    const windowOpen = now - key.minuteWindowStart < MINUTE_MS
    return !windowOpen || key.minuteRequestCount < this.rateLimitConfig.requestsPerMinute
  }

  async executeWithRetry<T>(
    operation: (genAI: GoogleGenerativeAI) => Promise<T>,
    maxRetries = 3
  ): Promise<T> {
    // Quota and auth failures only move on to the next key; maxRetries limits the other
    // failures, so a bad request isn't replayed against every key.
    let failures = 0

    for (let attempt = 0; attempt < this.apiKeys.length + maxRetries; attempt++) {
      const key = this.getHealthyKey()
      // Fail fast: a serverless request can't outwait a cooldown
      if (!key) throw new AllKeysExhaustedError()

      try {
        const genAI = new GoogleGenerativeAI(key.key)
        const result = await operation(genAI)
        this.updateKeyStats(key, true)
        return result

      } catch (caught: unknown) {
        const error = caught as ApiError
        console.error(`API call failed with key ${key.id} (status ${error?.status ?? 'unknown'})`)
        this.updateKeyStats(key, false)

        if (error?.status === 429) {
          if (this.isDailyQuotaExhausted(error)) {
            // Fix 9: Mark as daily-exhausted, not just a short cooldown
            key.dailyExhausted = true
            key.dailyExhaustedUntil = Date.now() + this.msUntilMidnightUTC()
            key.isHealthy = false
            console.warn(`Key ${key.id} daily quota exhausted, disabling until midnight UTC`)
          } else {
            // Per-minute rate limit — short cooldown only
            key.rateLimitResetTime = Date.now() + this.rateLimitConfig.cooldownTime
            console.log(`Key ${key.id} rate limited, cooling down`)
          }
        } else if (error?.status === 403 || error?.status === 401) {
          // Fix 10: Permanently disable leaked/invalid keys, never health-check again
          key.isHealthy = false
          key.permanentlyDisabled = true
          console.error(`Key ${key.id} permanently disabled due to auth error (${error.status})`)
        } else if (++failures >= maxRetries) {
          break
        }
      }
    }

    // Report exhaustion if the failures above used up the last usable key
    const now = Date.now()
    if (!this.apiKeys.some(key => this.isAvailable(key, now))) throw new AllKeysExhaustedError()
    throw new GeminiRequestError()
  }

  private updateKeyStats(key: APIKey, success: boolean) {
    const now = Date.now()
    key.lastUsed = now
    key.requestCount++
    key.dailyRequestCount++
    if (now - key.minuteWindowStart >= MINUTE_MS) {
      key.minuteWindowStart = now
      key.minuteRequestCount = 0
    }
    key.minuteRequestCount++

    if (!success) {
      key.errorCount++

      if (key.errorCount > 10 && key.requestCount > 0) {
        const errorRate = key.errorCount / key.requestCount
        if (errorRate > 0.5 && !key.permanentlyDisabled) {
          key.isHealthy = false
          console.warn(`Key ${key.id} disabled due to high error rate: ${(errorRate * 100).toFixed(1)}%`)
        }
      }
    }
  }

  private async performHealthCheck(): Promise<void> {
    // Fix 11: Only health-check keys that are unhealthy but NOT permanently disabled or daily-exhausted
    const recoverableKeys = this.apiKeys.filter(
      key => !key.isHealthy && !key.permanentlyDisabled && !key.dailyExhausted
    )

    for (const key of recoverableKeys) {
      try {
        const genAI = new GoogleGenerativeAI(key.key)
        const model = genAI.getGenerativeModel({
          model: GEMINI_CHAT_MODEL,
          generationConfig: GEMINI_HEALTH_CHECK_CONFIG,
        })
        await model.generateContent("Hello")

        key.isHealthy = true
        key.errorCount = 0
        key.requestCount = 0
        console.log(`Key ${key.id} re-enabled after health check`)

      } catch (caught: unknown) {
        const error = caught as ApiError
        // Fix 12: If health check itself returns 403, permanently disable immediately
        if (error.status === 403 || error.status === 401) {
          key.permanentlyDisabled = true
          console.error(`Key ${key.id} permanently disabled during health check (${error.status})`)
        } else {
          console.log(`Key ${key.id} still unhealthy (status ${error?.status ?? 'unknown'})`)
        }
      }
    }
  }

  private startHealthChecks() {
    const timer = setInterval(() => {
      this.performHealthCheck()
    }, 5 * 60 * 1000) as unknown as { unref?: () => void }
    // The check alone shouldn't keep a process (or the test runner) alive
    timer.unref?.()
  }

  getKeyStats() {
    return this.apiKeys.map(key => ({
      id: key.id,
      isHealthy: key.isHealthy,
      permanentlyDisabled: key.permanentlyDisabled,
      dailyExhausted: key.dailyExhausted,
      dailyExhaustedUntil: key.dailyExhaustedUntil
        ? new Date(key.dailyExhaustedUntil).toISOString()
        : null,
      requestCount: key.requestCount,
      errorCount: key.errorCount,
      dailyRequestCount: key.dailyRequestCount,
      errorRate: key.requestCount > 0
        ? (key.errorCount / key.requestCount * 100).toFixed(1) + '%'
        : '0%'
    }))
  }

  getHealthyKeyCount(): number {
    return this.apiKeys.filter(
      key => key.isHealthy && !key.permanentlyDisabled && !key.dailyExhausted
    ).length
  }
}
