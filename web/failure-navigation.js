/** 失败游标独立于播放时间；失效令牌防止旧会话/旧定位的响应落地。 */
export function createFailureNavigation(request, onChange = () => {}) {
  let revision = 0
  let value = { count: 0, index: null, seq: null, busy: false, previous: false, next: false }
  const publish = () => onChange({ ...value })
  const reset = (count = value.count) => {
    revision++
    value = { count, index: null, seq: null, busy: false, previous: false, next: count > 0 }
    publish()
  }
  return {
    get state() { return { ...value } },
    reset,
    context(seq, position) {
      revision++
      value = { ...value, index: null, seq, busy: false, previous: !!position?.previous, next: !!position?.next }
      publish()
    },
    refresh(count, rebuild = false) {
      if (rebuild || count === 0 || (value.index !== null && value.index >= count)) return reset(count)
      revision++
      const grew = count > value.count
      value = { ...value, count, busy: false, next: value.index !== null ? value.index < count - 1 : grew || value.next }
      publish()
    },
    async navigate(direction) {
      if (value.busy || value.count === 0 ||
          (direction === 'previous' && !value.previous) || (direction === 'next' && !value.next)) return null
      const action = value.seq === null ? 'first' : direction
      const query = `direction=${action}${action === 'first' ? '' : `&seq=${value.seq}`}`
      const mine = ++revision
      value = { ...value, busy: true }
      publish()
      try {
        const result = await request(`api/failures?${query}`)
        if (mine !== revision) return null
        if (result.event) {
          value = {
            count: result.count, index: result.index, seq: result.event.seq, busy: false,
            previous: result.index > 0, next: result.index < result.count - 1,
          }
        } else {
          value = { ...value, count: result.count, busy: false }
          if (result.count === 0) value = { ...value, index: null, seq: null, previous: false, next: false }
          else if (action !== 'first') value[action] = false
        }
        publish()
        return result.event
      } catch (error) {
        if (mine !== revision) return null
        throw error
      } finally {
        if (mine === revision && value.busy) {
          value = { ...value, busy: false }
          publish()
        }
      }
    },
  }
}
