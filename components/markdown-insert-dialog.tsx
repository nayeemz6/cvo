'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { getUnsupportedImageUrlMessage, isUnsupportedSharedImageUrl, isValidHttpUrl } from '@/lib/image-url';

type MarkdownInsertMode = 'link' | 'image';

interface MarkdownInsertDialogProps {
  open: boolean;
  mode: MarkdownInsertMode;
  defaultText?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (value: { url: string; text: string; openInNewTab: boolean }) => void;
}

const MODE_COPY: Record<
  MarkdownInsertMode,
  {
    title: string;
    description: string;
    urlLabel: string;
    textLabel: string;
    textPlaceholder: string;
    submitLabel: string;
    defaultText: string;
  }
> = {
  link: {
    title: 'Insert Link',
    description: 'Add an external link to the markdown content.',
    urlLabel: 'External URL',
    textLabel: 'Link Text',
    textPlaceholder: 'Read more',
    submitLabel: 'Insert Link',
    defaultText: 'Read more',
  },
  image: {
    title: 'Insert Image',
    description: 'Add a direct image URL to the markdown content.',
    urlLabel: 'Image URL',
    textLabel: 'Alt Text',
    textPlaceholder: 'Article image',
    submitLabel: 'Insert Image',
    defaultText: 'Image',
  },
};

const normalizeUrl = (value: string) => value.trim();

export function MarkdownInsertDialog({
  open,
  mode,
  defaultText,
  onOpenChange,
  onConfirm,
}: MarkdownInsertDialogProps) {
  const copy = MODE_COPY[mode];
  const [url, setUrl] = useState('https://');
  const [text, setText] = useState(copy.defaultText);
  const [error, setError] = useState('');
  const [openInNewTab, setOpenInNewTab] = useState(false);

  const resolvedDefaultText = useMemo(() => {
    const trimmed = defaultText?.trim();
    return trimmed || copy.defaultText;
  }, [copy.defaultText, defaultText]);

  useEffect(() => {
    if (!open) return;

    setUrl('https://');
    setText(resolvedDefaultText);
    setError('');
    setOpenInNewTab(false);
  }, [open, resolvedDefaultText]);

  const handleConfirm = () => {
    const nextUrl = normalizeUrl(url);
    const nextText = text.trim();

    if (!nextUrl || !nextText) {
      setError('Both fields are required.');
      return;
    }

    if (!isValidHttpUrl(nextUrl)) {
      setError('Use a valid http or https URL.');
      return;
    }

    if (mode === 'image' && isUnsupportedSharedImageUrl(nextUrl)) {
      setError(getUnsupportedImageUrlMessage(nextUrl));
      return;
    }

    onConfirm({ url: nextUrl, text: nextText, openInNewTab });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`markdown-insert-url-${mode}`}>{copy.urlLabel}</Label>
            <Input
              id={`markdown-insert-url-${mode}`}
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com"
              autoFocus
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleConfirm();
                }
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`markdown-insert-text-${mode}`}>{copy.textLabel}</Label>
            <Input
              id={`markdown-insert-text-${mode}`}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={copy.textPlaceholder}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleConfirm();
                }
              }}
            />
          </div>

          {mode === 'link' ? (
            <div className="flex items-center gap-3">
              <Checkbox
                id="markdown-link-new-tab"
                checked={openInNewTab}
                onCheckedChange={(checked) => setOpenInNewTab(Boolean(checked))}
              />
              <Label htmlFor="markdown-link-new-tab">Open in new tab</Label>
            </div>
          ) : null}

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleConfirm}>
              {copy.submitLabel}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
