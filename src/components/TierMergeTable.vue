<script setup lang="ts">
import { computed } from 'vue'
import type { OfflineMeasurement } from '../core/types'
import { mergeTiers } from '../domain/offline'
import { numberLabel, rowTime } from '../core/workspace'

const props = defineProps<{
  measurements: OfflineMeasurement[]
  items: { id: string; name: string }[]
  limit: number
}>()

const rows = computed(() => {
  const tierMap = mergeTiers(props.measurements, props.limit)
  const nameOf = (id: string) => props.items.find(item => item.id === id)?.name ?? id
  return [...tierMap.entries()].flatMap(([itemId, tiers]) =>
    tiers.map(tier => ({ itemId, name: nameOf(itemId), tier })))
})

const rawCount = computed(() => props.measurements.length)
const tierCount = computed(() => rows.value.length)
const overCount = computed(() => rows.value.filter(row => row.tier.exceeds).length)
const lastReceived = computed(() => rows.value.reduce((latest, row) =>
  new Date(row.tier.receivedAt) > new Date(latest) ? row.tier.receivedAt : latest, ''))
</script>

<template>
  <section class="panel" data-testid="tier-merge">
    <div class="actions">
      <h2>分档合并实测</h2>
      <StatusPill tone="neutral">{{ rawCount }} 份原始 → {{ tierCount }} 个灯牌档位</StatusPill>
      <StatusPill v-if="overCount" tone="warn">{{ overCount }} 档超限</StatusPill>
    </div>
    <p>同灯牌同快门/读出归为一档；每档只保留拍摄时间最新的实测，峰谷差 = 最大行亮度 − 最小行亮度。</p>
    <div v-if="rows.length" class="table-scroll">
      <table>
        <thead><tr>
          <th>灯牌</th><th>拍摄档</th><th>测量编号</th><th>拍摄时间</th><th>测量人</th>
          <th>行数</th><th>峰谷差</th><th>限值</th><th>判定</th><th>同档被覆盖</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.itemId + row.tier.tierKey" :data-testid="row.tier.exceeds ? 'tier-over' : undefined">
            <td>{{ row.name }}<small> · {{ row.itemId }}</small></td>
            <td>{{ row.tier.tierKey }}</td>
            <td>{{ row.tier.measurementId }}</td>
            <td>{{ row.tier.capturedAt.slice(0, 16).replace('T', ' ') }}</td>
            <td>{{ row.tier.operator }}</td>
            <td>{{ row.tier.rowCount }}</td>
            <td :class="{ over: row.tier.exceeds }">{{ numberLabel(row.tier.spread) }}</td>
            <td>{{ numberLabel(row.tier.limit) }}</td>
            <td><StatusPill :tone="row.tier.exceeds ? 'warn' : 'good'">{{ row.tier.exceeds ? '超限' : '限内' }}</StatusPill></td>
            <td>{{ row.tier.superseded ? `${row.tier.superseded} 份旧实测` : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty">还没有可合并的离线测量。</p>
    <p class="muted table-foot">接收时间 {{ lastReceived ? rowTime(lastReceived) : '—' }} 仅用于传输核对，分档取舍一律以拍摄时间为准。</p>
  </section>
</template>
