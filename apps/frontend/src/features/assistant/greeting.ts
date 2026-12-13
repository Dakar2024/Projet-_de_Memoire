/** "Bonsoir" from 18:00 until 05:00, the usual French switch; "Bonjour" the rest of the day. */
const EVENING_FROM_HOUR = 18
const MORNING_FROM_HOUR = 5

export type GreetingPeriod = 'day' | 'evening'

export function greetingPeriod(hour: number): GreetingPeriod {
  return hour >= EVENING_FROM_HOUR || hour < MORNING_FROM_HOUR ? 'evening' : 'day'
}
