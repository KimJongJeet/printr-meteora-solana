'use client';

import React, { useState } from 'react';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  Terminal,
  Sparkles,
} from 'lucide-react';

interface PartnerFormValues {
  name: string;
  contact: string;
  company: string;
  reason: string;
}

interface PartnerReceipt {
  id: string;
  name: string;
  contact: string;
  company: string;
  createdAt: number;
  storage?: string;
}

const INITIAL_VALUES: PartnerFormValues = {
  name: '',
  contact: '',
  company: '',
  reason: '',
};

export function PartnerOutreachForm() {
  const [values, setValues] = useState<PartnerFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<Partial<PartnerFormValues>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PartnerReceipt | null>(null);

  function updateField<K extends keyof PartnerFormValues>(
    key: K,
    val: PartnerFormValues[K]
  ) {
    setValues((prev) => ({ ...prev, [key]: val }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submitError) setSubmitError(null);
  }

  function validate(): boolean {
    const errors: Partial<PartnerFormValues> = {};
    if (values.name.trim().length < 2) {
      errors.name = 'Please enter your name (at least 2 characters).';
    }
    if (values.contact.trim().length < 3) {
      errors.contact = 'Enter a valid Telegram handle (@name) or email address.';
    }
    if (values.company.trim().length < 2) {
      errors.company = 'Please enter your company, protocol, or project name.';
    }
    if (values.reason.trim().length < 10) {
      errors.reason = 'Tell us briefly how you want to integrate or partner (10+ chars).';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/partner-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: values.name.trim(),
          contact: values.contact.trim(),
          company: values.company.trim(),
          reason: values.reason.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        id?: string;
        storage?: string;
        inquiry?: {
          id?: string;
          name?: string;
          contact?: string;
          company?: string;
          createdAt?: number;
          created_at?: number;
        };
      };

      if (!res.ok) {
        throw new Error(
          data.error || `Unable to submit inquiry (HTTP ${res.status}).`
        );
      }

      const inquiryId =
        data.inquiry?.id ||
        data.id ||
        `PRN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

      setReceipt({
        id: inquiryId,
        name: data.inquiry?.name || values.name.trim(),
        contact: data.inquiry?.contact || values.contact.trim(),
        company: data.inquiry?.company || values.company.trim(),
        createdAt:
          data.inquiry?.createdAt || data.inquiry?.created_at || Date.now(),
        storage: data.storage,
      });
      setValues(INITIAL_VALUES);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Network error while submitting your inquiry. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <div className="receipt-slot-container rounded-lg border border-[#2b2b2b] bg-[#101010] p-6 sm:p-8">
        <div className="receipt-emerge relative overflow-hidden rounded-lg border border-[#00ff94]/40 bg-[#0d1411] p-6 font-mono">
          {/* Top CMY hairline */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />

          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#00ff94]/40 bg-[#00ff94]/12 text-[#00ff94]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#00ff94]">
                  OUTREACH RECEIPT PRINTED
                </div>
                <h3 className="mt-0.5 font-monument text-base font-bold uppercase text-white">
                  INQUIRY RECEIVED
                </h3>
              </div>
            </div>

            <span className="rounded border border-[#2b2b2b] bg-[#151515] px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#a6a6a6]">
              ID: {receipt.id.slice(0, 12)}
            </span>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[#bebebe]">
            Thanks, <span className="text-white font-semibold">{receipt.name}</span>.
            Our partnerships and Meteora integration team has logged your outreach for{' '}
            <span className="text-[#5fd4ff] font-semibold">{receipt.company}</span> and
            will reply via{' '}
            <span className="text-[#f8ec1d]">{receipt.contact}</span>.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-2 rounded border border-[#2b2b2b] bg-[#0a0a0a]/90 p-3.5 text-[11px] sm:grid-cols-3">
            <div>
              <div className="text-[10px] uppercase text-[#757575]">COMPANY</div>
              <div className="mt-0.5 truncate text-[#f0f0f0]">{receipt.company}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#757575]">CONTACT</div>
              <div className="mt-0.5 truncate text-[#f0f0f0]">{receipt.contact}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#757575]">PERSISTENCE</div>
              <div className="mt-0.5 truncate text-[#00ff94]">
                {receipt.storage === 'neon-postgres' || receipt.storage === 'neon'
                  ? 'NEON POSTGRES LIVE'
                  : 'CONFIRMED · LOGGED'}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#2b2b2b] pt-4">
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#757575]">
              <Sparkles className="h-3 w-3 text-[#d1157a]" />
              <span>PRINTR V2 · PARTNER DESK</span>
            </span>

            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="inline-flex items-center gap-1.5 rounded border border-[#2b2b2b] bg-[#151515] px-3 py-1.5 text-[11px] uppercase tracking-wider text-[#dddddd] transition-colors hover:border-[#3f3f3f] hover:bg-[#1f1f1f] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>SUBMIT ANOTHER</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#2b2b2b] bg-[#101010] p-6 sm:p-8">
      {/* Subtle CMY printer-ink top accent */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#01AEF0] via-[#D1157A] to-[#F8EC1D]" />

      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-[#04aef0]">
            <Terminal className="h-3.5 w-3.5" />
            <span>PARTNER WITH US</span>
          </div>
          <h3 className="mt-1.5 font-monument text-lg sm:text-xl font-bold uppercase text-white">
            Looking to integrate Printr?
          </h3>
          <p className="mt-1 font-mono text-xs text-[#757575]">
            Drop your details below — direct line to our Solana &amp; Meteora DBC desk.
          </p>
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-md border border-[#f83b3b]/45 bg-[#550808]/40 px-3.5 py-3 font-mono text-xs text-[#fa7777]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4 font-mono">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Name */}
          <div>
            <label
              htmlFor="partner-name"
              className="mb-1.5 block text-[11px] uppercase tracking-wider text-[#a6a6a6]"
            >
              Name <span className="text-[#fa7777]">*</span>
            </label>
            <input
              id="partner-name"
              name="name"
              type="text"
              required
              autoComplete="name"
              value={values.name}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="Satoshi / Alex"
              className={`h-11 w-full rounded-md border bg-[#151515] px-3.5 text-xs text-[#f0f0f0] placeholder:text-[#525252] transition-colors focus:bg-[#191919] focus:outline-none ${
                fieldErrors.name
                  ? 'border-[#f83b3b]/70 focus:border-[#f83b3b]'
                  : 'border-[#2b2b2b] focus:border-[#04aef0]/80'
              }`}
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[11px] text-[#fa7777]">{fieldErrors.name}</p>
            )}
          </div>

          {/* TG Handle / Email */}
          <div>
            <label
              htmlFor="partner-contact"
              className="mb-1.5 block text-[11px] uppercase tracking-wider text-[#a6a6a6]"
            >
              TG Handle / Email <span className="text-[#fa7777]">*</span>
            </label>
            <input
              id="partner-contact"
              name="contact"
              type="text"
              required
              value={values.contact}
              onChange={(e) => updateField('contact', e.target.value)}
              placeholder="@handle or team@protocol.xyz"
              className={`h-11 w-full rounded-md border bg-[#151515] px-3.5 text-xs text-[#f0f0f0] placeholder:text-[#525252] transition-colors focus:bg-[#191919] focus:outline-none ${
                fieldErrors.contact
                  ? 'border-[#f83b3b]/70 focus:border-[#f83b3b]'
                  : 'border-[#2b2b2b] focus:border-[#04aef0]/80'
              }`}
            />
            {fieldErrors.contact && (
              <p className="mt-1 text-[11px] text-[#fa7777]">
                {fieldErrors.contact}
              </p>
            )}
          </div>
        </div>

        {/* Company Name */}
        <div>
          <label
            htmlFor="partner-company"
            className="mb-1.5 block text-[11px] uppercase tracking-wider text-[#a6a6a6]"
          >
            Company Name <span className="text-[#fa7777]">*</span>
          </label>
          <input
            id="partner-company"
            name="company"
            type="text"
            required
            autoComplete="organization"
            value={values.company}
            onChange={(e) => updateField('company', e.target.value)}
            placeholder="Protocol, Wallet, AI Agent Studio, or Venture Fund"
            className={`h-11 w-full rounded-md border bg-[#151515] px-3.5 text-xs text-[#f0f0f0] placeholder:text-[#525252] transition-colors focus:bg-[#191919] focus:outline-none ${
              fieldErrors.company
                ? 'border-[#f83b3b]/70 focus:border-[#f83b3b]'
                : 'border-[#2b2b2b] focus:border-[#04aef0]/80'
            }`}
          />
          {fieldErrors.company && (
            <p className="mt-1 text-[11px] text-[#fa7777]">{fieldErrors.company}</p>
          )}
        </div>

        {/* Reason for outreach */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="partner-reason"
              className="block text-[11px] uppercase tracking-wider text-[#a6a6a6]"
            >
              Reason for outreach <span className="text-[#fa7777]">*</span>
            </label>
            <span className="text-[10px] text-[#525252]">
              {values.reason.length}/600
            </span>
          </div>
          <textarea
            id="partner-reason"
            name="reason"
            rows={4}
            maxLength={600}
            required
            value={values.reason}
            onChange={(e) => updateField('reason', e.target.value)}
            placeholder="White-label Meteora DBC launchpad, @printr/sdk or @printr/mcp AI agent launch integration, DAMM v2 liquidity partnership..."
            className={`w-full resize-none rounded-md border bg-[#151515] p-3.5 text-xs leading-relaxed text-[#f0f0f0] placeholder:text-[#525252] transition-colors focus:bg-[#191919] focus:outline-none ${
              fieldErrors.reason
                ? 'border-[#f83b3b]/70 focus:border-[#f83b3b]'
                : 'border-[#2b2b2b] focus:border-[#04aef0]/80'
            }`}
          />
          {fieldErrors.reason && (
            <p className="mt-1 text-[11px] text-[#fa7777]">{fieldErrors.reason}</p>
          )}
        </div>

        {/* Full-width CMY Shimmer Conic Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="shimmer-conic-button h-12 w-full disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="shimmer-conic-button-inner px-6 font-monument text-xs font-bold uppercase tracking-widest">
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#04aef0]" />
                  <span>TRANSMITTING...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5 text-[#f8ec1d]" />
                  <span>SUBMIT</span>
                </>
              )}
            </span>
          </button>
        </div>

        <p className="text-center text-[10px] text-[#525252]">
          Submissions persist directly to Printr&apos;s partner desk via{' '}
          <span className="text-[#757575]">POST /api/partner-inquiry</span>.
        </p>
      </form>
    </div>
  );
}
