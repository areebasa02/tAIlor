const API_OVERRIDE_KEY = "tailor_api_base_url"

export type AiHostStatusState = "checking" | "online" | "loading" | "offline"

export type AiHostHealthPayload = {
  status: "ok" | "loading" | "unavailable" | "error"
  proxyPort?: number
  backendUrl?: string
  error?: string
  queue?: {
    tryOnRunning?: number
    tryOnQueued?: number
    maxQueue?: number
  }
  features?: {
    stylist?: boolean
    weatherAdvice?: boolean
    wardrobeScan?: boolean
    tryOn?: boolean
    calendar?: boolean
  }
  backend?: {
    status?: string
    load_state?: string
    loading_stage?: string
    load_error?: string | null
    active_task?: string | null
    queued_tasks?: number
    vram_free_gb?: number
    vram_total_gb?: number
    models?: {
      text?: string
      vision?: string
      tryon?: string
    }
    loaded?: {
      text?: boolean
      vision?: boolean
      tryon?: boolean
    }
  } | null
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "")
  if (!trimmed) return ""
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return ""
    return parsed.origin + (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, ""))
  } catch {
    return ""
  }
}

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams(window.location.search)
      const queryOverride = params.get("api")
      if (queryOverride !== null) {
        if (queryOverride.trim().toLowerCase() === "reset") {
          window.localStorage.removeItem(API_OVERRIDE_KEY)
        } else {
          const normalized = normalizeBaseUrl(queryOverride)
          if (normalized) {
            window.localStorage.setItem(API_OVERRIDE_KEY, normalized)
            return normalized
          }
        }
      }
      const saved = window.localStorage.getItem(API_OVERRIDE_KEY)
      if (saved) {
        const normalized = normalizeBaseUrl(saved)
        if (normalized) return normalized
      }
    } catch {
      // Ignore storage/URL errors in restricted contexts
    }
  }

  const envUrl =
    typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL
      ? normalizeBaseUrl(String(import.meta.env.VITE_API_BASE_URL))
      : ""
  return envUrl
}

export function getApiDisplayHost(): string {
  return ""
}

