import { publicPortal } from '@/lib/public-portal'
import { lazy, Suspense } from 'react'
import { RouterProvider } from 'react-router-dom'
import { router } from '@/routes/routes'

const StorefrontApp = lazy(() => import('@/features/storefront/StorefrontPage').then((module) => ({ default: module.StorefrontApp })))
const BookingPortalApp = lazy(() => import('@/features/booking-portal/BookingPortalPage').then((module) => ({ default: module.BookingPortalApp })))

function App() {
  if (publicPortal === 'storefront') {
    return <Suspense fallback={<div className="store-loading">Ouverture de la boutique…</div>}><StorefrontApp /></Suspense>
  }
  if (publicPortal === 'booking') {
    return <Suspense fallback={<div className="booking-loading" role="status"><span className="booking-spinner" /></div>}><BookingPortalApp /></Suspense>
  }
  return <RouterProvider router={router} />
}

export default App
