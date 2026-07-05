'use client';

import { useEffect, useState } from 'react';
import { Loader2, Mail, Send } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
} from 'firebase/firestore';

import { ContactPageForm } from '@/components/contact-page-form';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/api-utils';
import { db } from '@/lib/firebase';
import type { ContactPageInput } from '@/lib/schemas';
import { toast } from 'sonner';

type Submission = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt?: any;
  status?: string;
  replies?: Array<{
    message: string;
    sentAt: string;
    sentBy?: string | null;
    sentTo: string;
  }>;
};

const defaultContactContent: ContactPageInput = {
  title: 'Get in Touch',
  subtitle:
    "Have questions? We'd love to hear from you. Send us a message and we'll respond as soon as possible.",
  formTitle: 'Send us a Message',
  emailLabel: 'Email',
  emailValue: 'support@cvoptimizer.com',
  emailHelpText: "We'll respond within 24 hours",
  showPhone: false,
  phoneLabel: 'Phone',
  phoneValue: '+1 (800) 555-1234',
  phoneHelpText: 'Mon-Fri, 9am-5pm EST',
  locationLabel: 'Location',
  locationValue: 'San Francisco, CA\nUnited States',
};

export default function AdminContactPage() {
  const [contactContent, setContactContent] = useState<ContactPageInput>(defaultContactContent);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyOpen, setReplyOpen] = useState<Record<string, boolean>>({});
  const [replyLoading, setReplyLoading] = useState<string | null>(null);

  useEffect(() => {
    const fetchContactData = async () => {
      try {
        const [contactDoc, submissionsSnap] = await Promise.all([
          getDoc(doc(db, 'site_config', 'contact')),
          getDocs(query(collection(db, 'contact_submissions'), orderBy('createdAt', 'desc'))),
        ]);

        if (contactDoc.exists()) {
          setContactContent({
            ...defaultContactContent,
            ...(contactDoc.data() as Partial<ContactPageInput>),
          });
        }

        const submissionData = submissionsSnap.docs.map((submissionDoc) => ({
          id: submissionDoc.id,
          ...submissionDoc.data(),
        })) as Submission[];

        setSubmissions(submissionData);
      } catch (error) {
        console.error('Error fetching contact admin data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchContactData();
  }, []);

  const handleDelete = async (submissionId: string) => {
    if (!confirm('Are you sure you want to delete this message?')) {
      return;
    }

    setDeleteLoading(submissionId);

    try {
      await deleteDoc(doc(db, 'contact_submissions', submissionId));
      setSubmissions((current) => current.filter((submission) => submission.id !== submissionId));
    } catch (error) {
      console.error('Error deleting submission:', error);
    } finally {
      setDeleteLoading(null);
    }
  };

  const handleReply = async (submission: Submission) => {
    const message = replyDrafts[submission.id]?.trim();

    if (!message) {
      toast.error('Write a reply message first.');
      return;
    }

    setReplyLoading(submission.id);

    try {
      const result = await apiRequest<{ reply?: NonNullable<Submission['replies']>[number] }>(
        `/api/admin/contact-submissions/${submission.id}/reply`,
        {
          method: 'POST',
          body: { message },
        }
      );

      setSubmissions((current) =>
        current.map((item) =>
          item.id === submission.id
            ? {
                ...item,
                status: 'replied',
                replies: [...(item.replies || []), ...(result.reply ? [result.reply] : [])],
              }
            : item
        )
      );
      setReplyDrafts((current) => ({ ...current, [submission.id]: '' }));
      setReplyOpen((current) => ({ ...current, [submission.id]: false }));
      toast.success(`Reply sent to ${submission.email}.`);
    } catch (error) {
      toast.error(getErrorMessage(error) || 'Reply could not be sent.');
    } finally {
      setReplyLoading(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-4xl font-bold text-foreground">Contact</h1>
        <p className="mt-2 text-muted-foreground">
          Manage the contact page content and handle incoming messages.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6">
        <div className="mb-6">
          <h2 className="font-serif text-2xl font-bold text-foreground">Messages</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Review submissions, write replies, and remove messages you no longer need.
          </p>
        </div>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground">Loading messages...</div>
        ) : submissions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-12 text-center text-muted-foreground">
            No contact messages yet.
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((submission) => (
              <div key={submission.id} className="rounded-xl border border-border p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Mail className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-foreground">{submission.subject}</h3>
                        <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                          Message
                        </p>
                      </div>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <p>{submission.name}</p>
                      <p>{submission.email}</p>
                    </div>
                    <p className="max-w-3xl whitespace-pre-wrap text-sm leading-7 text-foreground">
                      {submission.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setReplyOpen((current) => ({
                          ...current,
                          [submission.id]: !current[submission.id],
                        }))
                      }
                      className="rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-foreground transition-all hover:bg-opacity-80"
                    >
                      {submission.status === 'replied' ? 'Reply Again' : 'Reply'}
                    </button>
                    <button
                      onClick={() => handleDelete(submission.id)}
                      disabled={deleteLoading === submission.id}
                      className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-all hover:bg-opacity-90 disabled:opacity-50"
                    >
                      {deleteLoading === submission.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>

                {submission.replies?.length ? (
                  <div className="mt-4 rounded-xl border border-primary/15 bg-primary/5 p-4 text-sm">
                    <p className="mb-2 font-semibold text-foreground">Reply history</p>
                    <div className="space-y-3">
                      {submission.replies.map((reply, index) => (
                        <div key={`${submission.id}-reply-${index}`} className="space-y-1">
                          <p className="text-xs text-muted-foreground">
                            Sent to {reply.sentTo}
                            {reply.sentAt ? ` on ${new Date(reply.sentAt).toLocaleString()}` : ''}
                          </p>
                          <p className="whitespace-pre-wrap text-foreground">{reply.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {replyOpen[submission.id] ? (
                  <div className="mt-4 space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div>
                      <p className="font-medium text-foreground">Reply to {submission.name}</p>
                      <p className="text-sm text-muted-foreground">{submission.email}</p>
                    </div>
                    <Textarea
                      value={replyDrafts[submission.id] || ''}
                      onChange={(event) =>
                        setReplyDrafts((current) => ({
                          ...current,
                          [submission.id]: event.target.value,
                        }))
                      }
                      placeholder="Write your reply..."
                      className="min-h-32 bg-background"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setReplyOpen((current) => ({
                            ...current,
                            [submission.id]: false,
                          }))
                        }
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void handleReply(submission)}
                        disabled={replyLoading === submission.id}
                      >
                        {replyLoading === submission.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                        Send Reply
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card p-6">
        <div className="mb-6">
          <h2 className="font-serif text-2xl font-bold text-foreground">Contact Page Content</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Edit the live copy and contact details shown on the frontend.
          </p>
        </div>
        <ContactPageForm initialData={contactContent} />
      </div>
    </div>
  );
}
