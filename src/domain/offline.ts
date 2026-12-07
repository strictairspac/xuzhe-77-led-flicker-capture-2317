import type {
  Finding,
  Item,
  LockPlan,
  OfflineMeasurement,
  SignReview,
  Snapshot,
  TierReview,
} from '../core/types'

const epsilon = 1e-8

// 撤展只够补拍一块灯牌
export const reshootSlots = 1
// 错过就拍不到的主牌（尾厅）
export const mainSignGroup = '尾厅'

export type IncomingMeasurement = Omit<OfflineMeasurement, 'receivedAt'> & { receivedAt?: string }
export type ReceiveOutcome =
  | { status: 'accepted'; measurement: OfflineMeasurement; superseded: number }
  | { status: 'duplicate'; measurement: OfflineMeasurement }
  | { status: 'deferred'; measurement: OfflineMeasurement; superseded: number }
  | { status: 'duplicate-deferred'; measurement: OfflineMeasurement }
  | { status: 'invalid'; error: string }

export type IngestResult = {
  measurements: OfflineMeasurement[]
  deferred: OfflineMeasurement[]
  accepted: ReceiveOutcome[]
}

export function tierKeyOf(shutter: number, readout: number) {
  return `${shutter}ms@${readout}x`
}

export function spreadOf(levels: number[]) {
  if (!levels.length) return 0
  let min = levels[0]
  let max = levels[0]
  for (const level of levels) {
    if (level < min) min = level
    if (level > max) max = level
  }
  return Math.max(0, max - min)
}

function latestByCapture(a: OfflineMeasurement, b: OfflineMeasurement) {
  // 同档取拍摄时间最新的实测；拍摄时间完全一致时后到（接收时间）者胜出，保证可重复推演
  return new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
    || new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
}

// 两人离线测了同牌不同快门的行亮度：按灯牌 × 拍摄档（快门 × 读出）分档，
// 乱序带回的记录按拍摄时间取同档最新实测，再按峰谷差判超限。
export function mergeTiers(
  measurements: OfflineMeasurement[],
  limit: number,
): Map<string, TierReview[]> {
  const bySign = new Map<string, OfflineMeasurement[]>()
  for (const measurement of measurements) {
    const list = bySign.get(measurement.itemId) ?? []
    list.push(measurement)
    bySign.set(measurement.itemId, list)
  }
  const result = new Map<string, TierReview[]>()
  for (const [itemId, list] of bySign) {
    const byTier = new Map<string, OfflineMeasurement[]>()
    for (const measurement of list) {
      const key = tierKeyOf(measurement.shutter, measurement.readout)
      const tierList = byTier.get(key) ?? []
      tierList.push(measurement)
      byTier.set(key, tierList)
    }
    const tiers: TierReview[] = []
    for (const [tierKey, tierList] of byTier) {
      const ordered = [...tierList].sort(latestByCapture)
      const winner = ordered[0]
      const spread = spreadOf(winner.levels)
      tiers.push({
        tierKey,
        shutter: winner.shutter,
        readout: winner.readout,
        limit,
        spread,
        exceeds: spread - limit > epsilon,
        measurementId: winner.measurementId,
        capturedAt: winner.capturedAt,
        receivedAt: winner.receivedAt,
        operator: winner.operator,
        rowCount: winner.levels.length,
        superseded: ordered.length - 1,
      })
    }
    tiers.sort((a, b) => a.shutter - b.shutter || a.readout - b.readout)
    result.set(itemId, tiers)
  }
  return result
}

// 演算历史中已经判超限的灯牌，作为「已知坏片」的另一路证据
function runEvidence(runs: Snapshot[]): Map<string, Finding> {
  const evidence = new Map<string, Finding>()
  for (const run of runs) {
    for (const finding of run.result.findings) {
      if (finding.tone === 'warn' && !evidence.has(finding.id)) evidence.set(finding.id, finding)
    }
  }
  return evidence
}

export type CandidateOptions = { limit: number; runs: Snapshot[]; plan?: LockPlan | null }

// 兼顾两类风险：已知坏片（离线实测或演算快照已超限）与尾厅主牌漏拍（错过就拍不到）。
// 只有一个补拍名额，按风险分排序给出唯一对象。
export function rankCandidates(items: Item[], measurements: OfflineMeasurement[], options: CandidateOptions): SignReview[] {
  const tierMap = mergeTiers(measurements, options.limit)
  const evidence = runEvidence(options.runs)
  const lockedId = options.plan?.targetId
  const reviews: SignReview[] = []
  for (const item of items) {
    const tiers = tierMap.get(item.id) ?? []
    const worst = tiers.reduce((max, tier) => Math.max(max, tier.spread), 0)
    const confirmed = tiers.some(tier => tier.exceeds)
    const runHit = evidence.has(item.id)
    const mainSign = item.group === mainSignGroup
    const hasEvidence = confirmed || runHit
    if (!hasEvidence && !mainSign) continue
    const reasons: string[] = []
    let score = 0
    if (confirmed) {
      score += 60 + Math.max(0, worst - options.limit) * 4
      const hit = tiers.find(tier => tier.exceeds)
      reasons.push(`离线实测 ${hit?.tierKey} 档峰谷差 ${worst.toFixed(2)} 个百分点，超过限值 ${options.limit}。`)
    }
    if (runHit) {
      score += 12
      reasons.push(`逐行曝光演算已标记该行差超限（${evidence.get(item.id)?.value ?? '超限'}）。`)
    }
    if (mainSign) {
      score += 45
      reasons.push('尾厅主牌错过撤展窗口就无法补拍，漏拍损失不可恢复。')
    }
    if (!hasEvidence) reasons.push('离线复测结果尚未回到交接台，漏拍风险仍未排除。')
    if (lockedId === item.id) reasons.unshift('开拍安排已锁定本灯牌为补拍对象。')
    reviews.push({
      itemId: item.id,
      name: item.name,
      group: item.group,
      mainSign,
      tiers,
      worstSpread: worst,
      confirmed,
      evidenceCount: tiers.length,
      runEvidence: runHit,
      score: Math.round(score * 10) / 10,
      reasons,
    })
  }
  return reviews.sort((a, b) => b.score - a.score
    || Number(b.mainSign) - Number(a.mainSign)
    || b.worstSpread - a.worstSpread
    || a.itemId.localeCompare(b.itemId))
}

