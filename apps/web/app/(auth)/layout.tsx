import { Activity, CheckCircle2, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative hidden overflow-hidden bg-slate-950 p-10 text-slate-100 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 grid-bg opacity-[0.08]" />
        <div className="pointer-events-none absolute -left-24 top-24 h-80 w-80 rounded-full bg-primary/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-10 h-80 w-80 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground">
              <Activity className="h-5 w-5" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight">Data Doctor AI</span>
          </Link>
        </div>
        <div className="relative max-w-lg">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-teal-300">
            <Sparkles className="h-3 w-3" />
            Methodology before metrics
          </div>
          <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight">
            An analysis workspace that keeps you honest.
          </h1>
          <p className="mt-4 text-sm leading-7 text-slate-400">
            Profile real datasets, approve cleaning operations, lock a test set, and
            train leakage-safe pipelines from one connected workflow.
          </p>
          <div className="mt-8 space-y-3">
            {[
              "Immutable raw data and versioned cleaning",
              "Validation-only tuning and a locked test set",
              "Auditable experiments with stored seeds and metrics",
            ].map((item) => (
              <div key={item} className="flex items-start gap-3 text-sm text-slate-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                {item}
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5" />
          Session-based authentication. Passwords hashed with Argon2id.
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
