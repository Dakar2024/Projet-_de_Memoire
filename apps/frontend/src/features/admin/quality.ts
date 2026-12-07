/** Success rate from which the assistant is considered healthy (rule fixed before any measurement). */
export const HEALTHY_SUCCESS_RATE = 0.95
/** Below this success rate one question in five fails: the service is degraded. */
export const DEGRADED_SUCCESS_RATE = 0.8

export type ServiceLevel = 'idle' | 'healthy' | 'watch' | 'degraded'

/** No request means nothing to judge: never show a 0 % success rate as an outage. */
export function serviceLevel(requests: number, successRate: number): ServiceLevel {
  if (requests === 0) return 'idle'
  if (successRate >= HEALTHY_SUCCESS_RATE) return 'healthy'
  return successRate >= DEGRADED_SUCCESS_RATE ? 'watch' : 'degraded'
}
