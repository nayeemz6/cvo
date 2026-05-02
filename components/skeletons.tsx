'use client'

export function TableSkeleton() {
  return (
    <div className="w-full space-y-4">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="flex items-center space-x-4 p-4 border border-border rounded-lg">
          <div className="w-4 h-4 bg-muted rounded animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-muted rounded w-1/3 animate-pulse" />
            <div className="h-3 bg-muted rounded w-1/4 animate-pulse" />
          </div>
          <div className="h-4 bg-muted rounded w-1/6 animate-pulse" />
        </div>
      ))}
    </div>
  )
}

export function FormSkeleton() {
  return (
    <div className="space-y-6">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 bg-muted rounded w-1/4 animate-pulse" />
          <div className="h-10 bg-muted rounded animate-pulse" />
        </div>
      ))}
      <div className="h-10 bg-muted rounded w-full animate-pulse" />
    </div>
  )
}

export function CardSkeleton() {
  return (
    <div className="border border-border rounded-lg p-6 space-y-4">
      <div className="h-6 bg-muted rounded w-1/2 animate-pulse" />
      <div className="space-y-2">
        <div className="h-4 bg-muted rounded animate-pulse" />
        <div className="h-4 bg-muted rounded w-5/6 animate-pulse" />
      </div>
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="border border-border rounded-lg p-4 space-y-2">
            <div className="h-4 bg-muted rounded w-1/2 animate-pulse" />
            <div className="h-8 bg-muted rounded animate-pulse" />
          </div>
        ))}
      </div>
      <div className="border border-border rounded-lg p-6">
        <div className="h-6 bg-muted rounded w-1/4 mb-4 animate-pulse" />
        <TableSkeleton />
      </div>
    </div>
  )
}
