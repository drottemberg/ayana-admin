import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { useConnect } from '@/features/app/use-connect'
import { getCoachProfileRequest } from '@/features/coaches/api'
import { coachesQueryKeys } from '@/features/coaches/query-keys'
import { MyCoachProfileDrawer } from '@/features/coaches/MyCoachProfileDrawer'

export default function CoachProfileSettingsPage() {
  const { session } = useConnect()
  const customerId = session?.currentOrganization?.id
  const userId = session?.user.id
  const [open, setOpen] = useState(false)
  const query = useQuery({ queryKey: [...coachesQueryKeys.all, 'profile', customerId, userId], queryFn: () => getCoachProfileRequest(customerId!, String(userId)), enabled: Boolean(customerId && userId) })
  return <><PageHeader title="Coach profile" subtitle="Edit how your profile appears to members." /><div className="space-y-4 p-4 md:p-6">{query.isLoading && <p>Loading coach profile…</p>}{query.isError && <p role="alert">Could not load coach profile.</p>}{query.data && <div className="max-w-2xl space-y-3 rounded-2xl border bg-card p-5"><h2 className="text-xl font-semibold">{query.data.coachName}</h2><p>{query.data.bio || 'No biography yet.'}</p><p className="text-muted-foreground">{query.data.specialties.join(', ') || 'No specialties yet.'}</p><Button onClick={() => setOpen(true)}>Edit coach profile</Button></div>}{query.data && <MyCoachProfileDrawer customerId={customerId!} profile={query.data} open={open} onOpenChange={setOpen} />}</div></>
}
