"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, getApiErrorMessage } from "@/lib/api";

import { FieldError } from "./field-error";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ message: string; reset_url: string | null } | null>(
    null,
  );

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await api<{ message: string; reset_url: string | null }>(
        "/auth/forgot-password",
        { method: "POST", body: { email: email.trim() } },
      );
      setResult(response);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError));
    } finally {
      setPending(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-5">
        <div className="rounded-xl border bg-muted/40 p-4 text-sm">{result.message}</div>
        {result.reset_url ? (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              Development reset link
            </p>
            <Link
              href={result.reset_url.replace(/^https?:\/\/[^/]+/, "")}
              className="mt-2 block break-all text-sm text-primary underline underline-offset-4"
            >
              {result.reset_url}
            </Link>
          </div>
        ) : null}
        <Button asChild className="w-full" variant="outline">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </div>
      <FieldError>{error}</FieldError>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Generate reset link
      </Button>
    </form>
  );
}
