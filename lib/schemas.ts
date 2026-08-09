import { z } from 'zod';

const optionalUrlField = z
  .union([z.string().url('Invalid URL'), z.literal('')])
  .optional()
  .transform((value) => value || undefined);

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const userSignupSchema = z
  .object({
    firstName: z.string().min(2, 'First name must be at least 2 characters'),
    lastName: z.string().min(2, 'Last name must be at least 2 characters'),
    email: z.string().email('Invalid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string().min(6, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type UserSignupInput = z.infer<typeof userSignupSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const userProfileSchema = z.object({
  firstName: z.string().min(2, 'First name must be at least 2 characters'),
  lastName: z.string().min(2, 'Last name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().optional(),
  location: z.string().optional(),
  jobTitle: z.string().optional(),
  targetRole: z.string().optional(),
  targetIndustry: z.string().optional(),
  defaultCoverLetterTone: z.enum(['formal', 'confident', 'concise']).optional(),
  cvMode: z.enum(['technology', 'general']).optional(),
  linkedin: optionalUrlField,
  website: optionalUrlField,
  portfolio: optionalUrlField,
  bio: z.string().max(600, 'Bio should be 600 characters or less').optional(),
  avatarUrl: optionalUrlField,
});

export type UserProfileInput = z.infer<typeof userProfileSchema>;

export const jobSchema = z.object({
  title: z.string().min(1, 'Job title is required'),
  company: z.string().min(1, 'Company name is required'),
  location: z.string().min(1, 'Location is required'),
  category: z.string().min(1, 'Category is required'),
  subcategories: z.array(z.string().min(1, 'Subcategory cannot be empty')).optional().default([]),
  tags: z.array(z.string().min(1, 'Tag cannot be empty')).optional().default([]),
  jobTypes: z.array(z.string().min(1, 'Job type cannot be empty')).min(1, 'At least one job type is required'),
  experience: z.string().min(1, 'Experience level is required'),
  salary: z.string().optional(),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  requirements: z.array(z.string()).min(1, 'At least one requirement is needed'),
  benefits: z.array(z.string()).optional(),
  applyUrl: z.string().url('Invalid URL'),
});

export type JobInput = z.infer<typeof jobSchema>;

export const blogSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  excerptLabel: z
    .string()
    .max(40, 'Excerpt label should be 40 characters or less')
    .optional()
    .or(z.literal(''))
    .transform((value) => value || undefined),
  excerpt: z.string().min(10, 'Excerpt must be at least 10 characters'),
  content: z.string().min(50, 'Content must be at least 50 characters'),
  category: z.string().min(1, 'Category is required'),
  tags: z.array(z.string().min(1, 'Tag cannot be empty')).optional().default([]),
  author: z.string().min(1, 'Author name is required'),
  image: optionalUrlField,
  featuredImage: optionalUrlField,
  featuredImageAlt: z.string().max(140, 'Image alt text should be 140 characters or less').optional().or(z.literal('')),
  featuredImageCaption: z.string().max(220, 'Image caption should be 220 characters or less').optional().or(z.literal('')),
  metaTitle: z
    .string()
    .max(70, 'Meta title should be 70 characters or less')
    .optional()
    .or(z.literal(''))
    .transform((value) => value || undefined),
  metaDescription: z
    .string()
    .max(160, 'Meta description should be 160 characters or less')
    .optional()
    .or(z.literal(''))
    .transform((value) => value || undefined),
  status: z.enum(['draft', 'published']).default('published'),
});

export type BlogInput = z.infer<typeof blogSchema>;

export const adSchema = z.object({
  slotName: z.string().min(1, 'Slot name is required'),
  type: z.enum(['Banner', 'Square', 'Leaderboard']),
  location: z.string().min(1, 'Location is required'),
  isActive: z.boolean().default(true),
  adCode: z.string().optional(),
  customHtml: z.string().optional(),
});

export type AdInput = z.infer<typeof adSchema>;

export const settingsSchema = z.object({
  headerTitle: z.string().min(1, 'Header title is required'),
  headerSubtitle: z.string().optional(),
  footerText: z.string().optional(),
  socialLinks: z.record(z.string().url()).optional(),
});

export type SettingsInput = z.infer<typeof settingsSchema>;

