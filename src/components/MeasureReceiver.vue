<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { Item } from '../core/types'
import type { ReceiveOutcome } from '../domain/offline'
import { firstBatch, secondBatch } from '../domain/offlineSeed'
import { rowTime } from '../core/workspace'

const props = defineProps<{
  items: Item[]
  locked: boolean
  reader: boolean
  total: number
  deferredTotal: number
}>()
const emit = defineEmits<{
  receive: [input: { itemId: string; shutter: number; readout: number; rows: number; levels: number[]; capturedAt: string; operator: string; measurementId: string }]
  batch: [batch: 'first' | 'second']
}>()

const feedback = ref('')
const feedbackTone = ref<'good' | 'warn'>('good')
const outcomes = ref<ReceiveOutcome[]>([])

const blank = () => ({
  itemId: props.items[0]?.id ?? '',
  shutter: 2,
  readout: 1,
  rows: 24,
  low: 20,
  high: 60,
  capturedAt: new Date(Date.now() - 10 * 60_000).toISOString().slice(0, 16),
  operator: '摄影员·甲',
  measurementId: '',
})
const form = reactive(blank())
const formError = ref('')

const itemName = computed(() => (id: string) => props.items.find(item => item.id === id)?.name ?? id)

function submitManual() {
  formError.value = ''
  if (!form.itemId) { formError.value = '请选择灯牌。'; return }
  const span = form.high - form.low
  if (span < 0) { formError.value = '最高行亮度不能低于最低行亮度。'; return }
  const levels = Array.from({ length: form.rows }, (_, index) => {
    const wave = (Math.sin(index / form.rows * Math.PI * 6) + 1) / 2
    return Math.round((form.low + span * wave) * 10) / 10
  })
  emit('receive', {
    itemId: form.itemId,
    shutter: form.shutter,
    readout: form.readout,
    rows: form.rows,
    levels,
    capturedAt: new Date(form.capturedAt).toISOString(),
    operator: form.operator,
    measurementId: form.measurementId.trim(),
  })
}

function describe(outcome: ReceiveOutcome) {
  if (outcome.status === 'invalid') return outcome.error
  switch (outcome.status) {
    case 'accepted':
      return `已接收 ${outcome.measurement.measurementId}（${itemName.value(outcome.measurement.itemId)}）`
        + (outcome.superseded ? `，覆盖 ${outcome.superseded} 份同档旧实测` : '')
    case 'duplicate':
    case 'duplicate-deferred':
      return `重试忽略：${outcome.measurement.measurementId} 已在交接台，不重复占用名额`
    case 'deferred':
      return `开拍后到达：${outcome.measurement.measurementId} 已转入下次交接队列`
  }
}

function runBatch(kind: 'first' | 'second') {
  emit('batch', kind)
}

defineExpose({
  report(result: ReceiveOutcome[]) {
    outcomes.value = result
    if (result.length) {
      feedback.value = result.map(describe).join('；')
      feedbackTone.value = result.some(row => row.status === 'deferred') ? 'warn' : 'good'
    }
  },
  note(text: string, tone: 'good' | 'warn' = 'good') {
    feedback.value = text
    feedbackTone.value = tone
  },
})

const previewSpread = computed(() => Math.max(0, form.high - form.low))
const firstPreview = computed(() => firstBatch(Date.now()).length)
const secondPreview = computed(() => secondBatch(Date.now()).length)
</script>

<template>
  <section class="panel" data-testid="measure-receive">
    <div class="actions">
      <h2>离线复测接收</h2>
      <StatusPill :tone="locked ? 'warn' : 'good'">{{ locked ? '已开拍·只排队' : '接收即合并' }}</StatusPill>
    </div>
    <p>两人离线测量同牌不同快门的行亮度；乱序带回按拍摄时间取同档最新实测，中断重试凭测量编号幂等去重。</p>

    <div class="batch-row">
      <AppButton secondary :disabled="reader" @click="runBatch('first')">
        带回第一批（{{ firstPreview }} 份·含乱序与重试）
      </AppButton>
      <AppButton secondary :disabled="reader" @click="runBatch('second')">
        开拍后第二批（{{ secondPreview }} 份·迟到复测）
      </AppButton>
    </div>

    <form class="manual-form" novalidate @submit.prevent="submitManual">
      <h3>手工录入一份测量</h3>
      <div class="form-grid compact">
        <label class="field"><span>灯牌</span>
          <select v-model="form.itemId">
            <option v-for="item in items" :key="item.id" :value="item.id">{{ item.name }} · {{ item.id }}</option>
          </select>
        </label>
        <label class="field"><span>测量编号<small>重试请保持一致</small></span>
          <input v-model="form.measurementId" placeholder="留空自动生成" />
        </label>
        <label class="field"><span>快门时间<small>ms</small></span>
          <input v-model.number="form.shutter" type="number" min="0.01" step="0.01" />
        </label>
        <label class="field"><span>读出跨度乘数<small>×</small></span>
          <input v-model.number="form.readout" type="number" min="0" step="0.1" />
        </label>
        <label class="field"><span>取景行数<small>行</small></span>
          <input v-model.number="form.rows" type="number" min="2" max="4096" step="1" />
        </label>
        <label class="field"><span>拍摄时间</span>
          <input v-model="form.capturedAt" type="datetime-local" />
        </label>
        <label class="field"><span>最低行亮度<small>%</small></span>
          <input v-model.number="form.low" type="number" min="0" max="100" step="0.1" />
        </label>
        <label class="field"><span>最高行亮度<small>%</small></span>
          <input v-model.number="form.high" type="number" min="0" max="100" step="0.1" />
        </label>
        <label class="field form-wide"><span>测量人</span>
          <input v-model="form.operator" placeholder="例如 摄影员·甲" />
        </label>
      </div>
      <p class="muted preview-note">预览峰谷差 ≈ <strong>{{ previewSpread.toFixed(1) }}</strong> 个百分点（{{ form.rows }} 行正弦起伏生成）。</p>
      <div class="actions">
        <AppButton primary type="submit" :disabled="reader">接收测量</AppButton>
      </div>
      <p v-if="formError" class="feedback" role="alert">{{ formError }}</p>
    </form>

    <p v-if="feedback" class="feedback" :class="feedbackTone" role="status">{{ feedback }}</p>
    <div class="receive-counts">
      <span>已并入本次交接：<strong>{{ total }}</strong> 份</span>
      <span>下次交接队列：<strong>{{ deferredTotal }}</strong> 份</span>
    </div>
    <ul v-if="outcomes.length" class="outcome-list">
      <li v-for="(outcome, index) in outcomes" :key="index">
        <template v-if="outcome.status !== 'invalid'">
          <small>{{ rowTime(outcome.measurement.receivedAt) }}</small>{{ describe(outcome) }}
        </template>
        <template v-else>{{ outcome.error }}</template>
      </li>
    </ul>
  </section>
</template>
