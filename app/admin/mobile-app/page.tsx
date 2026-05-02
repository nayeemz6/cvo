'use client'

import { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import {
  ArrowDown,
  ArrowUp,
  BadgeDollarSign,
  Gift,
  Loader2,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
} from 'lucide-react'
import { toast } from 'sonner'

import {
  createAdminShopItem,
  getAdminShopItems,
  getDefaultAdminShopItemInput,
  getShopMetadataSummary,
  reorderAdminShopItems,
  updateAdminShopItem,
  type AdminShopItem,
  type AdminShopItemType,
  type PointsPackMetadata,
  type RewardedAdRewardMetadata,
  type TemplateUnlockMetadata,
} from '@/lib/admin-shop'
import { getErrorMessage } from '@/lib/api-utils'
import { adminShopItemSchema, type AdminShopItemFormInput } from '@/lib/schemas'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

type FilterValue = 'all' | AdminShopItemType

const filterOptions: Array<{ label: string; value: FilterValue }> = [
  { label: 'All', value: 'all' },
  { label: 'Point Packs', value: 'points_pack' },
  { label: 'Templates', value: 'template_unlock' },
  { label: 'Rewarded Ads', value: 'rewarded_ad_reward' },
]

function getTypeLabel(type: AdminShopItemType) {
  if (type === 'points_pack') return 'Point Pack'
  if (type === 'template_unlock') return 'Template Unlock'
  return 'Rewarded Ad'
}

function getTypeIcon(type: AdminShopItemType) {
  if (type === 'points_pack') return BadgeDollarSign
  if (type === 'template_unlock') return Store
  return Gift
}

function toFormInput(item: AdminShopItem): AdminShopItemFormInput {
  if (item.type === 'points_pack') {
    const metadata = item.metadata as PointsPackMetadata

    return {
      type: 'points_pack',
      title: item.title,
      description: item.description || '',
      badge: item.badge || '',
      ui_group: item.ui_group,
      platform: 'android',
      is_active: item.is_active,
      sort_order: item.sort_order,
      metadata: {
        billing_provider: metadata.billing_provider,
        product_id: metadata.product_id,
        points_amount: metadata.points_amount,
        price_text: metadata.price_text || '',
      },
    }
  }

  if (item.type === 'template_unlock') {
    const metadata = item.metadata as TemplateUnlockMetadata

    return {
      type: 'template_unlock',
      title: item.title,
      description: item.description || '',
      badge: item.badge || '',
      ui_group: item.ui_group,
      platform: 'android',
      is_active: item.is_active,
      sort_order: item.sort_order,
      metadata: {
        template_id: metadata.template_id,
        cost_points: metadata.cost_points,
        preview_image_url: metadata.preview_image_url || '',
      },
    }
  }

  const metadata = item.metadata as RewardedAdRewardMetadata

  return {
    type: 'rewarded_ad_reward',
    title: item.title,
    description: item.description || '',
    badge: item.badge || '',
    ui_group: item.ui_group,
    platform: 'android',
    is_active: item.is_active,
    sort_order: item.sort_order,
    metadata: {
      reward_points: metadata.reward_points,
      daily_limit: metadata.daily_limit,
      cooldown_seconds: metadata.cooldown_seconds,
      ad_unit_key: metadata.ad_unit_key || '',
    },
  }
}

function normalizeFormValues(values: AdminShopItemFormInput): AdminShopItemFormInput {
  if (values.type === 'points_pack') {
    return {
      ...values,
      description: values.description?.trim() || '',
      badge: values.badge?.trim() || '',
      metadata: {
        ...values.metadata,
        product_id: values.metadata.product_id.trim(),
        price_text: values.metadata.price_text?.trim() || '',
      },
    }
  }

  if (values.type === 'template_unlock') {
    return {
      ...values,
      description: values.description?.trim() || '',
      badge: values.badge?.trim() || '',
      metadata: {
        ...values.metadata,
        template_id: values.metadata.template_id.trim(),
        preview_image_url: values.metadata.preview_image_url?.trim() || '',
      },
    }
  }

  return {
    ...values,
    description: values.description?.trim() || '',
    badge: values.badge?.trim() || '',
    metadata: {
      ...values.metadata,
      ad_unit_key: values.metadata.ad_unit_key?.trim() || '',
    },
  }
}

export default function AdminMobileAppPage() {
  const [items, setItems] = useState<AdminShopItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState<FilterValue>('all')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<AdminShopItem | null>(null)

  const form = useForm<AdminShopItemFormInput>({
    resolver: zodResolver(adminShopItemSchema),
    defaultValues: getDefaultAdminShopItemInput('points_pack') as AdminShopItemFormInput,
  })

  const type = form.watch('type')

  const loadItems = async () => {
    setLoading(true)

    try {
      const nextItems = await getAdminShopItems()
      setItems(nextItems)
    } catch (error) {
      toast.error(getErrorMessage(error) || 'Shop items could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadItems()
  }, [])

  const filteredItems = useMemo(() => {
    if (filter === 'all') {
      return items
    }

    return items.filter((item) => item.type === filter)
  }, [filter, items])

  const openCreateSheet = () => {
    setEditingItem(null)
    form.reset(getDefaultAdminShopItemInput('points_pack') as AdminShopItemFormInput)
    setSheetOpen(true)
  }

  const openEditSheet = (item: AdminShopItem) => {
    setEditingItem(item)
    form.reset(toFormInput(item))
    setSheetOpen(true)
  }

  const handleTypeChange = (nextType: AdminShopItemType) => {
    const currentValues = form.getValues() as AdminShopItemFormInput
    const defaults = getDefaultAdminShopItemInput(nextType) as AdminShopItemFormInput

    form.reset({
      ...defaults,
      title: currentValues.title,
      description: currentValues.description,
      badge: currentValues.badge,
      is_active: currentValues.is_active,
      sort_order: currentValues.sort_order,
    })
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    setSaving(true)

    try {
      const payload = normalizeFormValues(values)

      if (editingItem) {
        await updateAdminShopItem(editingItem.id, payload)
        toast.success('Shop item updated successfully.')
      } else {
        await createAdminShopItem(payload)
        toast.success('Shop item created successfully.')
      }

      setSheetOpen(false)
      setEditingItem(null)
      form.reset(getDefaultAdminShopItemInput('points_pack') as AdminShopItemFormInput)
      await loadItems()
    } catch (error) {
      toast.error(getErrorMessage(error) || 'Shop item could not be saved.')
    } finally {
      setSaving(false)
    }
  })

  const handleToggleActive = async (item: AdminShopItem, checked: boolean) => {
    try {
      await updateAdminShopItem(item.id, { is_active: checked })
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, is_active: checked } : entry))
      )
      toast.success(`${item.title} ${checked ? 'enabled' : 'disabled'}.`)
    } catch (error) {
      toast.error(getErrorMessage(error) || 'Status could not be updated.')
    }
  }

  const handleMoveItem = async (itemId: string, direction: 'up' | 'down') => {
    const currentIndex = items.findIndex((item) => item.id === itemId)

    if (currentIndex === -1) {
      return
    }

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1

    if (targetIndex < 0 || targetIndex >= items.length) {
      return
    }

    const previousItems = items
    const nextItems = [...items]
    const [movedItem] = nextItems.splice(currentIndex, 1)
    nextItems.splice(targetIndex, 0, movedItem)

    const reorderedItems = nextItems.map((item, index) => ({
      ...item,
      sort_order: index + 1,
    }))

    setItems(reorderedItems)

    try {
      await reorderAdminShopItems(
        reorderedItems.map((item) => ({
          id: item.id,
          sort_order: item.sort_order,
        }))
      )
      toast.success('Shop order updated.')
    } catch (error) {
      setItems(previousItems)
      toast.error(getErrorMessage(error) || 'Order could not be updated.')
    }
  }

  const activeCount = items.filter((item) => item.is_active).length
  const pointPackCount = items.filter((item) => item.type === 'points_pack').length
  const templateCount = items.filter((item) => item.type === 'template_unlock').length
  const rewardedAdCount = items.filter((item) => item.type === 'rewarded_ad_reward').length

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-serif text-2xl font-bold text-foreground sm:text-3xl lg:text-4xl">
              Shop Management
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground lg:text-base">
              Control point packs, premium template unlocks, rewarded ad rewards, sort order, and
              active catalog visibility from one place.
            </p>
          </div>

          <Button onClick={openCreateSheet} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" />
            Add Item
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="border-border/80 bg-[radial-gradient(circle_at_top_left,rgba(15,122,58,0.12),transparent_35%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,248,0.94))] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Active items
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">{activeCount}</p>
            <p className="mt-2 text-xs text-muted-foreground">Items currently visible in the catalog.</p>
          </Card>
          <Card className="border-border/80 bg-[radial-gradient(circle_at_top_left,rgba(15,122,58,0.10),transparent_35%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,248,0.94))] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Point packs
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">{pointPackCount}</p>
            <p className="mt-2 text-xs text-muted-foreground">Google Play products mapped to point balances.</p>
          </Card>
          <Card className="border-border/80 bg-[radial-gradient(circle_at_top_left,rgba(24,119,242,0.10),transparent_35%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,248,0.94))] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Templates
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">{templateCount}</p>
            <p className="mt-2 text-xs text-muted-foreground">Premium template unlocks controlled by points.</p>
          </Card>
          <Card className="border-border/80 bg-[radial-gradient(circle_at_top_left,rgba(214,40,40,0.10),transparent_35%),linear-gradient(180deg,rgba(255,255,255,0.98),rgba(248,250,248,0.94))] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Rewarded ads
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">{rewardedAdCount}</p>
            <p className="mt-2 text-xs text-muted-foreground">Free-point rewards from rewarded ad views.</p>
          </Card>
        </div>

        <Card className="border-border/80 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="font-serif text-lg font-bold text-foreground">Catalog items</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Backend shop items are the source of truth for the admin catalog.
              </p>
            </div>

            <div className="-mx-1 overflow-x-auto pb-1 sm:mx-0 sm:overflow-visible sm:pb-0">
              <Tabs value={filter} onValueChange={(value) => setFilter(value as FilterValue)}>
                <TabsList className="min-w-max">
                  {filterOptions.map((option) => (
                    <TabsTrigger key={option.value} value={option.value}>
                      {option.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading shop items...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-foreground">No shop items found</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Add your first item or switch filters to view another item type.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-5 hidden xl:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>UI Group</TableHead>
                      <TableHead>Badge</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Sort Order</TableHead>
                      <TableHead>Metadata</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredItems.map((item, index) => {
                      const Icon = getTypeIcon(item.type)

                      return (
                        <TableRow key={item.id}>
                          <TableCell className="align-top">
                            <div className="min-w-[220px]">
                              <div className="flex items-start gap-2">
                                <div className="mt-0.5 rounded-full bg-primary/10 p-1.5 text-primary">
                                  <Icon className="h-3.5 w-3.5" />
                                </div>
                                <div>
                                  <p className="font-medium text-foreground">{item.title}</p>
                                  <p className="mt-1 max-w-sm whitespace-normal text-xs text-muted-foreground">
                                    {item.description || 'No description provided.'}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>{getTypeLabel(item.type)}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{item.ui_group}</Badge>
                          </TableCell>
                          <TableCell>{item.badge || '-'}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={item.is_active}
                                onCheckedChange={(checked) => void handleToggleActive(item, checked)}
                              />
                              <span className="text-xs text-muted-foreground">
                                {item.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>{item.sort_order}</TableCell>
                          <TableCell>
                            <span className="max-w-sm whitespace-normal text-xs text-muted-foreground">
                              {getShopMetadataSummary(item)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                onClick={() => void handleMoveItem(item.id, 'up')}
                                disabled={index === 0}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                onClick={() => void handleMoveItem(item.id, 'down')}
                                disabled={index === items.length - 1}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                              <Button type="button" variant="outline" onClick={() => openEditSheet(item)}>
                                Edit
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 xl:hidden">
                {filteredItems.map((item, index) => {
                  const Icon = getTypeIcon(item.type)

                  return (
                    <Card key={item.id} className="border-border/80 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex gap-3">
                          <div className="rounded-full bg-primary/10 p-2 text-primary">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="font-medium text-foreground">{item.title}</h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {item.description || 'No description provided.'}
                            </p>
                          </div>
                        </div>
                        <Switch
                          checked={item.is_active}
                          onCheckedChange={(checked) => void handleToggleActive(item, checked)}
                        />
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <Badge variant="outline">{getTypeLabel(item.type)}</Badge>
                        <Badge variant="outline">{item.ui_group}</Badge>
                        {item.badge ? <Badge>{item.badge}</Badge> : null}
                      </div>

                      <div className="mt-4 grid gap-2 text-sm text-muted-foreground">
                        <p>
                          <span className="font-medium text-foreground">Sort order:</span> {item.sort_order}
                        </p>
                        <p className="whitespace-normal">
                          <span className="font-medium text-foreground">Metadata:</span>{' '}
                          {getShopMetadataSummary(item)}
                        </p>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => void handleMoveItem(item.id, 'up')}
                          disabled={index === 0}
                        >
                          <ArrowUp className="h-4 w-4" />
                          Move Up
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => void handleMoveItem(item.id, 'down')}
                          disabled={index === items.length - 1}
                        >
                          <ArrowDown className="h-4 w-4" />
                          Move Down
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => openEditSheet(item)}
                        >
                          Edit
                        </Button>
                      </div>
                    </Card>
                  )
                })}
              </div>
            </>
          )}
        </Card>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full gap-0 sm:max-w-2xl">
          <SheetHeader className="border-b border-border">
            <SheetTitle>{editingItem ? 'Edit shop item' : 'Add shop item'}</SheetTitle>
            <SheetDescription>
              Configure catalog items using the existing backend-driven shop system.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:space-y-5 sm:p-4">
              <Card className="border-border/80 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Item type</label>
                    <Select value={type} onValueChange={(value) => handleTypeChange(value as AdminShopItemType)}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose a type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="points_pack">Point Pack</SelectItem>
                        <SelectItem value="template_unlock">Template Unlock</SelectItem>
                        <SelectItem value="rewarded_ad_reward">Rewarded Ad Reward</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">UI group</label>
                    <Select
                      value={form.watch('ui_group')}
                      onValueChange={(value) =>
                        form.setValue('ui_group', value as AdminShopItemFormInput['ui_group'])
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose a group" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="buy_points">Buy Points</SelectItem>
                        <SelectItem value="templates">Templates</SelectItem>
                        <SelectItem value="free_points">Free Points</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2 sm:col-span-2">
                    <label className="text-sm font-medium text-foreground">Title</label>
                    <Input {...form.register('title')} placeholder="Starter points pack" />
                    {form.formState.errors.title ? (
                      <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
                    ) : null}
                  </div>

                  <div className="space-y-2 sm:col-span-2">
                    <label className="text-sm font-medium text-foreground">Description</label>
                    <Textarea
                      rows={3}
                      {...form.register('description')}
                      placeholder="Brief admin-facing description for this item."
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Badge</label>
                    <Input {...form.register('badge')} placeholder="Best value" />
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Sort order</label>
                    <Input type="number" min={0} {...form.register('sort_order', { valueAsNumber: true })} />
                    {form.formState.errors.sort_order ? (
                      <p className="text-xs text-destructive">{form.formState.errors.sort_order.message}</p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">Platform</label>
                    <Input value="android" readOnly className="bg-muted" />
                  </div>

                  <label className="flex items-center justify-between rounded-xl border p-4 sm:col-span-2">
                    <div>
                      <p className="font-medium text-foreground">Active in catalog</p>
                      <p className="text-sm text-muted-foreground">
                        Disable any item without removing it from the backend.
                      </p>
                    </div>
                    <Switch
                      checked={form.watch('is_active')}
                      onCheckedChange={(checked) => form.setValue('is_active', checked)}
                    />
                  </label>
                </div>
              </Card>

              <Card className="border-border/80 p-4">
                <div className="mb-4 flex items-start gap-3">
                  <div className="rounded-full bg-primary/10 p-2 text-primary">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">Type-specific metadata</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Required fields change based on the shop item type.
                    </p>
                  </div>
                </div>

                {type === 'points_pack' ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Billing provider</label>
                      <Input value="google_play" readOnly className="bg-muted" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Google Play product ID</label>
                      <Input
                        {...form.register('metadata.product_id' as const)}
                        placeholder="com.cvoptimizer.points.500"
                      />
                      {form.formState.errors.metadata &&
                      'product_id' in form.formState.errors.metadata ? (
                        <p className="text-xs text-destructive">
                          {form.formState.errors.metadata.product_id?.message}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Points amount</label>
                      <Input
                        type="number"
                        min={1}
                        {...form.register('metadata.points_amount' as const, { valueAsNumber: true })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Price text</label>
                      <Input
                        {...form.register('metadata.price_text' as const)}
                        placeholder="£4.99"
                      />
                      <p className="text-xs text-muted-foreground">
                        Optional admin display fallback only. Live store pricing stays in Google Play.
                      </p>
                    </div>
                  </div>
                ) : null}

                {type === 'template_unlock' ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Template ID</label>
                      <Input
                        {...form.register('metadata.template_id' as const)}
                        placeholder="modern"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Cost points</label>
                      <Input
                        type="number"
                        min={1}
                        {...form.register('metadata.cost_points' as const, { valueAsNumber: true })}
                      />
                    </div>
                    <div className="space-y-2 sm:col-span-2">
                      <label className="text-sm font-medium text-foreground">Preview image URL</label>
                      <Input
                        {...form.register('metadata.preview_image_url' as const)}
                        placeholder="https://example.com/template-preview.png"
                      />
                    </div>
                  </div>
                ) : null}

                {type === 'rewarded_ad_reward' ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Reward points</label>
                      <Input
                        type="number"
                        min={1}
                        {...form.register('metadata.reward_points' as const, { valueAsNumber: true })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Daily limit</label>
                      <Input
                        type="number"
                        min={1}
                        {...form.register('metadata.daily_limit' as const, { valueAsNumber: true })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Cooldown seconds</label>
                      <Input
                        type="number"
                        min={0}
                        {...form.register('metadata.cooldown_seconds' as const, { valueAsNumber: true })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-foreground">Ad unit key</label>
                      <Input
                        {...form.register('metadata.ad_unit_key' as const)}
                        placeholder="rewarded_home"
                      />
                    </div>
                  </div>
                ) : null}
              </Card>
            </div>

            <SheetFooter className="border-t border-border gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  setSheetOpen(false)
                  setEditingItem(null)
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : editingItem ? (
                  'Save Changes'
                ) : (
                  'Create Item'
                )}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </>
  )
}
