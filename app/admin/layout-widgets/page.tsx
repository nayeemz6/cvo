'use client'

import { useEffect, useState } from 'react'
import { collection, doc, getDocs, query, setDoc, Timestamp } from 'firebase/firestore'
import { toast } from 'sonner'
import { db } from '@/lib/firebase'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { LAYOUT_WIDGETS, LAYOUT_WIDGET_IDS, type LayoutWidgetConfig } from '@/lib/layout-widgets'

const PAGES = ['Blog Detail', 'Job Detail']

export default function LayoutWidgetsPage() {
  const [widgets, setWidgets] = useState<Record<string, LayoutWidgetConfig>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchWidgets()
  }, [])

  const fetchWidgets = async () => {
    try {
      const snapshot = await getDocs(query(collection(db, 'layout_widgets')))
      const widgetMap: Record<string, LayoutWidgetConfig> = Object.fromEntries(
        LAYOUT_WIDGETS.map((widget) => [widget.id, widget])
      )

      snapshot.forEach((widgetDoc) => {
        if (!LAYOUT_WIDGET_IDS.has(widgetDoc.id)) return

        widgetMap[widgetDoc.id] = {
          ...widgetMap[widgetDoc.id],
          ...(widgetDoc.data() as LayoutWidgetConfig),
        }
      })

      setWidgets(widgetMap)
    } catch (error) {
      console.error('Error fetching layout widgets:', error)
      toast.error('Failed to load sidebar widgets')
    } finally {
      setLoading(false)
    }
  }

  const initializeWidgets = async () => {
    try {
      for (const widget of LAYOUT_WIDGETS) {
        await setDoc(
          doc(db, 'layout_widgets', widget.id),
          {
            ...widget,
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        )
      }

      await fetchWidgets()
      toast.success('Sidebar widgets initialized')
    } catch (error) {
      console.error('Error initializing layout widgets:', error)
      toast.error('Failed to initialize sidebar widgets')
    }
  }

  const toggleWidget = async (id: string, active: boolean) => {
    try {
      const baseWidget = LAYOUT_WIDGETS.find((widget) => widget.id === id)
      await setDoc(doc(db, 'layout_widgets', id), {
        ...baseWidget,
        active,
        updatedAt: Timestamp.now(),
      }, { merge: true })

      setWidgets((prev) => ({
        ...prev,
        [id]: { ...prev[id], active },
      }))

      toast.success('Sidebar widget updated')
    } catch (error) {
      console.error('Error updating layout widget:', error)
      toast.error('Failed to update sidebar widget')
    }
  }

  const getWidgetsByPage = (page: string) => {
    return Object.values(widgets).filter((widget) => widget.page === page)
  }

  const stats = {
    total: Object.values(widgets).length,
    active: Object.values(widgets).filter((widget) => widget.active).length,
    inactive: Object.values(widgets).filter((widget) => !widget.active).length,
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 bg-muted rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-28 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-serif text-3xl font-bold text-foreground">Sidebar Widgets</h1>
          <p className="mt-2 text-muted-foreground">
            Control related category, tag, and subcategory sections for blog and job detail sidebars.
          </p>
        </div>
        <Button onClick={initializeWidgets}>Initialize Sidebar Widgets</Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-6">
          <div className="text-3xl font-bold text-foreground">{stats.total}</div>
          <p className="mt-1 text-sm text-muted-foreground">Total Widgets</p>
        </Card>
        <Card className="p-6">
          <div className="flex items-center gap-3">
            <div className="text-3xl font-bold text-primary">{stats.active}</div>
            <Badge>Active</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Visible on frontend</p>
        </Card>
        <Card className="p-6">
          <div className="flex items-center gap-3">
            <div className="text-3xl font-bold text-muted-foreground">{stats.inactive}</div>
            <Badge variant="outline">Inactive</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Hidden from frontend</p>
        </Card>
      </div>

      <div className="space-y-8">
        {PAGES.map((page) => (
          <div key={page} className="space-y-4">
            <div>
              <h2 className="font-serif text-2xl font-bold text-foreground">{page}</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {getWidgetsByPage(page).map((widget) => (
                <Card key={widget.id} className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2">
                      <h3 className="font-semibold text-foreground">{widget.label}</h3>
                      <p className="text-sm text-muted-foreground">{widget.description}</p>
                      <p className="font-mono text-xs text-muted-foreground">{widget.id}</p>
                    </div>
                    <Badge variant={widget.active ? 'default' : 'outline'}>
                      {widget.active ? 'On' : 'Off'}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">Visible on frontend</p>
                      <p className="text-xs text-muted-foreground">
                        Turn this off any time without removing the layout code.
                      </p>
                    </div>
                    <Switch
                      checked={widget.active}
                      onCheckedChange={(checked) => toggleWidget(widget.id, checked)}
                    />
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
