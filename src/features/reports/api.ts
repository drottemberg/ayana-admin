import { apiClient } from '@/lib/api-client'

export type ReportLocation = { id: string; name: string; customerId: string; customerName?: string }
export type SalesVatBucket = {
  currency: string
  vatRate: number
  gross: number
  net: number
  vat: number
  transactionCount: number
}
export type SalesReportTotal = { currency: string; gross: number; net: number; vat: number; unallocatedGross: number; stripeFees: number; netAfterStripeFees: number }
export type SalesReportEntry = {
  id: string
  date: string
  type: 'SALE' | 'REFUND' | 'STRIPE_FEE'
  amount: number
  currency: string
  orderId: string | null
  orderCode: string | null
  userId: string | null
  customerName: string | null
  locationId: string
  locationName: string
  vatAllocated: boolean
  legacy?: boolean
}
export type SalesReport = {
  from: string
  to: string
  totals: SalesReportTotal[]
  vatBreakdown: SalesVatBucket[]
  partnerRevenue: Array<{ currency: string; gross: number; net: number; vat: number; outstanding: number; paid: number; egymConfigured: number; classPassReported: number; count: number; totalEstimatedWithDirect: number }>
  entries: SalesReportEntry[]
  pagination: { page: number; limit: number; total: number; pageCount: number }
  unallocated: Array<{ currency: string; gross: number }>
  stripeFeeSyncFailures?: number
  note: string
}

export type DashboardPeriod = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'LAST_WEEK' | 'LAST_7_DAYS' | 'LAST_30_DAYS' | 'MONTH_TO_DATE' | 'LAST_MONTH'
export type DashboardOverview = {
  period: DashboardPeriod
  periodLabel: string
  current: { from: string; to: string }
  comparison: { from: string; to: string; label: string }
  revenue: Array<{ currency: string; current: number; previous: number }>
  partnerRevenue: Array<{ currency: string; current: number; previous: number }>
  partnerRevenueByIntegration: Array<{ integrationId: string; name: string; provider: string; currency: string; current: number; previous: number }>
  bookings: { current: number; previous: number }
  occupancy: {
    current: { booked: number; capacity: number; rate: number | null }
    previous: { booked: number; capacity: number; rate: number | null }
  }
  activeMembers: { current: number; previous: number }
  currencyBasis: string
}

export function getSalesReportLocationsRequest(customerId?: string) {
  return apiClient.get<ReportLocation[]>('/reports/sales/locations', {
    params: customerId ? { customerId } : undefined,
  })
}

export function getSalesReportRequest(filters: { from: string; to: string; customerId?: string; locationId?: string; page?: number; limit?: number; search?: string }) {
  return apiClient.get<SalesReport>('/reports/sales', { params: filters })
}

export function getDashboardOverviewRequest(filters: { period?: DashboardPeriod; customerId?: string; locationId?: string } = {}) {
  return apiClient.get<DashboardOverview>('/reports/overview', { params: filters })
}