function stripUrlsAndHosts(message: string): string {
  return message
    .replace(/https?:\/\/[^\s)"']+/gi, "AI host")
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net(?::\d+)?\b/gi, "AI host")
    .replace(/\b(?:localhost|127\.0\.0\.1)(?::\d+)?\b/gi, "local host")
}

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`
  const base = getApiBaseUrl()
  return base ? `${base}${normalizedPath}` : normalizedPath
}

export function formatAiErrorMessage(error: unknown, fallback: string): string {
  const rawInput = error instanceof Error ? error.message : typeof error === "string" ? error : ""
  const raw = stripUrlsAndHosts(rawInput)
  const lower = raw.toLowerCase()
  if (
    lower.includes("content filter") ||
    lower.includes("portrait consent") ||
    lower.includes("terms of use")
  ) {
    return raw
  }
  if (
    !raw ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("err_connection") ||
    lower.includes("502") ||
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("econnrefused") ||
    lower.includes("static host returned html")
  ) {
    return raw && (lower.includes("warming up") || lower.includes("still loading"))
      ? raw
      : "The AI host PC is offline or still starting. Ask the host to run tAIlor AI Host on their PC, then retry."
  }
  return raw || fallback
}

export async function fetchAiHostHealth(
  signal?: AbortSignal,
): Promise<{
  state: AiHostStatusState
  payload: AiHostHealthPayload | null
  errorMessage?: string
}> {
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener("abort", onAbort, { once: true })
  }
  const timeout = setTimeout(() => controller.abort(), 5000)

  try {
    const response = await fetch(getApiUrl("/api/ai/health"), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })

    const contentType = response.headers.get("content-type") || ""
    if (!contentType.includes("application/json")) {
      return {
        state: "offline",
        payload: null,
        errorMessage: "AI backend URL is not reachable (static host returned HTML).",
      }
    }

    const payload = (await response.json().catch(() => null)) as AiHostHealthPayload | null
    if (!payload) {
      return {
        state: "offline",
        payload: null,
        errorMessage: "Received an empty health response from the AI host.",
      }
    }

    if (payload.status === "ok" && response.ok) {
      return { state: "online", payload }
    }
    if (payload.status === "loading" || payload.backend?.load_state === "loading") {
      return {
        state: "loading",
        payload,
        errorMessage: payload.backend?.loading_stage || "Loading AI models on host GPU…",
      }
    }
    return {
      state: "offline",
      payload,
      errorMessage:
        payload.error ||
        payload.backend?.load_error ||
        "Host PC GPU server is not running yet.",
    }
  } catch (err) {
    return {
      state: "offline",
      payload: null,
      errorMessage: formatAiErrorMessage(err, "AI host PC is unreachable."),
    }
  } finally {
    clearTimeout(timeout)
    if (signal) signal.removeEventListener("abort", onAbort)
  }
}

export type TryOnLiveProgress = {
  phase:
    | "queued"
    | "validating"
    | "preparing"
    | "stage1"
    | "stage1_cached"
    | "face_detailer"
    | "stage2"
    | "finalizing"
    | "completed"
    | string
  label: string
  percent: number
  step?: number
  totalSteps?: number
  updatedAt?: number
}

export type TryOnJobProgress = {
  jobId: string
  status: "queued" | "running" | "completed" | "failed"
  position?: number
  totalQueued?: number
  elapsedMs?: number
  progress?: TryOnLiveProgress
}

export type TryOnDiagnostics = {
  passes?: number
  stage1Cached?: boolean
  cached?: boolean
  qualityMode?: "fast" | "quality"
  stage1Ms?: number
  stage2Ms?: number
  faceRefined?: boolean
  photoMode?: string
  dwposePreview?: string
  depthPreview?: string
  maskPreview?: string | null
  aiDisclosure?: string
}

export type SavedProfileTryOnPhoto = {
  userId: string
  imageDataUrl: string
  photoKind: "full_body" | "portrait"
  consentConfirmed: boolean
  updatedAt: number
}

export async function fetchProfileTryOnPhoto(
  userId: string,
): Promise<SavedProfileTryOnPhoto | null> {
  try {
    const resp = await fetch(getApiUrl(`/api/profile/${encodeURIComponent(userId)}/tryon-photo`), {
      method: "GET",
      headers: { Accept: "application/json" },
    })
    if (!resp.ok) return null
    const data = (await resp.json().catch(() => ({}))) as { photo?: SavedProfileTryOnPhoto | null }
    return data.photo || null
  } catch {
    return null
  }
}

export async function saveProfileTryOnPhotoToDb(
  userId: string,
  payload: {
    imageDataUrl: string
    photoKind: "full_body" | "portrait"
    consentConfirmed: boolean
  },
): Promise<SavedProfileTryOnPhoto> {
  const resp = await fetch(getApiUrl(`/api/profile/${encodeURIComponent(userId)}/tryon-photo`), {
    method: "PUT",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  })
  const data = (await resp.json().catch(() => ({}))) as {
    photo?: SavedProfileTryOnPhoto
    error?: string
  }
  if (!resp.ok || !data.photo) {
    throw new Error(data.error || `Failed to save profile photo (HTTP ${resp.status}).`)
  }
  return data.photo
}

export async function deleteProfileTryOnPhotoFromDb(userId: string): Promise<void> {
  const resp = await fetch(getApiUrl(`/api/profile/${encodeURIComponent(userId)}/tryon-photo`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  })
  if (!resp.ok) {
    throw new Error(`Failed to remove saved profile photo (HTTP ${resp.status}).`)
  }
}

export type TryOnHistoryPiece = {
  type: string
  name: string
  color: string
  imageData?: string
}

export type TryOnHistoryItem = {
  id: string
  outfitLabel: string
  subjectMode: string
  qualityMode: "fast" | "quality"
  items: TryOnHistoryPiece[]
  imageUrl: string
  createdAt: number
}

export async function fetchTryOnHistory(
  userId: string,
  limit = 36,
): Promise<TryOnHistoryItem[]> {
  try {
    const resp = await fetch(
      getApiUrl(
        `/api/profile/${encodeURIComponent(userId)}/tryon-history?limit=${encodeURIComponent(String(limit))}`,
      ),
      {
        method: "GET",
        headers: { Accept: "application/json" },
      },
    )
    if (!resp.ok) return []
    const contentType = resp.headers.get("content-type") || ""
    if (!contentType.includes("application/json")) return []
    const data = (await resp.json().catch(() => ({}))) as {
      items?: Array<{
        id: string
        outfitLabel?: string
        subjectMode?: string
        qualityMode?: string
        items?: TryOnHistoryPiece[]
        imageUrl?: string
        imageDataUrl?: string
        createdAt?: number
      }>
    }
    if (!Array.isArray(data.items)) return []
    return data.items
      .map((entry) => {
        const rawImg = entry.imageUrl || entry.imageDataUrl || ""
        const resolvedUrl =
          rawImg.startsWith("data:") || /^https?:\/\//i.test(rawImg)
            ? rawImg
            : rawImg
              ? getApiUrl(rawImg)
              : ""
        return {
          id: String(entry.id),
          outfitLabel: String(entry.outfitLabel || "Studio Try-On"),
          subjectMode: String(entry.subjectMode || "mannequin"),
          qualityMode: (entry.qualityMode === "fast" ? "fast" : "quality") as "fast" | "quality",
          items: Array.isArray(entry.items) ? entry.items : [],
          imageUrl: resolvedUrl,
          createdAt: Number(entry.createdAt) || Date.now(),
        }
      })
      .filter((entry) => Boolean(entry.imageUrl))
  } catch {
    return []
  }
}

export async function deleteTryOnHistoryItem(
  userId: string,
  entryId: string,
): Promise<boolean> {
  const resp = await fetch(
    getApiUrl(
      `/api/profile/${encodeURIComponent(userId)}/tryon-history/${encodeURIComponent(entryId)}`,
    ),
    {
      method: "DELETE",
      headers: { Accept: "application/json" },
    },
  )
  if (!resp.ok) {
    throw new Error(`Could not delete saved look (HTTP ${resp.status}).`)
  }
  const data = (await resp.json().catch(() => ({}))) as { deleted?: boolean }
  return data.deleted !== false
}

export type TryOnJobResult = {
  imageUrl: string
  model?: string
  runs?: number
  elapsedMs?: number
  diagnostics?: TryOnDiagnostics
}

export async function submitAndPollTryOnJob(
  requestBody: Record<string, unknown>,
  options: {
    signal?: AbortSignal
    onProgress?: (progress: TryOnJobProgress) => void
  } = {},
): Promise<TryOnJobResult> {
  const createResp = await fetch(getApiUrl("/api/try-on/jobs"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(requestBody),
    signal: options.signal,
  })

  const contentType = createResp.headers.get("content-type") || ""
  if (!contentType.includes("application/json")) {
    throw new Error("Host PC AI server is offline or unreachable right now.")
  }

  const created = (await createResp.json().catch(() => ({}))) as {
    jobId?: string
    status?: "queued" | "running" | "completed" | "failed"
    position?: number
    totalQueued?: number
    imageUrl?: string
    model?: string
    runs?: number
    diagnostics?: TryOnDiagnostics
    error?: string
  }

  if (!createResp.ok) {
    throw new Error(created.error || `Virtual Try-On request failed (HTTP ${createResp.status}).`)
  }

  if (created.imageUrl) {
    return {
      imageUrl: created.imageUrl,
      model: created.model,
      runs: created.runs,
      diagnostics: created.diagnostics,
    }
  }

  const jobId = created.jobId
  if (!jobId) {
    throw new Error("Try-On server did not return a job ID.")
  }

  options.onProgress?.({
    jobId,
    status: created.status || "queued",
    position: created.position,
    totalQueued: created.totalQueued,
  })

  const cancelJob = () => {
    void fetch(getApiUrl(`/api/try-on/jobs/${encodeURIComponent(jobId)}`), {
      method: "DELETE",
    }).catch(() => {})
  }

  if (options.signal) {
    options.signal.addEventListener("abort", cancelJob, { once: true })
  }

  try {
    const deadline = Date.now() + 8 * 60_000
    let consecutiveTransientErrors = 0
    const maxTransientErrors = 6

    while (Date.now() < deadline) {
      if (options.signal?.aborted) {
        throw new DOMException("Try-On cancelled", "AbortError")
      }

      const waitMs = consecutiveTransientErrors > 0 ? 1000 + consecutiveTransientErrors * 400 : 750
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          options.signal?.removeEventListener("abort", onAbort)
          resolve()
        }, waitMs)
        const onAbort = () => {
          clearTimeout(timer)
          reject(new DOMException("Try-On cancelled", "AbortError"))
        }
        options.signal?.addEventListener("abort", onAbort, { once: true })
      })

      let pollResp: Response
      try {
        pollResp = await fetch(
          getApiUrl(`/api/try-on/jobs/${encodeURIComponent(jobId)}`),
          {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: options.signal,
          },
        )
      } catch (fetchErr) {
        if (options.signal?.aborted || (fetchErr instanceof DOMException && fetchErr.name === "AbortError")) {
          throw new DOMException("Try-On cancelled", "AbortError")
        }
        consecutiveTransientErrors += 1
        if (consecutiveTransientErrors <= maxTransientErrors) {
          continue
        }
        throw fetchErr
      }

      if (pollResp.status === 502 || pollResp.status === 503 || pollResp.status === 504) {
        consecutiveTransientErrors += 1
        if (consecutiveTransientErrors <= maxTransientErrors) {
          continue
        }
      }

      const pollContentType = pollResp.headers.get("content-type") || ""
      if (!pollContentType.includes("application/json")) {
        consecutiveTransientErrors += 1
        if (consecutiveTransientErrors <= maxTransientErrors) {
          continue
        }
        throw new Error("Lost connection to the host PC while waiting for Try-On.")
      }

      const job = (await pollResp.json().catch(() => null)) as {
        jobId?: string
        status?: "queued" | "running" | "completed" | "failed"
        position?: number
        totalQueued?: number
        elapsedMs?: number
        progress?: TryOnLiveProgress
        imageUrl?: string
        model?: string
        runs?: number
        diagnostics?: TryOnDiagnostics
        error?: string
      } | null

      if (!job) {
        consecutiveTransientErrors += 1
        if (consecutiveTransientErrors <= maxTransientErrors) {
          continue
        }
        throw new Error("Received an unreadable status update from the Try-On host.")
      }

      consecutiveTransientErrors = 0

      if (!pollResp.ok) {
        if (pollResp.status === 404) {
          throw new Error("Try-On job was interrupted when the host server restarted. Please tap Try Again.")
        }
        throw new Error(job.error || `Try-On job status failed (HTTP ${pollResp.status}).`)
      }

      options.onProgress?.({
        jobId,
        status: job.status || "running",
        position: job.position,
        totalQueued: job.totalQueued,
        elapsedMs: job.elapsedMs,
        progress: job.progress,
      })

      if (job.status === "completed" && job.imageUrl) {
        return {
          imageUrl: job.imageUrl,
          model: job.model,
          runs: job.runs,
          elapsedMs: job.elapsedMs,
          diagnostics: job.diagnostics,
        }
      }

      if (job.status === "failed") {
        throw new Error(job.error || "Virtual Try-On generation failed on the host GPU.")
      }
    }

    throw new Error("Virtual Try-On timed out waiting for the host GPU queue.")
  } finally {
    if (options.signal) {
      options.signal.removeEventListener("abort", cancelJob)
    }
  }
}
