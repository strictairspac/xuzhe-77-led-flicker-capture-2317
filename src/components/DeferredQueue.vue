<script setup lang="ts">
import type { Item, OfflineMeasurement } from '../core/types'
import { spreadOf, tierKeyOf } from '../domain/offline'
import { numberLabel, rowTime } from '../core/workspace'

const props = defineProps<{
  deferred: OfflineMeasurement[]
  items: Item[]
  locked: boolean
}>()

function nameOf(id: string) {
  return props.items.find(item => item.id === id)?.name ?? id
}
</script>

<template>
  <section class="panel" data-testid="deferred-queue">
    <div class="actions">
      <h2>下次交接队列</h2>
      <StatusPill :tone="deferred.length ? 'warn' : 'neutral'">{{ deferred.length }} 份晚到测量</StatusPill>
    </div>
    <p v-if="locked">开拍安排已锁定：开拍后到达的离线复测不再改动本次补拍对象，全部留给下次交接。</p>
    <p v-else>锁定开拍后，晚到的测量才会进入此队列；当前未开拍。</p>
    <div v-if="deferred.length" class="table-scroll">
      <table>
        <thead><tr>
          <th>测量编号</th><th>灯牌</th><th>拍摄档</th><th>拍摄时间</th>
          <th>接收时间</th><th>测量人</th><th>自带峰谷差</th>
        </tr></thead>
        <tbody>
          <tr v-for="row in deferred" :key="row.measurementId">
            <td>{{ row.measurementId }}</td>
            <td>{{ nameOf(row.itemId) }}<small> · {{ row.itemId }}</small></td>
            <td>{{ tierKeyOf(row.shutter, row.readout) }}</td>
            <td>{{ row.capturedAt.slice(0, 16).replace('T', ' ') }}</td>
            <td>{{ rowTime(row.receivedAt) }}</td>
            <td>{{ row.operator }}</td>
            <td>{{ numberLabel(spreadOf(row.levels)) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
