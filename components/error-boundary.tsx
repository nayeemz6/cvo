'use client'

import { useEffect } from 'react'
import { AlertCircle } from 'lucide-react'

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex items-center justify-center min-h-screen bg-background">
      <div className="max-w-md w-full mx-auto p-6">
        <div className="flex justify-center mb-4">
          <AlertCircle className="w-12 h-12 text-accent" />
        </div>
        <h2 className="text-2xl font-bold text-center mb-2">Something went wrong!</h2>
        <p className="text-muted-foreground text-center mb-6">
          An unexpected error occurred. Please try again.
        </p>
        <button
          onClick={reset}
          className="w-full bg-primary text-primary-foreground py-2 px-4 rounded-lg font-medium hover:opacity-90 transition-opacity"
        >
          Try again
        </button>
      </div>
    </div>
  )
}
