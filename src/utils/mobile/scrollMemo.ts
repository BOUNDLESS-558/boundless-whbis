// @ts-nocheck — 纯 JS 语义（无类型标注）：与现有 utils 保持一致
// ─────────────────────────────────────────────────────────────
// mobile/scrollMemo.ts — 页面 / 面板滚动位置记忆
//   给滚动容器绑定后：进入时恢复上次 scrollTop，滚动时防抖写入本机存储。
// ─────────────────────────────────────────────────────────────
export function bindScrollMemo(el, key) {
  if (!el || typeof el.addEventListener !== 'function') return () => {}
  // 1) 进入时恢复
  try {
    const saved = Number(uni.getStorageSync(key) || 0)
    if (isFinite(saved) && saved > 0) {
      // 等一帧，避免列表还没渲染出来时 scrollTop 被重置
      setTimeout(() => { try { el.scrollTop = saved } catch (e) { /* 忽略 */ } }, 80)
    }
  } catch (e) { /* 忽略 */ }
  // 2) 滚动时防抖保存
  let timer = null
  const onScroll = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      try { uni.setStorageSync(key, String(Math.round(el.scrollTop || 0))) } catch (e) { /* 忽略 */ }
    }, 200)
  }
  el.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    clearTimeout(timer)
    try { el.removeEventListener('scroll', onScroll) } catch (e) { /* 忽略 */ }
  }
}

// 取组件的真实 DOM 节点（兼容 uni-app 的 $el 包装）
export function elOf(ref) {
  if (!ref) return null
  return ref.$el || ref
}
