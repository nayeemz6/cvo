import type { ComponentPropsWithoutRef } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { AdSlot } from '@/components/ads/ad-slot'
import { markdownSanitizeSchema } from '@/lib/markdown-sanitizer'

interface BlogArticleContentProps {
  excerptLabel?: string
  excerpt?: string
  content?: string
}

interface TocHeading {
  id: string
  text: string
  level: number
}

const stripMarkdownHeadingMarkup = (value: string) =>
  value
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/<a\b[^>]*>(.*?)<\/a>/gi, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .trim()

const slugifyText = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')

const stripExcerptLeadLabel = (value: string) =>
  value.replace(/^what\s+you['’]ll\s+learn:\s*/i, '').trim()

const escapeHtmlAttribute = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const escapeHtmlText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const stripCaptionMarkup = (value: string) =>
  value
    .replace(/^[_*\s]+|[_*\s]+$/g, '')
    .replace(/^\*{0,3}\s*/, '')
    .replace(/\*{0,3}\s*$/g, '')
    .trim()

const renderCaptionedImages = (markdown: string) =>
  markdown.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)[ \t]*\r?\n[ \t]*(?:\*{1,3}|_{1,3})?Caption:\*{0,3}[ \t]*(.+?)(?:\*{1,3}|_{1,3})?[ \t]*(?=\r?\n{2,}|$)/gi,
    (_match, alt: string, src: string, rawCaption: string) => {
      const caption = stripCaptionMarkup(rawCaption)

      if (!caption) {
        return `![${alt}](${src})`
      }

      return `<figure class="blog-content-figure"><img src="${escapeHtmlAttribute(src)}" alt="${escapeHtmlAttribute(
        alt
      )}" loading="lazy" /><figcaption>${escapeHtmlText(caption)}</figcaption></figure>`
    }
  )

const extractTocHeadings = (markdown: string): TocHeading[] => {
  const lines = markdown.split(/\r?\n/)
  const slugCounts = new Map<string, number>()
  const headings: TocHeading[] = []
  let inCodeBlock = false

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock
      continue
    }

    if (inCodeBlock) continue

    const match = trimmed.match(/^(#{1,3})\s+(.+?)\s*#*$/)
    if (!match) continue

    const [, hashes, rawText] = match
    const text = stripMarkdownHeadingMarkup(rawText)
    if (!text) continue

    const baseSlug = slugifyText(text)
    if (!baseSlug) continue

    const occurrence = slugCounts.get(baseSlug) ?? 0
    slugCounts.set(baseSlug, occurrence + 1)

    headings.push({
      id: occurrence === 0 ? baseSlug : `${baseSlug}-${occurrence}`,
      text,
      level: hashes.length,
    })
  }

  return headings
}

const getNodeText = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(getNodeText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props
    return getNodeText(props?.children)
  }

  return ''
}

type HeadingTag = 'h1' | 'h2' | 'h3'

const createHeadingComponents = (): Components => {
  const slugCounts = new Map<string, number>()

  const createHeading =
    (tag: HeadingTag) =>
    ({ children, ...props }: ComponentPropsWithoutRef<HeadingTag>) => {
      const text = stripMarkdownHeadingMarkup(getNodeText(children))
      const baseSlug = slugifyText(text) || tag
      const occurrence = slugCounts.get(baseSlug) ?? 0
      slugCounts.set(baseSlug, occurrence + 1)
      const id = occurrence === 0 ? baseSlug : `${baseSlug}-${occurrence}`
      const Tag = tag

      return (
        <Tag {...props} id={id}>
          {children}
        </Tag>
      )
    }

  return {
    h1: createHeading('h1'),
    h2: createHeading('h2'),
    h3: createHeading('h3'),
  }
}

