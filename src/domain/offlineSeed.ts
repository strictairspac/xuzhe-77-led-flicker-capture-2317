import type { IncomingMeasurement } from './offline'

// 构造逐行亮度读数；spread 为最大-最小行亮度差（峰谷差，百分点）
function levels(rows: number, low: number, high: number): number[] {
  const span = high - low
  return Array.from({ length: rows }, (_, index) => {
    const wave = (Math.sin(index / rows * Math.PI * 6) + 1) / 2
    return Math.round((low + span * wave) * 10) / 10
  })
}

function iso(base: number, offsetMinutes: number) {
  return new Date(base - offsetMinutes * 60_000).toISOString()
}

// 第一批：两位摄影员离线带回，乱序交接（先收到拍摄更晚的记录），含一次中断重试。
export function firstBatch(now: number): IncomingMeasurement[] {
  return [
    {
      // 与稍后的 OM-2401 同牌同档，但这份拍摄更晚、先被带回：合并时按拍摄时间取这份最新实测
      measurementId: 'OM-2403',
      itemId: 'LF01', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 11, 89), capturedAt: iso(now, 30), operator: '摄影员·甲',
    },
    {
      // LF01 入口灯签 · 动作快门档：峰谷差远超 10 个百分点（已知坏片），拍摄更早却晚到
      measurementId: 'OM-2401',
      itemId: 'LF01', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 14, 86), capturedAt: iso(now, 42), operator: '摄影员·甲',
    },
    {
      // 同牌全周期档：峰谷差收敛到限内，说明换档可救，但坏片事实已在动作档成立
      measurementId: 'OM-2402',
      itemId: 'LF01', shutter: 10, readout: 1, rows: 24,
      levels: levels(24, 38, 45), capturedAt: iso(now, 40), operator: '摄影员·乙',
    },
    {
      // 传输中断后的重试，编号与 OM-2403 相同：幂等接收，不重复占用名额
      measurementId: 'OM-2403',
      itemId: 'LF01', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 11, 89), capturedAt: iso(now, 30), operator: '摄影员·甲',
    },
    {
      // 尾厅主牌 · 动作快门档：峰谷差在限内，但主牌漏拍风险并未消除
      measurementId: 'OM-2404',
      itemId: 'LF04', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 60, 68), capturedAt: iso(now, 26), operator: '摄影员·乙',
    },
    {
      measurementId: 'OM-2405',
      itemId: 'LF04', shutter: 10, readout: 1, rows: 24,
      levels: levels(24, 62, 67), capturedAt: iso(now, 24), operator: '摄影员·甲',
    },
  ]
}

// 第二批：开拍后才回到交接台的离线复测——晚到的测量留给下次交接。
export function secondBatch(now: number): IncomingMeasurement[] {
  return [
    {
      // 尾厅主牌复测在开拍后确认超限，但安排已锁定，只能排队
      measurementId: 'OM-2501',
      itemId: 'LF04', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 18, 72), capturedAt: iso(now, 8), operator: '摄影员·乙',
    },
    {
      // 边廊索引牌的迟到读数，同样进入下次交接队列
      measurementId: 'OM-2502',
      itemId: 'LF02', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 22, 58), capturedAt: iso(now, 6), operator: '摄影员·甲',
    },
    {
      // 开拍后网络恢复，重传开拍前的旧测量：命中幂等键，不进迟到队列
      measurementId: 'OM-2404',
      itemId: 'LF04', shutter: 2, readout: 1, rows: 24,
      levels: levels(24, 60, 68), capturedAt: iso(now, 26), operator: '摄影员·乙',
    },
  ]
}
