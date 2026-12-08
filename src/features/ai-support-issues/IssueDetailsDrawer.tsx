import { useQuery } from '@tanstack/react-query'
import { AppDrawer } from '@/components/app/AppDrawer'
import { getAiSupportIssueRequest } from './api'
import { aiSupportIssueQueryKeys } from './query-keys'

export function IssueDetailsDrawer({ issueId, onOpenChange }: { issueId: string | null; onOpenChange: (open: boolean) => void }) {
  const query = useQuery({
    queryKey: issueId ? aiSupportIssueQueryKeys.detail(issueId) : [...aiSupportIssueQueryKeys.all, 'closed'],
    queryFn: () => getAiSupportIssueRequest(issueId!),
    enabled: Boolean(issueId),
  })
  const issue = query.data

  return <AppDrawer open={Boolean(issueId)} onOpenChange={onOpenChange} title={issue?.summary ?? 'AI support issue'}
    contentClassName="data-[vaul-drawer-direction=right]:w-full data-[vaul-drawer-direction=right]:sm:max-w-xl">
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm">
      {query.isLoading && <p className="text-muted-foreground">Loading issue details…</p>}
      {query.isError && <p className="text-destructive">Could not load this issue.</p>}
      {issue && <>
        <p className="text-muted-foreground">{new Date(issue.createdAt).toLocaleString()} · {issue.status.replaceAll('_', ' ')} · {issue.type.replaceAll('_', ' ')}</p>
        <p><strong>Channel:</strong> {issue.channel ?? 'Unknown'} · {issue.appContext}</p>
        <p><strong>Customer:</strong> {issue.customerName ?? '—'}{issue.locationName ? ` · ${issue.locationName}` : ''}</p>
        <section className="space-y-2"><h3 className="font-semibold">Original message</h3><pre className="whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-3 font-sans">{issue.userInput || '—'}</pre></section>
        <section className="space-y-2"><h3 className="font-semibold">Agent response</h3><pre className="whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-3 font-sans">{issue.assistantResponse || '—'}</pre></section>
        {issue.failureMessage && <section className="space-y-2"><h3 className="font-semibold">Failure</h3><pre className="whitespace-pre-wrap break-words rounded-lg border bg-muted/40 p-3 font-sans">{issue.failureMessage}</pre></section>}
        <IssueData title="Tool calls and results" value={issue.toolTrace} />
        <IssueData title="Conversation history" value={issue.conversation} />
        <IssueData title="Agent context" value={issue.diagnosticContext} />
        <section className="space-y-2"><h3 className="font-semibold">Resolution</h3><p className="whitespace-pre-wrap break-words">{issue.resolution || 'No resolution recorded.'}</p></section>
        <section className="space-y-3"><h3 className="font-semibold">Activity</h3>
          {issue.activities.length ? issue.activities.map((activity) => <div key={activity.id} className="border-l-2 pl-3">
            <p className="font-medium">{activity.type.replaceAll('_', ' ')} · {activity.author ? `${activity.author.firstName} ${activity.author.lastName}` : 'System'}</p>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{activity.content || [activity.fromValue, activity.toValue].filter(Boolean).join(' → ')}</p>
            <p className="text-xs text-muted-foreground">{new Date(activity.createdAt).toLocaleString()}</p>
          </div>) : <p className="text-muted-foreground">No activity yet.</p>}
        </section>
      </>}
    </div>
  </AppDrawer>
}

function IssueData({ title, value }: { title: string; value: unknown }) {
  return <details className="rounded-lg border"><summary className="cursor-pointer px-3 py-2 font-semibold">{title}</summary>
    <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words border-t bg-muted/30 p-3 text-xs">{JSON.stringify(value ?? [], null, 2)}</pre>
  </details>
}