export const testimonialSchema = z.object({
  initials: z.string().max(2, 'Initials must be max 2 characters').min(1, 'Initials required'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(100, 'Name too long'),
  role: z.string().min(1, 'Role/job title is required').max(100, 'Role too long'),
  review: z.string().min(20, 'Review must be at least 20 characters').max(500, 'Review too long'),
  rating: z.number().min(1, 'Rating minimum is 1').max(5, 'Rating maximum is 5'),
});

export type TestimonialInput = z.infer<typeof testimonialSchema>;

export const faqSchema = z.object({
  question: z.string().min(5, 'Question must be at least 5 characters'),
  answer: z.string().min(10, 'Answer must be at least 10 characters'),
});

export type FAQInput = z.infer<typeof faqSchema>;

export const contactPageSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  subtitle: z.string().min(10, 'Subtitle must be at least 10 characters'),
  formTitle: z.string().min(3, 'Form title must be at least 3 characters'),
  emailLabel: z.string().min(2, 'Email label is required'),
  emailValue: z.string().email('Invalid email address'),
  emailHelpText: z.string().min(3, 'Email help text is required'),
  showPhone: z.boolean().default(false),
  phoneLabel: z.string().default(''),
  phoneValue: z.string().default(''),
  phoneHelpText: z.string().default(''),
  locationLabel: z.string().min(2, 'Location label is required'),
  locationValue: z.string().min(5, 'Location value is required'),
}).superRefine((data, context) => {
  if (!data.showPhone) {
    return
  }

  if (data.phoneLabel.trim().length < 2) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['phoneLabel'], message: 'Phone label is required' })
  }

  if (data.phoneValue.trim().length < 5) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['phoneValue'], message: 'Phone value is required' })
  }

  if (data.phoneHelpText.trim().length < 3) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['phoneHelpText'], message: 'Phone help text is required' })
  }
});

export type ContactPageInput = z.infer<typeof contactPageSchema>;

export const aboutPageSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  subtitle: z.string().min(10, 'Subtitle must be at least 10 characters'),
  missionTitle: z.string().min(2, 'Mission title is required'),
  missionText: z.string().min(10, 'Mission text must be at least 10 characters'),
  visionTitle: z.string().min(2, 'Vision title is required'),
  visionText: z.string().min(10, 'Vision text must be at least 10 characters'),
  valuesTitle: z.string().min(2, 'Values title is required'),
  valuesText: z.string().min(10, 'Values text must be at least 10 characters'),
  storyTitle: z.string().min(2, 'Story title is required'),
  storyParagraphOne: z.string().min(10, 'First story paragraph must be at least 10 characters'),
  storyParagraphTwo: z.string().min(10, 'Second story paragraph must be at least 10 characters'),
  storyParagraphThree: z.string().min(10, 'Third story paragraph must be at least 10 characters'),
  ctaTitle: z.string().min(3, 'CTA title must be at least 3 characters'),
  ctaText: z.string().min(10, 'CTA text must be at least 10 characters'),
  ctaButtonText: z.string().min(2, 'CTA button text is required'),
  ctaButtonLink: z.string().min(1, 'CTA button link is required'),
});

export type AboutPageInput = z.infer<typeof aboutPageSchema>;

export const pageSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters'),
  slug: z
    .string()
    .min(2, 'Slug must be at least 2 characters')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens only'),
  content: z.string().min(20, 'Content must be at least 20 characters'),
  metaTitle: z
    .string()
    .max(70, 'Meta title should be 70 characters or less')
    .optional()
    .or(z.literal(''))
    .transform((value) => value || undefined),
  metaDescription: z
    .string()
    .max(160, 'Meta description should be 160 characters or less')
    .optional()
    .or(z.literal(''))
    .transform((value) => value || undefined),
  enabled: z.boolean().default(true),
});

export type PageInput = z.infer<typeof pageSchema>;

export const premiumFaqSchema = z.object({
  question: z.string().min(5, 'Question must be at least 5 characters'),
  answer: z.string().min(10, 'Answer must be at least 10 characters'),
});

export const premiumSettingsSchema = z.object({
  premiumEnabled: z.boolean().default(false),
  premiumPrice: z.coerce.number().min(0, 'Price must be zero or greater'),
  premiumWeeklyPrice: z.coerce.number().min(0, 'Weekly price must be zero or greater'),
  premiumMonthlyPrice: z.coerce.number().min(0, 'Monthly price must be zero or greater'),
  premiumYearlyPrice: z.coerce.number().min(0, 'Yearly price must be zero or greater'),
  premiumYearlyDiscountPercentage: z.coerce.number().min(0).max(100),
  cvOptimizerDailyLimitEnabled: z.boolean().default(false),
  atsCheckerDailyLimitEnabled: z.boolean().default(false),
  coverLetterDailyLimitEnabled: z.boolean().default(false),
  premiumToolsOnly: z.boolean().default(false),
  cvOptimizerPremiumOnly: z.boolean().default(true),
  atsCheckerPremiumOnly: z.boolean().default(true),
  coverLetterPremiumOnly: z.boolean().default(true),
  freeDailyToolLimit: z.coerce.number().int().min(1, 'Daily free limit must be at least 1').max(50),
  premiumCurrency: z.enum(['GBP', 'USD', 'EUR']),
  premiumInterval: z.enum(['weekly', 'monthly', 'yearly']),
  stripeMode: z.enum(['test', 'live']),
  premiumName: z.string().min(2, 'Plan name is required'),
  premiumDescription: z.string().min(10, 'Description must be at least 10 characters'),
  premiumFeatures: z.array(z.string().min(2, 'Feature text is too short')).min(1, 'Add at least one premium feature'),
  premiumCategories: z.array(z.string()).min(1, 'Select at least one premium category'),
  freeCategories: z.array(z.string()).min(1, 'Select at least one free category'),
  adsEnabled: z.boolean().default(true),
  premiumUsersAdFree: z.boolean().default(true),
  premiumFaqs: z.array(premiumFaqSchema).default([]),
});

