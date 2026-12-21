import { useQuery } from '@tanstack/react-query'

import type { DataTableState } from '@/components/data-table'
import type { Booking } from '@/types/booking'
import { getBookingsRequest } from './api'
import { bookingsQueryKeys } from './query-keys'

export function usePendingBookingsCount(customerId: string | null | undefined, locationId?: string | null, enabled = true) {
  return useQuery({
    queryKey: [...bookingsQueryKeys.all, 'home', 'pending-approval-count', customerId, locationId],
    queryFn: async () => {
      const state: DataTableState<Booking> = {
        pagination: { pageIndex: 0, pageSize: 1 },
        sorting: [],
        search: '',
        filters: {},
      }
      const result = await getBookingsRequest(state, {
        customerId: [customerId!],
        status: ['PENDING_APPROVAL'],
        ...(locationId ? { locationId: [locationId] } : {}),
      })
      return result.count
    },
    enabled: enabled && Boolean(customerId),
    staleTime: 0,
    refetchOnMount: 'always',
  })
}
