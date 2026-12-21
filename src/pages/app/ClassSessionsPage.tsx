import { useSearchParams } from 'react-router-dom'

import { ClassSessionsWeekPage } from './ClassSessionsWeekPage'
import './class-sessions-week.css'

export default function ClassSessionsPage() {
  const [params] = useSearchParams()
  return <ClassSessionsWeekPage mode={params.get('view') === 'day' ? 'day' : 'week'} />
}
