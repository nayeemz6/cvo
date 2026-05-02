'use client'

import { HeaderDynamic } from '@/components/header-dynamic'
import { FooterDynamic } from '@/components/footer-dynamic'
import { SiteFAQSection } from '@/components/site-faq-section'
import { Input } from '@/components/ui/input'
import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { JobsList } from '@/components/jobs-list'
import { AdSlot } from '@/components/ads/ad-slot'
import { usePremium } from '@/lib/premium-context'
import { JOB_CATEGORY_OPTIONS, normalizeCategoryId } from '@/lib/premium'
import { useSearchParams } from 'next/navigation'
import type { PublicJob } from '@/lib/public-content'
import { filterManualJobs } from '@/lib/manual-jobs'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'

interface JobsPageClientProps {
  initialJobs: PublicJob[]
  initialFilters: {
    categories: string[]
    locations: string[]
    types: string[]
    subcategories: string[]
    subcategoriesByCategory: Record<string, string[]>
  }
  initialCategoryGroups: Record<string, 'premium' | 'free'>
  initialMeta: {
    page: number
    per_page: number
    total: number
    total_pages: number
  }
}

function formatCategoryLabel(value: string) {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function JobsPageClient({ initialJobs, initialFilters, initialCategoryGroups, initialMeta }: JobsPageClientProps) {
  const searchParams = useSearchParams()
  const { premiumEnabled, isPremiumUser } = usePremium()
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedLocation, setSelectedLocation] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedSubcategory, setSelectedSubcategory] = useState('')
  const [currentPage, setCurrentPage] = useState(initialMeta.page)

  const shouldShowPremiumMarkers = premiumEnabled && !isPremiumUser
  const pageSize = initialMeta.per_page || 9

  useEffect(() => {
    const categoryFromUrl = normalizeCategoryId(searchParams.get('category'))
    const subcategoryFromUrl = searchParams.get('subcategory') || ''
    const tagFromUrl = searchParams.get('tag') || ''
    const searchFromUrl = searchParams.get('search') || tagFromUrl

    setSearchTerm(searchFromUrl)
    setCurrentPage(1)
    setSelectedCategory(categoryFromUrl)
    setSelectedSubcategory(subcategoryFromUrl)
  }, [searchParams])

  useEffect(() => {
    const categorySubcategories = selectedCategory ? initialFilters.subcategoriesByCategory[selectedCategory] || [] : []
    setSelectedSubcategory((current) => (current && !categorySubcategories.includes(current) ? '' : current))
  }, [initialFilters.subcategoriesByCategory, selectedCategory])

  const filteredJobs = useMemo(() => {
    return filterManualJobs(initialJobs, {
      search: searchTerm,
      location: selectedLocation,
      jobType: selectedType,
      category: selectedCategory,
      subcategory: selectedSubcategory,
      status: 'published',
    })
  }, [initialJobs, searchTerm, selectedLocation, selectedType, selectedCategory, selectedSubcategory])

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / pageSize))

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredJobs.slice(start, start + pageSize)
  }, [currentPage, filteredJobs, pageSize])

  const sortedCategoryOptions = useMemo(() => {
    return initialFilters.categories
      .map((categoryId) => {
        const matched = JOB_CATEGORY_OPTIONS.find((option) => option.id === categoryId)
        return {
          id: categoryId,
          label: matched?.label || formatCategoryLabel(categoryId),
        }
      })
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [initialFilters.categories])

  const accessibleSubcategories = useMemo(() => {
    const visibleSubcategories = new Set<string>()

    Object.values(initialFilters.subcategoriesByCategory).forEach((items) => {
      items.forEach((item) => visibleSubcategories.add(item))
    })

    initialFilters.subcategories.forEach((subcategory) => visibleSubcategories.add(subcategory))

    return Array.from(visibleSubcategories).sort((a, b) => a.localeCompare(b))
  }, [initialFilters.subcategories, initialFilters.subcategoriesByCategory])

  const availableSubcategories = useMemo(() => {
    const sourceSubcategories = selectedCategory
      ? initialFilters.subcategoriesByCategory[selectedCategory] || []
      : accessibleSubcategories

    return [...sourceSubcategories].sort((a, b) => a.localeCompare(b))
  }, [accessibleSubcategories, initialFilters.subcategoriesByCategory, selectedCategory])

  const handleCategoryChange = (value: string) => {
    const nextCategory = normalizeCategoryId(value)
    setCurrentPage(1)
    setSelectedCategory(nextCategory)
    setSelectedSubcategory('')
  }

  return (
    <>
      <HeaderDynamic />

      <main className="flex-1">
        <section className="border-b border-border bg-background py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h1 className="mb-2 font-serif text-4xl font-bold text-foreground">Job Opportunities</h1>
            <p className="text-lg text-muted-foreground">Find your next role from thousands of job listings.</p>
          </div>
        </section>

        <section className="border-b border-border bg-muted py-4">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <AdSlot slotName="jobs-top" />
          </div>
        </section>

        <section className="border-b border-border py-8">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search jobs by title or company..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value)
                      setCurrentPage(1)
                    }}
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-4 md:flex-row">
                <div className="flex-1">
                  <label className="mb-2 block text-sm font-semibold text-foreground">Location</label>
                  <select
                    value={selectedLocation}
                    onChange={(e) => {
                      setSelectedLocation(e.target.value)
                      setCurrentPage(1)
                    }}
                    className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  >
                    <option value="">All Locations</option>
                    {initialFilters.locations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-1">
                  <label className="mb-2 block text-sm font-semibold text-foreground">Job Type</label>
                  <select
                    value={selectedType}
                    onChange={(e) => {
                      setSelectedType(e.target.value)
                      setCurrentPage(1)
                    }}
                    className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  >
                    <option value="">All Types</option>
                    {initialFilters.types.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-1">
                  <label className="mb-2 block text-sm font-semibold text-foreground">Category</label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
                  >
                    <option value="">All Categories</option>
                    {sortedCategoryOptions.map((category) => (
                      <option key={category.id} value={category.id}>
                        {shouldShowPremiumMarkers && initialCategoryGroups[category.id] === 'premium'
                          ? `Premium - ${category.label}`
                          : category.label}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedCategory ? (
                  <div className="flex-1">
                    <label className="mb-2 block text-sm font-semibold text-foreground">Subcategory</label>
                    <select
                      value={selectedSubcategory}
                      onChange={(e) => {
                        setSelectedSubcategory(e.target.value)
                        setCurrentPage(1)
                      }}
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground"
                    >
                      <option value="">All Subcategories</option>
                      {availableSubcategories.map((subcategory) => (
                        <option key={subcategory} value={subcategory}>
                          {shouldShowPremiumMarkers && initialCategoryGroups[selectedCategory] === 'premium'
                            ? `Premium - ${subcategory}`
                            : subcategory}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <section className="py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8 xl:col-span-9">
                <JobsList jobs={paginatedJobs} inlineAdSlotName="jobs-inline" />

                {filteredJobs.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">No jobs match your current filters.</p>
                ) : null}

                {totalPages > 1 ? (
                  <div className="mt-8">
                    <Pagination>
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            href="#"
                            onClick={(event) => {
                              event.preventDefault()
                              setCurrentPage((page) => Math.max(1, page - 1))
                            }}
                          />
                        </PaginationItem>
                        {Array.from({ length: totalPages }).map((_, index) => {
                          const page = index + 1
                          return (
                            <PaginationItem key={page}>
                              <PaginationLink
                                href="#"
                                isActive={page === currentPage}
                                onClick={(event) => {
                                  event.preventDefault()
                                  setCurrentPage(page)
                                }}
                              >
                                {page}
                              </PaginationLink>
                            </PaginationItem>
                          )
                        })}
                        <PaginationItem>
                          <PaginationNext
                            href="#"
                            onClick={(event) => {
                              event.preventDefault()
                              setCurrentPage((page) => Math.min(totalPages, page + 1))
                            }}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                ) : null}
              </div>

              <aside className="space-y-6 lg:col-span-4 xl:col-span-3">
                <AdSlot slotName="jobs-sidebar-top" />
                <AdSlot slotName="jobs-sidebar-mid" />
              </aside>
            </div>
          </div>
        </section>
      </main>

      <SiteFAQSection />
      <FooterDynamic />
    </>
  )
}
