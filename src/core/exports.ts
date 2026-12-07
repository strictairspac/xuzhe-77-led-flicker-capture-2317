import type { Handoff, LockPlan, OfflineMeasurement, Snapshot } from './types'
import { meta } from './workspace'

export function exportHandoff(
  run: Snapshot,
  handoff?: Handoff,
  offline?: { plan: LockPlan | null; measurements: OfflineMeasurement[]; deferred: OfflineMeasurement[] },
) {
  const text = JSON.stringify({
    workspace: meta.title,
    run,
    handoff: handoff ?? null,
    reshootPlan: offline?.plan ?? null,
    offlineMeasurements: offline?.measurements ?? [],
    nextHandoffQueue: offline?.deferred ?? [],
  }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
