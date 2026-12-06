export interface ChapterRecord {
  completed: boolean
  stars: number
  bestTurn: number
  bestScore: number
  chosenTribeId?: string
}

export interface CampaignProgress {
  chapters: Record<string, ChapterRecord>
  unlockedWhatIfs: string[]
  campaignWarPoints: number
}

const STORAGE_KEY = 'terra_brasilis_campaign_progress_v1'

let memoryFallback: CampaignProgress = {
  chapters: {},
  unlockedWhatIfs: [],
  campaignWarPoints: 0,
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    return null
  }
  return null
}

export function loadCampaignProgress(): CampaignProgress {
  const st = getStorage()
  if (!st) return structuredClone(memoryFallback)
  try {
    const raw = st.getItem(STORAGE_KEY)
    if (!raw) return { chapters: {}, unlockedWhatIfs: [], campaignWarPoints: 0 }
    const parsed = JSON.parse(raw) as Partial<CampaignProgress>
    return {
      chapters: parsed.chapters ?? {},
      unlockedWhatIfs: Array.isArray(parsed.unlockedWhatIfs) ? parsed.unlockedWhatIfs : [],
      campaignWarPoints: typeof parsed.campaignWarPoints === 'number' ? parsed.campaignWarPoints : 0,
    }
  } catch {
    return { chapters: {}, unlockedWhatIfs: [], campaignWarPoints: 0 }
  }
}

export function saveCampaignProgress(progress: CampaignProgress): void {
  memoryFallback = structuredClone(progress)
  const st = getStorage()
  if (!st) return
  try {
    st.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Quota indisponível em modo privado
  }
}

export function recordChapterCompletion(params: {
  scenarioId: string
  whatIfVariantId?: string
  stars: number
  turn: number
  score: number
  chosenTribeId?: string
}): CampaignProgress {
  const progress = loadCampaignProgress()
  const prev = progress.chapters[params.scenarioId]
  const bestStars = Math.max(prev?.stars ?? 0, Math.max(1, Math.min(3, params.stars)))
  const addedStars = Math.max(0, bestStars - (prev?.stars ?? 0))

  progress.chapters[params.scenarioId] = {
    completed: true,
    stars: bestStars,
    bestTurn: prev ? Math.min(prev.bestTurn, params.turn) : params.turn,
    bestScore: prev ? Math.max(prev.bestScore, params.score) : params.score,
    chosenTribeId: params.chosenTribeId ?? prev?.chosenTribeId,
  }

  if (params.whatIfVariantId && !progress.unlockedWhatIfs.includes(params.whatIfVariantId)) {
    progress.unlockedWhatIfs.push(params.whatIfVariantId)
  }

  progress.campaignWarPoints += addedStars * 25
  saveCampaignProgress(progress)
  return progress
}

export function isChapterUnlocked(
  chapterNumber: number,
  allChapters: ReadonlyArray<{ id: string; chapterNumber?: number }>,
  progress: CampaignProgress,
): boolean {
  if (chapterNumber <= 1) return true
  const prev = allChapters.find(c => c.chapterNumber === chapterNumber - 1)
  if (!prev) return true
  return Boolean(progress.chapters[prev.id]?.completed)
}

export function totalCampaignStars(progress: CampaignProgress): number {
  return Object.values(progress.chapters).reduce((sum, r) => sum + r.stars, 0)
}
