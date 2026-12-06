import type { GameState } from '../core/types'

export interface SaveSlotMeta {
  id: string
  name: string
  savedAt: string
  turn: number
  era: number
  tribeId: string
  scenarioId: string
  isAutoSave: boolean
}

export interface SaveRecord extends SaveSlotMeta {
  stateJson: string
}

const DB_NAME = 'terra_brasilis_saves_v1'
const DB_VERSION = 1
const STORE_NAME = 'slots'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste ambiente.'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Erro ao abrir IndexedDB'))
  })
}

export async function saveGameSlot(
  id: string,
  name: string,
  state: GameState,
  isAutoSave = false,
): Promise<SaveSlotMeta> {
  const db = await openDb()
  const human = state.players.find(p => p.isHuman) ?? state.players[0]
  const record: SaveRecord = {
    id,
    name,
    savedAt: new Date().toISOString(),
    turn: state.turn,
    era: human?.era ?? 1,
    tribeId: human?.tribeId ?? 'am',
    scenarioId: state.scenarioId,
    isAutoSave,
    stateJson: JSON.stringify(state),
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Erro ao gravar salvamento'))
  })
  db.close()
  const { stateJson: _omitted, ...meta } = record
  return meta
}

export async function loadGameSlot(id: string): Promise<GameState | null> {
  const db = await openDb()
  const record = await new Promise<SaveRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(id)
    req.onsuccess = () => resolve(req.result as SaveRecord | undefined)
    req.onerror = () => reject(req.error ?? new Error('Erro ao ler salvamento'))
  })
  db.close()
  if (!record) return null
  const parsed = JSON.parse(record.stateJson) as GameState
  if (!parsed.mapGifts) {
    parsed.mapGifts = {}
  }
  return parsed
}

export async function listSaveSlots(): Promise<SaveSlotMeta[]> {
  const db = await openDb()
  const all = await new Promise<SaveRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => resolve((req.result as SaveRecord[]) ?? [])
    req.onerror = () => reject(req.error ?? new Error('Erro ao listar salvamentos'))
  })
  db.close()
  return all
    .map(({ stateJson: _omitted, ...meta }) => meta)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export async function deleteSaveSlot(id: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Erro ao excluir salvamento'))
  })
  db.close()
}
