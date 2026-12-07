import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { ingest, ingestBatch, rankCandidates } from '../domain/offline'
import type { IncomingMeasurement } from '../domain/offline'
import type { Item, Parameters, Role, Snapshot, State } from './types'

export const defaultLimit = 10

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator',
    measurements: [], deferred: [], plan: null,
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function activeLimit() {
    const latest = current.runs[0]
    const value = latest ? Number(latest.parameters.limit) : NaN
    return Number.isFinite(value) ? value : defaultLimit
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    // 接收一份离线复测；返回动作结果供页面提示（接收/幂等重试/转入下次交接）
    receive(input: IncomingMeasurement) {
      if (current.role === 'reader') return { error: '访客仅可查看，不能接收测量。' as const }
      const { result, outcome } = ingest(current, input, current.items, new Date().toISOString())
      if (outcome.status === 'invalid') return { error: outcome.error }
      const error = commit({ ...current, measurements: result.measurements, deferred: result.deferred })
      return { error, outcome }
    },
    receiveBatch(batch: IncomingMeasurement[]) {
      if (current.role === 'reader') return { error: '访客仅可查看，不能接收测量。' as const }
      const result = ingestBatch(current, batch, current.items, new Date().toISOString())
      const error = commit({ ...current, measurements: result.measurements, deferred: result.deferred })
      return { error, outcomes: result.accepted }
    },
    // 开拍：按当前全部证据排序，锁定唯一补拍对象；之后到达的测量留给下次交接
    lock() {
      if (current.role !== 'reviewer') return { error: '请切换到复核员后锁定开拍安排。' as const }
      if (current.plan) return { error: '开拍安排已锁定，晚到的测量留给下次交接。' }
      const limit = activeLimit()
      const ranking = rankCandidates(current.items, current.measurements, { limit, runs: current.runs })
      const target = ranking[0]
      if (!target) return { error: '暂无可确认的补拍风险，请先接收离线测量或运行逐行演算。' }
      const runnerUp = ranking[1]
      const plan = {
        targetId: target.itemId,
        targetName: target.name,
        at: new Date().toISOString(),
        limit,
        reason: target.reasons.join(' '),
        tradeoff: runnerUp
          ? `次选「${runnerUp.name}」（风险分 ${runnerUp.score}）：${runnerUp.reasons.join(' ')} 唯一名额让给证据更硬的已确认坏片；主牌若在开拍后复测超限，进入下次交接队列跟进。`
          : '当前没有与之竞争的补拍候选。',
        runnerUpId: runnerUp?.itemId ?? '',
        runnerUpName: runnerUp?.name ?? '',
        deferredIds: current.deferred.map(row => row.measurementId),
        measurementIds: current.measurements.map(row => row.measurementId),
      }
      const error = commit({ ...current, plan })
      return { error, plan }
    },
    reviewLimit() {
      return activeLimit()
    },
  }
}

export const workspace = createWorkspace()
