'use client'

import Link from 'next/link'
import { Edit2, Trash2 } from 'lucide-react'

interface Column<T> {
  key: keyof T
  label: string
  render?: (value: any, item: T) => React.ReactNode
}

interface AdminTableProps<T extends { id: string }> {
  data: T[]
  columns: Column<T>[]
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  editHref?: (id: string) => string
}

export function AdminTable<T extends { id: string }>({
  data,
  columns,
  onEdit,
  onDelete,
  editHref,
}: AdminTableProps<T>) {
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <table className="w-full">
        <thead className="bg-secondary border-b border-border">
          <tr>
            {columns.map((column) => (
              <th
                key={String(column.key)}
                className="px-6 py-3 text-left text-sm font-semibold text-foreground"
              >
                {column.label}
              </th>
            ))}
            <th className="px-6 py-3 text-left text-sm font-semibold text-foreground">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + 1}
                className="px-6 py-8 text-center text-muted-foreground"
              >
                No items found
              </td>
            </tr>
          ) : (
            data.map((item) => (
              <tr key={item.id} className="hover:bg-secondary transition-colors">
                {columns.map((column) => (
                  <td
                    key={String(column.key)}
                    className="px-6 py-3 text-sm text-foreground"
                  >
                    {column.render
                      ? column.render(item[column.key], item)
                      : String(item[column.key])}
                  </td>
                ))}
                <td className="px-6 py-3">
                  <div className="flex items-center gap-2">
                    {editHref ? (
                      <Link
                        href={editHref(item.id)}
                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </Link>
                    ) : (
                      <button
                        onClick={() => onEdit(item.id)}
                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (
                          confirm('Are you sure you want to delete this item?')
                        ) {
                          onDelete(item.id)
                        }
                      }}
                      className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
