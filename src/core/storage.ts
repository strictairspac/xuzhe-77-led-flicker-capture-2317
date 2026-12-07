import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

function isMeasurement(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return typeof row.measurementId === 'string'
    && typeof row.itemId === 'string'
    && typeof row.shutter === 'number'
    && typeof row.readout === 'number'
    && typeof row.rows === 'number'
    && Array.isArray(row.levels)
    && typeof row.capturedAt === 'string'
    && typeof row.receivedAt === 'string'
    && typeof row.operator === 'string'
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    const measurements = Array.isArray(data.measurements) && data.measurements.every(isMeasurement) ? data.measurements : []
    const deferred = Array.isArray(data.deferred) && data.deferred.every(isMeasurement) ? data.deferred : []
    const plan = data.plan && typeof data.plan === 'object' && typeof data.plan.targetId === 'string' ? data.plan : null
    return { ...data, measurements, deferred, plan }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