export type PremiumSettingsInput = z.infer<typeof premiumSettingsSchema>;

export const mobileAppSettingsSchema = z.object({
  appEnabled: z.boolean().default(true),
  maintenanceMode: z.boolean().default(false),
  pushNotificationsEnabled: z.boolean().default(true),
  forceUpdateEnabled: z.boolean().default(false),
  androidMinimumVersion: z.string().min(1, 'Android minimum version is required'),
  androidLatestVersion: z.string().min(1, 'Android latest version is required'),
  iosMinimumVersion: z.string().min(1, 'iOS minimum version is required'),
  iosLatestVersion: z.string().min(1, 'iOS latest version is required'),
  androidPackageName: z.string().min(1, 'Android package name is required'),
  iosBundleId: z.string().min(1, 'iOS bundle ID is required'),
  playStoreLink: z.union([z.string().url('Invalid Play Store URL'), z.literal('')]),
  appStoreLink: z.union([z.string().url('Invalid App Store URL'), z.literal('')]),
  updateMessage: z.string().min(10, 'Update message must be at least 10 characters'),
  maintenanceMessage: z.string().min(10, 'Maintenance message must be at least 10 characters'),
  supportEmail: z.string().email('Invalid support email address'),
});

export type MobileAppSettingsInput = z.infer<typeof mobileAppSettingsSchema>;

const optionalUrlStringSchema = z.string().trim().refine((value) => {
  if (!value) {
    return true
  }

  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}, 'Invalid URL')

const optionalEmailStringSchema = z
  .string()
  .trim()
  .refine((value) => !value || /\S+@\S+\.\S+/.test(value), 'Invalid email address')

export const featurePricingSettingsSchema = z.object({
  optimize_analysis_cost: z.coerce.number().int().min(0, 'Value must be a non-negative integer'),
  optimize_pdf_export_cost: z.coerce.number().int().min(0, 'Value must be a non-negative integer'),
  cover_letter_generation_cost: z.coerce.number().int().min(0, 'Value must be a non-negative integer'),
  cover_letter_pdf_export_cost: z.coerce.number().int().min(0, 'Value must be a non-negative integer'),
  build_cv_download_cost: z.coerce.number().int().min(0, 'Value must be a non-negative integer'),
})

export type FeaturePricingSettingsInput = z.infer<typeof featurePricingSettingsSchema>

export const aboutLinksSettingsSchema = z.object({
  company_name: z.string().trim().min(1, 'Company Name is required'),
  website_url: optionalUrlStringSchema,
  support_email: optionalEmailStringSchema,
  privacy_policy_url: optionalUrlStringSchema,
  terms_of_service_url: optionalUrlStringSchema,
  eula_url: optionalUrlStringSchema,
})

export type AboutLinksSettingsInput = z.infer<typeof aboutLinksSettingsSchema>

export const emailDeliverySettingsSchema = z
  .object({
    smtpHost: z.string().trim().min(1, 'SMTP host is required'),
    smtpPort: z.coerce.number().int().min(1, 'SMTP port is required').max(65535, 'Invalid SMTP port'),
    smtpUsername: z.string().trim().min(1, 'SMTP username is required'),
    smtpPassword: z.string().trim().optional().default(''),
    smtpEncryption: z.enum(['ssl', 'tls', 'none']).default('tls'),
    fromEmail: z.string().email('Invalid sender email address'),
    fromName: z.string().trim().min(1, 'Sender name is required'),
    welcomeEmailEnabled: z.boolean().default(true),
    adminActionEmailsEnabled: z.boolean().default(true),
    jobAlertEmailsEnabled: z.boolean().default(true),
  })
  .superRefine((value, context) => {
    const normalizedHost = value.smtpHost.trim().toLowerCase()

    if (
      normalizedHost.includes('smtp-relay.brevo.com') &&
      value.smtpPort === 587 &&
      value.smtpEncryption !== 'tls'
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['smtpEncryption'],
        message: 'Brevo on port 587 requires TLS / STARTTLS, not SSL.',
      })
    }

    if (value.smtpEncryption === 'ssl' && value.smtpPort === 587) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['smtpPort'],
        message: 'Port 587 is typically used with TLS / STARTTLS, not SSL.',
      })
    }
  })

