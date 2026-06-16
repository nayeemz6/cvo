import { defaultSchema } from 'rehype-sanitize'
import type { Schema } from 'hast-util-sanitize'

const allowedTagNames = Array.from(
  new Set([
    ...(defaultSchema.tagNames || []),
    'figure',
    'figcaption',
    'img',
    'h1',
    'h2',
    'h3',
  ])
)

export const markdownSanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: allowedTagNames,
  attributes: {
    ...(defaultSchema.attributes || {}),
    a: [...((defaultSchema.attributes?.a as string[]) || []), 'target', 'rel'],
    img: [...((defaultSchema.attributes?.img as string[]) || []), 'src', 'alt', 'title', 'loading'],
    figure: ['className'],
    figcaption: ['className'],
    h1: ['id'],
    h2: ['id'],
    h3: ['id'],
  },
  protocols: {
    ...(defaultSchema.protocols || {}),
    href: ['http', 'https', 'mailto', 'tel'],
    src: ['http', 'https'],
  },
}
