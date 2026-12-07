<script setup lang="ts">
import type { LockPlan, SignReview } from '../core/types'
import { numberLabel, rowTime } from '../core/workspace'
import { mainSignGroup, reshootSlots } from '../domain/offline'

defineProps<{
  ranking: SignReview[]
  plan: LockPlan | null
  limit: number
  canLock: boolean
  locking: boolean
}>()
const emit = defineEmits<{ lock: [] }>()
</script>

<template>
  <section class="panel decision-card" data-testid="reshoot-decision">
    <div class="actions">
      <h2>本次补拍对象</h2>
      <StatusPill :tone="plan ? 'good' : 'warn'">{{ plan ? '已锁定·开拍中' : '待锁定' }}</StatusPill>
    </div>
    <p class="decision-rule">
      撤展只够补拍 <strong>{{ reshootSlots }} 块</strong>灯牌；按「已知坏片 + 尾厅主牌漏拍」两类风险合并排序，
      峰谷差限值 {{ limit }} 个百分点。
    </p>

    <div v-if="plan" class="locked-target" data-testid="locked-target">
      <small>锁定时间 {{ rowTime(plan.at) }} · 限值 {{ plan.limit }} 个百分点</small>
      <h3>{{ plan.targetName }}</h3>
      <p>{{ plan.reason }}</p>
      <p class="tradeoff" data-testid="lock-tradeoff">{{ plan.tradeoff }}</p>
    </div>

    <ol v-else class="rank-list">
      <li v-for="(review, index) in ranking" :key="review.itemId" :class="['rank-row', { chosen: index === 0 }]"
        :data-testid="index === 0 ? 'rank-first' : undefined">
        <div class="rank-head">
          <span class="rank-index">{{ index + 1 }}</span>
          <strong>{{ review.name }}</strong>
          <StatusPill v-if="review.mainSign" tone="warn">{{ mainSignGroup }}主牌·不可补拍</StatusPill>
          <StatusPill v-if="review.confirmed" tone="warn">实测超限</StatusPill>
          <StatusPill v-else-if="review.runEvidence" tone="warn">演算超限</StatusPill>
          <StatusPill v-else tone="neutral">待复测</StatusPill>
          <span class="rank-score">风险分 {{ numberLabel(review.score) }}</span>
        </div>
        <ul class="reason-list">
          <li v-for="(reason, reasonIndex) in review.reasons" :key="reasonIndex">{{ reason }}</li>
        </ul>
        <dl class="tier-mini">
          <div v-for="tier in review.tiers" :key="tier.tierKey">
            <dt>{{ tier.tierKey }}</dt>
            <dd :class="{ over: tier.exceeds }">峰谷差 {{ numberLabel(tier.spread) }}</dd>
          </div>
          <div v-if="!review.tiers.length"><dt>无离线实测</dt><dd class="muted">等待复测结果</dd></div>
        </dl>
      </li>
    </ol>
    <p v-if="!plan && !ranking.length" class="empty">暂未发现需要补拍的灯牌：请先接收离线测量，或在逐行曝光页运行演算。</p>

    <div class="actions action-row">
      <AppButton v-if="!plan" primary :disabled="!canLock || !ranking.length || locking" @click="emit('lock')">
        锁定补拍安排（开拍）
      </AppButton>
      <p v-if="!plan && !canLock" class="muted lock-hint">请切换到复核员锁定；锁定后晚到的测量不再改动安排。</p>
    </div>
  </section>
</template>