export type EmailDeliverySettingsInput = z.infer<typeof emailDeliverySettingsSchema>

export const toolAdminSettingsSchema = premiumSettingsSchema.pick({
  cvOptimizerDailyLimitEnabled: true,
  atsCheckerDailyLimitEnabled: true,
  coverLetterDailyLimitEnabled: true,
  premiumToolsOnly: true,
  cvOptimizerPremiumOnly: true,
  atsCheckerPremiumOnly: true,
  coverLetterPremiumOnly: true,
  freeDailyToolLimit: true,
})

export type ToolAdminSettingsInput = z.infer<typeof toolAdminSettingsSchema>

export const cvTemplateConfigSchema = z.object({
  id: z
    .string()
    .min(1, 'Template ID is required')
    .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, 'Use lowercase letters, numbers, hyphens, or underscores only'),
  label: z.string().min(1, 'Template name is required'),
  description: z.string().optional(),
  accessLevel: z.enum(['free', 'pro']).default('free'),
  enabled: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0, 'Sort order must be zero or greater'),
})

export const cvOptimizerModeConfigSchema = z.object({
  advancedEnabled: z.boolean().default(true),
  advancedAccessLevel: z.enum(['free', 'pro']).default('free'),
})

export const toolRelatedPostsConfigSchema = z.object({
  cvOptimizerBlogIds: z.array(z.string().min(1)).default([]),
  atsCheckerBlogIds: z.array(z.string().min(1)).default([]),
  eyebrow: z.string().trim().min(1, 'Section label is required').default('Related articles'),
  heading: z.string().trim().min(1, 'Heading is required').default('Career advice to keep moving'),
  ctaLabel: z.string().trim().min(1, 'Button label is required').default('View all posts'),
  fallbackCategory: z.string().trim().min(1, 'Fallback category is required').default('CV Tips'),
})

export const cvToolConfigSchema = z.object({
  templates: z.array(cvTemplateConfigSchema).min(1, 'Add at least one template'),
  optimizerModes: cvOptimizerModeConfigSchema.default({
    advancedEnabled: true,
    advancedAccessLevel: 'free',
  }),
  relatedPosts: toolRelatedPostsConfigSchema.default({
    cvOptimizerBlogIds: [],
    atsCheckerBlogIds: [],
    eyebrow: 'Related articles',
    heading: 'Career advice to keep moving',
    ctaLabel: 'View all posts',
    fallbackCategory: 'CV Tips',
  }),
})

export type CvTemplateConfigInput = z.infer<typeof cvTemplateConfigSchema>
export type CvOptimizerModeConfigInput = z.infer<typeof cvOptimizerModeConfigSchema>
export type ToolRelatedPostsConfigInput = z.infer<typeof toolRelatedPostsConfigSchema>
export type CvToolConfigInput = z.infer<typeof cvToolConfigSchema>

const adminShopBaseSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  badge: z.string().optional(),
  ui_group: z.enum(['buy_points', 'templates', 'free_points']),
  platform: z.enum(['android']),
  is_active: z.boolean().default(true),
  sort_order: z.coerce.number().int().min(0, 'Sort order must be zero or greater'),
})

const adminShopPointsPackSchema = adminShopBaseSchema.extend({
  type: z.literal('points_pack'),
  metadata: z.object({
    billing_provider: z.enum(['google_play']),
    product_id: z.string().min(1, 'Product ID is required'),
    points_amount: z.coerce.number().int().min(1, 'Points amount must be at least 1'),
    price_text: z.string().optional(),
  }),
})

const adminShopTemplateUnlockSchema = adminShopBaseSchema.extend({
  type: z.literal('template_unlock'),
  metadata: z.object({
    template_id: z.string().min(1, 'Template ID is required'),
    cost_points: z.coerce.number().int().min(1, 'Cost points must be at least 1'),
    preview_image_url: optionalUrlField,
  }),
})

const adminShopRewardedAdSchema = adminShopBaseSchema.extend({
  type: z.literal('rewarded_ad_reward'),
  metadata: z.object({
    reward_points: z.coerce.number().int().min(1, 'Reward points must be at least 1'),
    daily_limit: z.coerce.number().int().min(1, 'Daily limit must be at least 1'),
    cooldown_seconds: z.coerce.number().int().min(0, 'Cooldown seconds cannot be negative'),
    ad_unit_key: z.string().optional(),
  }),
})

export const adminShopItemSchema = z.discriminatedUnion('type', [
  adminShopPointsPackSchema,
  adminShopTemplateUnlockSchema,
  adminShopRewardedAdSchema,
])

export type AdminShopItemFormInput = z.infer<typeof adminShopItemSchema>
