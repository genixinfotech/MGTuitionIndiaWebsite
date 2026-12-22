import { createContext, useContext } from 'react'

export type DashboardCounts = Partial<Record<string, number>>

export const DashboardCountsContext = createContext<{
  counts: DashboardCounts
  refresh: () => void
}>({ counts: {}, refresh: () => {} })

export function useDashboardCounts() {
  return useContext(DashboardCountsContext)
}
