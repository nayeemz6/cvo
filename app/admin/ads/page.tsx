'use client'

import { useEffect, useState } from 'react'
import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { db } from '@/lib/firebase'
import { toast } from 'sonner'

interface AdSlot {
  positionId: string
  label: string
  page: string
  size: string
  sizeLabel: string
  active: boolean
  adCode: string
  updatedAt: unknown
}

const AD_SLOTS: AdSlot[] = [
  { positionId: 'global-left-float', label: 'Left Floating Sidebar', page: 'All Pages', size: '160x600', sizeLabel: 'Wide Skyscraper', active: false, adCode: '', updatedAt: null },
  { positionId: 'global-right-float', label: 'Right Floating Sidebar', page: 'All Pages', size: '160x600', sizeLabel: 'Wide Skyscraper', active: false, adCode: '', updatedAt: null },
  { positionId: 'header-banner', label: 'Header Banner', page: 'All Pages', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'footer-banner', label: 'Footer Banner', page: 'All Pages', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'homepage-hero-bottom', label: 'Homepage Hero Bottom', page: 'Homepage', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'homepage-mid', label: 'Homepage Mid Section', page: 'Homepage', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'cvoptimizer-sidebar', label: 'CVOPTIMIZER Sidebar', page: 'CVOPTIMIZER', size: '160x600', sizeLabel: 'Wide Skyscraper', active: false, adCode: '', updatedAt: null },
  { positionId: 'cvoptimizer-results', label: 'CVOPTIMIZER Results', page: 'CVOPTIMIZER', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'ats-top', label: 'ATS Checker Top', page: 'ATS Checker', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'ats-results-bottom', label: 'ATS Results Bottom', page: 'ATS Checker', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'jobs-top', label: 'Jobs Page Top', page: 'Jobs List', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'jobs-inline', label: 'Jobs Inline (After 3rd)', page: 'Jobs List', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'jobs-sidebar-top', label: 'Jobs Sidebar Top', page: 'Jobs List', size: '300x250', sizeLabel: 'Medium Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'jobs-sidebar-mid', label: 'Jobs Sidebar Middle', page: 'Jobs List', size: '300x250', sizeLabel: 'Medium Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'job-detail-top', label: 'Job Detail Top', page: 'Job Detail', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'job-detail-sidebar', label: 'Job Detail Sidebar Top', page: 'Job Detail', size: '300x250', sizeLabel: 'Medium Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'blog-after-featured', label: 'Blog After Featured Post', page: 'Blog List', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
  { positionId: 'blog-inline', label: 'Blog Inline (After 3rd)', page: 'Blog List', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'blog-detail-after-intro', label: 'Blog Detail After Intro', page: 'Blog Detail', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'blog-detail-inline', label: 'Blog Detail Inline Content', page: 'Blog Detail', size: '336x280', sizeLabel: 'Large Rectangle', active: false, adCode: '', updatedAt: null },
  { positionId: 'blog-detail-end', label: 'Blog Detail End', page: 'Blog Detail', size: '728x90', sizeLabel: 'Leaderboard', active: false, adCode: '', updatedAt: null },
]

const PAGES = ['All', 'Homepage', 'CVOPTIMIZER', 'ATS Checker', 'Jobs', 'Job Detail', 'Blog List', 'Blog Detail']
const PAGE_FILTERS: Record<string, string[]> = {
  All: [],
  Homepage: ['Homepage'],
  CVOPTIMIZER: ['CVOPTIMIZER'],
  'ATS Checker': ['ATS Checker'],
  Jobs: ['Jobs List'],
  'Job Detail': ['Job Detail'],
  'Blog List': ['Blog List'],
  'Blog Detail': ['Blog Detail'],
}
const ACTIVE_SLOT_IDS = new Set(AD_SLOTS.map((slot) => slot.positionId))

const SIZE_MAP: Record<string, string> = {
  '728x90': 'Leaderboard',
  '336x280': 'Large Rectangle',
  '300x250': 'Medium Rectangle',
  '160x600': 'Wide Skyscraper',
  '970x90': 'Large Leaderboard',
  '250x250': 'Square',
}

export default function AdsManagerPage() {
  const [slots, setSlots] = useState<Record<string, AdSlot>>({})
  const [loading, setLoading] = useState(true)
  const [editingSlot, setEditingSlot] = useState<AdSlot | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [formData, setFormData] = useState<Partial<AdSlot>>({})
  const [savingSlot, setSavingSlot] = useState(false)
  const [turningAllOff, setTurningAllOff] = useState(false)
  const [turningAllOn, setTurningAllOn] = useState(false)

  useEffect(() => {
    void fetchSlots()
  }, [])

  const fetchSlots = async () => {
    try {
      const snapshot = await getDocs(query(collection(db, 'ads_config')))
      const slotsMap: Record<string, AdSlot> = Object.fromEntries(
        AD_SLOTS.map((slot) => [slot.positionId, slot])
      )

      snapshot.forEach((slotDoc) => {
        if (!ACTIVE_SLOT_IDS.has(slotDoc.id)) {
          return
        }

        slotsMap[slotDoc.id] = {
          ...slotsMap[slotDoc.id],
          ...(slotDoc.data() as AdSlot),
        }
      })

      setSlots(slotsMap)
    } catch (error) {
      console.error('[ads] Error fetching slots:', error)
      toast.error('Failed to load ad slots')
    } finally {
      setLoading(false)
    }
  }

  const initializeAllSlots = async () => {
    try {
      for (const slot of AD_SLOTS) {
        await setDoc(
          doc(db, 'ads_config', slot.positionId),
          {
            positionId: slot.positionId,
            label: slot.label,
            page: slot.page,
            size: slot.size,
            sizeLabel: slot.sizeLabel,
            active: false,
            adCode: '',
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        )
      }

      await fetchSlots()
      toast.success(`Initialized ${AD_SLOTS.length} ad slots`)
    } catch (error) {
      console.error('[ads] Error initializing slots:', error)
      toast.error('Failed to initialize slots')
    }
  }

  const turnAllSlotsOff = async () => {
    if (!confirm('Turn off every ad slot and disable global ad display? This keeps ad code saved but hides ads site-wide.')) {
      return
    }

    setTurningAllOff(true)

    try {
      const batch = writeBatch(db)

      AD_SLOTS.forEach((slot) => {
        batch.set(
          doc(db, 'ads_config', slot.positionId),
          {
            positionId: slot.positionId,
            label: slot.label,
            page: slot.page,
            size: slot.size,
            sizeLabel: slot.sizeLabel,
            active: false,
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        )
      })
      batch.set(
        doc(db, 'site_config', 'premium_settings'),
        {
          adsEnabled: false,
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      )

      await batch.commit()
      await fetchSlots()
      toast.success('All ads are now turned off site-wide')
    } catch (error) {
      console.error('[ads] Error turning all slots off:', error)
      toast.error('Failed to turn all ad slots off')
    } finally {
      setTurningAllOff(false)
    }
  }

  const turnAllSlotsOn = async () => {
    if (!confirm('Turn on every ad slot and enable global ad display? Slots without ad code will stay empty until code is added.')) {
      return
    }

    setTurningAllOn(true)

    try {
      const batch = writeBatch(db)

      AD_SLOTS.forEach((slot) => {
        batch.set(
          doc(db, 'ads_config', slot.positionId),
          {
            positionId: slot.positionId,
            label: slot.label,
            page: slot.page,
            size: slot.size,
            sizeLabel: slot.sizeLabel,
            active: true,
            updatedAt: Timestamp.now(),
          },
          { merge: true }
        )
      })
      batch.set(
        doc(db, 'site_config', 'premium_settings'),
        {
          adsEnabled: true,
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      )

      await batch.commit()
      await fetchSlots()
      toast.success('All ad slots are now turned on site-wide')
    } catch (error) {
      console.error('[ads] Error turning all slots on:', error)
      toast.error('Failed to turn all ad slots on')
    } finally {
      setTurningAllOn(false)
    }
  }

  const toggleSlotActive = async (positionId: string, newActive: boolean) => {
    try {
      await updateDoc(doc(db, 'ads_config', positionId), {
        active: newActive,
        updatedAt: Timestamp.now(),
      })

      setSlots((prev) => ({
        ...prev,
        [positionId]: { ...prev[positionId], active: newActive },
      }))
      toast.success('Slot updated')
    } catch (error) {
      console.error('[ads] Error updating slot:', error)
      toast.error('Failed to update slot')
    }
  }

  const openEditDrawer = (slot: AdSlot) => {
    setEditingSlot(slot)
    setFormData(slot)
    setIsDrawerOpen(true)
  }

  const saveSlot = async () => {
    if (!editingSlot) {
      return
    }

    setSavingSlot(true)
    try {
      await setDoc(
        doc(db, 'ads_config', editingSlot.positionId),
        {
          ...formData,
          updatedAt: Timestamp.now(),
        },
        { merge: true }
      )

      await fetchSlots()
      setIsDrawerOpen(false)
      toast.success('Ad slot saved successfully')
    } catch (error) {
      console.error('[ads] Error saving slot:', error)
      toast.error('Failed to save slot')
    } finally {
      setSavingSlot(false)
    }
  }

  const getStats = () => {
    const allSlots = Object.values(slots)

    return {
      total: allSlots.length,
      active: allSlots.filter((slot) => slot.active).length,
      inactive: allSlots.filter((slot) => !slot.active).length,
      hasCode: allSlots.filter((slot) => slot.active && slot.adCode).length,
    }
  }

  const getSlotsByPage = (page: string) => {
    if (page === 'All') {
      return Object.values(slots)
    }

    const allowedPages = PAGE_FILTERS[page] || [page]
    return Object.values(slots).filter((slot) => allowedPages.includes(slot.page))
  }

  const stats = getStats()

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-8 w-48 animate-pulse rounded bg-gray-200" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, index) => (
            <div key={index} className="h-32 animate-pulse rounded bg-gray-200" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl min-w-0 space-y-8 overflow-x-hidden">
      <div className="space-y-4">
        <div>
          <h1 className="break-words text-3xl font-bold font-serif">Ads Manager</h1>
          <p className="text-muted-foreground">Control core ad slots across your website</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button onClick={initializeAllSlots} size="lg" className="w-full bg-primary hover:bg-primary/90 sm:w-auto">
            Initialize All Slots
          </Button>
          <Button
            onClick={turnAllSlotsOn}
            disabled={turningAllOn || turningAllOff}
            size="lg"
            variant="outline"
            className="w-full border-primary/40 text-primary hover:bg-primary/10 sm:w-auto"
          >
            {turningAllOn ? 'Turning Ads On...' : 'Turn All Ads On'}
          </Button>
          <Button
            onClick={turnAllSlotsOff}
            disabled={turningAllOff || turningAllOn}
            size="lg"
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 sm:w-auto"
          >
            {turningAllOff ? 'Turning Ads Off...' : 'Turn All Ads Off'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="min-w-0 overflow-hidden p-6">
          <div className="text-3xl font-bold text-foreground">{stats.total}</div>
          <p className="mt-1 text-sm text-muted-foreground">Total Slots</p>
        </Card>
        <Card className="min-w-0 overflow-hidden p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="text-3xl font-bold text-primary">{stats.active}</div>
            <Badge className="w-fit bg-green-100 text-green-800">Active</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Active Slots</p>
        </Card>
        <Card className="min-w-0 overflow-hidden p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="text-3xl font-bold text-gray-500">{stats.inactive}</div>
            <Badge variant="outline" className="w-fit">Inactive</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Inactive Slots</p>
        </Card>
        <Card className="min-w-0 overflow-hidden p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="text-3xl font-bold text-blue-600">{stats.hasCode}</div>
            <Badge className="w-fit bg-blue-100 text-blue-800">Has Code</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">With Ad Code</p>
        </Card>
      </div>

      <Tabs defaultValue="All" className="space-y-6">
        <div className="-mx-3 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
          <TabsList className="inline-flex h-auto min-w-max flex-nowrap border bg-background p-1">
            {PAGES.map((page) => (
              <TabsTrigger key={page} value={page} className="shrink-0 text-xs md:text-sm">
                {page}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {PAGES.map((page) => (
          <TabsContent key={page} value={page} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {getSlotsByPage(page).map((slot) => (
                <Card key={slot.positionId} className="min-w-0 space-y-4 overflow-hidden p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-3">
                        <Switch
                          checked={slot.active}
                          onCheckedChange={(checked) => toggleSlotActive(slot.positionId, checked)}
                        />
                        <h3 className="text-sm font-semibold">{slot.label}</h3>
                      </div>
                      <p className="mt-2 break-all font-mono text-xs text-gray-500">{slot.positionId}</p>
                    </div>
                    <Badge variant={slot.active ? 'default' : 'outline'} className="w-fit shrink-0">
                      {slot.active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-muted-foreground">{slot.size} -</span>
                      <span className="text-right font-medium">{slot.sizeLabel}</span>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-muted-foreground">Page:</span>
                      <span className="text-right">{slot.page}</span>
                    </div>
                    <div className="border-t pt-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Code:</span>
                        <Badge
                          variant={slot.active && slot.adCode ? 'default' : slot.active ? 'destructive' : 'outline'}
                          className={
                            slot.active && slot.adCode
                              ? 'bg-green-100 text-green-800'
                              : slot.active
                                ? 'bg-red-100 text-red-800'
                                : ''
                          }
                        >
                          {slot.active && slot.adCode ? 'Has Code' : slot.active ? 'No Code' : 'Inactive'}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <Button onClick={() => openEditDrawer(slot)} variant="outline" size="sm" className="w-full">
                    Edit Slot
                  </Button>
                </Card>
              ))}
            </div>
          </TabsContent>
        ))}
      </Tabs>

      <Sheet open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:w-2/3 md:w-1/2">
          {editingSlot ? (
            <>
              <SheetHeader>
                <SheetDescription>
                  Update the selected ad slot settings, placement rules, and display behavior.
                </SheetDescription>
                <SheetTitle>Edit - {editingSlot.label}</SheetTitle>
              </SheetHeader>

              <div className="space-y-6 py-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Position ID</label>
                  <Input value={editingSlot.positionId} disabled className="bg-muted font-mono text-xs" />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Status</label>
                  <div className="flex items-center gap-3 rounded-lg border p-3">
                    <Switch
                      checked={Boolean(formData.active)}
                      onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, active: checked }))}
                    />
                    <span className="text-sm">Active</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    When off, this slot is completely hidden on the live site.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Ad Size</label>
                  <Select
                    value={formData.size}
                    onValueChange={(value) =>
                      setFormData((prev) => ({ ...prev, size: value, sizeLabel: SIZE_MAP[value] }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(SIZE_MAP).map(([size, label]) => (
                        <SelectItem key={size} value={size}>
                          {size} - {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Ad Code</label>
                  <Textarea
                    value={formData.adCode || ''}
                    onChange={(event) => setFormData((prev) => ({ ...prev, adCode: event.target.value }))}
                    placeholder="Paste your full AdSense <ins> tag or any HTML/script ad code here"
                    className="min-h-32 font-mono text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Ad Preview</label>
                  <div className="flex items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-4 text-xs text-gray-500 dark:border-border dark:bg-muted/30 dark:text-muted-foreground">
                    <div className="text-center">
                      <div
                        style={{
                          width: 'min(300px, 100%)',
                          height: '250px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        Advertisement
                      </div>
                      <p className="mt-2 text-xs text-gray-400 dark:text-muted-foreground">300 x 250 pixels</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg bg-blue-50 p-4 text-sm text-blue-900 dark:bg-blue-950/30 dark:text-blue-100">
                  <div>Appears on: <strong>{editingSlot.page}</strong></div>
                  <div>Size: <strong>{formData.size} - {SIZE_MAP[formData.size || '']}</strong></div>
                  <div>Position ID: <strong className="font-mono text-xs">{editingSlot.positionId}</strong></div>
                  <div className="border-t border-blue-200 pt-2 dark:border-blue-900/60">
                    Place in layout:{' '}
                    <code className="rounded bg-white px-2 py-1 font-mono text-xs dark:bg-background">
                      {`<AdSlot slotName="${editingSlot.positionId}" />`}
                    </code>
                  </div>
                </div>
              </div>

              <SheetFooter className="gap-2">
                <Button variant="outline" onClick={() => setIsDrawerOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={saveSlot} disabled={savingSlot} className="bg-primary">
                  {savingSlot ? 'Saving...' : 'Save Changes'}
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  )
}
