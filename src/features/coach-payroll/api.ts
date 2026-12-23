import { apiClient } from '@/lib/api-client'

export type PayrollLine = {
  sessionId: string
  startsAt: string
  timezone: string
  locationName: string
  className: string
  attendedCount: number
  ruleId: string
  amount: number
  currency: string
  payBasis: string
}
export type InvoiceLine = { date: string | null; time: string | null; description: string; attendees: number | null; amount: number }
export type PayrollRow = {
  coachId: string
  coachName: string
  email: string | null
  payModel: 'FIXED' | 'TIERED' | 'MIXED' | null
  sessions: number
  unpricedSessionCount: number
  attendees: number
  calculatedAmount: number
  baseAmount: number
  adjustmentAmount: number
  adjustments: { sourcePeriod: string; amount: number; reason: string }[]
  approvedAmount: number | null
  postApprovalDelta: number
  invoiceAmount: number | null
  invoiceNumber: string | null
  invoiceFileName: string | null
  hasInvoice: boolean
  extractionStatus: 'PENDING' | 'READY' | 'FAILED' | null
  extractionError: string | null
  invoiceCurrency: string | null
  invoiceAnalysis: { summary: string; findings: string[] } | null
  status: 'OPEN' | 'APPROVED' | 'PAID'
  approvedAt: string | null
  paidAt: string | null
  paymentReference: string | null
  approvalNote: string | null
  difference: number | null
  reconciliation: { matched: number; invoiceLineCount: number; unmatched: number[]; unmatchedSessions: string[]; reviewMatches: number; matches: { invoiceIndex: number; sessionId: string; confidence: 'EXACT' | 'REVIEW' }[] }
  currency: string
}
export type PayrollDetail = PayrollRow & { lines: PayrollLine[]; unpricedSessions: { sessionId: string; startsAt: string; timezone: string; className: string; locationName: string }[]; cancelledSessions: { sessionId: string; startsAt: string; timezone: string; className: string; locationName: string; status: 'CANCELLED' }[]; invoiceLines: InvoiceLine[]; actions: { id: string; kind: 'APPROVED' | 'PAID' | 'REOPENED'; actorId: string; amount: number | null; note: string | null; createdAt: string }[] }
export type PayrollList = { period: string; rows: PayrollRow[]; summary: { total: number; coaches: number; unpricedSessions: number; invoicesReceived: number; matched: number; toReview: number } }
export type CoachHomeSummary = { period: string; currency: string; earnings: number; unpricedSessionCount: number; sessionsTaught: number; attendees: number; occupancy: number; nextClass: null | { id: string; name: string; startTime: string; endTime: string; locationName: string; bookedCount: number; capacity: number } }
export const getMyCoachHomeSummary = (customerId: string, period: string) => apiClient.get<CoachHomeSummary>('/coach-payroll/me/summary', { params: { period }, headers: { 'x-org-id': customerId } })
export const getMyCoachPayroll = (customerId: string, period: string) => apiClient.get<PayrollDetail | null>('/coach-payroll/me', { params: { period }, headers: { 'x-org-id': customerId } })

const params = (customerId: string, period: string) => ({ params: { customerId, period }, headers: { 'x-org-id': customerId } })
const url = (coachId: string) => `/coach-payroll/${encodeURIComponent(coachId)}`

export const listCoachPayroll = (customerId: string, period: string) => apiClient.get<PayrollList>('/coach-payroll', params(customerId, period))
export const recalculateCoachPayroll = (customerId: string, period: string) => apiClient.post<PayrollList>('/coach-payroll/recalculate', {}, params(customerId, period))
export const getCoachPayroll = (customerId: string, period: string, coachId: string) => apiClient.get<PayrollDetail>(url(coachId), params(customerId, period))
export const emailCoachPayroll = (customerId: string, period: string, coachId: string) => apiClient.post<{ sent: boolean; email: string }>(`${url(coachId)}/email`, {}, params(customerId, period))
export const emailCoachPayrollCorrection = (customerId: string, period: string, coachId: string) => apiClient.post<{ sent: boolean; email: string }>(`${url(coachId)}/email-correction`, {}, params(customerId, period))
export const uploadCoachInvoice = (customerId: string, period: string, coachId: string, file: File) => {
  const data = new FormData()
  data.append('file', file)
  return apiClient.post<PayrollDetail>(`${url(coachId)}/invoice`, data, params(customerId, period))
}
export const getCoachInvoice = (customerId: string, period: string, coachId: string) => apiClient.get<Blob>(`${url(coachId)}/invoice`, { ...params(customerId, period), responseType: 'blob' })
export const reconcileCoachInvoice = (customerId: string, period: string, coachId: string) => apiClient.post<PayrollDetail>(`${url(coachId)}/reconcile`, {}, params(customerId, period))
export const approveCoachPayroll = (customerId: string, period: string, coachId: string, note: string, amountSource: 'CALCULATED' | 'INVOICE' = 'CALCULATED') => apiClient.post<PayrollDetail>(`${url(coachId)}/approve`, { note, amountSource }, params(customerId, period))
export const payCoachPayroll = (customerId: string, period: string, coachId: string, reference: string | undefined, paidAt: string) => apiClient.post<PayrollDetail>(`${url(coachId)}/pay`, { reference, paidAt }, params(customerId, period))
export const payCoachPayrollWithoutInvoice = (customerId: string, period: string, coachId: string, paidAt: string) => apiClient.post<PayrollDetail>(`${url(coachId)}/pay-without-invoice`, { paidAt }, params(customerId, period))
export const reopenCoachPayroll = (customerId: string, period: string, coachId: string) => apiClient.post<PayrollDetail>(`${url(coachId)}/reopen`, {}, params(customerId, period))
