<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { rankCandidates } from '../domain/offline'
import type { ReceiveOutcome } from '../domain/offline'
import { firstBatch, secondBatch } from '../domain/offlineSeed'
import ReshootDecision from '../components/ReshootDecision.vue'
import MeasureReceiver from '../components/MeasureReceiver.vue'
import TierMergeTable from '../components/TierMergeTable.vue'
import DeferredQueue from '../components/DeferredQueue.vue'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const receiver = ref<InstanceType<typeof MeasureReceiver> | null>(null)

const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))
const limit = computed(() => workspace.reviewLimit())
const ranking = computed(() => rankCandidates(
  app.state.items,
  app.state.measurements,
  { limit: limit.value, runs: app.state.runs, plan: app.state.plan },
))
const locked = computed(() => Boolean(app.state.plan))

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}

function lock() {
  const result = workspace.lock()
  if (result.error) {
    error.value = result.error
    return
  }
  error.value = ''
  receiver.value?.note(`已锁定补拍对象「${result.plan?.targetName}」，此后到达的测量留给下次交接。`)
}

function receive(input: Parameters<typeof workspace.receive>[0]) {
  const result = workspace.receive(input)
  if (result.error) {
    receiver.value?.note(result.error, 'warn')
    return
  }
  if (result.outcome) receiver.value?.report([result.outcome as ReceiveOutcome])
}

function runBatch(kind: 'first' | 'second') {
  const batch = kind === 'first' ? firstBatch(Date.now()) : secondBatch(Date.now())
  const result = workspace.receiveBatch(batch)
  if (result.error) {
    receiver.value?.note(result.error, 'warn')
    return
  }
  receiver.value?.report(result.outcomes ?? [])
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="接收两人离线复测，按分档峰谷差兼顾已知坏片与尾厅主牌漏拍风险，给出唯一补拍对象并锁定交接。" />

    <ReshootDecision
      :ranking="ranking"
      :plan="app.state.plan"
      :limit="limit"
      :can-lock="app.state.role === 'reviewer'"
      :locking="false"
      @lock="lock"
    />

    <div v-if="error" class="feedback page-feedback" role="alert">{{ error }}</div>

    <div class="handoff-grid">
      <MeasureReceiver
        ref="receiver"
        :items="app.state.items"
        :locked="locked"
        :reader="app.state.role === 'reader'"
        :total="app.state.measurements.length"
        :deferred-total="app.state.deferred.length"
        @receive="receive"
        @batch="runBatch"
      />
      <DeferredQueue
        :deferred="app.state.deferred"
        :items="app.state.items"
        :locked="locked"
      />
    </div>

    <TierMergeTable
      :measurements="app.state.measurements"
      :items="app.state.items"
      :limit="limit"
    />

    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }}</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton
              :disabled="!signed || app.state.role === 'reader'"
              @click="exportHandoff(run, signed, { plan: app.state.plan, measurements: app.state.measurements, deferred: app.state.deferred })"
            >导出凭证</AppButton>
          </div>
          <p v-if="!signed && app.state.role !== 'reviewer'" class="muted">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">
      暂无演算快照。离线复测仍可独立合并排序；<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink>
      运行逐行曝光后可把演算超限作为已知坏片的补充证据。
    </section>
  </main>
</template>
