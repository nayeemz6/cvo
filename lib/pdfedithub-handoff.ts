type PdfExportResult =
  | { mode: 'url'; url: string }
  | { mode: 'blob'; blob: Blob; filename: string }

type PdfEditHubWindow = {
  popup: Window
  targetOrigin: string
  readyUrl: string
}

const DEFAULT_PDF_EDIT_HUB_URL = 'https://pdfedithub.com'
const HANDOFF_TIMEOUT_MS = 15000

function getPdfEditHubBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_PDF_EDIT_HUB_URL || DEFAULT_PDF_EDIT_HUB_URL

  try {
    const url = new URL(configured)
    return url.origin
  } catch {
    return DEFAULT_PDF_EDIT_HUB_URL
  }
}

function buildPdfEditHubUrl(filename?: string) {
  const baseUrl = getPdfEditHubBaseUrl()
  const url = new URL('/tools/edit-pdf', baseUrl)
  url.searchParams.set('handoff', 'cvoptimizer')

  if (filename?.trim()) {
    url.searchParams.set('filename', filename.trim())
  }

  return url.toString()
}

function isPdfEditHubReadyMessage(value: unknown) {
  if (!value || typeof value !== 'object') {
    return false
  }

  return (
    'type' in value &&
    (value as { type?: unknown }).type === 'pdfedithub:ready'
  )
}

async function exportResultToBlob(result: PdfExportResult) {
  if (result.mode === 'blob') {
    return {
      blob: result.blob,
      filename: result.filename || 'cv.pdf',
    }
  }

  const response = await fetch(result.url, { cache: 'no-store' })

  if (!response.ok) {
    throw new Error('PDF Edit Hub could not open this CV because the exported PDF URL was not reachable.')
  }

  const blob = await response.blob()
  return {
    blob,
    filename: 'cv.pdf',
  }
}

export function openPdfEditHubWindow(filename?: string): PdfEditHubWindow {
  const readyUrl = buildPdfEditHubUrl(filename)
  const popup = window.open(readyUrl, '_blank')

  if (!popup) {
    throw new Error('Your browser blocked the PDF Edit Hub window. Allow popups for this site and try again.')
  }

  return {
    popup,
    targetOrigin: getPdfEditHubBaseUrl(),
    readyUrl,
  }
}

export async function sendPdfToPdfEditHub(target: PdfEditHubWindow, result: PdfExportResult) {
  const { blob, filename } = await exportResultToBlob(result)
  const buffer = await blob.arrayBuffer()

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      reject(new Error('PDF Edit Hub opened, but it did not confirm that it was ready to receive the CV.'))
    }, HANDOFF_TIMEOUT_MS)

    function onMessage(event: MessageEvent) {
      if (event.origin !== target.targetOrigin || event.source !== target.popup) {
        return
      }

      if (!isPdfEditHubReadyMessage(event.data)) {
        return
      }

      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      target.popup.postMessage(
        {
          type: 'cvoptimizer:pdf-file',
          filename,
          mimeType: blob.type || 'application/pdf',
          buffer,
        },
        target.targetOrigin,
        [buffer]
      )
      resolve()
    }

    window.addEventListener('message', onMessage)
  })
}