export function BlogArticleContent({ excerptLabel, excerpt, content }: BlogArticleContentProps) {
  const rawMarkdown = content?.trim() || 'No content available for this post yet.'
  const markdown = renderCaptionedImages(rawMarkdown)
  const excerptBody = excerpt ? stripExcerptLeadLabel(excerpt) : ''
  const leadLabel = excerptLabel?.trim() || "What you'll learn"
  const tocHeadings = extractTocHeadings(rawMarkdown)
  const headingComponents = createHeadingComponents()

  return (
    <div className="mx-auto max-w-[44rem] space-y-6 sm:space-y-8">
      {excerptBody && (
        <div className="rounded-lg border-l-4 border-primary bg-primary/10 px-5 py-4 sm:px-6">
          <p className="text-base leading-7 text-foreground sm:text-lg sm:leading-8">
            <span className="font-semibold text-primary">{leadLabel}:</span>{' '}
            {excerptBody}
          </p>
        </div>
      )}

      <AdSlot
        slotName="blog-detail-inline"
        className="my-2 flex justify-center rounded-2xl border border-border/70 bg-muted/35 px-3 py-4 sm:px-5"
      />

      {tocHeadings.length > 0 && (
        <div className="rounded-2xl border border-border/70 bg-secondary/55 p-4 sm:p-5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Table of Contents
          </h2>
          <nav className="mt-3 sm:mt-4">
            <ul className="space-y-2">
              {tocHeadings.map((heading) => (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    className={`block text-sm text-foreground transition hover:text-primary ${
                      heading.level === 2
                        ? 'pl-3 text-muted-foreground sm:pl-4'
                        : heading.level === 3
                          ? 'pl-6 text-muted-foreground sm:pl-8'
                          : ''
                    }`}
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      )}

      <article className="rounded-none border-0 bg-transparent p-0 shadow-none">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeRaw], [rehypeSanitize, markdownSanitizeSchema]]}
          components={headingComponents}
          className="
            article-markdown max-w-none !bg-transparent !p-0
            font-serif text-[1.14rem] leading-[1.95] text-foreground
            [&_h1]:scroll-mt-24 [&_h1]:font-serif [&_h1]:text-4xl [&_h1]:font-bold [&_h1]:text-foreground
            [&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h2]:pt-2 [&_h2]:font-sans [&_h2]:text-[2rem] [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:text-foreground
            [&_h3]:mt-8 [&_h3]:scroll-mt-24 [&_h3]:font-sans [&_h3]:text-[1.5rem] [&_h3]:font-semibold [&_h3]:leading-tight [&_h3]:text-foreground
            [&_p]:my-5 [&_p]:text-foreground/88
            [&_ul]:my-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6
            [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-6
            [&_ul_ul]:my-2 [&_ul_ul]:list-[circle]
            [&_ol_ol]:my-2 [&_ol_ol]:list-[lower-alpha]
            [&_li]:text-foreground/88
            [&_blockquote]:my-8 [&_blockquote]:border-l-4 [&_blockquote]:border-primary/30 [&_blockquote]:bg-secondary/40 [&_blockquote]:px-5 [&_blockquote]:py-4 [&_blockquote]:font-serif [&_blockquote]:text-[1.05rem] [&_blockquote]:italic
            [&_pre]:my-8 [&_pre]:overflow-x-auto [&_pre]:rounded-2xl [&_pre]:border [&_pre]:border-border [&_pre]:bg-secondary/55 [&_pre]:p-4
            [&_code]:rounded [&_code]:bg-muted/60 [&_code]:px-1.5 [&_code]:py-0.5
            [&_pre_code]:bg-transparent [&_pre_code]:p-0
            [&_a]:font-sans [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline
            [&_img]:my-7 [&_img]:rounded-2xl
            [&_.blog-content-figure]:my-8 [&_.blog-content-figure]:text-center
            [&_.blog-content-figure_img]:mx-auto [&_.blog-content-figure_img]:my-0 [&_.blog-content-figure_img]:rounded-2xl
            [&_.blog-content-figure_figcaption]:mx-auto [&_.blog-content-figure_figcaption]:mt-3 [&_.blog-content-figure_figcaption]:max-w-2xl [&_.blog-content-figure_figcaption]:font-sans [&_.blog-content-figure_figcaption]:text-sm [&_.blog-content-figure_figcaption]:italic [&_.blog-content-figure_figcaption]:leading-6 [&_.blog-content-figure_figcaption]:text-muted-foreground
            [&_hr]:my-8 [&_hr]:border-border
            [&_table]:my-7 [&_table]:w-full [&_table]:overflow-hidden [&_table]:rounded-xl [&_table]:border [&_table]:border-border
            [&_th]:bg-muted/50 [&_th]:px-4 [&_th]:py-3 [&_th]:text-left
            [&_td]:border-t [&_td]:border-border [&_td]:px-4 [&_td]:py-3
          "
        >
          {markdown}
        </ReactMarkdown>
      </article>
    </div>
  )
}
