export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone; color?: string; filled?: boolean }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

// 离线复测：两名摄影员在不同相机（快门/读出）上对同一块灯牌量回的逐行亮度
export type OfflineMeasurement = {
  measurementId: string
  itemId: string
  shutter: number
  readout: number
  rows: number
  levels: number[]
  capturedAt: string
  receivedAt: string
  operator: string
}
// 同一灯牌同一拍摄档（快门 × 读出）合并后的实测结论
export type TierReview = {
  tierKey: string
  shutter: number
  readout: number
  limit: number
  spread: number
  exceeds: boolean
  measurementId: string
  capturedAt: string
  receivedAt: string
  operator: string
  rowCount: number
  superseded: number
}
export type SignReview = {
  itemId: string
  name: string
  group: string
  mainSign: boolean
  tiers: TierReview[]
  worstSpread: number
  confirmed: boolean
  evidenceCount: number
  runEvidence: boolean
  score: number
  reasons: string[]
}
export type LockPlan = {
  targetId: string
  targetName: string
  at: string
  limit: number
  reason: string
  tradeoff: string
  runnerUpId: string
  runnerUpName: string
  deferredIds: string[]
  measurementIds: string[]
}
export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  measurements: OfflineMeasurement[]
  deferred: OfflineMeasurement[]
  plan: LockPlan | null
}
