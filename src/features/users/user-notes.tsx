import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { AppDrawer } from '@/components/app/AppDrawer'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api-client'
import { toDataTableResult, type ApiListResult } from '@/lib/api-types'
import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { Link } from 'react-router-dom'

export type UserNote = {
  id: string
  subjectUserId: string
  authorUserId: string
  body: string
  occurredAt: string
  createdAt: string
  updatedAt: string
  authorUser: { id: string; firstName: string; lastName: string }
}

const notesPath = (userId: string) => `/users/${encodeURIComponent(userId)}/notes`

export async function getUserNotes(userId: string, state: DataTableState<UserNote>): Promise<DataTableAsyncResult<UserNote>> {
  const params = new URLSearchParams({ page: String(state.pagination.pageIndex + 1), limit: String(state.pagination.pageSize) })
  return toDataTableResult(await apiClient.get<ApiListResult<UserNote>>(`${notesPath(userId)}?${params}`))
}

export function UserNotesListDrawer({ userId, userName, open, onOpenChange }: {
  userId: string
  userName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [notes, setNotes] = useState<UserNote[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setNotes([])
    setTotal(0)
    setPage(0)
    setError('')
  }, [open, userId])

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    void apiClient.get<ApiListResult<UserNote>>(`${notesPath(userId)}?page=${page + 1}&limit=20`)
      .then((result) => {
        if (!active) return
        setNotes((current) => page === 0 ? result.items : [...current, ...result.items])
        setTotal(result.total)
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load notes.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open, page, userId])

  return <AppDrawer open={open} onOpenChange={onOpenChange} title={`Notes · ${userName}`}>
    <div className="space-y-4 overflow-y-auto p-5">
      {notes.map((note) => <article key={note.id} className="space-y-2 rounded-lg border p-4">
        <p className="text-xs text-muted-foreground">{new Date(note.occurredAt).toLocaleString()} · {note.authorUser.firstName} {note.authorUser.lastName}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
      </article>)}
      {loading ? <p className="text-sm text-muted-foreground">Loading notes…</p> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && !total ? <p className="text-sm text-muted-foreground">No notes for this user.</p> : null}
      {notes.length < total ? <Button type="button" variant="outline" disabled={loading} onClick={() => setPage((value) => value + 1)}>Load more</Button> : null}
      <div className="flex justify-end"><Link className="text-sm underline" to={`/users/${userId}#module-notes`} onClick={() => onOpenChange(false)}>Open user details</Link></div>
    </div>
  </AppDrawer>
}

function localDateTime(value: string): string {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export function UserNoteDrawer({ userId, note, open, readOnly = false, onOpenChange, onSaved }: {
  userId: string
  note: UserNote | null
  open: boolean
  readOnly?: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const [body, setBody] = useState('')
  const [occurredAt, setOccurredAt] = useState(() => localDateTime(new Date().toISOString()))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setBody(note?.body ?? '')
    setOccurredAt(localDateTime(note?.occurredAt ?? new Date().toISOString()))
  }, [open, note])

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!body.trim() || !occurredAt) return
    setSaving(true)
    try {
      const payload = { body: body.trim(), occurredAt: new Date(occurredAt).toISOString() }
      if (note) await apiClient.patch(`${notesPath(userId)}/${encodeURIComponent(note.id)}`, payload)
      else await apiClient.post(notesPath(userId), payload)
      toast.success(note ? 'Note updated.' : 'Note created.')
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save note.')
    } finally {
      setSaving(false)
    }
  }

  return <AppDrawer open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next) }} title={readOnly ? 'Note' : note ? 'Edit note' : 'Add note'}>
    {readOnly && note ? <div className="space-y-5 p-5">
      <p className="text-sm text-muted-foreground">{new Date(note.occurredAt).toLocaleString()} · Written by {note.authorUser.firstName} {note.authorUser.lastName}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
      <div className="flex justify-end"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button></div>
    </div> :
    <form className="space-y-5 p-5" onSubmit={(event) => void save(event)}>
      <label className="block space-y-2 text-sm font-medium">Date and time
        <input className="w-full rounded-md border bg-background px-3 py-2" type="datetime-local" required value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} />
      </label>
      <label className="block space-y-2 text-sm font-medium">Note
        <textarea className="min-h-40 w-full rounded-md border bg-background px-3 py-2" required maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} />
      </label>
      {note && <p className="text-xs text-muted-foreground">Written by {note.authorUser.firstName} {note.authorUser.lastName}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button type="submit" disabled={saving || !body.trim() || !occurredAt} loading={saving}>Save note</Button>
      </div>
    </form>}
  </AppDrawer>
}