export function validateIncoming(input: IncomingMeasurement, items: Item[]): string {
  if (!input.itemId || !items.some(item => item.id === input.itemId)) return '请选择本次测量对应的灯牌。'
  if (!(Number.isFinite(input.shutter) && input.shutter > 0)) return '快门时间须为正数。'
  if (!(Number.isFinite(input.readout) && input.readout >= 0)) return '读出跨度乘数不能为负。'
  if (!Number.isInteger(input.rows) || input.rows < 2 || input.rows > 4096) return '取景行数需在 2–4096 之间。'
  if (!Array.isArray(input.levels) || input.levels.length < 2) return '至少需要两行的行亮度读数。'
  if (input.levels.some(level => !Number.isFinite(level) || level < 0 || level > 100)) return '行亮度需为 0–100 之间的数值。'
  if (Number.isNaN(new Date(input.capturedAt).getTime())) return '拍摄时间无效。'
  if (!input.operator.trim()) return '请填写测量人。'
  return ''
}

// 接收一份离线测量。开拍锁定后到达的测量只进下次交接队列；
// 同 measurementId 的中断重试在任一队列命中都直接幂等返回，不重复占用名额。
export function ingest(
  state: { measurements: OfflineMeasurement[]; deferred: OfflineMeasurement[]; plan: LockPlan | null },
  raw: IncomingMeasurement,
  items: Item[],
  now: string,
): { result: IngestResult; outcome: ReceiveOutcome | { status: 'invalid'; error: string } } {
  const error = validateIncoming(raw, items)
  if (error) return { result: { measurements: state.measurements, deferred: state.deferred, accepted: [] }, outcome: { status: 'invalid', error } }
  const measurementId = raw.measurementId?.trim() || crypto.randomUUID()
  const measurement: OfflineMeasurement = {
    measurementId,
    itemId: raw.itemId,
    shutter: raw.shutter,
    readout: raw.readout,
    rows: raw.rows,
    levels: [...raw.levels],
    capturedAt: raw.capturedAt,
    receivedAt: raw.receivedAt ?? now,
    operator: raw.operator.trim(),
  }
  const activeHit = state.measurements.find(row => row.measurementId === measurementId)
  if (activeHit) {
    return {
      result: { measurements: state.measurements, deferred: state.deferred, accepted: [] },
      outcome: { status: 'duplicate', measurement: activeHit },
    }
  }
  const deferredHit = state.deferred.find(row => row.measurementId === measurementId)
  if (deferredHit) {
    return {
      result: { measurements: state.measurements, deferred: state.deferred, accepted: [] },
      outcome: { status: 'duplicate-deferred', measurement: deferredHit },
    }
  }

  if (state.plan) {
    const deferred = [...state.deferred, measurement]
    return {
      result: { measurements: state.measurements, deferred, accepted: [] },
      outcome: { status: 'deferred', measurement, superseded: 0 },
    }
  }
  // 同牌同档已有旧实测时，新实测按拍摄时间参与合并；若它更新则旧实测被覆盖（不再占名额）。
  const key = tierKeyOf(measurement.shutter, measurement.readout)
  const sameTier = state.measurements.filter(row => row.itemId === measurement.itemId
    && tierKeyOf(row.shutter, row.readout) === key)
  const newer = sameTier.filter(row => latestByCapture(measurement, row) < 0)
  const supersededIds = new Set(newer.map(row => row.measurementId))
  const measurements = [
    ...state.measurements.filter(row => !supersededIds.has(row.measurementId)),
    measurement,
  ]
  return {
    result: { measurements, deferred: state.deferred, accepted: [] },
    outcome: { status: 'accepted', measurement, superseded: supersededIds.size },
  }
}

export function ingestBatch(
  state: { measurements: OfflineMeasurement[]; deferred: OfflineMeasurement[]; plan: LockPlan | null },
  batch: IncomingMeasurement[],
  items: Item[],
  now: string,
): IngestResult {
  let current = { measurements: state.measurements, deferred: state.deferred, plan: state.plan }
  const accepted: ReceiveOutcome[] = []
  for (const raw of batch) {
    const { result, outcome } = ingest(current, raw, items, now)
    current = { ...result, plan: current.plan }
    if (outcome.status !== 'invalid') accepted.push(outcome)
  }
  return { measurements: current.measurements, deferred: current.deferred, accepted }
}
